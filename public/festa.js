import { label } from './icons.js';
// Extras do bar: teto, placar da noite na parede, sons de aviso e palmas, e o jogo de dardos
import * as THREE from 'three';
import { scene, camera } from './scene.js';
import { audio } from './sound.js';
import * as people from './people.js';

const $ = id => document.getElementById(id);
const add = (geometry, material, x, y, z, parent = scene) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); parent.add(m); return m; };
const basic = color => new THREE.MeshBasicMaterial({ color });
function canvas(w, h) {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return [c.getContext('2d'), t];
}

// ---------- teto (só aparece visto de baixo, então não atrapalha a vista de cima) ----------
const CEIL = 2.2;
const [ceil, ceilMap] = canvas(512, 512);
ceil.fillStyle = '#6b4a2b'; ceil.fillRect(0, 0, 512, 512);
ceil.fillStyle = '#4a311b'; for (let i = 0; i < 8; i++) ceil.fillRect(i * 64, 0, 5, 512); // forro de madeira
ceilMap.wrapS = ceilMap.wrapT = THREE.RepeatWrapping; ceilMap.repeat.set(4, 4);
add(new THREE.PlaneGeometry(9.2, 8).rotateX(Math.PI / 2), basic(0x999999), 0, CEIL, 0).material.map = ceilMap;
for (const x of [-2.7, 2.7]) for (const z of [-2.2, 2.2]) { // luminárias penduradas (sem luz extra, para não pesar)
  add(new THREE.CylinderGeometry(0.006, 0.006, 0.34), basic(0x222222), x, CEIL - 0.17, z);
  add(new THREE.CylinderGeometry(0.05, 0.17, 0.12, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0x8c2f22, side: THREE.DoubleSide }), x, CEIL - 0.38, z);
  add(new THREE.SphereGeometry(0.055, 12, 10), basic(0xffe3a0), x, CEIL - 0.42, z);
}

// ---------- placar da noite, na parede da frente ----------
const [board, boardMap] = canvas(512, 400);
add(new THREE.PlaneGeometry(1.28, 1), new THREE.MeshBasicMaterial({ map: boardMap, color: 0xcccccc }), -0.45, 1.05, 3.97).rotation.y = Math.PI;
let drawn = null;
export function setScore(score = {}) {
  const rows = Object.entries(score).sort((a, b) => b[1] - a[1]).slice(0, 7), key = JSON.stringify(rows);
  if (key === drawn) return;
  drawn = key;
  board.fillStyle = '#1d2a22'; board.fillRect(0, 0, 512, 400);
  board.strokeStyle = '#8a5529'; board.lineWidth = 18; board.strokeRect(9, 9, 494, 382);
  board.fillStyle = '#ffe9b0'; board.textAlign = 'center'; board.font = 'bold 38px Georgia'; board.fillText('PLACAR DA NOITE', 256, 66);
  board.font = '28px Georgia'; board.fillStyle = '#f4efe0';
  if (!rows.length) board.fillText('Ninguém ganhou ainda', 256, 220);
  rows.forEach(([name, wins], i) => {
    board.textAlign = 'left'; board.fillText(name.slice(0, 26), 40, 120 + i * 40);
    board.textAlign = 'right'; board.fillText(String(wins), 472, 120 + i * 40);
  });
  boardMap.needsUpdate = true;
}
setScore();

// ---------- sons sintetizados ----------
function tone(freq, at, length, volume, type = 'sine') {
  const { ctx, bus } = audio();
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(volume, t); g.gain.exponentialRampToValueAtTime(0.001, t + length);
  o.connect(g).connect(bus ?? ctx.destination); o.start(t); o.stop(t + length);
}
export const chime = () => { tone(784, 0, 0.35, 0.25); tone(1175, 0.16, 0.5, 0.22); };
export function claps() {
  const { ctx, bus } = audio();
  if (!ctx) return;
  const noise = ctx.createBuffer(1, ctx.sampleRate * 0.03, ctx.sampleRate), data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
  for (let i = 0; i < 8; i++) {
    const s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = noise; g.gain.value = 0.35 + Math.random() * 0.2; s.connect(g).connect(bus ?? ctx.destination); s.start(ctx.currentTime + i * 0.26 + Math.random() * 0.02);
  }
}

// ---------- dardos, na parede da esquerda ----------
const WALL = -4.58, CENTER = 0.93, SIZE = 1.4, SPOT = { x: -2.4, z: 0 };
const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const [dart, dartMap] = canvas(512, 512);
const R = 256 / 0.225, slice = (from, to, r, color) => { dart.fillStyle = color; dart.beginPath(); dart.moveTo(256, 256); dart.arc(256, 256, r * R, from, to); dart.fill(); };
dart.fillStyle = '#14100c'; dart.beginPath(); dart.arc(256, 256, 256, 0, 7); dart.fill();
ORDER.forEach((n, i) => {
  const a = -Math.PI / 2 + (i - 0.5) * Math.PI / 10, b = a + Math.PI / 10, odd = i % 2;
  slice(a, b, 0.17, odd ? '#1f6f3f' : '#b3261e'); slice(a, b, 0.162, odd ? '#e9dfc4' : '#1b1b1b');
  slice(a, b, 0.107, odd ? '#1f6f3f' : '#b3261e'); slice(a, b, 0.099, odd ? '#e9dfc4' : '#1b1b1b');
  dart.fillStyle = '#fff'; dart.font = 'bold 30px Arial'; dart.textAlign = 'center'; dart.textBaseline = 'middle';
  dart.fillText(n, 256 + Math.sin(i * Math.PI / 10) * 0.196 * R, 256 - Math.cos(i * Math.PI / 10) * 0.196 * R);
});
slice(0, 7, 0.016, '#1f6f3f'); slice(0, 7, 0.0064, '#b3261e');
add(new THREE.CircleGeometry(0.225 * SIZE, 48), new THREE.MeshBasicMaterial({ map: dartMap, color: 0xcccccc }), WALL, CENTER, 0).rotation.y = Math.PI / 2;

