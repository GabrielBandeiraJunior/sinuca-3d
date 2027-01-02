// Cena 3D: mesa, bolas, taco e luzes
import * as THREE from 'three';
import { R, TABLE, NOSE, CUSHIONS, POCKETS } from './shared/physics.js';

const HL = TABLE.L / 2, HW = TABLE.W / 2;
const chosen = JSON.parse(localStorage.graphics || '{}'); // antialias e placa só mudam ao recarregar
export const renderer = new THREE.WebGLRenderer({ antialias: chosen.antialias !== 0 && chosen.effects === 0 /* com efeitos, a suavização é feita neles */, powerPreference: chosen.power || 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.prepend(renderer.domElement);

export const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0d10);
export const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 50);

// ambiente simples para os reflexos nas bolas
const env = new THREE.Scene();
env.background = new THREE.Color(0x202226);
for (const [x, y, z, w, h] of [[0, 3, 0, 2.5, 1], [3, 1, 1, 1, 1.5], [-3, 1, -2, 1, 1]]) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: 0xfff2dd, side: THREE.DoubleSide }));
  m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m);
}
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(env).texture;
scene.environmentIntensity = 0.7;

scene.add(new THREE.HemisphereLight(0xffffff, 0x222018, 0.5));
for (const x of [-0.6, 0.6]) {
  const l = new THREE.SpotLight(0xfff1d6, 6, 0, 0.95, 0.6, 1.6);
  l.position.set(x, 1.5, 0); l.target.position.set(x, 0, 0);
  l.castShadow = true; l.shadow.mapSize.set(2048, 2048); l.shadow.bias = -0.0002; l.shadow.normalBias = 0.015; // sem o normalBias o piso e o balcão podem sombrear a si mesmos, em listras
  scene.add(l, l.target);
}

const mat = (color, roughness = 0.8, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
function mesh(geo, material, x = 0, y = 0, z = 0, cast = false) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z); m.receiveShadow = true; m.castShadow = cast; scene.add(m);
  return m;
}

function noise(base, amp, size = 256, stripes = false) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), img = g.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const n = (Math.random() - 0.5) * amp + (stripes ? Math.sin((i / size | 0) * 0.35 + Math.sin(i % size * 0.03) * 3) * amp * 0.5 : 0);
    img.data.set([base[0] + n, base[1] + n, base[2] + n, 255], i * 4);
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const cloth = noise([22, 112, 72], 22); cloth.repeat.set(8, 4);
const wood = noise([92, 48, 24], 26, 256, true);

const clothMat = mat(0xffffff, 0.95, { map: cloth });
const woodMat = mat(0xffffff, 0.35, { map: wood });
const dark = mat(0x050505, 0.9);

// pano, caçapas e linha de saída
const slab = new THREE.Shape([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => new THREE.Vector2(x * (HL + 0.1), z * (HW + 0.12))));
for (const p of POCKETS) slab.holes.push(new THREE.Path().absarc(p.x, p.z, p.r, 0, Math.PI * 2, true));
const clothMap = cloth.clone(); clothMap.repeat.set(3.5, 3.5);
mesh(new THREE.ExtrudeGeometry(slab, { depth: 0.03, bevelEnabled: false, curveSegments: 32 }).rotateX(Math.PI / 2), mat(0xffffff, 0.95, { map: clothMap }));
for (const p of POCKETS) {
  // bolsa: fundo escuro e rede
  mesh(new THREE.CylinderGeometry(p.r, p.r * 0.7, 0.1, 24, 1, true), mat(0x0a0705, 1, { side: THREE.BackSide }), p.x, -0.05, p.z);
  mesh(new THREE.CylinderGeometry(p.r * 0.98, p.r * 0.68, 0.098, 16, 5, true), new THREE.MeshBasicMaterial({ color: 0x8a7a5c, wireframe: true }), p.x, -0.05, p.z);
  mesh(new THREE.CircleGeometry(p.r * 0.7, 24).rotateX(-Math.PI / 2), dark, p.x, -0.099, p.z);
  // aro só do lado de fora, para não invadir o caminho das bolas
  const out = Math.atan2(Math.sign(p.z), Math.sign(p.x));
  mesh(new THREE.TorusGeometry(p.r, 0.007, 10, 32, Math.PI).rotateZ(out - Math.PI / 2).rotateX(Math.PI / 2), mat(0x1a1a1a, 0.4), p.x, 0.043, p.z, true);
}
export const headLine = mesh(new THREE.PlaneGeometry(0.004, TABLE.W).rotateX(-Math.PI / 2), mat(0xbfd8cc, 0.9, { transparent: true, opacity: 0.5 }), -TABLE.L / 4, 0.0004, 0);

