import {mkdirSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {Reader, gameObjects, lz4} from './unity.mjs';

const OPENGL = 15, OPENGL_PROGRAMS = [6, 7, 8], NORMAL_PASS = 0, GRAB_PASS = 2;
const BLENDS = {0: 'Zero', 1: 'One', 2: 'DstColor', 3: 'SrcColor', 4: 'OneMinusDstColor', 5: 'SrcAlpha', 6: 'OneMinusSrcColor',
    7: 'DstAlpha', 8: 'OneMinusDstAlpha', 9: 'SrcAlphaSaturate', 10: 'OneMinusSrcAlpha'};
const CULLS = ['Off', 'Front', 'Back'], COLOR = 0, RANGE = 3, TEXTURE = 4, TAGS = {QUEUE: 'Queue', IGNOREPROJECTOR: 'IgnoreProjector', LIGHTMODE: 'LightMode'};

function readProgram(data) {
    const r = new Reader(data);
    r.at += 4;
    const type = r.read('int');
    r.at += 16;
    return {type, keywords: r.read('string[]'), code: r.bytes().toString()};
}

function readShader(shader) {
    const form = shader.m_ParsedForm, platform = shader.platforms.indexOf(OPENGL), at = shader.offsets[platform];
    const blob = lz4(shader.compressedBlob.subarray(at, at + shader.compressedLengths[platform]), shader.decompressedLengths[platform]);
    const program = n => {
        const [from, size] = [4, 8].map(field => blob.readUInt32LE(8 * n + field));
        return readProgram(blob.subarray(from, from + size));
    };
    return form.m_SubShaders.flatMap(({m_Passes}) => m_Passes.filter(pass => pass.m_Type === NORMAL_PASS).map(pass => {
        const names = Object.fromEntries(pass.m_NameIndices.map(({first, second}) => [second, first]));
        return pass.progVertex.m_SubPrograms.filter(variant => OPENGL_PROGRAMS.includes(variant.m_GpuProgramType)).map(variant => ({
            keywords: variant.m_KeywordIndices.map(k => names[k]).sort(), ...program(variant.m_BlobIndex), tier: variant.m_ShaderHardwareTier,
        }));
    }));
}

function property({m_Name, m_Description, m_Type, m_DefTexture, ...rest}) {
    const values = [0, 1, 2, 3].map(i => rest[`m_DefValue[${i}]`]);
    const [type, value] = m_Type === COLOR ? ['Color', `(${values.join(', ')})`]
        : m_Type === RANGE ? [`Range(${values[1]}, ${values[2]})`, values[0]]
        : m_Type === TEXTURE && m_DefTexture.m_TexDim === 2 ? ['2D', `"${m_DefTexture.m_DefaultName}" {}`] : [];
    if (!type) throw Error(`property ${m_Name} of type ${m_Type}`);
    return `${m_Name} ("${m_Description}", ${type}) = ${value}`;
}

const tagsOf = ({tags}) => `Tags { ${tags.map(({first, second}) => `"${TAGS[first] ?? first}" = "${second}"`).join(' ')} }`;

function readPass({m_Type, m_State, m_TextureName}) {
    if (m_Type === GRAB_PASS) return [`        GrabPass { "${m_TextureName}" }`];
    const {rtBlend0: blend, culling, zWrite, zTest, offsetFactor, offsetUnits, alphaToMask, stencilOp} = m_State;
    const plain = [zTest.val === 4, blend.colMask.val === 15, blend.blendOp.val === 0, blend.srcBlendAlpha.val === blend.srcBlend.val,
        blend.destBlendAlpha.val === blend.destBlend.val, !offsetFactor.val, !offsetUnits.val, !alphaToMask.val, stencilOp.comp.val === 8];
    if (m_Type !== NORMAL_PASS || plain.includes(false)) throw Error(`unusual state ${plain}`);
    return ['        Pass', '        {', ...[
        tagsOf(m_State.m_Tags), `Cull ${CULLS[culling.val]}`, `ZWrite ${zWrite.val ? 'On' : 'Off'}`,
        `Blend ${BLENDS[blend.srcBlend.val]} ${BLENDS[blend.destBlend.val]}`, '// This pass has no program in the build.',
    ].map(line => `            ${line}`), '        }'];
}

function readWrapper({m_Name, m_PropInfo, m_SubShaders}) {
    return [`Shader "${m_Name}"`, '{', '    Properties', '    {', ...m_PropInfo.m_Props.map(p => `        ${property(p)}`), '    }',
        ...m_SubShaders.flatMap(({m_Tags, m_LOD, m_Passes}) => [
            '    SubShader', '    {', `        ${tagsOf(m_Tags)}`, `        LOD ${m_LOD}`, ...m_Passes.flatMap(readPass), '    }',
        ]), '}', ''].join('\n');
}

const [data, out] = process.argv.slice(2);
rmSync(out, {recursive: true, force: true});
mkdirSync(out, {recursive: true});
const copies = new Map();
for (const shader of gameObjects(data, 'Shader')) {
    const name = shader.m_ParsedForm.m_Name;
    if (!shader.platforms.includes(OPENGL)) console.log(`no opengl programs: ${name}`);
    else copies.set(name, [...copies.get(name) ?? [], shader]);
}
for (const [name, shaders] of copies) {
    shaders.forEach((shader, i) => {
        const file = join(out, name.replaceAll('/', '_') + (i ? `_${i}` : ''));
        writeFileSync(`${file}.json`, JSON.stringify(readShader(shader)));
        if (shaders.length > 1) writeFileSync(`${file}.shader`, readWrapper(shader.m_ParsedForm));
    });
}
console.log(`${[...copies.values()].flat().length} shaders`);
