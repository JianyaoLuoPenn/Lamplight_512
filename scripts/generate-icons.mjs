// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing. See ATTRIBUTIONS.md.
// Renders the Lamplight pixel lamp (same paths as src/PixelArt.tsx <Lamp on />) into real PNG icons.
// Run: node scripts/generate-icons.mjs
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";

const BG = [0x17, 0x22, 0x1d, 255];
const LAMP_GREEN = "#3f6d50";
const LAYERS = [
  // halo (lit lamp)
  ["M29 40H91L113 112H7Z", LAMP_GREEN, 0.18], ["M34 41H86L103 106H17Z", LAMP_GREEN, 0.18], ["M40 43H80L94 99H26Z", LAMP_GREEN, 0.18],
  ["M28 118H92V124H100V128H20V124H28Z", "#30291e", 1], ["M31 113H89V117H96V123H24V117H31Z", "#846535", 1],
  ["M36 111H84V115H92V120H28V115H36Z", "#b58d48", 1], ["M39 113H81V115H87V117H33V115H39Z", "#d4ae60", 1],
  ["M55 42H65V109H72V113H48V109H55Z", "#735b32", 1], ["M57 44H61V108H65V110H54V107H57Z", "#d5ae61", 1],
  ["M56 96H65V101H56ZM54 53H67V58H54Z", "#a37d3e", 1],
  ["M23 15H91V19H99V25H104V43H98V47H21V43H16V26H20V20H23Z", "#152c23", 1],
  ["M26 16H88V20H96V26H100V40H21V27H24V21H26Z", LAMP_GREEN, 1],
  ["M29 18H85V21H91V24H28Z", "#83a278", 0.7], ["M25 25H29V36H25ZM29 22H37V25H29Z", "#b1bf8c", 0.6],
  ["M86 24H96V38H90V32H86Z", "#243f30", 0.7], ["M21 39H100V43H21Z", "#a18b48", 1],
  ["M26 41H96V44H26Z", LAMP_GREEN, 1], ["M26 41H96V44H26Z", "#fff2ca", 0.8],
  ["M40 10H79V14H86V16H33V14H40Z", "#233f2e", 1], ["M54 8H64V11H54Z", "#af8b47", 1],
];

function parse(d) {
  const polys = []; let cur = null, x = 0, y = 0;
  for (const [, cmd, args] of d.matchAll(/([MHVLZ])([^MHVLZ]*)/g)) {
    const n = args.trim() ? args.trim().split(/[\s,]+/).map(Number) : [];
    if (cmd === "M") { cur = []; polys.push(cur); [x, y] = n; cur.push([x, y]); }
    else if (cmd === "H") { x = n[0]; cur.push([x, y]); }
    else if (cmd === "V") { y = n[0]; cur.push([x, y]); }
    else if (cmd === "L") { [x, y] = n; cur.push([x, y]); }
  }
  return polys;
}
function inside(polys, px, py) {
  let wind = 0;
  for (const p of polys) for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length];
    if (y1 <= py) { if (y2 > py && (x2 - x1) * (py - y1) - (px - x1) * (y2 - y1) > 0) wind++; }
    else if (y2 <= py && (x2 - x1) * (py - y1) - (px - x1) * (y2 - y1) < 0) wind--;
  }
  return wind !== 0;
}
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const layers = LAYERS.map(([d, c, a]) => [parse(d), hex(c), a]);

function render(size, lampScale, transparent) {
  const px = new Uint8Array(size * size * 4);
  const vbW = 120, vbH = 132, scale = (size * lampScale) / vbH;
  const ox = (size - vbW * scale) / 2, oy = (size - vbH * scale) / 2 + size * 0.02;
  const S = 3; // supersampling for the diagonal halo edges
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let acc = [0, 0, 0, 0];
    for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
      const vx = (x + (sx + 0.5) / S - ox) / scale, vy = (y + (sy + 0.5) / S - oy) / scale;
      let c = transparent ? [0, 0, 0, 0] : [BG[0], BG[1], BG[2], 1];
      for (const [polys, rgb, a] of layers) if (inside(polys, vx, vy)) {
        const outA = a + c[3] * (1 - a);
        c = [0, 1, 2].map((k) => (rgb[k] * a + c[k] * c[3] * (1 - a)) / (outA || 1)).concat(outA);
      }
      acc = acc.map((v, k) => v + (k < 3 ? c[k] * c[3] : c[3]));
    }
    const i = (y * size + x) * 4, A = acc[3] / (S * S);
    px[i] = A ? Math.round(acc[0] / acc[3]) : 0; px[i + 1] = A ? Math.round(acc[1] / acc[3]) : 0;
    px[i + 2] = A ? Math.round(acc[2] / acc[3]) : 0; px[i + 3] = Math.round(A * 255);
  }
  return px;
}

const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgba) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; Buffer.from(rgba.buffer, y * size * 4, size * 4).copy(raw, y * (size * 4 + 1) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

mkdirSync(new URL("../public/icons/", import.meta.url), { recursive: true });
const out = (name, size, scale, transparent = false) => {
  writeFileSync(new URL(`../public/icons/${name}`, import.meta.url), png(size, render(size, scale, transparent)));
  console.log(name, size);
};
out("icon-192.png", 192, 0.78);
out("icon-512.png", 512, 0.78);
out("icon-maskable-512.png", 512, 0.6); // lamp stays inside the 80% maskable safe zone
out("apple-touch-icon.png", 180, 0.7);
