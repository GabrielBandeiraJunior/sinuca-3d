// o bot anda de verdade até o lugar da tacada, contornando a mesa
const REST = { x: 2.3, z: -1.5, ry: -1 }, SPEED = 1.5; // m/s
const CORNERS = [[-1.58, -1.02], [1.58, -1.02], [1.58, 1.02], [-1.58, 1.02]].map(([x, z]) => ({ x, z }));

let pos = { ...REST };
export const bot = { ready: false }; // ready: já chegou e pode tacar
export const reset = () => { pos = { ...REST }; bot.ready = false; };

// o trecho passa por cima da mesa?
function crosses(a, b) {
  for (let i = 1; i < 24; i++) {
    const t = i / 24;
    if (Math.abs(a.x + (b.x - a.x) * t) < 1.42 && Math.abs(a.z + (b.z - a.z) * t) < 0.87) return true;
  }
  return false;
}
// próximo ponto do caminho mais curto pelos cantos da mesa
function next(goal) {
  const nodes = [goal, ...CORNERS], cost = nodes.map((_, i) => i ? Infinity : 0), towards = [], done = new Set();
  while (done.size < nodes.length) {
    let i = -1;
    nodes.forEach((_, k) => { if (!done.has(k) && (i < 0 || cost[k] < cost[i])) i = k; });
    done.add(i);
    nodes.forEach((n, k) => {
      const c = cost[i] + Math.hypot(n.x - nodes[i].x, n.z - nodes[i].z);
      if (!done.has(k) && c < cost[k] && !crosses(n, nodes[i])) { cost[k] = c; towards[k] = i; }
    });
  }
  let best = goal, short = crosses(pos, goal) ? Infinity : Math.hypot(goal.x - pos.x, goal.z - pos.z);
  CORNERS.forEach((c, i) => {
    const far = Math.hypot(c.x - pos.x, c.z - pos.z), total = far + cost[i + 1];
    if (far > 0.04 && total < short - 0.001 && !crosses(pos, c)) { short = total; best = c; }
  });
  return best;
}
// spot: onde tacar (null: espera onde está, ou volta para o canto se "rest")
export function step(dt, spot, rest) {
  const goal = spot ?? (rest ? REST : pos), to = next(goal), dx = to.x - pos.x, dz = to.z - pos.z, d = Math.hypot(dx, dz);
  const move = Math.min(d, SPEED * dt), moving = d > 0.02;
  if (moving) pos = { x: pos.x + dx / d * move, z: pos.z + dz / d * move, ry: Math.atan2(dx, dz) };
  else if (spot || rest) pos.ry = goal.ry;
  bot.ready = !!spot && Math.hypot(spot.x - pos.x, spot.z - pos.z) < 0.03;
  return { x: pos.x, z: pos.z, ry: pos.ry, moving };
}
