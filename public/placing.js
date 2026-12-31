// área onde a branca pode ser colocada quando está na mão: da linha até a tabela de trás
import * as THREE from './vendor/three.module.js';
import { scene } from './scene.js';
import { R, TABLE } from './shared/physics.js';

let zone = null;
function build(headX) {
  const from = -TABLE.L / 2, width = headX - from, group = new THREE.Group();
  const paint = opacity => new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity, depthWrite: false });
  const flat = (w, d, x, opacity) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), paint(opacity));
    m.position.set(x, 0.004, 0); m.raycast = () => {}; m.userData.skip = true; group.add(m);
  };
  flat(width, TABLE.W - R, from + width / 2, 0.16);
  flat(0.008, TABLE.W - R, headX, 0.85); // a linha
  scene.add(group);
  return group;
}
export function show(on, headX) {
  if (!zone && on) zone = build(headX);
  if (zone) zone.visible = on;
}
