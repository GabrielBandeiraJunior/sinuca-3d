// As pessoas no bar: andar, sentar, fumar e beber
import * as THREE from 'three';
import { updateSkin, OUTFITS } from './skin.js';
export { OUTFITS };
export const seen = id => others.get(id);
import { scene, camera } from './scene.js';
import { chairs, obstacles } from './bar.js';
import { foley } from './foley.js';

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

function makeHand(parent, skin, side) {
  const hand = joint(parent, 0, -0.28);
  part(hand, new THREE.BoxGeometry(0.058, 0.07, 0.032), skin, 0, -0.012);
  for (let i = 0; i < 4; i++) { // dedos dobrados em volta do que segura
    const finger = joint(hand, -0.021 + i * 0.014, -0.045);
    part(finger, new THREE.CapsuleGeometry(0.0075, 0.03, 3, 6), skin, 0, -0.012, 0.008).rotation.x = -0.6;
  }
  part(hand, new THREE.CapsuleGeometry(0.009, 0.03, 3, 6), skin, -side * 0.036, -0.012, 0.018).rotation.z = -side * 0.6;
  return hand;
}

function makeFace(head, skin, dark) {
  const eyes = [-0.04, 0.04].map(x => {
    const eye = joint(head, x, 0.014, 0.102);
    part(eye, new THREE.SphereGeometry(0.019, 12, 10), flat(0xf4f1ea), 0, 0, 0).scale.z = 0.55;
    part(eye, new THREE.SphereGeometry(0.0095, 10, 8), dark, 0, 0, 0.01);
    part(head, new THREE.BoxGeometry(0.038, 0.008, 0.01), dark, x, 0.048, 0.108).rotation.z = -x * 1.6;
    return eye;
  });
  part(head, new THREE.ConeGeometry(0.017, 0.045, 8), skin, 0, -0.016, 0.118).rotation.x = -0.25;
  for (const x of [-0.115, 0.115]) part(head, new THREE.SphereGeometry(0.026, 10, 8), skin, x, 0, 0).scale.x = 0.5;
  // boca: o buraco abre e o lábio de baixo desce junto
  const lip = flat(0x8a3f36);
  const hole = part(head, new THREE.CircleGeometry(0.024, 18), new THREE.MeshBasicMaterial({ color: 0x1c0806 }), 0, -0.063, 0.1085);
  part(head, new THREE.CapsuleGeometry(0.0055, 0.036, 3, 8), lip, 0, -0.056, 0.108).rotation.z = Math.PI / 2;
  const jaw = part(head, new THREE.CapsuleGeometry(0.007, 0.032, 3, 8), lip, 0, -0.068, 0.108);
  jaw.rotation.z = Math.PI / 2;
  return { eyes, hole, jaw };
}

// ---------- aparência escolhida pelo jogador ----------
export const LOOKS = {
  skin: [['Parda', 0xc68b62], ['Negra', 0x8d5a3b], ['Clara', 0xe0ac86], ['Retinta', 0x5a3825]],
  shirt: [['Vermelha', 0xb3261e], ['Azul', 0x1f4fa8], ['Verde', 0x1d7a47], ['Amarela', 0xd9a21b], ['Preta', 0x20222a], ['Branca', 0xe8e6e0], ['Roxa', 0x5b3391], ['Laranja', 0xd9621b]],
  hair: [['Preto', 0x1a120d], ['Castanho', 0x4a2c17], ['Loiro', 0xc9a14a], ['Ruivo', 0x8c3a18], ['Grisalho', 0x9a9a9a]],
  style: [['Com cabelo', 0], ['Careca', 1]],
  body: [['Homem', 0], ['Mulher', 1]],
  outfit: OUTFITS.map(([name], i) => [name, i]),
};
function paint(p, look) {
  if (look) p.wanted = look;
  const key = JSON.stringify(look);
  if (!look || p.look === key) return;
  p.look = key;
  for (const part of ['skin', 'shirt', 'hair']) { const color = LOOKS[part][look[part]]?.[1]; if (color !== undefined) { p.paint[part].color.set(color); p.paint[part].emissive.set(color); } }
  p.paint.cap.visible = look.style !== 1;
  p.paint.brim.visible = false;
}
export const setLook = look => { paint(me, look); me.chosen = look; };

