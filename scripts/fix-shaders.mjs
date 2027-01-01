import {readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {basename, join} from 'node:path';

const PASS = /^( *)\/\/ This pass has no program in the build\.$/gm;
const STAGE = /#ifdef (VERTEX|FRAGMENT)\n([\s\S]*?)\n#endif(?=\s*(?:#ifdef (?:VERTEX|FRAGMENT)\n|$))/g;
const HEADER = `#version 150
#extension GL_ARB_explicit_attrib_location : require
#ifdef GL_ARB_shader_bit_encoding
#extension GL_ARB_shader_bit_encoding : enable
#endif
`;
const PRECISION = ['float', 'int', 'sampler2D', 'samplerCube', 'sampler3D'].map(type => `precision highp ${type};`);
const DESKTOP_ONLY = /^#|\b(?:double|texture(?:1D|2D|3D|Cube|Rect)|sampler(?:1D|2DRect|Buffer)|gl_FragColor)\b/m;

const shadersIn = folder => readdirSync(folder).filter(name => name.endsWith('.shader')).sort();
const read = path => readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
const nameOf = text => text.match(/^Shader "(.+?)"/m)[1];
const propertiesOf = text => [...text.slice(0, text.search(/SubShader/)).matchAll(/^\s*(?:\[.*?\]\s*)*(\w+) \("/gm)].map(found => found[1]).sort().join();

function stagesOf(code) {
    const stages = Object.fromEntries([...code.matchAll(STAGE)].map(([, stage, text]) => {
        if (!text.startsWith(HEADER)) throw Error(`unusual ${stage} header`);
        const body = text.slice(HEADER.length).replace(/^ *\/\/ENDIF\n/gm, '').trim();
        if (DESKTOP_ONLY.test(body)) throw Error(`${body.match(DESKTOP_ONLY)[0]} is not in GLSL ES`);
        return [stage, body];
    }));
    if (!stages.VERTEX || !stages.FRAGMENT) throw Error('missing stage');
    return stages;
}

function keywordLines(sets) {
    const all = [...new Set(sets.flat())].sort();
    const always = all.filter(k => sets.every(set => set.includes(k))), rest = all.filter(k => !always.includes(k));
    const single = rest.length > 1 && sets.every(set => set.filter(k => rest.includes(k)).length === 1);
    return [...always.map(k => [k]), ...single ? [rest] : rest.map(k => ['__', k])];
}

const combinations = lines => lines.reduce((found, line) => found.flatMap(set => line.map(k => k === '__' ? set : [...set, k])), [[]]);

function closest(variants, wanted) {
    const fitting = variants.filter(({keywords}) => keywords.every(k => wanted.includes(k)));
    if (!fitting.length) throw Error(`no variant for ${wanted}`);
    return fitting.reduce((best, variant) => variant.keywords.length > best.keywords.length ? variant : best);
}

function glslProgram(variants, indent) {
    const lines = keywordLines(variants.map(({keywords}) => keywords)), all = lines.flat().filter(k => k !== '__');
    const choices = combinations(lines).map(wanted => ({wanted, ...stagesOf(closest(variants, wanted).code)}));
    const stage = name => {
        const branches = choices.flatMap(choice => [
            `#if ${all.map(k => `${choice.wanted.includes(k) ? '' : '!'}defined(${k})`).join(' && ')}`, choice[name], '#endif',
        ]);
        return [`#ifdef ${name}`, ...PRECISION, ...choices.length > 1 ? branches : [choices[0][name]], '#endif'];
    };
    return ['GLSLPROGRAM', '#pragma only_renderers gles3', ...lines.map(line => `#pragma multi_compile ${line.join(' ')}`),
        ...stage('VERTEX'), ...stage('FRAGMENT'), 'ENDGLSL'].join('\n').replace(/^(?!#|$)/gm, indent);
}

function restore(wrapper, passes) {
    const slots = wrapper.match(PASS)?.length ?? 0;
    if (slots !== passes.length) throw Error(`${slots} passes but ${passes.length} programs`);
    let next = 0;
    return wrapper.replace(/^\/\/.*\n/, '').replace(PASS, (_, indent) => glslProgram(passes[next++], indent));
}

export function restoreShaders(assets, shaders, programs) {
    const wrappers = [programs, shaders].flatMap(folder => shadersIn(folder).map(file => {
        const text = read(join(folder, file));
        return {file, text, name: nameOf(text), properties: propertiesOf(text)};
    }));
    const folder = join(assets, 'Shader');
    for (const file of shadersIn(folder)) {
        const path = join(folder, file), placeholder = read(path), name = nameOf(placeholder), properties = propertiesOf(placeholder);
        const wrapper = wrappers.find(found => found.name === name && found.properties === properties);
        if (!wrapper) throw Error(`no wrapper for ${file}`);
        try {
            const passes = JSON.parse(readFileSync(join(programs, `${basename(wrapper.file, '.shader')}.json`), 'utf8'));
            writeFileSync(path, restore(wrapper.text, passes));
        } catch (error) {
            throw Error(`${file}: ${error.message}`, {cause: error});
        }
    }
}
