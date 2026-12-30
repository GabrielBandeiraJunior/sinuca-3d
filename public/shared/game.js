// Estado da partida e regras (bola 8 com bola de castigo)
import { R, TABLE, makeBall, strike, step, isMoving } from './physics.js';

export const HEAD_X = -TABLE.L / 4, FOOT_X = TABLE.L / 4;
export const groupOf = n => n >= 1 && n <= 7 ? 'lisas' : n >= 9 ? 'listradas' : null;

export function newState(first = 0) {
  const balls = [makeBall(0, HEAD_X, 0)];
  const rows = [[1], [9, 2], [10, 8, 3], [11, 4, 12, 5], [13, 6, 14, 7, 15]];
  rows.forEach((row, i) => row.forEach((n, k) => balls.push(makeBall(n,
    FOOT_X + i * (2 * R * 0.866 + 0.0004),
    (k - i / 2) * (2 * R + 0.0004)))));
  balls.sort((a, b) => a.n - b.n);
  return { balls, turn: first, groups: [null, null], inHand: true, breakShot: true, winner: null, msg: 'Saída: posicione a branca e jogue.' };
}

export function canPlace(state, x, z) {
  const lim = TABLE.L / 2 - R;
  return Number.isFinite(x) && Number.isFinite(z) && x >= -lim && x <= HEAD_X && Math.abs(z) <= TABLE.W / 2 - R
    && state.balls.every(b => !b.in || b.n === 0 || Math.hypot(b.x - x, b.z - z) >= 2 * R);
}

export function place(state, x, z) {
  if (!state.inHand || !canPlace(state, x, z)) return false;
  Object.assign(state.balls[0], makeBall(0, x, z));
  return true;
}

const left = (state, g) => state.balls.filter(b => b.in && groupOf(b.n) === g);

function freeSpot(state, x) {
  for (let i = 0; i < 400; i++) {
    const px = x + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.006;
    if (state.balls.every(b => !b.in || Math.hypot(b.x - px, b.z) >= 2 * R)) return px;
  }
  return x;
}
const respot = (state, n) => Object.assign(state.balls[n], makeBall(n, freeSpot(state, FOOT_X), 0));

// Primeira bola que a linha de mira atinge, e o quanto "em cheio" (0..1)
export function aimedBall(state, angle) {
  const c = state.balls[0], dx = Math.cos(angle), dz = Math.sin(angle);
  let best = null;
  for (const b of state.balls) {
    if (!b.in || b.n === 0) continue;
    const rx = b.x - c.x, rz = b.z - c.z, along = rx * dx + rz * dz, perp = Math.abs(rx * dz - rz * dx);
    if (along <= 0 || perp >= 2 * R) continue;
    const t = along - Math.sqrt(4 * R * R - perp * perp);
    if (!best || t < best.t) best = { n: b.n, t, full: 1 - perp / (2 * R) };
  }
  return best;
}

// Prepara a tacada: aplica o golpe e devolve o "registro" preenchido durante a simulação
export function beginShot(state, shot) {
  const aim = aimedBall(state, shot.angle);
  const g = state.groups[state.turn];
  const rec = {
    first: null, pocketed: [], off: [],
    doubleHit: !!aim && aim.t < 0.003 && aim.full > 0.3,
    intent: !!aim && !!g && groupOf(aim.n) !== null && groupOf(aim.n) !== g && aim.full >= 0.5,
    onBlack: !!g && left(state, g).length === 0,
  };
  rec.hit = (type, v, a, b) => {
    if (type === 'ball' && rec.first === null && (a.n === 0 || b.n === 0)) rec.first = a.n || b.n;
    if (type === 'pocket') rec.pocketed.push(a.n);
    if (type === 'off') rec.off.push(a.n);
  };
  strike(state.balls[0], shot);
  return rec;
}

