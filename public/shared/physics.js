// Física de sinuca em 3D. Unidades: metros, segundos. y para cima, pano em y=0.
export const R = 0.028575;
export const TABLE = { L: 2.24, W: 1.12 };
const HL = TABLE.L / 2, HW = TABLE.W / 2, G = 9.81, M = 0.17, M_CUE = 0.54;
const I = 0.4 * M * R * R;
const MU_SLIDE = 0.2, MU_ROLL = 0.012, MU_SPIN = 0.012;
const E_BALL = 0.95, E_CUSHION = 0.82, MU_CUSHION = 0.2, E_SLATE = 0.5;
export const NOSE = 1.27 * R; // altura do bico da tabela

export const POCKETS = [];
for (const sx of [-1, 1]) for (const sz of [-1, 1]) POCKETS.push({ x: sx * (HL + 0.015), z: sz * (HW + 0.015), r: 0.065 });
for (const sz of [-1, 1]) POCKETS.push({ x: 0, z: sz * (HW + 0.045), r: 0.062 });

// Tabelas como segmentos [x1,z1,x2,z2], incluindo os bicos das caçapas
export const CUSHIONS = (() => {
  const s = [], cg = 0.082, sg = 0.065;
  const c = Math.cos(38 * Math.PI / 180) * 0.06, d = Math.sin(38 * Math.PI / 180) * 0.06;
  const a = Math.sin(14 * Math.PI / 180) * 0.05, b = Math.cos(14 * Math.PI / 180) * 0.05;
  for (const sz of [-1, 1]) for (const sx of [-1, 1]) {
    s.push([sx * sg, sz * HW, sx * (HL - cg), sz * HW]);
    s.push([sx * (HL - cg), sz * HW, sx * (HL - cg + c), sz * (HW + d)]);
    s.push([sx * sg, sz * HW, sx * (sg - a), sz * (HW + b)]);
  }
  for (const sx of [-1, 1]) {
    s.push([sx * HL, -(HW - cg), sx * HL, HW - cg]);
    for (const sz of [-1, 1]) s.push([sx * HL, sz * (HW - cg), sx * (HL + d), sz * (HW - cg + c)]);
  }
  return s;
})();

export function makeBall(n, x, z) {
  return { n, x, y: R, z, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, in: true };
}

export function isMoving(balls) {
  return balls.some(b => b.in && (b.vx || b.vy || b.vz || b.wx || b.wy || b.wz || b.y > R));
}

// Impacto com a ardósia (quique)
function slateBounce(b) {
  b.y = R;
  const vn = -b.vy;
  const ux = b.vx + b.wz * R, uz = b.vz - b.wx * R, u = Math.hypot(ux, uz);
  let out = vn * E_SLATE;
  if (out < 0.12) out = 0;
  if (u > 1e-9) {
    const jt = Math.min(MU_SLIDE * M * (vn + out), (2 / 7) * M * u);
    const jx = -jt * ux / u, jz = -jt * uz / u;
    b.vx += jx / M; b.vz += jz / M;
    b.wx += -R * jz / I; b.wz += R * jx / I;
  }
  b.vy = out;
}

function integrate(b, dt) {
  if (b.y > R + 1e-6 || b.vy > 0) {
    b.vy -= G * dt;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    if (b.y <= R && b.vy < 0) slateBounce(b);
    return;
  }
  const ux = b.vx + b.wz * R, uz = b.vz - b.wx * R, u = Math.hypot(ux, uz);
  b.y = R; b.vy = 0;
  if (u > 1e-4) { // deslizando
    if (u <= 3.5 * MU_SLIDE * G * dt) {
      b.vx -= ux * 2 / 7; b.vz -= uz * 2 / 7;
      b.wx = b.vz / R; b.wz = -b.vx / R;
    } else {
      const ax = -MU_SLIDE * G * ux / u, az = -MU_SLIDE * G * uz / u;
      b.vx += ax * dt; b.vz += az * dt;
      b.wx += -2.5 / R * az * dt; b.wz += 2.5 / R * ax * dt;
    }
  } else { // rolando
    const v = Math.hypot(b.vx, b.vz), dv = MU_ROLL * G * dt;
    const k = v > dv ? (v - dv) / v : 0;
    b.vx *= k; b.vz *= k;
    b.wx = b.vz / R; b.wz = -b.vx / R;
  }
  const ds = 2.5 * MU_SPIN * G / R * dt;
  b.wy = Math.abs(b.wy) > ds ? b.wy - Math.sign(b.wy) * ds : 0;
  b.x += b.vx * dt; b.z += b.vz * dt;
}

