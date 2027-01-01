// Cenário: um boteco brasileiro em volta da mesa, e a mesinha com o rádio
import * as THREE from 'three';
import { scene } from './scene.js';

const FLOOR = -0.8, X = 4.6, Z = 4;
const before = new Set(scene.children);
export const chairs = [];
// onde não dá para passar (mesa, balcão, freezer, mesinhas, engradados)
export const obstacles = [
  { x0: -1.35, x1: 1.35, z0: -0.8, z1: 0.8 }, { x0: 3.28, x1: 4.6, z0: -2, z1: 1.2 }, { x0: 3.7, x1: 4.5, z0: 1.85, z1: 3.15 },
  { x0: 0.22, x1: 0.88, z0: -1.78, z1: -1.32 }, { x: -3.2, z: -2.4, r: 0.38 }, { x: -3.1, z: 2.3, r: 0.38 }, { x0: -4.5, x1: -3.45, z0: -3.8, z1: -3.3 },
];

function texture(w, h, draw, rx = 1, ry = 1) {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
  return t;
}
const flat = (color, rough = 0.7, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, emissive: color, emissiveIntensity: 0.12, ...extra });
const painted = map => new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.28, roughness: 0.85 });

function add(geometry, material, x, y, z, parent = scene) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z); parent.add(m); return m;
}
const box = (w, h, d, material, x, y, z, parent) => add(new THREE.BoxGeometry(w, h, d), material, x, y, z, parent);
const cyl = (r1, r2, h, material, x, y, z, parent, seg = 20) => add(new THREE.CylinderGeometry(r1, r2, h, seg), material, x, y, z, parent);
function group(x, z, ry = 0) {
  const g = new THREE.Group(); g.position.set(x, FLOOR, z); g.rotation.y = ry; scene.add(g); return g;
}

// ---------- piso de cerâmica e paredes com meia parede de azulejo ----------
const tiles = texture(256, 256, c => {
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    c.fillStyle = (i + j) % 2 ? '#7d3f2c' : '#b98f68'; c.fillRect(i * 128, j * 128, 128, 128);
    for (let k = 0; k < 120; k++) { c.fillStyle = `rgba(${k % 2 ? '255,230,200' : '40,15,5'},.08)`; c.fillRect(i * 128 + Math.random() * 125, j * 128 + Math.random() * 125, 3, 3); }
  }
  c.strokeStyle = '#4a3328'; c.lineWidth = 3;
  for (let i = 0; i <= 2; i++) { c.strokeRect(i * 128, 0, 0, 256); c.strokeRect(0, i * 128, 256, 0); }
}, 14, 14);
add(new THREE.PlaneGeometry(14, 14).rotateX(-Math.PI / 2), painted(tiles), 0, FLOOR, 0);

const wall = width => texture(256, 768, c => {
  c.fillStyle = '#d9a441'; c.fillRect(0, 0, 256, 768);
  c.fillStyle = '#e8ecdf'; c.fillRect(0, 448, 256, 320);
  c.fillStyle = '#1f6f5c';
  for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) {
    const x = i * 64, y = 448 + j * 64;
    c.fillRect(x + 3, y + 3, 58, 58);
    c.fillStyle = '#e8ecdf'; c.beginPath(); c.moveTo(x + 32, y + 14); c.lineTo(x + 50, y + 32); c.lineTo(x + 32, y + 50); c.lineTo(x + 14, y + 32); c.fill(); c.fillStyle = '#1f6f5c';
  }
  c.fillStyle = '#8c2f22'; c.fillRect(0, 430, 256, 20);
}, width / 1, 1);
// cada parede só aparece vista de dentro
for (const [w, x, z, ry] of [[2 * X, 0, -Z, 0], [2 * X, 0, Z, Math.PI], [2 * Z, -X, 0, Math.PI / 2], [2 * Z, X, 0, -Math.PI / 2]]) {
  add(new THREE.PlaneGeometry(w, 3), painted(wall(w)), x, FLOOR + 1.5, z).rotation.y = ry;
}