export function endShot(state, rec) {
  const me = state.turn, op = 1 - me, isBreak = state.breakShot;
  const { first, pocketed, off } = rec;
  const down = [...pocketed, ...off];
  const cueDown = down.includes(0), black = down.includes(8);
  state.breakShot = false;
  state.inHand = false;
  for (const b of state.balls) b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0;
  const g = state.groups[me];
  const name = i => `Jogador ${i + 1}`;
  const finish = (w, why) => { state.winner = w; state.msg = `${name(w)} venceu: ${why}`; return state; };

  if (black) {
    if (isBreak) respot(state, 8);
    else if (cueDown) return finish(op, 'preta e branca caíram juntas.');
    else if (pocketed.includes(8)) {
      if (rec.onBlack && first === 8 && !rec.doubleHit) return finish(me, 'preta encaçapada!');
      return finish(op, 'preta caiu antes da hora.');
    } else respot(state, 8);
  }

  let foul = null;
  if (cueDown) foul = 'branca encaçapada';
  else if (first === null) foul = 'não acertou nenhuma bola';
  else if (rec.doubleHit) foul = 'bi-toque';
  else if (g && first === 8 && !rec.onBlack) foul = 'bateu primeiro na preta';
  else if (!g && first === 8 && !isBreak) foul = 'bateu primeiro na preta';
  else if (g && first !== 8 && groupOf(first) !== g) foul = rec.intent ? 'acertou de propósito bola do adversário' : 'acertou bola do adversário';
  else if (g && down.some(n => groupOf(n) && groupOf(n) !== g)) foul = 'derrubou bola do adversário';
  else if (off.length) foul = 'bola fora da mesa';

  for (const n of off) if (n !== 0 && n !== 8) respot(state, n);

  let keep = false;
  if (!foul) {
    const legal = pocketed.find(n => groupOf(n));
    if (!g && legal) {
      state.groups[me] = groupOf(legal);
      state.groups[op] = groupOf(legal) === 'lisas' ? 'listradas' : 'lisas';
    }
    keep = pocketed.some(n => groupOf(n) && groupOf(n) === state.groups[me]);
  }

  if (cueDown) {
    state.inHand = true;
    Object.assign(state.balls[0], makeBall(0, HEAD_X, 0));
    for (let z = 0; !canPlace(state, state.balls[0].x, state.balls[0].z) && z < 200; z++) {
      state.balls[0].x = HEAD_X - (z % 20) * 0.03;
      state.balls[0].z = (Math.floor(z / 20) - 5) * 0.06;
    }
  }

  let penaltyText = '';
  if (foul && state.groups[op]) {
    const intentional = rec.intent && groupOf(first) === state.groups[op];
    const theirs = left(state, state.groups[op]).sort((a, b) => a.n - b.n);
    if (intentional && theirs.length === 1) return finish(op, 'falta proposital com o adversário na última bola.');
    const removed = theirs.slice(0, intentional ? 2 : 1);
    removed.forEach(b => { b.in = false; });
    if (removed.length) penaltyText = ` Castigo: sai a bola ${removed.map(b => b.n).join(' e ')}.`;
  }

  if (!keep) state.turn = op;
  state.msg = foul ? `Falta: ${foul}.${penaltyText} Vez do ${name(state.turn)}.`
    : keep ? `Boa! ${name(state.turn)} continua.` : `Vez do ${name(state.turn)}.`;
  return state;
}

// Joga a tacada inteira de uma vez (servidor, bot e testes)
export function playShot(state, shot, dt = 1 / 2000) {
  const rec = beginShot(state, shot);
  let t = 0;
  while (isMoving(state.balls) && t < 30) { step(state.balls, dt, rec.hit); t += dt; }
  endShot(state, rec);
  return { rec, time: t };
}

export const cloneState = s => ({ ...s, groups: [...s.groups], balls: s.balls.map(b => ({ ...b })) });

export function validShot(s) {
  return !!s && ['angle', 'power', 'side', 'top', 'elev'].every(k => Number.isFinite(s[k]))
    && s.power > 0 && s.power <= 6 && Math.abs(s.side) <= 0.6 && Math.abs(s.top) <= 0.6 && s.elev >= 0 && s.elev <= 75;
}
