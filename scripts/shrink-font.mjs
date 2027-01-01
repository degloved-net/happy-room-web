const KEPT = ['OS/2', 'cmap', 'cvt ', 'fpgm', 'gasp', 'glyf', 'head', 'hhea', 'hmtx', 'loca', 'maxp', 'name', 'post', 'prep'];
const MORE_PARTS = 0x20, WIDE_ARGS = 1, SCALE = 8, TWO_SCALES = 0x40, MATRIX = 0x80;

function readTables(font) {
    const tables = new Map();
    for (let i = 0; i < font.readUInt16BE(4); i++) {
        const entry = 12 + i * 16, start = font.readUInt32BE(entry + 8);
        tables.set(font.toString('latin1', entry, entry + 4), font.subarray(start, start + font.readUInt32BE(entry + 12)));
    }
    return tables;
}

function glyphFinder(cmap) {
    const maps = Array.from({length: cmap.readUInt16BE(2)}, (_, i) => cmap.subarray(cmap.readUInt32BE(8 + i * 8)));
    const map = maps.find(map => map.readUInt16BE(0) === 12) ?? maps.find(map => map.readUInt16BE(0) === 4);
    if (map.readUInt16BE(0) === 12) {
        return code => {
            for (let i = 0, at = 16; i < map.readUInt32BE(12); i++, at += 12) {
                if (code >= map.readUInt32BE(at) && code <= map.readUInt32BE(at + 4)) return map.readUInt32BE(at + 8) + code - map.readUInt32BE(at);
            }
            return 0;
        };
    }
    const size = map.readUInt16BE(6), ends = 14, starts = ends + size + 2, deltas = starts + size, offsets = deltas + size;
    return code => {
        for (let i = 0; i < size; i += 2) {
            if (code > map.readUInt16BE(ends + i)) continue;
            const start = map.readUInt16BE(starts + i), offset = map.readUInt16BE(offsets + i);
            if (code < start) return 0;
            const glyph = offset ? map.readUInt16BE(offsets + i + offset + (code - start) * 2) : code;
            return glyph && glyph + map.readUInt16BE(deltas + i) & 0xffff;
        }
        return 0;
    };
}

function partsOf(glyph) {
    const parts = [];
    if (!glyph.length || glyph.readInt16BE(0) >= 0) return parts;
    for (let at = 10, flags = MORE_PARTS; flags & MORE_PARTS;) {
        flags = glyph.readUInt16BE(at);
        parts.push(glyph.readUInt16BE(at + 2));
        at += 4 + (flags & WIDE_ARGS ? 4 : 2) + (flags & SCALE ? 2 : flags & TWO_SCALES ? 4 : flags & MATRIX ? 8 : 0);
    }
    return parts;
}

const padded = length => length + 3 & ~3;

function writeTables(tables) {
    const names = [...tables.keys()].sort(), power = Math.floor(Math.log2(names.length)), header = Buffer.alloc(12 + names.length * 16);
    header.writeUInt32BE(0x10000, 0);
    [names.length, 16 << power, power, names.length * 16 - (16 << power)].forEach((value, i) => header.writeUInt16BE(value, 4 + i * 2));
    const blocks = [header];
    let start = header.length;
    names.forEach((name, i) => {
        const table = tables.get(name), block = Buffer.alloc(padded(table.length)), entry = 12 + i * 16;
        table.copy(block);
        let sum = 0;
        for (let at = 0; at < block.length; at += 4) sum = sum + block.readUInt32BE(at) >>> 0;
        header.write(name, entry, 'latin1');
        [sum, start, table.length].forEach((value, j) => header.writeUInt32BE(value, entry + 4 + j * 4));
        blocks.push(block);
        start += block.length;
    });
    return Buffer.concat(blocks);
}

export function shrinkFont(font, text) {
    const tables = new Map([...readTables(font)].filter(([name]) => KEPT.includes(name)));
    const find = glyphFinder(tables.get('cmap')), head = Buffer.from(tables.get('head')), glyf = tables.get('glyf'), loca = tables.get('loca');
    const long = head.readInt16BE(50), count = tables.get('maxp').readUInt16BE(4);
    const offset = i => long ? loca.readUInt32BE(i * 4) : loca.readUInt16BE(i * 2) * 2;
    const outline = i => glyf.subarray(offset(i), offset(i + 1));
    const kept = new Set([0]);
    for (const letter of text) kept.add(find(letter.codePointAt(0)));
    for (const glyph of kept) partsOf(outline(glyph)).forEach(part => kept.add(part));

    const outlines = [], offsets = Buffer.alloc((count + 1) * 4);
    let size = 0;
    for (let i = 0; i < count; i++) {
        if (kept.has(i)) {
            const block = Buffer.alloc(padded(outline(i).length));
            outline(i).copy(block);
            outlines.push(block);
            size += block.length;
        }
        offsets.writeUInt32BE(size, (i + 1) * 4);
    }
    head.writeInt16BE(1, 50);
    return writeTables(tables.set('head', head).set('loca', offsets).set('glyf', Buffer.concat(outlines)));
}
