// As pessoas no bar: andar, sentar, fumar e beber
import * as THREE from 'three';
import { scene, camera } from './scene.js';
import { chairs, obstacles } from './bar.js';

const FLOOR = -0.8, SHIRTS = [0x1d6fd1, 0xc8322b, 0x2f9e56, 0xe0a712, 0x7b3fb5, 0x1b8f94, 0xd96a1e, 0x3c3c44];
const flat = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, emissive: color, emissiveIntensity: 0.1, ...extra });

function part(parent, geometry, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z); parent.add(m); return m;
}
const joint = (parent, x, y, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
const limb = (parent, radius, length, material) => part(parent, new THREE.CapsuleGeometry(radius, length - radius, 4, 10), material, 0, -length / 2);

function nameTag(name) {
  const c = Object.assign(document.createElement('canvas'), { width: 256, height: 56 }), g = c.getContext('2d');
  g.fillStyle = '#000a'; g.roundRect(0, 0, 256, 56, 14); g.fill();
  g.fillStyle = '#fff'; g.font = 'bold 28px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, 128, 30, 240);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map }));
  sprite.scale.set(0.46, 0.1, 1); sprite.position.y = 1.86;
  return sprite;
}

function drinkProp(kind) {
  const g = new THREE.Group(), glass = color => flat(color, { transparent: true, opacity: 0.75, roughness: 0.1 });
  if (kind === 1) { // cerveja
    part(g, new THREE.CylinderGeometry(0.032, 0.032, 0.17, 12), flat(0x4a260c, { roughness: 0.2 }), 0, 0.02);
    part(g, new THREE.CylinderGeometry(0.012, 0.028, 0.08, 10), flat(0x4a260c, { roughness: 0.2 }), 0, 0.14);
    part(g, new THREE.CylinderGeometry(0.033, 0.033, 0.05, 12), flat(0xf0e6cc), 0, 0.01);
  } else if (kind === 2) { // dose de cachaça
    part(g, new THREE.CylinderGeometry(0.026, 0.02, 0.06, 12), glass(0xf2e7b0), 0, 0.02);
  } else { // caipirinha
    part(g, new THREE.CylinderGeometry(0.038, 0.032, 0.1, 14), glass(0xcfeea0), 0, 0.03);
    part(g, new THREE.CylinderGeometry(0.004, 0.004, 0.12, 6), flat(0xd8261c), 0.012, 0.09).rotation.z = -0.3;
    part(g, new THREE.TorusGeometry(0.022, 0.008, 6, 14), flat(0x3f9b2f), 0.036, 0.085);
  }
  return g;
}

function makePerson(name, id) {
  const root = new THREE.Group(), body = joint(root, 0, 0.86);
  const skin = flat([0xc68b62, 0x8d5a3b, 0xe0ac86][id % 3]), shirt = flat(SHIRTS[id % SHIRTS.length]);
  const pants = flat(0x2b3550), dark = flat(0x1a120d);
  part(body, new THREE.CapsuleGeometry(0.17, 0.26, 6, 16), shirt, 0, 0.32).scale.set(1.05, 1, 0.72);
  part(body, new THREE.CylinderGeometry(0.155, 0.15, 0.12, 14), pants, 0, 0.04).scale.z = 0.72;
  part(body, new THREE.CylinderGeometry(0.05, 0.055, 0.08, 10), skin, 0, 0.62);
  const head = joint(body, 0, 0.75);
  part(head, new THREE.SphereGeometry(0.115, 20, 16), skin).scale.y = 1.12;
  part(head, new THREE.SphereGeometry(0.122, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), dark, 0, 0.02, -0.008).rotation.x = -0.25;
  for (const x of [-0.04, 0.04]) part(head, new THREE.SphereGeometry(0.013, 8, 6), dark, x, 0.012, 0.107);
  part(head, new THREE.SphereGeometry(0.018, 8, 6), skin, 0, -0.022, 0.115);
  part(head, new THREE.BoxGeometry(0.05, 0.01, 0.01), flat(0x6b2a22), 0, -0.063, 0.103);
  const legs = [-0.09, 0.09].map(x => {
    const hip = joint(body, x, 0), knee = joint(hip, 0, -0.42);
    limb(hip, 0.072, 0.42, pants); limb(knee, 0.058, 0.4, pants);
    part(knee, new THREE.BoxGeometry(0.1, 0.07, 0.21), dark, 0, -0.41, 0.045);
    return { hip, knee };
  });
  const arms = [-0.235, 0.235].map(x => {
    const shoulder = joint(body, x, 0.5), elbow = joint(shoulder, 0, -0.27);
    limb(shoulder, 0.05, 0.27, shirt); limb(elbow, 0.038, 0.25, skin);
    const hand = joint(elbow, 0, -0.28);
    part(hand, new THREE.SphereGeometry(0.042, 10, 8), skin);
    return { shoulder, elbow, hand };
  });
  const cigarette = joint(arms[0].hand, 0, -0.02, 0.04);
  part(cigarette, new THREE.CylinderGeometry(0.008, 0.008, 0.09, 8), flat(0xf4f0e6), 0, 0, 0.02).rotation.x = Math.PI / 2;
  part(cigarette, new THREE.SphereGeometry(0.01, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff6a1a }), 0, 0, 0.067);
  cigarette.visible = false;
  if (name) root.add(nameTag(name));
  scene.add(root);
  return { root, body, legs, arms, cigarette, drinks: [null, 1, 2, 3].map(k => {
    if (!k) return null;
    const prop = drinkProp(k); prop.visible = false; arms[1].hand.add(prop); return prop;
  }), phase: 0, smokeClock: 0, sip: 0, seen: null,
    x: 0, z: 0, ry: 0, moving: false, sit: -1, smoking: false, drink: 0, sips: 0 };
}

