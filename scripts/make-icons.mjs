// Generates the app icons (ink square, bone 9:16 frame with packed tiles).
// Pure Node: a tiny PNG encoder, no dependencies. Run: npm run icons
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const INK = [0x11, 0x11, 0x11];
const BONE = [0xec, 0xe7, 0xdd];

// Layout in a 100×100 design space: a 9:16 frame and a few tiles of mixed shape.
const FRAME = { x: 29, y: 10, w: 42, h: 80 };
const TILES = [
  { x: 33, y: 14, w: 16, h: 21 },
  { x: 51, y: 14, w: 16, h: 12 },
  { x: 51, y: 28, w: 16, h: 21 },
  { x: 33, y: 37, w: 16, h: 12 },
  { x: 33, y: 51, w: 34, h: 18 },
  { x: 33, y: 71, w: 16, h: 15 },
  { x: 51, y: 71, w: 16, h: 15 },
];

function render(size) {
  const px = Buffer.alloc(size * size * 3);
  const set = (x, y, c) => {
    const i = (y * size + x) * 3;
    px[i] = c[0];
    px[i + 1] = c[1];
    px[i + 2] = c[2];
  };
  const s = size / 100;
  const line = Math.max(1, Math.round(size / 96));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / s;
      const v = y / s;
      let c = INK;
      const fx0 = FRAME.x * s, fy0 = FRAME.y * s, fx1 = (FRAME.x + FRAME.w) * s, fy1 = (FRAME.y + FRAME.h) * s;
      const inFrame = x >= fx0 && x < fx1 && y >= fy0 && y < fy1;
      const onBorder =
        inFrame && (x < fx0 + line || x >= fx1 - line || y < fy0 + line || y >= fy1 - line);
      if (onBorder) c = BONE;
      for (const t of TILES) {
        if (u >= t.x && u < t.x + t.w && v >= t.y && v < t.y + t.h) c = BONE;
      }
      set(x, y, c);
    }
  }
  return px;
}

function png(size, rgb) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    rgb.copy(raw, y * (size * 3 + 1) + 1, y * size * 3, (y + 1) * size * 3);
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

for (const size of [192, 512]) {
  writeFileSync(new URL(`../public/icon-${size}.png`, import.meta.url), png(size, render(size)));
  console.log(`public/icon-${size}.png`);
}
