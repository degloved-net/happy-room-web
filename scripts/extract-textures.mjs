import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {gameObjects, pixels} from './unity.mjs';

const [data, out] = process.argv.slice(2), index = [];
mkdirSync(out, {recursive: true});
for (const texture of gameObjects(data, 'Texture2D')) {
    if (!texture.m_Width) continue;
    const name = `${index.length}.bin`, fields = Object.entries(texture).filter(([, value]) => typeof value !== 'object');
    writeFileSync(join(out, name), pixels(data, texture));
    index.push({pixels: name, ...Object.fromEntries(fields.map(([key, value]) => [key, typeof value === 'boolean' ? Number(value) : value])),
        m_TextureSettings: texture.m_TextureSettings});
}
writeFileSync(join(out, 'index.json'), JSON.stringify(index, null, 1));
console.log(`${index.length} textures`);