function makePerson(name, id) {
  const root = new THREE.Group(), body = joint(root, 0, 0.86), chest = joint(body, 0, 0.06);
  const skin = flat([0xc68b62, 0x8d5a3b, 0xe0ac86][id % 3]), shirt = flat(SHIRTS[id % SHIRTS.length]);
  const hair = flat(0x1a120d);
  const pants = flat(0x2b3550), dark = flat(0x1a120d), shoe = flat(0x2a2a2e);
  part(chest, new THREE.CapsuleGeometry(0.15, 0.24, 8, 18), shirt, 0, 0.26).scale.set(1.1, 1, 0.7);
  part(chest, new THREE.SphereGeometry(0.165, 18, 12), shirt, 0, 0.38).scale.set(1.3, 0.72, 0.72); // ombros
  part(body, new THREE.CylinderGeometry(0.148, 0.14, 0.15, 16), pants, 0, 0.04).scale.z = 0.72;
  part(body, new THREE.TorusGeometry(0.142, 0.012, 6, 24), dark, 0, 0.115).rotation.x = Math.PI / 2; // cinto
  body.children.at(-1).scale.y = 0.72;
  part(chest, new THREE.CylinderGeometry(0.047, 0.056, 0.12, 12), skin, 0, 0.56);
  const head = joint(chest, 0, 0.69);
  part(head, new THREE.SphereGeometry(0.115, 24, 20), skin).scale.y = 1.14;
  const cap = part(head, new THREE.SphereGeometry(0.123, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), hair, 0, 0.022, -0.01);
  cap.rotation.x = -0.3;
  const brim = part(head, new THREE.BoxGeometry(0.13, 0.012, 0.085), hair, 0, 0.088, 0.135); brim.visible = false;
  const face = makeFace(head, skin, dark);
  const legs = [-0.085, 0.085].map(x => {
    const hip = joint(body, x, 0), knee = joint(hip, 0, -0.42), foot = joint(knee, 0, -0.4);
    limb(hip, 0.072, 0.42, pants); limb(knee, 0.056, 0.4, pants);
    part(foot, new THREE.CapsuleGeometry(0.045, 0.11, 4, 10), shoe, 0, -0.015, 0.045).rotation.x = Math.PI / 2;
    return { hip, knee, foot };
  });
  const arms = [-0.225, 0.225].map((x, i) => {
    const shoulder = joint(chest, x, 0.42), elbow = joint(shoulder, 0, -0.27);
    limb(shoulder, 0.048, 0.27, shirt); limb(elbow, 0.036, 0.26, skin);
    return { shoulder, elbow, hand: makeHand(elbow, skin, i ? 1 : -1) };
  });
  const cigarette = joint(arms[0].hand, 0.008, -0.04, 0.035);
  part(cigarette, new THREE.CylinderGeometry(0.0065, 0.0065, 0.08, 8), flat(0xf4f0e6), 0, 0, 0.02).rotation.x = Math.PI / 2;
  part(cigarette, new THREE.CylinderGeometry(0.0067, 0.0067, 0.022, 8), flat(0xc98a3c), 0, 0, -0.03).rotation.x = Math.PI / 2;
  const ember = part(cigarette, new THREE.SphereGeometry(0.008, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff6a1a }), 0, 0, 0.062);
  cigarette.visible = false;
  root.userData.skip = true; /* ninguém pendura moldura em gente */
  if (name) root.add(nameTag(name));
  scene.add(root);
  return { paint: { skin, shirt, hair, cap, brim }, root, body, chest, head, face, legs, arms, cigarette, ember, drinks: [null, 1, 2, 3].map(k => {
    if (!k) return null;
    const prop = drinkProp(k); prop.visible = false; arms[1].hand.add(prop); prop.position.set(0, -0.045, 0.035); return prop;
  }), phase: 0, gait: 0, seat: 0, clock: Math.random() * 9, smokeClock: 0, sip: 0, seen: null, blink: 2,
    x: 0, z: 0, ry: 0, moving: false, sit: -1, smoking: false, drink: 0, sips: 0, tipsy: 0 };
}

// fumaça
const puffGeometry = new THREE.SphereGeometry(0.025, 8, 6), puffs = [];
function puff(p) {
  const at = new THREE.Vector3(0, p.seat > 0.5 ? 1.19 : 1.53, 0.17).applyEuler(p.root.rotation).add(p.root.position);
  const mesh = part(scene, puffGeometry, new THREE.MeshBasicMaterial({ color: 0xd8d8d8, transparent: true, opacity: 0.45, depthWrite: false }), at.x, at.y, at.z);
  puffs.push({ mesh, age: 0 });
}

const DRINK = 3.2; // duração de um gole: leva à boca, vira, abaixa e solta o "ahh"
const ease = v => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t); };
const blend = (from, to, t) => from + (to - from) * t;
const passed = (before, now, mark) => before < mark && now >= mark;