// ---------- placas, cardápio, televisão e porta ----------
function sign(lines, w, h, bg, fg, x, y, z, ry) {
  const map = texture(512, Math.round(512 * h / w), (c, W, H) => {
    c.fillStyle = bg; c.fillRect(0, 0, W, H);
    c.strokeStyle = fg; c.lineWidth = 8; c.strokeRect(12, 12, W - 24, H - 24);
    c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle';
    lines.forEach((text, i) => {
      let size = Math.min(72, H / (lines.length + 0.8));
      do { c.font = `bold ${size}px Georgia`; size -= 2; } while (c.measureText(text).width > W - 56);
      c.fillText(text, W / 2, H / 2 + (i - (lines.length - 1) / 2) * H / (lines.length + 0.6));
    });
  });
  add(new THREE.PlaneGeometry(w, h), painted(map), x, y, z).rotation.y = ry;
}
sign(['BAR DA ESQUINA', 'desde 1978'], 2.2, 0.55, '#8c2f22', '#ffe9b0', 0, 1.6, -Z + 0.02, 0);
sign(['FIADO SÓ', 'AMANHÃ'], 0.8, 0.5, '#f4efe0', '#8c2f22', -2.2, 1.05, -Z + 0.02, 0);
sign(['TIRA-GOSTO', 'Torresmo ..... 18', 'Coxinha ......... 7', 'Caldinho ....... 9', 'Frango a passarinho 32'], 1.1, 1.0, '#1d2a22', '#f4efe0', 2.3, 0.95, -Z + 0.02, 0);
sign(['PROIBIDO SENTAR', 'NA MESA DE SINUCA'], 1.2, 0.5, '#f2c230', '#1b1b1b', -X + 0.02, 1.1, 1.4, Math.PI / 2);
sign(['CERVEJA', 'ESTUPIDAMENTE', 'GELADA'], 1.1, 0.9, '#14508c', '#ffffff', -X + 0.02, 1.1, -1.5, Math.PI / 2);

const match = texture(320, 180, c => {
  c.fillStyle = '#2f8f3f'; c.fillRect(0, 0, 320, 180);
  c.strokeStyle = '#dff5df'; c.lineWidth = 3; c.strokeRect(10, 10, 300, 160);
  c.beginPath(); c.moveTo(160, 10); c.lineTo(160, 170); c.stroke(); c.beginPath(); c.arc(160, 90, 32, 0, 7); c.stroke();
  for (let i = 0; i < 16; i++) { c.fillStyle = i % 2 ? '#f2d21b' : '#1b4fd1'; c.beginPath(); c.arc(30 + Math.random() * 260, 25 + Math.random() * 130, 5, 0, 7); c.fill(); }
  c.fillStyle = '#000a'; c.fillRect(14, 14, 96, 20); c.fillStyle = '#fff'; c.font = 'bold 15px Arial'; c.fillText('BRA 2 x 1 ARG', 18, 29);
});
box(1.15, 0.68, 0.08, flat(0x111111, 0.4), -2.6, 1.55, Z - 0.06);
add(new THREE.PlaneGeometry(1.07, 0.6), new THREE.MeshBasicMaterial({ map: match, color: 0xbbbbbb }), -2.6, 1.55, Z - 0.11).rotation.y = Math.PI;

// porta aberta para a rua, à noite
box(1.3, 2.25, 0.04, flat(0x5a3a22), 1.8, FLOOR + 1.125, Z - 0.02);
add(new THREE.PlaneGeometry(1.14, 2.14), new THREE.MeshBasicMaterial({ color: 0x0c1430 }), 1.8, FLOOR + 1.08, Z - 0.05).rotation.y = Math.PI;
add(new THREE.CircleGeometry(0.09, 20), new THREE.MeshBasicMaterial({ color: 0xffd98a }), 2.05, 0.95, Z - 0.06).rotation.y = Math.PI;

// ---------- balcão, prateleiras de garrafas, estufa e freezer ----------
const wood = flat(0x6b3f1f, 0.6), stone = flat(0xbdb6a8, 0.3), steel = flat(0xcfd3d6, 0.35, { metalness: 0.3 });
function bottle(color, x, y, z, parent) {
  const glass = flat(color, 0.2);
  cyl(0.036, 0.036, 0.2, glass, x, y + 0.1, z, parent, 12);
  cyl(0.013, 0.03, 0.07, glass, x, y + 0.235, z, parent, 10);
  cyl(0.015, 0.015, 0.012, flat(0xd8b23a, 0.3), x, y + 0.275, z, parent, 10);
  cyl(0.037, 0.037, 0.06, flat(0xf0e6cc), x, y + 0.09, z, parent, 12);
}
const colors = [0x3a1f0c, 0x14502a, 0x7a4a12, 0xb9d8d0, 0x5c0f14];

