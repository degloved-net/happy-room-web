import {execFileSync} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {basename, extname, join, relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {restoreShaders} from './fix-shaders.mjs';
import {md4} from './md4.mjs';
import {shrinkFont} from './shrink-font.mjs';
import {gameObjects} from './unity.mjs';

const [data, ripped, shaders, programs, textures, fonts, ugui, overlay, project] = process.argv.slice(2);
const assets = join(project, 'Assets'), settings = join(project, 'ProjectSettings');

const OLD_UI = 'f5f67c52d1564df4a8936ccd202a3bd8', TEXTURE = 2800000, LONG_SOUND = 15, DECOMPRESSED = 0, COMPRESSED = 1;
const UNUSED = [
    'Apple', 'Common', 'Security', 'Stores', 'Tizen', 'winrt', 'Unity.Tasks', 'Unity.Compat', 'Unity.TextMeshPro', 'XInputDotNetPure',
    'Unity.Analytics.DataPrivacy', 'Unity.Analytics.StandardEvents', 'UnityEngine.Purchasing', 'UnityEngine.SpatialTrackingModule',
    'System.Runtime.CompilerServices.Unsafe',
];
const BUILT_IN_ARIAL = /\{fileID: 10102, guid: 0000000000000000e000000000000000, type: 0\}/g;
const FAMILIES = {DroidSansFallbackFull: 'Droid Sans Fallback', 'NanumGothic-Regular': 'NanumGothic', 'NotoSansArabic-Regular': 'Noto Sans Arabic'};
const YAML = ['.unity', '.prefab', '.asset', '.mat', '.controller', '.overrideController', '.anim'];

const read = path => readFileSync(path, 'utf8');
const stem = path => basename(path, extname(path));
const guid = meta => read(meta).match(/^guid: (\w+)/m)[1];
const files = (folder, ...endings) => readdirSync(folder, {recursive: true}).filter(name => endings.includes(extname(name))).sort().map(name => join(folder, name));
const copy = (from, to) => cpSync(from, to, {recursive: true, preserveTimestamps: true});

function remove(path) {
    rmSync(path);
    rmSync(`${path}.meta`);
}

function edit(path, ...changes) {
    const before = read(path);
    writeFileSync(path, changes.reduce((text, [pattern, value]) => {
        if (text.search(pattern) < 0) throw Error(`nothing matches ${pattern} in ${path}`);
        return text.replace(pattern, value);
    }, before));
}

function uiScripts() {
    const scripts = {};
    for (const source of files(join(ugui, 'Runtime'), '.cs').filter(path => existsSync(`${path}.meta`))) {
        for (const [, namespace] of read(source).matchAll(/^\s*namespace\s+([\w.]+)/gm)) {
            scripts[md4(`s\0\0\0${namespace}${stem(source)}`).readInt32LE(0)] = guid(`${source}.meta`);
        }
    }
    return scripts;
}

const sameWhenSelected = text => text.replace(/^( +m_)Highlighted(Color|Sprite|Trigger)(: .*)\n( +m_Pressed\2: .*\n)/gm,
    (all, start, kind, value, pressed) => `${all}${start}Selected${kind}${value}\n`);

function rewriteObjects(restored) {
    const scripts = uiScripts();
    let count = 0;
    for (const path of files(assets, ...YAML)) {
        const text = read(path);
        const changed = sameWhenSelected(text.replace(/\{fileID: (-?\d+), guid: (\w{32}), type: 3\}/g, (all, id, file) => {
            if (restored.has(file)) return all.replace('type: 3', 'type: 2');
            if (file !== OLD_UI) return all;
            if (!scripts[id]) throw Error(`no ui script for ${id} in ${path}`);
            count++;
            return `{fileID: 11500000, guid: ${scripts[id]}, type: 3}`;
        }));
        if (changed !== text) writeFileSync(path, changed);
    }
    console.log(`${count} ui scripts now come from the package`);
}

function textureAsset(name, texture, pixels) {
    const fields = ['m_Width', 'm_Height', 'm_CompleteImageSize', 'm_MipsStripped', 'm_TextureFormat', 'm_MipCount', 'm_IsReadable', 'm_IsPreProcessed',
        'm_IgnoreMasterTextureLimit', 'm_StreamingMipmaps', 'm_StreamingMipmapsPriority', 'm_VTOnly', 'm_AlphaIsTransparency', 'm_ImageCount', 'm_TextureDimension'];
    return `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!28 &${TEXTURE}
Texture2D:
  m_ObjectHideFlags: 0
  m_CorrespondingSourceObject: {fileID: 0}
  m_PrefabInstance: {fileID: 0}
  m_PrefabAsset: {fileID: 0}
  m_Name: ${JSON.stringify(name)}
  m_ImageContentsHash:
    serializedVersion: 2
    Hash: 00000000000000000000000000000000
  m_ForcedFallbackFormat: ${texture.m_ForcedFallbackFormat}
  m_DownscaleFallback: ${texture.m_DownscaleFallback}
  m_IsAlphaChannelOptional: 0
  serializedVersion: 2
${fields.map(key => `  ${key}: ${texture[key] ?? 0}`).join('\n')}
  m_TextureSettings:
    serializedVersion: 2
${Object.entries(texture.m_TextureSettings).map(([key, value]) => `    ${key}: ${value}`).join('\n')}
  m_LightmapFormat: ${texture.m_LightmapFormat}
  m_ColorSpace: ${texture.m_ColorSpace}
  m_PlatformBlob: 
  image data: ${pixels.length}
  _typelessdata: ${pixels.toString('hex')}
  m_StreamData:
    serializedVersion: 2
    offset: 0
    size: 0
    path: 
`;
}

function findShipped(shipped, image, meta) {
    const header = readFileSync(image).subarray(16, 24), name = stem(image);
    const format = Number(meta.match(/^  textureFormat: (\d+)/m)[1]), mipmaps = meta.includes('enableMipMap: 1');
    const alike = shipped.filter(texture => texture.m_TextureFormat === format && texture.m_MipCount > 1 === mipmaps
        && texture.m_Width === header.readUInt32BE(0) && texture.m_Height === header.readUInt32BE(4));
    const named = wanted => alike.filter(texture => texture.m_Name === wanted);
    return named(name).length ? named(name) : named(name.replace(/_\d+$/, ''));
}

function restoreTextures() {
    const shipped = JSON.parse(read(join(textures, 'index.json'))), restored = new Set();
    for (const image of files(assets, '.png')) {
        const meta = read(`${image}.meta`), id = guid(`${image}.meta`), found = findShipped(shipped, image, meta);
        if (found.length !== 1) throw Error(`${found.length} textures in the game look like ${relative(assets, image)}`);
        const asset = `${image.slice(0, -4)}.texture2D`;
        writeFileSync(asset, textureAsset(found[0].m_Name, found[0], readFileSync(join(textures, found[0].pixels))));
        writeFileSync(`${asset}.meta`, `fileFormatVersion: 2
guid: ${id}
NativeFormatImporter:
  externalObjects: {}
  mainObjectFileID: ${TEXTURE}
  userData: 
  assetBundleName: 
  assetBundleVariant: 
`);
        restored.add(id);
        remove(image);
    }
    console.log(`${restored.size} textures restored`);
    return restored;
}

function setUpSounds() {
    const long = new Set([...gameObjects(data, 'AudioClip')].filter(clip => clip.m_Length > LONG_SOUND).map(clip => clip.m_Name));
    for (const meta of files(join(assets, 'AudioClip'), '.meta')) {
        const type = long.has(stem(stem(meta))) ? COMPRESSED : DECOMPRESSED;
        edit(meta, [/^(  defaultSettings:\n    loadType:) \d/m, `$1 ${type}`], [/^    quality: 0$/m, '    quality: 0.5'], [/preloadAudioData: \d/, 'preloadAudioData: 0']);
    }
}

function completeFonts() {
    const folder = join(assets, 'Font'), regular = join(folder, 'Arimo-Regular.ttf.meta'), arimo = guid(regular);
    const scenes = files(join(assets, 'scenes'), '.unity'), added = [];
    const text = new Set([join(assets, 'Resources', 'xmlLocalization.txt'), ...scenes]
        .map(path => read(path).replace(/\\u([0-9A-F]{4})/g, (all, code) => String.fromCharCode(parseInt(code, 16)))).join(''));
    for (const [name, family] of Object.entries(FAMILIES)) {
        const id = md4(name).toString('hex');
        writeFileSync(join(folder, `${name}.ttf`), shrinkFont(readFileSync(join(fonts, `${name}.ttf`)), text));
        writeFileSync(join(folder, `${name}.ttf.meta`), read(regular).replace(arimo, id).replaceAll('Arimo', family));
        added.push(`  - {fileID: 12800000, guid: ${id}, type: 3}\n`);
    }
    for (const meta of files(folder, '.meta').filter(path => basename(path).startsWith('Arimo-'))) {
        edit(meta, [/^  - Arimo\n/m, all => all + Object.values(FAMILIES).map(family => `  - ${family}\n`).join('')],
            [/^  fallbackFontReferences:(?: \[\])?\n((?:  - .*\n)*)/m, (all, others) => `  fallbackFontReferences:\n${others}${added.join('')}`]);
    }
    for (const scene of scenes) {
        writeFileSync(scene, read(scene).replace(BUILT_IN_ARIAL, `{fileID: 12800000, guid: ${arimo}, type: 3}`));
    }
}

function changeSettings() {
    const quality = join(settings, 'QualitySettings.asset'), desktop = read(quality).match(/^    Standalone: (\d+)/m)[1];
    edit(quality, [/^    WebGL: \d+/m, `    WebGL: ${desktop}`], [/^(  m_CurrentQuality:) \d+/m, `$1 ${desktop}`]);
    edit(join(settings, 'UnityConnectSettings.asset'), [/\b(m_Enabled|m_InitializeOnStartup|m_CaptureEditorExceptions): 1/g, '$1: 0'], [/(m_\w*Url): .*/g, '$1: ']);
    edit(join(settings, 'ProjectSettings.asset'), [/^(  submitAnalytics): 1/m, '$1: 0'], [/^(  (?:cloudProjectId|organizationId)): .*/gm, '$1: ']);
    edit(join(project, 'Packages', 'manifest.json'), [/"com.unity.modules.ai"/, '"com.unity.ugui": "1.0.0",\n    $&']);
}

mkdirSync(project, {recursive: true});
for (const old of readdirSync(project).filter(name => name !== 'Library')) rmSync(join(project, old), {recursive: true});
copy(ripped, project);
for (const name of UNUSED) remove(join(assets, 'Plugins', `${name}.dll`));
rmSync(join(assets, 'StreamingAssets'), {recursive: true});
rewriteObjects(restoreTextures());
restoreShaders(assets, join(shaders, 'Assets', 'Shader'), programs);
setUpSounds();
completeFonts();
changeSettings();
copy(overlay, project);
execFileSync(process.execPath, [fileURLToPath(new URL('fix-code.mjs', import.meta.url)), assets], {stdio: 'inherit'});