// fumaça
const puffGeometry = new THREE.SphereGeometry(0.025, 8, 6), puffs = [];
function puff(p) {
  const at = new THREE.Vector3(0, 1.56, 0.16).applyEuler(p.root.rotation).add(p.root.position);
  const mesh = part(scene, puffGeometry, new THREE.MeshBasicMaterial({ color: 0xd8d8d8, transparent: true, opacity: 0.45, depthWrite: false }), at.x, at.y, at.z);
  puffs.push({ mesh, age: 0 });
}

function animate(p, dt) {
  const sitting = p.sit >= 0;
  p.phase = p.moving ? p.phase + dt * 8 : 0;
  const swing = p.moving ? Math.sin(p.phase) * 0.55 : 0;
  p.body.position.y = sitting ? 0.52 : 0.86 + (p.moving ? Math.abs(Math.cos(p.phase)) * 0.025 : 0);
  p.legs.forEach((leg, i) => {
    const s = i ? -swing : swing;
    leg.hip.rotation.x = sitting ? -Math.PI / 2 : s;
    leg.knee.rotation.x = sitting ? Math.PI / 2 : p.moving ? Math.max(0, -s) * 1.1 : 0;
  });
  if (p.seen === null) p.seen = p.sips;
  if (p.sips !== p.seen) { p.seen = p.sips; p.sip = 2.4; }
  p.sip = Math.max(0, p.sip - dt);
  const before = p.smokeClock;
  p.smokeClock = p.smoking ? (p.smokeClock + dt) % 6 : 0;
  const drag = p.smoking && p.smokeClock < 1.6; // leva o cigarro à boca
  if (before < 1.6 && p.smokeClock >= 1.6) for (let i = 0; i < 4; i++) setTimeout(() => puff(p), i * 180);
  p.arms.forEach((arm, i) => {
    const up = i ? p.sip > 0 : drag;
    const rest = sitting ? [-0.35, -0.9] : [i ? swing : -swing, p.moving ? -0.35 : -0.12];
    const holding = i ? p.drink > 0 : p.smoking;
    const [a, b] = up ? [-1.0, -2.2] : holding && !sitting ? [rest[0] * 0.4 - 0.15, -1.1] : rest;
    const k = Math.min(1, dt * 9);
    arm.shoulder.rotation.x += (a - arm.shoulder.rotation.x) * k;
    arm.elbow.rotation.x += (b - arm.elbow.rotation.x) * k;
    arm.shoulder.rotation.z = up ? (i ? -0.28 : 0.28) : (i ? 0.08 : -0.08);
    arm.hand.rotation.x = -(arm.shoulder.rotation.x + arm.elbow.rotation.x) * (up ? 0.72 : 1); // o copo fica em pé, e vira no gole
  });
  p.cigarette.visible = p.smoking;
  p.drinks.forEach((prop, k) => { if (prop) prop.visible = p.drink === k; });
  p.root.position.set(p.x, FLOOR, p.z);
  p.root.rotation.y = p.ry;
}

// ---------- você e os outros ----------
export const me = makePerson('', Math.floor(Math.random() * 24));
Object.assign(me, { x: -1.6, z: 1.9, ry: Math.PI });
export const walk = { on: false };
const others = new Map();