// tabelas de borracha forradas: cada trecho reto vira um prisma entre o bico e a madeira
function cushionShape(a, b, c, d) {
  const y = NOSE, top = 0.04;
  const v = [a, b, c, d].map(([x, z], i) => [x, i < 2 ? y : top, z]);
  const low = [a, b, c, d].map(([x, z], i) => [x, i < 2 ? y * 0.45 : 0, z]);
  const tris = [];
  const quad = (p, q, r, s) => tris.push(p, q, r, p, r, s);
  quad(v[0], v[1], v[2], v[3]); quad(low[0], low[1], v[1], v[0]); quad(low[3], low[2], low[1], low[0]);
  quad(low[1], low[2], v[2], v[1]); quad(low[3], low[0], v[0], v[3]);
  const g = new THREE.BufferGeometry().setFromPoints(tris.map(p => new THREE.Vector3(...p)));
  g.computeVertexNormals();
  mesh(g, mat(0x125c3d, 0.95, { side: THREE.DoubleSide }), 0, 0, 0, true);
}
const W = 0.055;
for (const [x1, z1, x2, z2] of CUSHIONS.filter(s => Math.abs(s[0] - s[2]) < 1e-9 || Math.abs(s[1] - s[3]) < 1e-9)) {
  if (Math.abs(z1 - z2) < 1e-9) { // trecho comprido
    const o = Math.sign(z1) * W, mid = Math.abs(x1) < Math.abs(x2) ? [x1, x2] : [x2, x1];
    const inner = Math.sign(mid[0]) * 0.0612, outer = Math.sign(mid[1]) * (HL - 0.036);
    cushionShape([mid[0], z1], [mid[1], z1], [outer, z1 + o], [inner, z1 + o]);
  } else {
    const o = Math.sign(x1) * W;
    cushionShape([x1, z1], [x1, z2], [x1 + o, Math.sign(z2) * (HW - 0.036)], [x1 + o, Math.sign(z1) * (HW - 0.036)]);
  }
}

// madeira em volta, recortada em cada caçapa
function woodFrame() {
  const a = HL + W, b = HW + W; // borda interna, encostada na borracha
  const mid = POCKETS.find(p => p.x === 0 && p.z > 0), cor = POCKETS.find(p => p.x > 0 && p.z > 0);
  const arc = (p, from, to) => Array.from({ length: 17 }, (_, i) => {
    const t = from + (to - from) * i / 16;
    return [p.x + p.r * Math.cos(t), p.z + p.r * Math.sin(t)];
  });
  const th = Math.asin((b - mid.z) / mid.r);
  const x1 = cor.x - Math.sqrt(cor.r ** 2 - (b - cor.z) ** 2), z2 = cor.z - Math.sqrt(cor.r ** 2 - (a - cor.x) ** 2);
  // quatro peças iguais em largura, emendadas em 45° no meio das caçapas de canto
  const a1 = Math.atan2(b - cor.z, x1 - cor.x), a2 = Math.atan2(z2 - cor.z, a - cor.x);
  const ex = a + 0.11, ez = b + 0.11;
  const half = [...arc(mid, Math.PI / 2, th), ...arc(cor, a1, Math.PI / 4)]; // meio lado comprido
  const end = [...arc(cor, Math.PI / 4, a2), [a, 0]]; // meio lado curto
  const long = [[ex, ez], ...half.slice().reverse(), ...half.slice(1).map(([x, z]) => [-x, z]), [-ex, ez]];
  const short = [[ex, ez], ...end, ...end.slice(0, -1).reverse().map(([x, z]) => [x, -z]), [ex, -ez]];
  const grain = turn => { const map = wood.clone(); map.repeat.set(2, 8); map.rotation = turn; return mat(0xffffff, 0.35, { map }); };
  for (const [pts, material, mirror] of [[long, grain(0), ([x, z]) => [x, -z]], [short, grain(Math.PI / 2), ([x, z]) => [-x, z]]]) {
    for (const list of [pts, pts.map(mirror)]) {
      const shape = new THREE.Shape(list.map(([x, z]) => new THREE.Vector2(x, z)));
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.085, bevelEnabled: false }).rotateX(Math.PI / 2);
      mesh(geo, material, 0, 0.0425, 0, true);
    }
  }
}
woodFrame();