// ---------- passar giz: taco em pé à frente, ponta na altura do queixo ----------
export const CHALKING = 5; // segundos
const TIP = 1.457, CUE_Z = 0.34, DOWN = new THREE.Vector3(0, -1, 0);
function chalkKit(p) {
  const kit = new THREE.Group();
  const rod = (r1, r2, len, y, material) => part(kit, new THREE.CylinderGeometry(r1, r2, len, 12), material, 0, y - len / 2, CUE_Z);
  const tip = new THREE.MeshStandardMaterial({ color: 0x8a6440, roughness: 0.9 });
  rod(0.0066, 0.0066, 0.014, TIP, tip);
  rod(0.0068, 0.0068, 0.025, TIP - 0.014, flat(0xf3ead2));
  rod(0.0068, 0.011, 0.9, TIP - 0.039, flat(0xd9b27c));
  rod(0.011, 0.0145, 0.52, TIP - 0.939, flat(0x5a2f16));
  const cube = part(kit, new THREE.BoxGeometry(0.03, 0.028, 0.03), flat(0x1e5aa8), 0, TIP, CUE_Z);
  part(cube, new THREE.SphereGeometry(0.009, 8, 6), flat(0x55a7f0), 0, -0.012, 0).scale.y = 0.3;
  const dust = Array.from({ length: 16 }, () => part(kit, new THREE.SphereGeometry(0.0028, 5, 4), new THREE.MeshBasicMaterial({ color: 0x6fbcff }), 0, 0, CUE_Z));
  p.root.add(kit);
  return { kit, cube, dust, tip };
}
// leva o pulso até o ponto pedido (coordenadas do personagem), com o cotovelo para baixo e para fora
function reach(p, arm, side, to, weight, at) {
  p.root.updateMatrixWorld(true);
  const t = p.chest.worldToLocal(p.root.localToWorld(to.clone())).sub(arm.shoulder.position);
  const up = 0.27, low = 0.28, d = Math.min(up + low - 0.002, Math.max(0.05, t.length())), dir = t.clone().normalize();
  const bend = Math.acos(Math.max(-1, Math.min(1, (up * up + d * d - low * low) / (2 * up * d))));
  const pole = new THREE.Vector3(side * 0.7, -1, -0.2);
  pole.addScaledVector(dir, -pole.dot(dir)).normalize();
  const upper = dir.clone().multiplyScalar(Math.cos(bend)).addScaledVector(pole, Math.sin(bend));
  const fore = dir.multiplyScalar(d).addScaledVector(upper, -up).normalize();
  const shoulder = new THREE.Quaternion().setFromUnitVectors(DOWN, upper);
  const elbow = new THREE.Quaternion().setFromUnitVectors(DOWN, fore.applyQuaternion(shoulder.clone().invert()));
  arm.shoulder.quaternion.slerp(shoulder, weight);
  arm.elbow.quaternion.slerp(elbow, weight);
  const hand = new THREE.Quaternion();
  if (at) { // dedos apontados para o que a mão segura
    p.root.updateMatrixWorld(true);
    const aim = p.root.localToWorld(at.clone()), from = arm.hand.getWorldPosition(new THREE.Vector3());
    const inv = arm.elbow.getWorldQuaternion(new THREE.Quaternion()).invert();
    hand.setFromUnitVectors(DOWN, aim.sub(from).normalize().applyQuaternion(inv));
  }
  arm.hand.quaternion.slerp(hand, weight);
}
function chalkPose(p, dt) {
  if (p.seenChalk === undefined) p.seenChalk = p.chalks ?? 0;
  if ((p.chalks ?? 0) !== p.seenChalk) { p.seenChalk = p.chalks; p.chalkT = CHALKING; }
  p.chalkT = Math.max(0, (p.chalkT ?? 0) - dt);
  if (!p.chalkT) { if (p.kit) p.kit.kit.visible = false; return; }
  p.kit ??= chalkKit(p);
  const { kit, cube, dust, tip } = p.kit, t = CHALKING - p.chalkT;
  const w = ease(t / 0.6) * ease(p.chalkT / 0.5);
  const near = ease((t - 0.7) / 0.6) * ease((3.9 - t) / 0.5); // giz encosta na ponta e sai para admirar
  const turn = t * 11;
  kit.visible = true;
  cube.position.set(blend(-0.11, Math.cos(turn) * 0.006, near), blend(TIP - 0.1, TIP + 0.012 + Math.sin(turn * 2) * 0.004, near), CUE_Z + Math.sin(turn) * 0.006 * near);
  cube.rotation.set(Math.sin(turn) * 0.25 * near, turn * 0.35, Math.cos(turn) * 0.25 * near);
  tip.color.set(0x8a6440).lerp(new THREE.Color(0x2f9bff), ease((t - 1.2) / 2.2)); // a ponta vai azulando
  dust.forEach((m, i) => { // pó azul caindo enquanto esfrega (e um sopro no final)
    const blow = t > 4, age = blow ? (t - 4) * 1.6 + (i % 4) * 0.05 : (t * 1.7 + i / dust.length) % 1;
    m.visible = blow ? age < 1 : near > 0.6 && t > 1.3;
    const a = i * 2.4, spread = blow ? age * 0.09 : 0.008 + age * 0.02;
    m.position.set(Math.cos(a) * spread, TIP - (blow ? age * 0.05 : age * age * 0.22), CUE_Z + Math.sin(a) * spread + (blow ? age * 0.1 : 0));
  });
  reach(p, p.arms[1], 1, new THREE.Vector3(0.035, 1.06, CUE_Z - 0.02), w);
  reach(p, p.arms[0], -1, cube.position.clone().add(new THREE.Vector3(-0.072, -0.012, -0.012)), w, cube.position);
  p.head.rotation.set(blend(p.head.rotation.x, 0.16 + (t > 3.9 && t < 4.5 ? -0.08 : 0), w), blend(p.head.rotation.y, 0, w), p.head.rotation.z);
  if (t > 3.95 && t < 4.4) p.face.hole.scale.set(0.6, 0.4, 1); // sopra o excesso
}