const bar = group(X - 0.95, -0.4);
box(0.55, 1.0, 3.0, wood, 0, 0.5, 0, bar);
box(0.68, 0.05, 3.12, stone, -0.03, 1.025, 0, bar);
for (let i = -7; i <= 7; i++) box(0.012, 0.9, 0.05, flat(0x4d2c15), -0.282, 0.5, i * 0.2, bar);
// estufa de salgados
box(0.34, 0.03, 0.6, steel, -0.05, 1.065, 0.85, bar);
box(0.34, 0.26, 0.6, new THREE.MeshStandardMaterial({ color: 0xcfe8ff, transparent: true, opacity: 0.22, roughness: 0.05 }), -0.05, 1.21, 0.85, bar);
for (let i = 0; i < 12; i++) add(new THREE.SphereGeometry(0.045, 10, 8), flat(0xc8791f), -0.14 + (i % 3) * 0.09, 1.12, 0.63 + Math.floor(i / 3) * 0.14, bar).scale.y = 1.2;
for (let i = 0; i < 4; i++) bottle(colors[0], -0.08, 1.05, -0.5 - i * 0.16, bar);
for (let i = 0; i < 5; i++) cyl(0.032, 0.024, 0.09, new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, roughness: 0.05 }), -0.22, 1.095, -0.3 - i * 0.09, bar, 10);
for (const h of [1.15, 1.55, 1.95]) {
  box(0.22, 0.03, 2.8, wood, 0.82, h, 0, bar);
  for (let i = 0; i < 20; i++) bottle(colors[(i + Math.round(h * 5)) % colors.length], 0.82, h + 0.015, -1.3 + i * 0.137, bar);
}

const freezer = group(X - 0.5, 2.5);
box(0.7, 0.85, 1.2, flat(0xf2f2ee, 0.3), 0, 0.425, 0, freezer);
box(0.72, 0.16, 1.22, flat(0xb51d1d, 0.4), 0, 0.55, 0, freezer);
box(0.66, 0.03, 1.16, steel, 0, 0.865, 0, freezer);

// ---------- mesas e cadeiras de plástico, engradados ----------
function chair(color, x, z, ry) {
  chairs.push({ x, z, ry });
  const g = group(x, z, ry), m = flat(color, 0.45);
  box(0.42, 0.035, 0.42, m, 0, 0.44, 0, g);
  for (const sx of [-0.18, 0.18]) for (const sz of [-0.18, 0.18]) cyl(0.022, 0.018, 0.44, m, sx, 0.22, sz, g, 8);
  for (const sx of [-0.18, 0.18]) box(0.04, 0.42, 0.035, m, sx, 0.66, -0.2, g);
  box(0.42, 0.14, 0.035, m, 0, 0.82, -0.2, g);
}
function barTable(color, x, z) {
  const g = group(x, z), m = flat(color, 0.45);
  cyl(0.36, 0.36, 0.035, m, 0, 0.71, 0, g, 28);
  for (const sx of [-0.22, 0.22]) for (const sz of [-0.22, 0.22]) cyl(0.022, 0.022, 0.71, m, sx, 0.355, sz, g, 8);
  bottle(colors[0], 0.06, 0.728, -0.02, g);
  for (const [dx, dz] of [[-0.14, 0.08], [0.02, 0.17]]) cyl(0.033, 0.025, 0.09, new THREE.MeshStandardMaterial({ color: 0xf2b63a, transparent: true, opacity: 0.75, roughness: 0.1 }), dx, 0.773, dz, g, 10);
  chair(color, x - 0.6, z, Math.PI / 2); chair(color, x, z + 0.6, Math.PI);
}
barTable(0xd8261c, -3.2, -2.4);
barTable(0xf2c012, -3.1, 2.3);
// cadeiras encostadas na parede, para assistir
for (const x of [-1.5, -0.8, 1.6, 2.3]) chair(x < 0 ? 0xd8261c : 0xf2c012, x, -3.6, 0);
function crate(x, y, z) {
  const g = group(x, z); g.position.y += y;
  const m = flat(0xe5a910, 0.5);
  box(0.44, 0.06, 0.32, m, 0, 0.03, 0, g);
  for (const sz of [-0.155, 0.155]) box(0.44, 0.09, 0.012, m, 0, 0.23, sz, g);
  for (const sx of [-0.214, 0.214]) box(0.012, 0.09, 0.32, m, sx, 0.23, 0, g);
  for (const sx of [-0.214, 0.214]) for (const sz of [-0.155, 0.155]) box(0.02, 0.3, 0.02, m, sx, 0.15, sz, g);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) bottle(colors[0], -0.15 + i * 0.1, 0.06, -0.09 + j * 0.09, g);
}
for (const [x, y, z] of [[-4.2, 0, -3.5], [-4.2, 0.3, -3.5], [-3.7, 0, -3.6], [-4.2, 0.6, -3.5]]) crate(x, y, z);

// ---------- mesinha com o rádio, ao lado da mesa de sinuca ----------
const table = group(0.55, -1.55);
box(0.62, 0.035, 0.42, wood, 0, 0.6, 0, table);
for (const sx of [-0.27, 0.27]) for (const sz of [-0.17, 0.17]) box(0.035, 0.59, 0.035, wood, sx, 0.295, sz, table);

