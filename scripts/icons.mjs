// Draws the app icon (dark rounded square, two interlaced rings) as PNG and ICO.
// Pure Node: supersampled rasterizer + minimal PNG encoder.
import { deflateSync, crc32 } from 'node:zlib';
import { writeFileSync } from 'node:fs';

function render(size) {
  const ss = 4, N = size * ss;
  const px = new Float32Array(size * size * 4);
  const bg = [0x1d, 0x1d, 0x1b], fg = [0xeb, 0xea, 0xe6];
  const r = N * 0.22, ring = N * 0.055, cy = N / 2, R = N * 0.2, cx1 = N * 0.39, cx2 = N * 0.61;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    // rounded square mask
    const dx = Math.max(0, Math.abs(x + 0.5 - N / 2) - (N / 2 - r)), dy = Math.max(0, Math.abs(y + 0.5 - N / 2) - (N / 2 - r));
    const inside = dx * dx + dy * dy <= r * r;
    if (!inside) continue;
    const d1 = Math.abs(Math.hypot(x + 0.5 - cx1, y + 0.5 - cy) - R), d2 = Math.abs(Math.hypot(x + 0.5 - cx2, y + 0.5 - cy) - R);
    const onRing = d1 <= ring / 2 || d2 <= ring / 2;
    const c = onRing ? fg : bg;
    const i = (Math.floor(y / ss) * size + Math.floor(x / ss)) * 4;
    px[i] += c[0]; px[i + 1] += c[1]; px[i + 2] += c[2]; px[i + 3] += 255;
  }
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4, a = px[i + 3] / (ss * ss), o = y * (size * 4 + 1) + 1 + x * 4;
      const k = px[i + 3] ? 1 / (px[i + 3] / 255) : 0;
      raw[o] = Math.round(px[i] * k); raw[o + 1] = Math.round(px[i + 1] * k); raw[o + 2] = Math.round(px[i + 2] * k); raw[o + 3] = Math.round(a);
    }
  }
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
const p192 = render(192), p512 = render(512), p256 = render(256);
writeFileSync('src/ui/icon-192.png', p192);
writeFileSync('src/ui/icon-512.png', p512);
// ICO with one embedded 256 px PNG (Windows Vista and later).
const head = Buffer.alloc(6); head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4);
const dir = Buffer.alloc(16); dir[0] = 0; dir[1] = 0; dir[2] = 0; dir[3] = 0; dir.writeUInt16LE(1, 4); dir.writeUInt16LE(32, 6); dir.writeUInt32LE(p256.length, 8); dir.writeUInt32LE(22, 12);
writeFileSync('src/ui/icon.ico', Buffer.concat([head, dir, p256]));
console.log('icons written');