// saia e pés
const RW = 0.11, ox = HL + W + RW / 2, oz = HW + W + RW / 2;
export const RAIL_Z = oz;
for (const s of [-1, 1]) {
  for (const x of [-0.4, 0.4, -0.8, 0.8]) mesh(new THREE.CircleGeometry(0.008, 4).rotateX(-Math.PI / 2), mat(0xf3ead2, 0.3), x * HL, 0.0432, s * oz);
  for (const t of [-1, 1]) mesh(new THREE.CylinderGeometry(0.075, 0.05, 0.7, 20), woodMat, s * (HL), -0.45, t * (HW - 0.02), true);
}
// saia oca, para sobrar espaço para as bolsas
for (const s of [-1, 1]) {
  mesh(new THREE.BoxGeometry(2 * ox, 0.12, 0.025), mat(0x3a1d0e, 0.5), 0, -0.09, s * (oz - 0.02), true);
  mesh(new THREE.BoxGeometry(0.025, 0.12, 2 * oz - 0.06), mat(0x3a1d0e, 0.5), s * (ox - 0.02), -0.09, 0, true);
}
export const lamp = mesh(new THREE.BoxGeometry(1.7, 0.06, 0.34), mat(0x14281d, 0.6, { emissive: 0x050805 }), 0, 1.62, 0);

// bolas
const COLORS = ['#f6f1e4', '#f2b807', '#1456c4', '#d62828', '#5a2a8c', '#f26a1b', '#117a3d', '#7a1420', '#111111'];
// snooker: bolas lisas e sem número (1-15 vermelhas, 16 a 21 as coloridas)
const SNOOKER = ['#f6f1e4', ...Array(15).fill('#b3121b'), '#f2c200', '#117a3d', '#6b3a14', '#1456c4', '#ef7fa0', '#111111'];
function ballTexture(n, snooker = false) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const g = c.getContext('2d'), color = snooker ? SNOOKER[n] : COLORS[n > 8 ? n - 8 : n];
  g.fillStyle = n > 8 && !snooker ? '#f6f1e4' : color; g.fillRect(0, 0, 512, 256);
  if (n > 8 && !snooker) { g.fillStyle = color; g.fillRect(0, 62, 512, 132); }
  if (n && snooker) {} else if (n) for (const x of [128, 384]) {
    g.fillStyle = '#f6f1e4'; g.beginPath(); g.arc(x, 128, 38, 0, 7); g.fill();
    g.fillStyle = '#111'; g.font = 'bold 44px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, x, 131);
  } else for (const [x, y] of [[0, 128], [128, 128], [256, 128], [384, 128], [64, 10], [64, 246]]) {
    g.fillStyle = '#c1121f'; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); // marcas para ver o efeito
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const sphere = new THREE.SphereGeometry(R, 40, 28);
export const ballMeshes = Array.from({ length: 22 }, (_, n) => {
  const m = mesh(sphere, mat(0xffffff, 0.12, { map: ballTexture(n) }), 0, R, 0, true);
  m.quaternion.setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, 0));
  m.visible = n < 16;
  return m;
});
// troca o jogo de bolas (sinuca ou snooker) conforme a quantidade na mesa
const textures = { false: ballMeshes.slice(0, 16).map(m => m.material.map), true: null };
let set = false;
function ballSet(snooker) {
  if (snooker === set) return;
  set = snooker;
  textures.true ??= ballMeshes.map((_, n) => ballTexture(n, true));
  ballMeshes.forEach((m, n) => {
    const map = textures[snooker][n];
    if (map) m.material.map = map;
    m.visible = !!map; m.userData.fall = null;
  });
}