// pontos de um dardo: y e z na parede (quem olha de frente tem o -z à direita)
function points(y, z) {
  const right = -z / SIZE, up = (y - CENTER) / SIZE, r = Math.hypot(right, up);
  if (r <= 0.0064) return 50;
  if (r <= 0.016) return 25;
  if (r > 0.17) return 0;
  const n = ORDER[Math.floor(((Math.atan2(right, up) + Math.PI / 20 + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 10))];
  return r >= 0.162 ? n * 2 : r >= 0.099 && r <= 0.107 ? n * 3 : n;
}

const marker = add(new THREE.RingGeometry(0.008, 0.013, 24), new THREE.MeshBasicMaterial({ color: 0x82d8a2, depthTest: false }), WALL + 0.02, CENTER, 0);
marker.rotation.y = Math.PI / 2; marker.visible = false; marker.renderOrder = 9;
const darts = [], ray = new THREE.Raycaster(), mouse = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(1, 0, 0), -WALL), aim = new THREE.Vector3(WALL, CENTER, 0);
let on = false, mine = [], send = () => {}, clock = 0;
addEventListener('pointermove', e => mouse.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2));

function stick(y, z, mineDart) {
  const g = new THREE.Group();
  add(new THREE.CylinderGeometry(0.004, 0.002, 0.11, 8).rotateZ(Math.PI / 2), basic(0xbbbbbb), 0.055, 0, 0, g);
  for (const turn of [0, Math.PI / 2]) add(new THREE.PlaneGeometry(0.04, 0.032).rotateX(turn), new THREE.MeshBasicMaterial({ color: mineDart ? 0xf2c012 : 0xd8261c, side: THREE.DoubleSide }), 0.115, 0, 0, g);
  g.position.set(WALL + 1.6, y + 0.04, z); g.userData = { y, fly: 0 };
  scene.add(g); darts.push(g);
  if (darts.length > 12) scene.remove(darts.shift());
}
// placar dos três dardos; throws = null esconde
const show = throws => {
  const box = $('dartscore');
  box.hidden = !throws;
  if (!throws) return;
  const el = (tag, html, cls = '') => Object.assign(document.createElement(tag), { innerHTML: html, className: cls });
  box.replaceChildren(el('div', `<b>Dardos</b><small>${throws.length === 3 ? 'Clique para jogar de novo' : 'Clique para lançar. E para sair'}</small>`),
    ...[0, 1, 2].map(i => el('div', `<small>${i + 1}º dardo</small><b>${throws[i] ?? '–'}</b>`, 'slot')),
    el('div', `<small>Total</small><b>${throws.reduce((a, b) => a + b, 0)}</b>`, 'total'));
};
export const throwingDarts = () => on;
export const nearDarts = () => Math.hypot(people.me.x - SPOT.x, people.me.z - SPOT.z) < 0.8;
export function initFesta(sender) { send = sender; $('dartbtn').onclick = () => toggleDarts(); }
export function toggleDarts(force = !on) {
  if (force && !nearDarts()) return false;
  if (force === on) return false;
  on = force; marker.visible = on; mine = [];
  if (on) { people.me.x = SPOT.x; people.me.z = SPOT.z; }
  show(on ? mine : null);
  return true;
}
export function throwDart() {
  if (mine.length === 3) mine = [];
  const y = marker.position.y + (Math.random() - 0.5) * 0.02, z = marker.position.z + (Math.random() - 0.5) * 0.02;
  stick(y, z, true); send({ type: 'dart', y, z });
  mine.push(points(y, z));
  show(mine);
}
export function otherDart(m) {
  if (!Number.isFinite(m.y) || !Number.isFinite(m.z)) return;
  stick(m.y, m.z, false);
  $('toast').textContent = `${m.name} fez ${points(m.y, m.z)} nos dardos`;
  setTimeout(() => { $('toast').textContent = ''; }, 3000);
}

export function updateFesta(dt, walking, eye, target) {
  clock += dt;
  for (const d of darts) if (d.userData.fly < 1) { // voo curto até o alvo
    const k = d.userData.fly = Math.min(1, d.userData.fly + dt * 5);
    d.position.x = WALL + 1.6 * (1 - k); d.position.y = d.userData.y + Math.sin(k * Math.PI) * 0.07;
    if (k === 1) tone(140, 0, 0.09, 0.3, 'triangle');
  }
  if (on && !walking) toggleDarts(false);
  $('dartbtn').hidden = !walking || !(on || nearDarts());
  label($('dartbtn'), 'target', on ? 'Sair dos dardos (E)' : 'Jogar dardos (E)');
  if (!on) return false;
  eye.set(SPOT.x - 0.1, CENTER + 0.04, 0); target.set(WALL, CENTER, 0);
  ray.setFromCamera(mouse, camera);
  if (ray.ray.intersectPlane(plane, aim)) { // a mira segue o mouse e a mão balança; bebida aumenta o tremor
    const sway = 0.035 + (people.me.tipsy || 0) * 0.09;
    marker.position.set(WALL + 0.02,
      Math.max(CENTER - 0.4, Math.min(CENTER + 0.4, aim.y + Math.sin(clock * 2.3) * sway)),
      Math.max(-0.4, Math.min(0.4, aim.z + Math.sin(clock * 3.1 + 1) * sway)));
  }
  return true;
}
