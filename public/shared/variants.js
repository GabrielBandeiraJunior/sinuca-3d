// Os outros jogos: Bola 9, Bola 10, 14.1 contínua e Snooker (regras mundiais, simplificadas onde pediriam um árbitro).
// Em todos, balls[n].n === n. No snooker: 1-15 vermelhas, 16 amarela, 17 verde, 18 marrom, 19 azul, 20 rosa, 21 preta.
import { R, TABLE, makeBall } from './physics.js';

export const HEAD_X = -TABLE.L / 4, FOOT_X = TABLE.L / 4;
export const GAMES = { bola8: 'Bola 8', bola9: 'Bola 9', bola10: 'Bola 10', straight: '14.1 contínua', snooker: 'Snooker', matamata: 'Mata-mata' };
export const gameName = g => GAMES[g] ? g : 'bola8';
export const STRAIGHT_TARGET = 30;

export const BAULK_X = -TABLE.L / 2 + TABLE.L * 0.2, D_RADIUS = 0.17;
export const COLOURS = [16, 17, 18, 19, 20, 21];
export const COLOUR_NAMES = { 16: 'amarela', 17: 'verde', 18: 'marrom', 19: 'azul', 20: 'rosa', 21: 'preta' };
export const value = n => n >= 16 ? n - 14 : 1;
const SPOTS = { 16: [BAULK_X, D_RADIUS], 17: [BAULK_X, -D_RADIUS], 18: [BAULK_X, 0], 19: [0, 0], 20: [FOOT_X, 0], 21: [TABLE.L / 2 - TABLE.L * 0.09, 0] };

const GAP = 0.0004, ROW = 2 * R * 0.866 + GAP;
const pyramid = (x, rows) => rows.flatMap((row, i) => row.map((n, k) => makeBall(n, x + i * ROW, (k - (row.length - 1) / 2) * (2 * R + GAP))));
const out = n => Object.assign(makeBall(n, 0, 0), { in: false });

function rack(game) {
  if (game === 'snooker') {
    let n = 0;
    const reds = pyramid(FOOT_X + 2 * R + 0.002, [1, 2, 3, 4, 5].map(size => Array.from({ length: size }, () => ++n)));
    return [makeBall(0, BAULK_X - 0.06, 0.08), ...reds, ...COLOURS.map(c => makeBall(c, ...SPOTS[c]))];
  }
  const rows = game === 'bola9' ? [[1], [2, 3], [4, 9, 5], [6, 7], [8]]
    : game === 'bola10' ? [[1], [2, 3], [4, 10, 5], [6, 7, 8, 9]]
    : game === 'matamata' ? [[1], [6, 11], [12, 2, 7], [3, 8, 13, 9], [14, 10, 15, 4, 5]]
    : [[1], [9, 2], [10, 8, 3], [11, 4, 12, 5], [13, 6, 14, 7, 15]];
  const balls = [makeBall(0, HEAD_X, 0), ...pyramid(FOOT_X, rows)];
  for (let n = 1; n < 16; n++) if (!balls.some(b => b.n === n)) balls.push(out(n));
  return balls.sort((a, b) => a.n - b.n);
}

// mata-mata: de 3 a 5 jogadores, cada um com as suas bolas; as que sobram da divisão são neutras
export const share = n => Math.floor(15 / n);
export const owner = (state, ball) => ball >= 1 && ball <= share(state.players) * state.players ? Math.floor((ball - 1) / share(state.players)) : -1;
export const ballsOf = (state, i) => state.balls.filter(b => b.in && b.n && owner(state, b.n) === i).map(b => b.n);
export const nextPlayer = (state, from = state.cur) => { for (let k = 1; k <= state.players; k++) { const i = (from + k) % state.players; if (ballsOf(state, i).length) return i; } return from; };
// quem joga fica no lugar 0 quando é o primeiro da lista, e no lugar 1 quando é outro (contra o bot, os outros são bots)
const setTurn = (state, i) => { state.cur = i; state.turn = i ? 1 : 0; };
export function newVariant(game, first, players = 3) {
  if (game === 'matamata') {
    const n = Math.max(3, Math.min(5, players | 0));
    return { game, players: n, cur: 0, balls: rack(game), turn: 0, groups: [null, null], inHand: true, breakShot: true, winner: null, anywhere: false, msg: 'Saída: posicione a branca e jogue.' };
  }
  return { game, balls: rack(game), turn: first, groups: [null, null], inHand: true, breakShot: true, winner: null,
    anywhere: false, score: [0, 0], fouls: [0, 0], on: 'red', msg: 'Saída: posicione a branca e jogue.' };
}

