// Bola que sai da mesa: continua voando, quica no chão de madeira, rola e bate nas paredes e móveis
import { scene, ballMeshes } from './scene.js';
import { obstacles } from './bar.js';
import { TABLE, R } from './shared/physics.js';
import { play } from './sound.js';

const FLOOR = -0.8, RAIL_Y = 0.043, OUT_X = TABLE.L / 2 + 0.17, OUT_Z = TABLE.W / 2 + 0.17;
const flying = [];

export function dropBall(b) {
  const [vx = 0, vy = 0, vz = 0] = b.lost ?? [];
  const mesh = ballMeshes[b.n].clone();
  mesh.position.set(b.x, b.y, b.z); mesh.visible = true; scene.add(mesh);
  // saiu passando por cima da tabela: garante que siga para fora da mesa
  const side = Math.abs(b.x) / OUT_X > Math.abs(b.z) / OUT_Z, out = Math.sign(side ? b.x : b.z) || 1;
  const f = { mesh, vx, vy: Math.max(vy, 0.5), vz, age: 0 };
  if (side) f.vx = out * Math.max(0.7, Math.abs(vx)); else f.vz = out * Math.max(0.7, Math.abs(vz));
  flying.push(f);
}
export function clearBalls() { for (const f of flying) scene.remove(f.mesh); flying.length = 0; }

export function updateFloorBalls(dt) {
  for (let i = flying.length - 1; i >= 0; i--) {
    const f = flying[i], p = f.mesh.position;
    if ((f.age += dt) > 9) { scene.remove(f.mesh); flying.splice(i, 1); continue; }
    for (let n = 0; n < 4; n++) { // passos curtos, para não atravessar o chão
      const h = dt / 4, over = Math.abs(p.x) < OUT_X && Math.abs(p.z) < OUT_Z, ground = (over ? RAIL_Y : FLOOR) + R;
      f.vy -= 9.81 * h; p.x += f.vx * h; p.y += f.vy * h; p.z += f.vz * h;
      if (p.y < ground && (!over || p.y > ground - 0.05)) {
        p.y = ground;
        if (f.vy < -0.35) { // quique: som proporcional à pancada
          play('slate', -f.vy * 1.4, p.x, p.z);
          f.vy *= -0.62; f.vx *= 0.88; f.vz *= 0.88;
        } else { // rolando: perde velocidade aos poucos
          f.vy = 0;
          const k = Math.max(0, 1 - 0.5 * h / (Math.hypot(f.vx, f.vz) + 0.05));
          f.vx *= k; f.vz *= k;
        }
      }
      let hit = 0;
      if (Math.abs(p.x) > 4.55) { p.x = Math.sign(p.x) * 4.55; hit = Math.abs(f.vx); f.vx *= -0.6; }
      if (Math.abs(p.z) > 3.95) { p.z = Math.sign(p.z) * 3.95; hit = Math.abs(f.vz); f.vz *= -0.6; }
      if (p.y < 0 && !over) for (const o of obstacles) { // pés de mesa, cadeiras e balcão
        if (o.r) {
          const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), min = o.r + R;
          if (d >= min || !d) continue;
          const nx = dx / d, nz = dz / d, into = f.vx * nx + f.vz * nz;
          p.x = o.x + nx * min; p.z = o.z + nz * min;
          if (into < 0) { f.vx -= 1.6 * into * nx; f.vz -= 1.6 * into * nz; hit = -into; }
        }
      }
      if (hit > 0.3) play('cushion', hit, p.x, p.z);
    }
    const speed = Math.hypot(f.vx, f.vz);
    if (speed > 0.01) f.mesh.rotateOnWorldAxis(f.mesh.position.clone().set(f.vz / speed, 0, -f.vx / speed), speed * dt / R);
  }
}
