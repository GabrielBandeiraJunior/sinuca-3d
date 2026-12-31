// Giz: fica na borda da mesa, vai para a mão com o botão direito e deixa a ponta do taco azul
import * as THREE from './vendor/three.module.js';
import { scene, cueStick, tipMat, RAIL_Z } from './scene.js';
import { R } from './shared/physics.js';
import { surface } from './frames.js';

export const chalk = { held: false, shots: 0 };

const cube = new THREE.Group();
const paper = new THREE.MeshStandardMaterial({ color: 0x1e5aa8, roughness: 0.8, emissive: 0x0a1f3d });
const powder = new THREE.MeshStandardMaterial({ color: 0x55a7f0, roughness: 1, emissive: 0x17446e });
cube.add(new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.026, 0.028), paper));
const top = new THREE.Mesh(new THREE.CircleGeometry(0.009, 16).rotateX(-Math.PI / 2), powder);
top.position.y = 0.0133; cube.add(top);
cube.position.set(0.45, 0.056, RAIL_Z);
scene.add(cube);
// área de clique bem maior que o cubo, para acertar de longe
const hit = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.11), new THREE.MeshBasicMaterial({ visible: false }));
hit.position.copy(cube.position); scene.add(hit);
cube.userData.skip = hit.userData.skip = cueStick.userData.skip = true;

// arrasta o giz para qualquer superfície virada para cima
export function dragChalk(e) {
  const s = surface(e);
  if (!s || s.normal.y < 0.7) return;
  cube.position.copy(s.point).y += 0.013;
  hit.position.copy(cube.position);
}
// o taco não atravessa o giz: levanta até passar por cima
export function overCube(cue, angle, elev) {
  if (chalk.held) return elev;
  const from = new THREE.Vector3(cue.x, cue.y, cue.z), near = new THREE.Vector3(), line = new THREE.Line3();
  for (let e = elev; e < 70; e++) {
    const phi = e * Math.PI / 180, back = new THREE.Vector3(-Math.cos(angle) * Math.cos(phi), Math.sin(phi), -Math.sin(angle) * Math.cos(phi));
    line.start.copy(from).addScaledVector(back, R); line.end.copy(from).addScaledVector(back, 1.45);
    if (line.closestPointToPoint(cube.position, true, near).distanceTo(cube.position) > 0.03) return e;
  }
  return elev;
}

const paint = () => {
  tipMat.color.set(chalk.shots ? 0x2f9bff : 0x8a6440);
  tipMat.emissive.set(chalk.shots ? 0x0d4a8a : 0x000000);
};
export const hold = on => { chalk.held = on; cube.visible = !on; };
export const overChalk = ray => ray.intersectObject(hit).length > 0;
export const chalked = () => { chalk.shots = 4; paint(); hold(false); };
export const usedTip = () => { if (chalk.shots) { chalk.shots--; paint(); } };
paint();
