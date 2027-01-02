// área onde a branca pode ser colocada quando está na mão: da linha até a tabela de trás
import * as THREE from './vendor/three.module.js';
import { scene } from './scene.js';
import { R, TABLE } from './shared/physics.js';
import { HEAD_X, BAULK_X, D_RADIUS } from './shared/variants.js';

const zones = {};
function build(kind) {
  const group = new THREE.Group();
  const paint = opacity => new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
  const flat = (geometry, x, opacity) => {
    const m = new THREE.Mesh(geometry.rotateX(-Math.PI / 2), paint(opacity));
    m.position.set(x, 0.004, 0); m.raycast = () => {}; m.userData.skip = m.userData.fine = true; group.add(m);
  };
  const line = x => flat(new THREE.PlaneGeometry(0.008, TABLE.W - R), x, 0.85);
  const rect = (from, to) => flat(new THREE.PlaneGeometry(to - from, TABLE.W - R), (from + to) / 2, 0.16);
  if (kind === 'd') { // o D do snooker
    flat(new THREE.CircleGeometry(D_RADIUS, 32, Math.PI / 2, Math.PI), BAULK_X, 0.22); line(BAULK_X);
  } else if (kind === 'all') rect(-TABLE.L / 2 + R / 2, TABLE.L / 2 - R / 2);
  else { rect(-TABLE.L / 2, HEAD_X); line(HEAD_X); }
  scene.add(group);
  return group;
}
export function show(on, state) {
  const kind = state.free ? 'all' : state.game === 'snooker' ? 'd' : state.anywhere ? 'all' : 'line';
  if (on) zones[kind] ??= build(kind);
  for (const [key, zone] of Object.entries(zones)) zone.visible = on && key === kind;
}
// onde o texto manda pôr a branca
export const where = state => state.game === 'snooker' && !state.free ? 'dentro do D' : state.free || state.anywhere ? 'em qualquer lugar da mesa' : 'atrás da linha';