// ---------- tacada: inclinado sobre a mesa, uma mão na frente e a outra no cabo ----------
let cueLine = null; // { tip, back, pull }: ponta do taco, direção (unitária) até o cabo e recuo em metros
export const setCueLine = line => { cueLine = line; };
const along = s => cueLine.tip.clone().addScaledVector(cueLine.back, s);
function shootPose(p, dt) {
  p.lean = (p.lean ?? 0) + ((p.shooting && cueLine ? 1 : 0) - (p.lean ?? 0)) * Math.min(1, dt * 4);
  if (p.shooting && cueLine) p.cueLine = cueLine;
  const line = p.cueLine; // ao terminar, levanta aos poucos a partir da última posição
  if (p.lean < 0.02 || !line) return;
  // corpo e mão da frente ficam parados; só a mão de trás vai e vem com o taco
  const rest = line.tip.clone().addScaledVector(line.back, -line.pull), onRest = s => rest.clone().addScaledVector(line.back, s);
  const k = p.lean, flat = Math.hypot(line.back.x, line.back.z) || 1, bx = line.back.x / flat, bz = line.back.z / flat;
  // pés fora da mesa, na linha do taco, um pouco à esquerda dele para o cabo passar junto ao quadril direito
  let far = 0.85;
  while (far < 1.6 && Math.abs(rest.x + bx * far) < 1.45 && Math.abs(rest.z + bz * far) < 0.92) far += 0.05;
  const ry = Math.atan2(-bx, -bz), x = rest.x + bx * far + Math.cos(ry) * 0.2, z = rest.z + bz * far - Math.sin(ry) * 0.2;
  p.root.position.set(blend(p.root.position.x, x, k), p.root.position.y, blend(p.root.position.z, z, k));
  p.root.rotation.y = p.root.rotation.y + Math.atan2(Math.sin(ry - p.root.rotation.y), Math.cos(ry - p.root.rotation.y)) * k;
  p.body.position.y -= 0.09 * k;
  p.chest.rotation.x += 0.85 * k; p.chest.rotation.y *= 1 - k;
  p.head.rotation.x -= 0.6 * k; p.head.rotation.y *= 1 - k;
  p.legs.forEach((leg, i) => { // perna esquerda à frente e dobrada, direita esticada atrás
    const hip = i ? -0.5 : 0.22, knee = i ? 0.55 : 0.05;
    leg.hip.rotation.x = blend(leg.hip.rotation.x, hip, k); leg.knee.rotation.x = blend(leg.knee.rotation.x, knee, k);
    leg.foot.rotation.x = blend(leg.foot.rotation.x, -(hip + knee), k);
  });
  p.root.updateMatrixWorld(true);
  const local = point => p.root.worldToLocal(point);
  reach(p, p.arms[1], 1, local(onRest(Math.max(0.18, far - 0.55)).setY(onRest(0.3).y + 0.015)), k);
  reach(p, p.arms[0], -1, local(line.tip.clone().addScaledVector(line.back, Math.min(1.36, far + 0.15))), k); // acompanha o vai e vem
}
// o taco não atravessa ninguém: quem está no caminho chega para o lado
export function clearCue() {
  if (!cueLine) return;
  const butt = along(1.46), ax = cueLine.tip.x, az = cueLine.tip.z, dx = butt.x - ax, dz = butt.z - az, len = dx * dx + dz * dz || 1;
  for (const p of [me, ...others.values()]) {
    if (p.shooting || p.sit >= 0) continue;
    const at = p.root.position, t = Math.max(0, Math.min(1, ((at.x - ax) * dx + (at.z - az) * dz) / len));
    let ox = at.x - ax - dx * t, oz = at.z - az - dz * t, d = Math.hypot(ox, oz);
    if (d >= 0.3) continue;
    if (d < 1e-3) { ox = -dz; oz = dx; d = Math.hypot(ox, oz); }
    const push = 0.3 - Math.hypot(at.x - ax - dx * t, at.z - az - dz * t);
    at.x += ox / d * push; at.z += oz / d * push;
    if (p === me) { me.x = at.x; me.z = at.z; }
  }
}