export const radio = new THREE.Group();
radio.position.set(0, 0.62, 0); table.add(radio);
const shell = flat(0x8c2f22, 0.35), cream = flat(0xe9dfc4, 0.5);
box(0.42, 0.22, 0.13, shell, 0, 0.11, 0, radio);
// a frente fica virada para a mesa de sinuca (+z)
for (const x of [-0.11, 0.11]) {
  add(new THREE.CircleGeometry(0.068, 24), flat(0x1c1c1c), x, 0.1, 0.067, radio);
  for (const r of [0.022, 0.042, 0.062]) add(new THREE.TorusGeometry(r, 0.0035, 6, 28), steel, x, 0.1, 0.068, radio);
}
box(0.2, 0.035, 0.008, cream, 0, 0.19, 0.066, radio);
box(0.004, 0.028, 0.004, flat(0xd8261c), 0.03, 0.19, 0.071, radio);
box(0.3, 0.02, 0.03, steel, 0, 0.245, 0, radio);
cyl(0.003, 0.003, 0.3, steel, 0.19, 0.34, -0.04, radio, 6).rotation.z = -0.5;
const light = add(new THREE.SphereGeometry(0.009, 8, 6), new THREE.MeshBasicMaterial({ color: 0x441111 }), 0, 0.045, 0.068, radio);
export const radioLight = on => light.material.color.set(on ? 0x55ff66 : 0x441111);

// ---------- desempenho: junta as peças paradas de mesmo material, com o mesmo desenho ----------
// (centenas de garrafas e pernas viram poucas malhas; o rádio fica de fora porque é clicável)
function mergeStatic(roots) {
  const groups = new Map();
  const visit = o => {
    if (o === radio) return;
    const m = o.material;
    if (o.isMesh && m.isMeshStandardMaterial && !m.transparent && o.visible && o.geometry.index) {
      const key = [m.color.getHex(), m.roughness, m.metalness, m.emissive.getHex(), m.emissiveIntensity, m.map?.uuid, m.emissiveMap?.uuid, m.side, o.castShadow, o.receiveShadow].join();
      groups.has(key) ? groups.get(key).push(o) : groups.set(key, [o]);
    }
    o.children.forEach(visit);
  };
  roots.forEach(visit);
  scene.updateMatrixWorld(true);
  for (const meshes of groups.values()) {
    if (meshes.length < 2) continue;
    const parts = meshes.map(o => o.geometry.clone().applyMatrix4(o.matrixWorld));
    const merged = new THREE.BufferGeometry(), index = [];
    for (const name of ['position', 'normal', 'uv']) {
      const data = new Float32Array(parts.reduce((n, g) => n + g.attributes[name].array.length, 0));
      parts.reduce((offset, g) => { data.set(g.attributes[name].array, offset); return offset + g.attributes[name].array.length; }, 0);
      merged.setAttribute(name, new THREE.BufferAttribute(data, parts[0].attributes[name].itemSize));
    }
    parts.reduce((base, g) => { for (const i of g.index.array) index.push(base + i); return base + g.attributes.position.count; }, 0);
    merged.setIndex(index);
    const one = new THREE.Mesh(merged, meshes[0].material);
    one.castShadow = meshes[0].castShadow; one.receiveShadow = meshes[0].receiveShadow;
    scene.add(one);
    meshes.forEach(o => o.removeFromParent());
    parts.forEach(g => g.dispose());
  }
}
mergeStatic(scene.children.filter(o => !before.has(o)));

// ---------- nível mínimo: todo o cenário de cor lisa vira um desenho só, com a cor gravada em cada ponto ----------
const scenery = scene.children.filter(o => !before.has(o));
let flatParts = null, single = null;
function compact(low) {
  if (low && !single) {
    flatParts = [];
    const visit = o => {
      if (o === radio) return;
      const m = o.userData.full || o.material;
      if (o.isMesh && m.isMeshStandardMaterial && !m.map && !m.transparent && o.visible && o.geometry.index) flatParts.push(o);
      o.children.forEach(visit);
    };
    scenery.forEach(visit);
    scene.updateMatrixWorld(true);
    const position = [], color = [], index = [];
    for (const o of flatParts) {
      const g = o.geometry.clone().applyMatrix4(o.matrixWorld), c = (o.userData.full || o.material).color, base = position.length / 3;
      for (const v of g.attributes.position.array) position.push(v);
      for (let i = 0; i < g.attributes.position.count; i++) color.push(c.r * 0.85, c.g * 0.85, c.b * 0.85);
      for (const i of g.index.array) index.push(base + i);
      g.dispose();
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    geometry.setIndex(index);
    single = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true }));
    single.userData.asis = true; scene.add(single);
  }
  if (!single) return;
  single.visible = low;
  for (const o of flatParts) o.visible = !low;
}
(scene.userData.onGraphics ??= []).push(compact);