// a branca pode ficar aqui? (sem contar as outras bolas)
export function inZone(state, x, z) {
  if (Math.abs(z) > TABLE.W / 2 - R || Math.abs(x) > TABLE.L / 2 - R) return false;
  if (state.game === 'snooker') return x <= BAULK_X + 1e-6 && Math.hypot(x - BAULK_X, z) <= D_RADIUS + 1e-6;
  return !!state.anywhere || x <= HEAD_X;
}
// um ponto qualquer da área permitida (usado pelo bot e pelo treino)
export function randomSpot(state) {
  if (state.game === 'snooker') return { x: BAULK_X - Math.random() * D_RADIUS, z: (Math.random() - 0.5) * 2 * D_RADIUS };
  return { x: state.anywhere ? (Math.random() - 0.5) * (TABLE.L - 0.15) : HEAD_X - Math.random() * 0.45, z: (Math.random() - 0.5) * (TABLE.W - 0.15) };
}

const alive = state => state.balls.filter(b => b.in && b.n);
const reds = state => alive(state).filter(b => b.n <= 15);
const lowestColour = state => COLOURS.find(c => state.balls[c].in);
// bolas em que a branca pode bater primeiro
export function legal(state) {
  const on = alive(state);
  if (state.game === 'bola9' || state.game === 'bola10') return on.slice(0, 1);
  if (state.game === 'matamata') return on.filter(b => owner(state, b.n) !== state.cur);
  if (state.game === 'snooker') {
    if (state.on === 'colour') return on.filter(b => b.n >= 16);
    if (state.on === 'red') { const r = reds(state); return r.length ? r : on.filter(b => b.n === lowestColour(state)); }
    return on.filter(b => b.n === state.on);
  }
  return on;
}

const clear = (state, x, z) => state.balls.every(b => !b.in || Math.hypot(b.x - x, b.z - z) >= 2 * R);
function near(state, x, z) {
  for (let i = 0; i < 500; i++) {
    const px = x + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.006;
    if (Math.abs(px) < TABLE.L / 2 - R && clear(state, px, z)) return [px, z];
  }
  return [x, z];
}
function respot(state, n, x, z) { state.balls[n].in = false; Object.assign(state.balls[n], makeBall(n, ...near(state, x, z))); }
function respotColour(state, n) {
  state.balls[n].in = false;
  const free = [n, 21, 20, 19, 18, 17, 16].find(c => clear(state, ...SPOTS[c]));
  respot(state, n, ...SPOTS[free ?? n]);
}
// branca de volta para a área permitida
function cueBack(state) {
  const start = state.game === 'snooker' ? [BAULK_X - 0.06, 0.08] : [HEAD_X, 0];
  state.inHand = true;
  state.balls[0].in = false;
  let spot = start;
  for (let i = 0; i < 300 && !(inZone(state, ...spot) && clear(state, ...spot)); i++) { const p = randomSpot(state); spot = [p.x, p.z]; }
  Object.assign(state.balls[0], makeBall(0, ...spot));
}

const name = i => `Jogador ${i + 1}`;
const finish = (state, winner, why) => { state.winner = winner; state.msg = `${name(winner)} venceu: ${why}`; return state; };