// ---------- gestos da torcida: 1 aplaudir, 2 apontar, 3 zoar ----------
export const gesture = n => { me.gesture = n; me.gid = (me.gid ?? 0) + 1; };
export let onClap = () => {};
export const setClapSound = f => { onClap = f; };
function gesturePose(p, dt) {
  if (p.gid !== p.seenGid) {
    if (p.seenGid !== undefined || p === me) { p.gestureT = 0; if (p.gesture === 1) onClap(); }
    p.seenGid = p.gid;
  }
  if (p.gestureT === undefined || (p.gestureT += dt) > 2.4 || !p.gesture) return;
  const t = p.gestureT, k = Math.min(1, t * 4, (2.4 - t) * 4), v = (x, y, z) => new THREE.Vector3(x, y, z);
  if (p.gesture === 1) { // palmas na frente do peito
    const open = 0.02 + Math.abs(Math.sin(t * 12)) * 0.11;
    reach(p, p.arms[0], -1, v(-open, 1.18, 0.3), k); reach(p, p.arms[1], 1, v(open, 1.18, 0.3), k);
  } else if (p.gesture === 2) { // braço esticado, apontando
    reach(p, p.arms[1], 1, v(0.12, 1.32 + Math.sin(t * 9) * 0.02, 0.62), k);
    p.head.rotation.x += 0.08 * k;
  } else { // zoar: mãos abanando ao lado da cabeça e o corpo pulando
    const wave = Math.sin(t * 14) * 0.07;
    reach(p, p.arms[0], -1, v(-0.27, 1.55 + wave, 0.08), k); reach(p, p.arms[1], 1, v(0.27, 1.55 - wave, 0.08), k);
    p.body.position.y += Math.abs(Math.sin(t * 9)) * 0.05 * k;
    p.head.rotation.z = Math.sin(t * 9) * 0.25 * k;
  }
}

// ---------- copo e cigarro vão até a boca de verdade: a mão é calculada a partir de onde a boca está ----------
const RIM = [0, 0.18, 0.05, 0.08]; // altura da borda de cada bebida
const CIG_REST = new THREE.Vector3(0.008, -0.04, 0.035);
function mouthPose(p, lift, tip, toMouth) {
  const cig = p.cigarette;
  cig.position.copy(CIG_REST); cig.quaternion.identity();
  if (!(lift > 0.01 || toMouth > 0.01)) return;
  p.root.updateMatrixWorld(true);
  const turn = p.root.getWorldQuaternion(new THREE.Quaternion()), ahead = new THREE.Vector3(0, 0, 1).applyQuaternion(turn);
  const mouth = (p.skin?.model.visible ? p.skin.mouth : p.face.hole).getWorldPosition(new THREE.Vector3()).addScaledVector(ahead, 0.012);
  const local = v => p.root.worldToLocal(v.clone());
  // põe o braço no lugar e vira a mão para a orientação pedida (no mundo)
  const hold = (arm, side, at, facing, weight) => {
    reach(p, arm, side, local(at), weight);
    p.root.updateMatrixWorld(true);
    arm.hand.quaternion.slerp(arm.elbow.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(facing), weight);
  };
  if (lift > 0.01 && p.drink) {
    const lean = 0.15 + tip * 1.25; // a boca do copo vira em direção ao rosto
    const facing = turn.clone()
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -lean))
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2));
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(facing);
    const glass = mouth.clone().addScaledVector(up, -RIM[p.drink]).addScaledVector(ahead, 0.012);
    hold(p.arms[1], 1, glass.sub(new THREE.Vector3(0, -0.045, 0.035).applyQuaternion(facing)), facing, lift);
  }
  if (toMouth > 0.01) {
    const facing = turn.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI - 0.5, 0.5, 0))); // dedos para cima
    const side = new THREE.Vector3(-1, 0, 0).applyQuaternion(turn);
    hold(p.arms[0], -1, mouth.clone().addScaledVector(ahead, 0.045).addScaledVector(side, 0.035).add(new THREE.Vector3(0, -0.06, 0)), facing, toMouth);
    p.root.updateMatrixWorld(true);
    // o filtro fica nos lábios e a brasa para fora
    const hand = p.arms[0].hand, spot = hand.worldToLocal(mouth.clone().addScaledVector(ahead, 0.04));
    const straight = hand.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(turn);
    cig.position.lerp(spot, toMouth); cig.quaternion.slerp(straight, toMouth);
  }
}