function cushion(b, s, onHit) {
  const sx = s[2] - s[0], sz = s[3] - s[1];
  let t = ((b.x - s[0]) * sx + (b.z - s[1]) * sz) / (sx * sx + sz * sz);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = b.x - (s[0] + sx * t), dz = b.z - (s[1] + sz * t), dy = b.y - NOSE;
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 >= R * R || d2 < 1e-12) return;
  const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d;
  b.x += nx * (R - d); b.z += nz * (R - d);
  if (ny > 0) b.y += ny * (R - d);
  const vn = b.vx * nx + b.vy * ny + b.vz * nz;
  if (vn >= 0) return;
  const jn = -(1 + E_CUSHION) * M * vn;
  const rx = -nx * R, ry = -ny * R, rz = -nz * R;
  let cx = b.vx + b.wy * rz - b.wz * ry, cy = b.vy + b.wz * rx - b.wx * rz, cz = b.vz + b.wx * ry - b.wy * rx;
  const cn = cx * nx + cy * ny + cz * nz;
  cx -= cn * nx; cy -= cn * ny; cz -= cn * nz;
  const u = Math.hypot(cx, cy, cz);
  let jx = jn * nx, jy = jn * ny, jz = jn * nz;
  if (u > 1e-9) {
    // o atrito age primeiro ao longo da tabela (efeito lateral); o que sobra, na outra direção
    const hl = Math.hypot(nx, nz) || 1, hx = -nz / hl, hz = nx / hl;
    const along = cx * hx + cz * hz, max = MU_CUSHION * jn;
    const ja = -Math.sign(along) * Math.min(max, (2 / 7) * M * Math.abs(along));
    const ox = cx - along * hx, oz = cz - along * hz, other = Math.hypot(ox, cy, oz);
    const jo = other > 1e-9 ? Math.min(max - Math.abs(ja), (2 / 7) * M * other) / other : 0;
    const tx = ja * hx - jo * ox, ty = -jo * cy, tz = ja * hz - jo * oz;
    jx += tx; jy += ty; jz += tz;
    b.wx += (ry * tz - rz * ty) / I; b.wy += (rz * tx - rx * tz) / I; b.wz += (rx * ty - ry * tx) / I;
  }
  b.vx += jx / M; b.vy += jy / M; b.vz += jz / M;
  if (b.y <= R + 1e-6 && b.vy < 0) { b.vy *= 0.5; slateBounce(b); }
  onHit?.('cushion', -vn, b);
}

function collide(a, b, onHit) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d2 = dx * dx + dy * dy + dz * dz;
  if (d2 >= 4 * R * R || d2 < 1e-12) return;
  const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d, push = (2 * R - d) / 2;
  a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
  if (ny > 0) b.y += 2 * ny * push; else a.y -= 2 * ny * push;
  const vn = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny + (a.vz - b.vz) * nz;
  if (vn <= 0) return;
  // velocidade relativa das superfícies no ponto de contato
  const rx = nx * R, ry = ny * R, rz = nz * R;
  const ox = a.wx + b.wx, oy = a.wy + b.wy, oz = a.wz + b.wz;
  let cx = a.vx - b.vx + oy * rz - oz * ry, cy = a.vy - b.vy + oz * rx - ox * rz, cz = a.vz - b.vz + ox * ry - oy * rx;
  const cn = cx * nx + cy * ny + cz * nz;
  cx -= cn * nx; cy -= cn * ny; cz -= cn * nz;
  const u = Math.hypot(cx, cy, cz);
  const jn = (1 + E_BALL) * M * vn / 2;
  let jx = jn * nx, jy = jn * ny, jz = jn * nz;
  if (u > 1e-9) {
    const mu = 0.01 + 0.108 * Math.exp(-1.088 * u);
    const jt = Math.min(mu * jn, M * u / 7);
    const tx = jt * cx / u, ty = jt * cy / u, tz = jt * cz / u;
    jx += tx; jy += ty; jz += tz;
    const wx = -(ry * tz - rz * ty) / I, wy = -(rz * tx - rx * tz) / I, wz = -(rx * ty - ry * tx) / I;
    a.wx += wx; a.wy += wy; a.wz += wz; b.wx += wx; b.wy += wy; b.wz += wz;
  }
  a.vx -= jx / M; a.vy -= jy / M; a.vz -= jz / M;
  b.vx += jx / M; b.vy += jy / M; b.vz += jz / M;
  for (const o of [a, b]) if (o.y <= R + 1e-6 && o.vy < 0) slateBounce(o);
  onHit?.('ball', vn, a, b);
}