export function addOther(pose) {
  let p = others.get(pose.id);
  if (!p) {
    p = makePerson(pose.name, pose.id);
    Object.assign(p, pose);
    others.set(pose.id, p);
  }
  p.to = pose;
  Object.assign(p, { moving: pose.moving, sit: pose.sit, smoking: pose.smoking, drink: pose.drink, sips: pose.sips });
}
export function removeOther(id) {
  const p = others.get(id);
  if (p) { scene.remove(p.root); others.delete(id); }
}
export const clearOthers = () => [...others.keys()].forEach(removeOther);

const taken = i => [...others.values()].some(p => p.sit === i);
const nearChair = () => chairs.findIndex((c, i) => !taken(i) && Math.hypot(c.x - me.x, c.z - me.z) < 0.85);

export function sit() {
  if (me.sit >= 0) { // levanta para a frente da cadeira
    me.x += Math.sin(me.ry) * 0.3; me.z += Math.cos(me.ry) * 0.3; me.sit = -1;
    return;
  }
  const i = nearChair();
  if (i >= 0) Object.assign(me, { sit: i, x: chairs[i].x, z: chairs[i].z, ry: chairs[i].ry, moving: false });
}
export const smoke = () => { me.smoking = !me.smoking; };
export function drink(kind) { me.drink = kind; me.sips++; }
export const seatHint = () => me.sit >= 0 ? 'Levantar (E)' : nearChair() >= 0 ? 'Sentar (E)' : null;

const blocked = (x, z) => Math.abs(x) > 4.35 || Math.abs(z) > 3.75 || obstacles.some(o =>
  o.r ? Math.hypot(x - o.x, z - o.z) < o.r + 0.2 : x > o.x0 - 0.2 && x < o.x1 + 0.2 && z > o.z0 - 0.2 && z < o.z1 + 0.2);

// W A S D em relação à câmera
export function move(dt, keys, heading) {
  const forward = (keys.has('w') || keys.has('arrowup')) - (keys.has('s') || keys.has('arrowdown'));
  const right = (keys.has('d') || keys.has('arrowright')) - (keys.has('a') || keys.has('arrowleft'));
  me.moving = !!(forward || right) && me.sit < 0;
  if (!me.moving) return;
  let dx = Math.cos(heading) * forward - Math.sin(heading) * right, dz = Math.sin(heading) * forward + Math.cos(heading) * right;
  const len = Math.hypot(dx, dz) || 1, step = (keys.has('shift') ? 2.4 : 1.3) * dt;
  dx /= len; dz /= len;
  if (!blocked(me.x + dx * step, me.z)) me.x += dx * step; // desliza rente aos móveis
  if (!blocked(me.x, me.z + dz * step)) me.z += dz * step;
  me.ry = Math.atan2(dx, dz);
}

// quem está na vez fica de pé atrás da branca, fora da mesa
export function atTable(cue, angle) {
  const dx = -Math.cos(angle), dz = -Math.sin(angle);
  let t = 0.6;
  while (t < 4 && Math.abs(cue.x + dx * t) < 1.5 && Math.abs(cue.z + dz * t) < 0.95) t += 0.05;
  return { x: cue.x + dx * t, z: cue.z + dz * t, ry: Math.atan2(-dx, -dz), moving: false, sit: -1 };
}

export const pose = () => ({ x: me.x, z: me.z, ry: me.ry, moving: me.moving, sit: me.sit, smoking: me.smoking, drink: me.drink, sips: me.sips });

export function updatePeople(dt) {
  for (const p of others.values()) {
    const k = Math.min(1, dt * 12), { x, z, ry } = p.to;
    p.x += (x - p.x) * k; p.z += (z - p.z) * k;
    p.ry += Math.atan2(Math.sin(ry - p.ry), Math.cos(ry - p.ry)) * k;
    animate(p, dt);
    // ninguém tampa a câmera de perto
    p.root.visible = Math.hypot(camera.position.x - p.x, camera.position.z - p.z) > 0.55 || camera.position.y > 1.1;
  }
  animate(me, dt);
  me.root.visible = walk.on;
  for (let i = puffs.length - 1; i >= 0; i--) {
    const f = puffs[i];
    f.age += dt;
    f.mesh.position.y += dt * 0.16; f.mesh.scale.setScalar(1 + f.age * 2.2); f.mesh.material.opacity = 0.45 * (1 - f.age / 2.2);
    if (f.age > 2.2) { scene.remove(f.mesh); f.mesh.material.dispose(); puffs.splice(i, 1); }
  }
}