function animate(p, dt, firstPerson = false) {
  const sound = name => foley(name, p.x, FLOOR + 1.2, p.z);
  p.clock += dt;
  p.gait += ((p.moving ? 1 : 0) - p.gait) * Math.min(1, dt * 7);
  p.seat += ((p.sit >= 0 ? 1 : 0) - p.seat) * Math.min(1, dt * 6);
  const g = p.gait, seat = p.seat, stand = 1 - seat;

  const beforeStep = Math.floor(p.phase / Math.PI);
  p.phase = p.moving ? p.phase + dt * 7.2 : g < 0.05 ? 0 : p.phase + dt * 4;
  if (p.moving && Math.floor(p.phase / Math.PI) !== beforeStep) sound('step');

  // gole
  if (p.seen === null) p.seen = p.sips;
  if (p.sips !== p.seen) { p.seen = p.sips; p.sip = DRINK; }
  const was = DRINK - p.sip;
  p.sip = Math.max(0, p.sip - dt);
  const d = p.sip > 0 ? DRINK - p.sip : 0; // tempo dentro do gole
  if (p.sip > 0 || was < DRINK) {
    if (passed(was, d, 0.02)) sound('clink');
    for (const mark of [1, 1.35, 1.7]) if (passed(was, d, mark)) sound('gulp');
    if (passed(was, d, 2.6)) sound('ahh');
  }
  const lift = p.sip > 0 ? ease(d / 0.7) * ease((2.6 - d) / 0.6) : 0; // braço subindo e descendo
  const tip = p.sip > 0 ? ease((d - 0.55) / 0.5) * ease((2.2 - d) / 0.35) : 0; // cabeça e copo virando

  // tragada: acende, puxa, segura e solta
  const before = p.smokeClock;
  if (p.smoking && before === 0) sound('lighter');
  p.smokeClock = p.smoking ? (before % 7) + dt : 0;
  const s = p.smokeClock, puffing = p.smoking && s > 0.5;
  if (p.smoking && passed(before % 7, s, 1.2)) sound('inhale');
  if (p.smoking && passed(before % 7, s, 3.3)) { sound('exhale'); for (let i = 0; i < 6; i++) setTimeout(() => puff(p), i * 160); }
  const toMouth = puffing ? ease((s - 0.5) / 0.7) * ease((3 - s) / 0.6) : 0;
  const exhaling = puffing ? ease((s - 3.2) / 0.25) * ease((4.4 - s) / 0.4) : 0;
  p.ember.scale.setScalar(1 + (s > 1.2 && s < 2.4 ? 0.7 : 0));

  // corpo: respira, balança no passo e, bêbado, cambaleia
  const breath = Math.sin(p.clock * 1.7), sway = Math.sin(p.clock * 1.3) * p.tipsy;
  const swing = Math.sin(p.phase) * g;
  p.body.position.set(sway * 0.04 * stand, blend(0.86 + Math.abs(Math.cos(p.phase)) * 0.03 * g, 0.52, seat), 0);
  p.body.rotation.set(0.05 * g, swing * 0.1, sway * 0.09 + Math.sin(p.clock * 0.6) * 0.012 * stand * (1 - g));
  p.chest.rotation.set(0.01 * breath + 0.06 * g - tip * 0.08 - seat * 0.04, -swing * 0.18, 0);
  p.chest.scale.set(1, 1, 1 + breath * 0.012 + (puffing && s > 1.2 && s < 2.6 ? 0.05 : 0));
  const glance = Math.sin(p.clock * 0.37) * Math.sin(p.clock * 0.23);
  p.head.rotation.set(-tip * 0.5 - exhaling * 0.22 + Math.sin(p.clock * 0.9) * 0.07 * p.tipsy, glance * 0.45 * (1 - g) * (1 - lift) * (1 - toMouth), -sway * 0.12);

  p.legs.forEach((leg, i) => {
    const side = i ? -1 : 1, a = Math.sin(p.phase) * side, lifted = Math.max(0, Math.cos(p.phase) * -side);
    const hip = blend(-a * 0.55 * g, -Math.PI / 2, seat), knee = blend((lifted * 1.05 + 0.08) * g, Math.PI / 2, seat);
    leg.hip.rotation.x = hip; leg.knee.rotation.x = knee;
    leg.foot.rotation.x = blend(-(hip + knee) * 0.55, 0, seat);
  });

  p.arms.forEach((arm, i) => {
    const side = i ? 1 : -1, holding = i ? p.drink > 0 : p.smoking, up = i ? lift : toMouth;
    let shoulder = blend(-side * swing * 0.5 + 0.02 * breath, -0.35, seat), elbow = blend(-0.15 - g * (0.3 + 0.2 * Math.max(0, side * swing)), -0.95, seat);
    if (holding && !(firstPerson === false && seat > 0.5)) { shoulder = firstPerson ? -1.45 : -0.22 + shoulder * 0.3; elbow = firstPerson ? -0.45 : -1.15; }
    arm.shoulder.rotation.y = arm.elbow.rotation.y = arm.elbow.rotation.z = arm.hand.rotation.y = arm.hand.rotation.z = 0;
    arm.shoulder.rotation.x = blend(shoulder, firstPerson ? -1.25 : -0.95, up);
    arm.elbow.rotation.x = blend(elbow, firstPerson ? -1.75 : -2.25, up);
    arm.shoulder.rotation.z = side * blend(firstPerson && holding ? -0.08 : 0.09, -0.34, up); // em 1ª pessoa a mão vem para a frente dos olhos
    arm.hand.rotation.x = -(arm.shoulder.rotation.x + arm.elbow.rotation.x) * blend(1, 0.7, up) - (i && firstPerson ? tip * 1.25 : 0);
    if (i && holding && !firstPerson) arm.hand.rotation.y = -Math.PI / 2; // palma abraçando o copo por fora
  });

  // rosto: pisca, abre a boca para beber, tragar e soltar a fumaça
  p.blink -= dt;
  if (p.blink < 0) p.blink = 2 + Math.random() * 3.5;
  for (const eye of p.face.eyes) eye.scale.y = p.blink < 0.13 ? 0.12 : 1 - p.tipsy * 0.4;
  const ahh = p.sip > 0 ? ease((d - 2.55) / 0.15) * ease((3.15 - d) / 0.25) : 0;
  const open = Math.max(tip * 0.75, ahh, exhaling * 0.6, toMouth * 0.3);
  p.face.hole.scale.set(1 - exhaling * 0.45, 0.04 + open * 0.75, 1);
  p.face.jaw.position.y = -0.062 - open * 0.033;

  p.cigarette.visible = p.smoking;
  p.drinks.forEach((prop, k) => { if (prop) prop.visible = p.drink === k; });
  p.root.position.set(p.x, FLOOR, p.z);
  p.root.rotation.y = p.ry;
  mouthPose(p, firstPerson ? 0 : lift, tip, firstPerson ? 0 : toMouth);
  if (p.ficha && !p.coin) { // ficha na mão direita
    p.coin = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.007, 16), new THREE.MeshStandardMaterial({ color: 0xd8b23a, metalness: 0.7, roughness: 0.3 }));
    p.coin.position.set(0, -0.045, 0.035); p.coin.rotation.x = Math.PI / 2; p.arms[1].hand.add(p.coin);
  }
  if (p.coin) p.coin.visible = !!p.ficha;
  p.head.rotation.z = 0;
  gesturePose(p, dt);
  shootPose(p, dt);
  chalkPose(p, dt);
  // aparência nova por cima, copiando a pose final
  const l = p.chosen ?? p.wanted ?? {};
  p.variant ??= Math.abs(Number(p.id) || Math.floor(Math.random() * 12));
  updateSkin(p, { body: l.body ?? p.variant % 2, outfit: l.outfit ?? p.variant % 6, skin: l.skin ?? 0, hair: l.hair ?? 0, bald: l.style === 1 }, firstPerson);
}