function remove(b) { b.in = false; b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0; }

export function step(balls, dt, onHit) {
  for (const b of balls) if (b.in && (b.vx || b.vy || b.vz || b.wx || b.wy || b.wz || b.y > R)) integrate(b, dt);
  for (let i = 0; i < balls.length; i++) {
    const a = balls[i];
    if (!a.in) continue;
    const am = a.vx || a.vy || a.vz;
    for (let j = i + 1; j < balls.length; j++) {
      const b = balls[j];
      if (b.in && (am || b.vx || b.vy || b.vz)) collide(a, b, onHit);
    }
  }
  for (const b of balls) {
    if (!b.in || !(b.vx || b.vz || b.vy)) continue;
    if (Math.abs(b.x) < HL - R && Math.abs(b.z) < HW - R) continue;
    for (const p of POCKETS) {
      if (b.y < 3 * R && (b.x - p.x) ** 2 + (b.z - p.z) ** 2 < p.r * p.r) { remove(b); onHit?.('pocket', 1, b); break; }
    }
    if (!b.in) continue;
    for (const s of CUSHIONS) cushion(b, s, onHit);
    if (Math.abs(b.x) > HL + 0.075 || Math.abs(b.z) > HW + 0.075) { b.lost = [b.vx, b.vy, b.vz]; remove(b); onHit?.('off', 1, b); }
  }
}

// Tacada. angle: direção no plano; power: velocidade do taco (m/s); side/top: ponto de contato (-0.5..0.5);
// elev: inclinação do taco (graus).
export function strike(cue, { angle, power, side = 0, top = 0, elev = 0, chalk = true }) {
  const off = Math.hypot(side, top);
  const miscue = off > (chalk ? 0.52 : 0.35); // sem giz o taco escorrega bem mais cedo
  if (miscue) { power *= 0.3; side *= 0.3; top *= 0.3; }
  const phi = elev * Math.PI / 180;
  const a = angle - side * 0.08; // desvio da branca ao bater de lado ("squirt")
  const dx = Math.cos(a), dz = Math.sin(a);
  const c = [dx * Math.cos(phi), -Math.sin(phi), dz * Math.cos(phi)];
  const s = [-dz, 0, dx];
  const up = [dx * Math.sin(phi), Math.cos(phi), dz * Math.sin(phi)];
  const depth = Math.sqrt(Math.max(0, 1 - side * side - top * top));
  const r = [0, 1, 2].map(i => R * (side * s[i] + top * up[i] - depth * c[i]));
  const v = power * 1.7 / (1 + M / M_CUE + 2.5 * (side * side + top * top));
  const J = M * v, j = c.map(k => k * J);
  cue.vx = j[0] / M; cue.vy = j[1] / M; cue.vz = j[2] / M;
  cue.wx = (r[1] * j[2] - r[2] * j[1]) / I;
  cue.wy = (r[2] * j[0] - r[0] * j[2]) / I;
  cue.wz = (r[0] * j[1] - r[1] * j[0]) / I;
  if (!chalk) { cue.wx *= 0.7; cue.wy *= 0.7; cue.wz *= 0.7; } // e pega menos efeito
  if (cue.vy < 0) slateBounce(cue);
  return { miscue };
}
