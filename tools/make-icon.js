// Gera public/icon.ico (bola 8), usado no .exe e na janela do jogo: node tools/make-icon.js
import { writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import path from 'node:path';

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
// cor de um ponto do desenho, em coordenadas de -1 a 1 (null = transparente)
function color(x, y) {
  const r = Math.hypot(x, y);
  if (r > 0.97) return null;
  const light = Math.max(0, 1 - Math.hypot(x + 0.38, y + 0.45) / 1.1);
  const fx = x - 0.04, fy = y - 0.02;
  if (Math.hypot(fx, fy) < 0.52) { // círculo branco com o 8
    const ring = (cy, out, inn) => { const d = Math.hypot(fx, fy - cy); return d < out && d > inn; };
    const eight = ring(-0.14, 0.19, 0.07) || ring(0.17, 0.22, 0.085);
    return eight ? [18, 18, 20] : mix([214, 210, 198], [255, 255, 252], light);
  }
  const base = mix([8, 8, 10], [88, 92, 102], light * light);
  return mix(base, [255, 255, 255], Math.max(0, 1 - Math.hypot(x + 0.52, y + 0.58) / 0.22) * 0.85);
}

function png(size) {
  const S = 4, raw = Buffer.alloc(size * (size * 4 + 1));
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    let n = 0, r = 0, g = 0, b = 0;
    for (let i = 0; i < S * S; i++) {
      const c = color((px + (i % S + 0.5) / S) / size * 2 - 1, (py + (Math.floor(i / S) + 0.5) / S) / size * 2 - 1);
      if (c) { n++; r += c[0]; g += c[1]; b += c[2]; }
    }
    if (n) raw.set([r / n, g / n, b / n, n / (S * S) * 255].map(Math.round), py * (size * 4 + 1) + 1 + px * 4);
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13); head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const sizes = [16, 24, 32, 48, 64, 128, 256], images = sizes.map(png);
const dir = Buffer.alloc(6 + 16 * sizes.length);
dir.writeUInt16LE(1, 2); dir.writeUInt16LE(sizes.length, 4);
let offset = dir.length;
sizes.forEach((s, i) => {
  const e = 6 + 16 * i;
  dir.set([s % 256, s % 256], e); dir.writeUInt16LE(1, e + 4); dir.writeUInt16LE(32, e + 6);
  dir.writeUInt32LE(images[i].length, e + 8); dir.writeUInt32LE(offset, e + 12);
  offset += images[i].length;
});
const pub = path.join(import.meta.dirname, '..', 'public');
writeFileSync(path.join(pub, 'icon.ico'), Buffer.concat([dir, ...images]));
writeFileSync(path.join(process.argv[2] ?? pub, 'icon-preview.png'), images.at(-1));