// ---------- você e os outros ----------
export const me = makePerson('', Math.floor(Math.random() * 24));
Object.assign(me, { x: -1.6, z: 1.9, ry: Math.PI });
export const walk = { on: false, first: false };
const others = new Map();

export function addOther(pose) {
  let p = others.get(pose.id);
  if (!p) {
    p = makePerson(pose.name, pose.id);
    Object.assign(p, pose);
    others.set(pose.id, p);
  }
  p.to = pose;
  paint(p, pose.look);
  Object.assign(p, { gesture: pose.gesture, gid: pose.gid, ficha: pose.ficha, shooting: pose.shooting, chalks: pose.chalks, moving: pose.moving, sit: pose.sit, smoking: pose.smoking, drink: pose.drink, sips: pose.sips, tipsy: pose.tipsy ?? 0 });
}
export function removeOther(id) {
  const p = others.get(id);
  if (p) { scene.remove(p.root); others.delete(id); }
}
export const clearOthers = () => [...others.keys()].forEach(removeOther);

const taken = i => [...others.values()].some(p => p.sit === i);
const nearChair = () => { // a cadeira livre mais perto, ao alcance
  let best = -1, near = 0.85;
  chairs.forEach((c, i) => { const d = Math.hypot(c.x - me.x, c.z - me.z); if (d < near && !taken(i)) { best = i; near = d; } });
  return best;
};

export function sit() {
  if (me.sit >= 0) { // levanta para um lugar livre: atrás, dos lados ou na frente da cadeira
    const chair = chairs[me.sit];
    me.sit = -1;
    for (const far of [0.45, 0.65, 0.85]) {
      for (const turn of [1, 0.5, -0.5, 0.75, -0.75, 0.25, -0.25, 0]) {
        const a = chair.ry + turn * Math.PI, x = chair.x + Math.sin(a) * far, z = chair.z + Math.cos(a) * far;
        if (!blocked(x, z)) { Object.assign(me, { x, z }); return; }
      }
    }
    return;
  }
  const i = nearChair();
  if (i >= 0) Object.assign(me, { sit: i, x: chairs[i].x, z: chairs[i].z, ry: chairs[i].ry, moving: false });
}
export const smoke = () => { me.smoking = !me.smoking; };

