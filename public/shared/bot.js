// Bot: mira pela "bola fantasma" e, no médio/difícil, testa as tacadas na própria física
import { R, TABLE, POCKETS } from './physics.js';
import { playShot, cloneState, place, canPlace, groupOf } from './game.js';
import { legal, randomSpot, FOOT_X } from './variants.js';

const LEVELS = {
  facil: { noise: 2.2, cands: 3, powers: [1.6, 2.6], tops: [0], random: true },
  medio: { noise: 0.6, cands: 6, powers: [1.3, 2.2, 3.4], tops: [0], random: false },
  dificil: { noise: 0.08, cands: 10, powers: [1, 1.6, 2.4, 3.4], tops: [-0.3, 0, 0.3], random: false },
};
const AIM_POCKETS = POCKETS.map(p => ({ x: p.x * 0.985, z: p.z - Math.sign(p.z) * (p.x ? 0.02 : 0.045) }));

const targets = (s, seat) => {
  if (s.game && s.game !== 'bola8') return legal(s);
  const g = s.groups[seat], on = s.balls.filter(b => b.in && b.n);
  if (!g) return on.filter(b => b.n !== 8);
  const mine = on.filter(b => groupOf(b.n) === g);
  return mine.length ? mine : on.filter(b => b.n === 8);
};

function blocked(s, ax, az, bx, bz, skip) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  return s.balls.some(b => {
    if (!b.in || skip.includes(b.n)) return false;
    const t = Math.max(0, Math.min(1, ((b.x - ax) * dx + (b.z - az) * dz) / l2));
    return Math.hypot(b.x - ax - dx * t, b.z - az - dz * t) < 2 * R * 0.98;
  });
}

function candidates(s, seat) {
  const c = s.balls[0], list = [];
  for (const o of targets(s, seat)) for (const p of AIM_POCKETS) {
    const px = p.x - o.x, pz = p.z - o.z, d2 = Math.hypot(px, pz);
    const gx = o.x - px / d2 * 2 * R, gz = o.z - pz / d2 * 2 * R;
    const d1 = Math.hypot(gx - c.x, gz - c.z);
    const cut = ((gx - c.x) * px + (gz - c.z) * pz) / (d1 * d2);
    if (cut < 0.3 || blocked(s, c.x, c.z, gx, gz, [0, o.n]) || blocked(s, o.x, o.z, p.x, p.z, [0, o.n])) continue;
    list.push({ angle: Math.atan2(gz - c.z, gx - c.x), score: cut * cut / (0.4 + d1 + d2), cut });
  }
  return list.sort((a, b) => b.score - a.score);
}

// nota do resultado de uma tacada simulada
function rate(before, after, seat) {
  if (after.winner !== null) return after.winner === seat ? 1000 : -1000;
  const count = (s, who) => targets(s, who).length;
  let v = after.turn === seat ? 100 : 0;
  if (after.msg.startsWith('Falta')) v -= 150;
  if (after.score) v += 15 * (after.score[seat] - before.score[seat] - after.score[1 - seat] + before.score[1 - seat]);
  if (after.groups[seat]) v += 20 * (count(after, 1 - seat) - count(after, seat));
  const next = candidates(after, after.turn)[0];
  v += (after.turn === seat ? 60 : -60) * Math.min(1, next?.score ?? 0);
  return v;
}

function placeCue(s, seat) {
  let best = null;
  for (let i = 0; i < 40; i++) {
    const { x, z } = randomSpot(s);
    if (!canPlace(s, x, z)) continue;
    place(s, x, z);
    const score = candidates(s, seat)[0]?.score ?? 0;
    if (!best || score > best.score) best = { x, z, score };
  }
  if (best) place(s, best.x, best.z);
  return best;
}

export function chooseShot(state, level = 'medio') {
  const cfg = LEVELS[level], seat = state.turn, s = cloneState(state);
  const spot = s.inHand && !s.breakShot ? placeCue(s, seat) : null;
  const jitter = () => (Math.random() - 0.5) * 2 * cfg.noise * Math.PI / 180;
  const make = (angle, power, top = 0) => ({ angle, power, side: 0, top, elev: 0 });
  let shot;
  if (s.breakShot) {
    const c = s.balls[0];
    // saída no snooker: de leve na vermelha da ponta, para não abrir o jogo ao adversário
    shot = s.game === 'snooker' ? make(Math.atan2(s.balls[15].z - c.z, s.balls[15].x - c.x), 2.4)
      : make(Math.atan2(-c.z, FOOT_X - c.x), level === 'facil' ? 3 : 4.6);
  } else {
    const list = candidates(s, seat).slice(0, cfg.cands);
    if (cfg.random && list.length) {
      shot = make(list[Math.random() * list.length | 0].angle, cfg.powers[Math.random() * cfg.powers.length | 0]);
    } else {
      const tries = [];
      for (const k of list) for (const power of cfg.powers) for (const top of cfg.tops) tries.push(make(k.angle, power, top));
      let bestV = -Infinity;
      const attempt = t => {
        const sim = cloneState(s);
        playShot(sim, t, 1 / 800);
        const v = rate(s, sim, seat);
        if (v > bestV) { bestV = v; shot = t; }
      };
      tries.forEach(attempt);
      if (bestV < 50) { // nada encaçapa: procura um toque legal ou uma defesa
        const c = s.balls[0];
        for (const o of targets(s, seat)) for (const off of [-1.6, 0, 1.6]) {
          const d = Math.hypot(o.x - c.x, o.z - c.z);
          attempt(make(Math.atan2(o.z - c.z, o.x - c.x) + off * R / d, level === 'dificil' ? 1.2 : 1.8));
        }
        if (level === 'dificil') for (let i = 0; i < 80; i++) attempt(make(Math.random() * Math.PI * 2, 1 + Math.random() * 2.5));
      }
    }
    if (!shot) shot = make(Math.random() * Math.PI * 2, 2);
  }
  shot.angle += jitter();
  return { spot, shot };
}