export function endVariant(state, rec) {
  const me = state.turn, op = 1 - me, isBreak = state.breakShot;
  const { first, pocketed, off } = rec, cueDown = pocketed.includes(0) || off.includes(0);
  const down = [...pocketed, ...off].filter(n => n);
  state.breakShot = false; state.inHand = false; state.anywhere = false;
  for (const b of state.balls) b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0;
  if (state.game === 'snooker') return snooker(state, rec, cueDown, down);
  if (state.game === 'matamata') return matamata(state, rec, cueDown);

  // o que podia ser tocado primeiro, olhando a mesa de antes da tacada
  const low = Math.min(...alive(state).map(b => b.n), ...down);
  const foul = cueDown ? 'branca encaçapada' : first === null ? 'não acertou nenhuma bola'
    : state.game !== 'straight' && first !== low ? `tinha de bater primeiro na bola ${low}`
    : rec.doubleHit ? 'bi-toque' : off.length ? 'bola fora da mesa' : null;
  state.fouls[me] = foul ? state.fouls[me] + 1 : 0;
  if (state.game === 'straight') return straight(state, me, foul, cueDown, pocketed.filter(n => n), off.filter(n => n));

  const money = state.game === 'bola9' ? 9 : 10;
  for (const n of off) if (n && n !== money) respot(state, n, FOOT_X, 0);
  if (down.includes(money)) {
    if (!foul && pocketed.includes(money) && !(money === 10 && isBreak)) return finish(state, me, `bola ${money} encaçapada!`);
    respot(state, money, FOOT_X, 0);
  }
  if (foul) {
    if (state.fouls[me] >= 3) return finish(state, op, 'três faltas seguidas do adversário.');
    state.anywhere = true; state.inHand = true; state.turn = op;
    if (cueDown) cueBack(state);
    state.msg = `Falta: ${foul}. ${name(op)} com bola na mão.${state.fouls[me] === 2 ? ` Cuidado, ${name(me)}: mais uma falta perde.` : ''}`;
    return state;
  }
  const keep = pocketed.some(n => n);
  if (!keep) state.turn = op;
  state.msg = keep ? `Boa! ${name(state.turn)} continua.` : `Vez do ${name(state.turn)}.`;
  return state;
}

// só um jogador com bolas: acabou
function lastStanding(state) {
  const alive_ = [...Array(state.players).keys()].filter(i => ballsOf(state, i).length);
  if (alive_.length > 1) return false;
  finish(state, alive_[0] ?? state.cur, 'foi o último com bolas na mesa.');
  return true;
}
function matamata(state, rec, cueDown) {
  const me = state.cur, { first, pocketed, off } = rec;
  const before = [...Array(state.players).keys()].filter(i => [...ballsOf(state, i), ...[...pocketed, ...off].filter(n => owner(state, n) === i)].length);
  const foul = cueDown ? 'branca encaçapada' : first === null ? 'não acertou nenhuma bola' : owner(state, first) === me ? 'bateu primeiro numa bola sua'
    : rec.doubleHit ? 'bi-toque' : off.some(n => n) ? 'bola fora da mesa' : null;
  for (const n of off) if (n) respot(state, n, FOOT_X, 0);
  let note = '';
  if (foul) {
    const mine = ballsOf(state, me)[0];
    if (mine) { state.balls[mine].in = false; note = ` Castigo: sai a sua bola ${mine}.`; }
  }
  if (cueDown) cueBack(state);
  const gone = before.filter(i => !ballsOf(state, i).length);
  if (gone.length) note += ` ${gone.map(name).join(' e ')} fora do jogo.`;
  if (lastStanding(state)) return state;
  const keep = !foul && pocketed.some(n => n && owner(state, n) !== me) && ballsOf(state, me).length;
  if (!keep) setTurn(state, nextPlayer(state));
  state.msg = foul ? `Falta: ${foul}.${note} Vez do ${name(state.cur)}.` : keep ? `Boa!${note} ${name(me)} continua.` : `${note} Vez do ${name(state.cur)}.`.trim();
  return state;
}
// alguém saiu da sala no meio do mata-mata: as bolas dele saem da mesa
export function dropPlayer(state, i) {
  for (const n of ballsOf(state, i)) state.balls[n].in = false;
  if (lastStanding(state)) return;
  if (state.cur === i) setTurn(state, nextPlayer(state));
}