// sincroniza as malhas com a física; dt > 0 também gira as bolas
const axis = new THREE.Vector3(), dq = new THREE.Quaternion();
export function syncBalls(balls, dt = 0) {
  ballSet(balls.length > 16);
  for (const b of balls) {
    const m = ballMeshes[b.n];
    if (b.in) {
      m.userData.fall = null; m.visible = true; m.position.set(b.x, b.y, b.z);
    } else if (m.visible && !m.userData.fall) {
      // saiu junto a uma caçapa: cai na bolsa; senão (castigo, fora da mesa) só some
      const p = POCKETS.find(p => Math.hypot(m.position.x - p.x, m.position.z - p.z) < p.r + 0.03);
      if (p) m.userData.fall = { p, t: 0, v: 0 }; else m.visible = false;
    }
    const w = Math.hypot(b.wx, b.wy, b.wz);
    if (dt && w > 1e-4) m.quaternion.premultiply(dq.setFromAxisAngle(axis.set(b.wx / w, b.wy / w, b.wz / w), w * dt));
  }
}

export function updateFalls(dt) {
  for (const m of ballMeshes) {
    const f = m.userData.fall;
    if (!f || !m.visible) continue;
    f.t += dt; f.v += 9.8 * dt * 0.5;
    const k = Math.min(1, dt * 14);
    m.position.x += (f.p.x - m.position.x) * k; m.position.z += (f.p.z - m.position.z) * k;
    m.position.y = Math.max(-0.099 + R, m.position.y - f.v * dt);
    if (f.t > 1.6) { m.visible = false; m.userData.fall = null; }
  }
}

// taco: a ponta fica na origem do grupo e o corpo segue em -X
export const cueStick = new THREE.Group();
const part = (r1, r2, len, x, material) => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, len, 16).rotateZ(-Math.PI / 2), material);
  m.position.x = x - len / 2; m.castShadow = true; cueStick.add(m);
};
export const tipMat = mat(0x8a6440, 0.9);
part(0.0062, 0.0062, 0.012, 0, tipMat);
part(0.0064, 0.0064, 0.025, -0.012, mat(0xf3ead2, 0.3));
part(0.0064, 0.011, 0.9, -0.037, mat(0xd9b27c, 0.3));
part(0.011, 0.0145, 0.52, -0.937, woodMat);
cueStick.rotation.order = 'YZX';
scene.add(cueStick);

// posiciona o taco; pull = recuo em metros
export function setCue(cue, angle, elev, side, top, pull) {
  const phi = elev * Math.PI / 180;
  const dir = new THREE.Vector3(Math.cos(angle) * Math.cos(phi), -Math.sin(phi), Math.sin(angle) * Math.cos(phi));
  const right = new THREE.Vector3(-Math.sin(angle), 0, Math.cos(angle));
  const up = new THREE.Vector3().crossVectors(right, dir);
  cueStick.position.set(cue.x, cue.y, cue.z)
    .addScaledVector(right, side * R).addScaledVector(up, top * R)
    .addScaledVector(dir, -(R + 0.006 + pull));
  cueStick.rotation.set(0, -angle, -phi);
}

export function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();