// doses até começar a ficar tonto: 6 cervejas, 3 cachaças ou 4 caipirinhas (misturando, somam)
const LIMIT = [0, 6, 3, 4];
let booze = 0, sinceDrink = 0;
export function drink(kind) {
  if (me.drink === kind && me.sip > 0.4) return; // espera terminar o gole
  me.drink = kind; me.sips++;
  booze += 1 / LIMIT[kind]; sinceDrink = 0;
}
export const seatHint = () => me.sit >= 0 ? 'Levantar (E)' : nearChair() >= 0 ? 'Sentar (E)' : null;

const blocked = (x, z) => Math.abs(x) > 4.35 || Math.abs(z) > 3.75 || obstacles.some(o =>
  o.r ? Math.hypot(x - o.x, z - o.z) < o.r + 0.2 : x > o.x0 - 0.2 && x < o.x1 + 0.2 && z > o.z0 - 0.2 && z < o.z1 + 0.2);

// W A S D em relação à câmera
export function move(dt, keys, heading) {
  const forward = (keys.has('w') || keys.has('arrowup')) - (keys.has('s') || keys.has('arrowdown'));
  const right = (keys.has('d') || keys.has('arrowright')) - (keys.has('a') || keys.has('arrowleft'));
  me.moving = !!(forward || right) && me.sit < 0 && !me.chalkT;
  if (!me.moving) return;
  heading += Math.sin(me.clock * 1.9) * 0.45 * me.tipsy;
  let dx = Math.cos(heading) * forward - Math.sin(heading) * right, dz = Math.sin(heading) * forward + Math.cos(heading) * right;
  const len = Math.hypot(dx, dz) || 1, step = (keys.has('shift') ? 2.4 : 1.3) * dt;
  dx /= len; dz /= len;
  const stuck = blocked(me.x, me.z); // se algum dia parar dentro de um móvel, consegue sair
  if (stuck || !blocked(me.x + dx * step, me.z)) me.x += dx * step; // desliza rente aos móveis
  if (stuck || !blocked(me.x, me.z + dz * step)) me.z += dz * step;
  me.ry = Math.atan2(dx, dz);
}

// quem está na vez fica de pé atrás da branca, fora da mesa
export function atTable(cue, angle) {
  const dx = -Math.cos(angle), dz = -Math.sin(angle);
  let t = 0.6;
  while (t < 4 && Math.abs(cue.x + dx * t) < 1.5 && Math.abs(cue.z + dz * t) < 0.95) t += 0.05;
  return { x: cue.x + dx * t, z: cue.z + dz * t, ry: Math.atan2(-dx, -dz), moving: false, sit: -1 };
}

export const pose = () => ({ chalks: me.chalks ?? 0, look: me.chosen, x: me.x, z: me.z, ry: me.ry, moving: me.moving, sit: me.sit, smoking: me.smoking, drink: me.drink, sips: me.sips, ficha: !!me.ficha, gesture: me.gesture ?? 0, gid: me.gid ?? 0, tipsy: Math.round(me.tipsy * 100) / 100 });

export function updatePeople(dt) {
  // a tontura chega aos poucos e passa devagar (uns 4 minutos por rodada)
  sinceDrink += dt;
  if (sinceDrink > 60) booze = Math.max(0, booze - dt / 240); // só começa a passar um minuto depois do último gole
  const target = booze >= 0.98 ? Math.min(1, 0.3 + (booze - 1) * 0.7) : 0;
  me.tipsy += Math.max(-dt * 0.02, Math.min(dt * 0.035, target - me.tipsy));
  for (const p of others.values()) {
    const k = Math.min(1, dt * 12), { x, z, ry } = p.to;
    p.x += (x - p.x) * k; p.z += (z - p.z) * k;
    p.ry += Math.atan2(Math.sin(ry - p.ry), Math.cos(ry - p.ry)) * k;
    animate(p, dt);
    // ninguém tampa a câmera de perto
    p.root.visible = Math.hypot(camera.position.x - p.x, camera.position.z - p.z) > 0.55 || camera.position.y > 1.1;
  }
  const first = walk.on && walk.first;
  if (walk.on) animate(me, dt, first);
  else animate(me, dt);
  me.root.visible = walk.on;
  me.head.visible = !first; // em primeira pessoa você não vê a própria cabeça
  for (let i = puffs.length - 1; i >= 0; i--) {
    const f = puffs[i];
    f.age += dt;
    f.mesh.position.y += dt * 0.16; f.mesh.scale.setScalar(1 + f.age * 2.2); f.mesh.material.opacity = 0.45 * (1 - f.age / 2.2);
    if (f.age > 2.2) { scene.remove(f.mesh); f.mesh.material.dispose(); puffs.splice(i, 1); }
  }
}