function straight(state, me, foul, cueDown, pocketed, off) {
  const op = 1 - me;
  for (const n of off) respot(state, n, FOOT_X, 0);
  let note = '';
  if (foul) {
    for (const n of pocketed) respot(state, n, FOOT_X, 0); // bola de tacada com falta volta
    state.score[me] -= 1;
    if (state.fouls[me] >= 3) { state.score[me] -= 15; state.fouls[me] = 0; note = ' Três faltas seguidas: menos 15.'; }
    if (cueDown) cueBack(state);
  } else state.score[me] += pocketed.length;
  if (state.score[me] >= STRAIGHT_TARGET) return finish(state, me, `${STRAIGHT_TARGET} pontos!`);

  const rest = alive(state);
  if (rest.length <= 1) { // rearma as 14, deixando o bico vazio para a que sobrou
    const keep = rest[0];
    if (keep && Math.hypot(keep.x - FOOT_X - ROW * 2, keep.z) < 0.2) Object.assign(keep, makeBall(keep.n, HEAD_X, 0));
    const spots = pyramid(FOOT_X, [[0], [0, 0], [0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0, 0]]).slice(keep ? 1 : 0);
    for (let n = 1; n < 16; n++) if (n !== keep?.n && spots.length) { const s = spots.shift(); Object.assign(state.balls[n], makeBall(n, s.x, s.z)); }
    if (!cueDown && !clear({ balls: state.balls.slice(1) }, state.balls[0].x, state.balls[0].z)) cueBack(state);
    note += ' Bolas rearmadas.';
  }
  const keepTurn = !foul && pocketed.length;
  if (!keepTurn) state.turn = op;
  state.msg = `${foul ? `Falta: ${foul}. Menos 1 ponto.` : keepTurn ? 'Boa!' : 'Vez passada.'}${note} ${keepTurn ? `${name(me)} continua.` : `Vez do ${name(state.turn)}.`}`;
  return state;
}

function snooker(state, rec, cueDown, down) {
  const me = state.turn, op = 1 - me, { first, pocketed, off } = rec;
  const was = state.on, redsBefore = reds(state).length + down.filter(n => n <= 15).length;
  const colourOn = typeof was === 'number' ? was : was === 'red' && !redsBefore ? lowestColour(state) ?? 21 : null;
  const onRed = was === 'red' && !!redsBefore;
  const isOn = n => colourOn ? n === colourOn : onRed ? n <= 15 : n >= 16;
  // quais bolas podiam cair: as vermelhas, ou a colorida escolhida (a primeira tocada)
  const mayPot = n => colourOn ? n === colourOn : onRed ? n <= 15 : n === first;
  const foul = cueDown ? 'branca encaçapada' : first === null ? 'não acertou nenhuma bola' : !isOn(first) ? 'bateu na bola errada'
    : rec.doubleHit ? 'bi-toque' : off.length ? 'bola fora da mesa' : pocketed.some(n => n && !mayPot(n)) ? 'encaçapou bola errada' : null;
  const points = foul ? 0 : pocketed.filter(n => n).reduce((sum, n) => sum + value(n), 0);
  const penalty = foul ? Math.max(4, ...[colourOn, first, ...down].filter(Boolean).map(value)) : 0;
  state.score[me] += points; state.score[op] += penalty;

  const blackOnly = colourOn === 21;
  // coloridas voltam para a marca, a não ser na limpeza, quando a certa fica fora
  for (const n of down) if (n >= 16 && (foul || !colourOn || n !== colourOn)) respotColour(state, n);
  if (blackOnly && (foul || points)) {
    if (state.score[0] !== state.score[1]) {
      const w = state.score[0] > state.score[1] ? 0 : 1;
      return finish(state, w, `${state.score[w]} a ${state.score[1 - w]} pontos.`);
    }
    respotColour(state, 21); cueBack(state); state.turn = op; state.on = 21;
    state.msg = `Empate! A preta volta. Vez do ${name(op)}.`;
    return state;
  }
  if (cueDown) cueBack(state);
  const left = reds(state).length, clearing = () => lowestColour(state) ?? 21;
  if (foul || !points) { state.turn = op; state.on = left ? 'red' : clearing(); }
  else if (onRed) state.on = 'colour';
  else state.on = left ? 'red' : clearing();
  const next = state.on === 'red' ? 'uma vermelha' : state.on === 'colour' ? 'uma colorida' : `a ${COLOUR_NAMES[state.on]}`;
  state.msg = foul ? `Falta: ${foul}. ${penalty} pontos para o ${name(op)}, que joga em ${next}.`
    : points ? `+${points}! ${name(me)} continua, em ${next}.` : `Vez do ${name(op)}, em ${next}.`;
  return state;
}
