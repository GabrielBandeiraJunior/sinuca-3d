import assert from 'node:assert/strict';
import { R, TABLE, makeBall, strike, step, isMoving } from './public/shared/physics.js';
import { newState, place, beginShot, playShot, endShot, groupOf, minElevation } from './public/shared/game.js';
import { newRadio, control, parseLink, position } from './public/shared/radio.js';
import { botStroke, netStroke, through } from './public/stroke.js';
import { lessonState, judge, AIM } from './public/shared/lessons.js';

let failed = 0;
const test = (name, fn) => { try { fn(); console.log('ok   ', name); } catch (e) { failed++; console.log('FALHA', name, '-', e.message); } };
const run = (balls, watch, max = 30) => { const ev = []; for (let t = 0; isMoving(balls) && t < max; t += 0.0005) { step(balls, 0.0005, (type, v, a, b) => ev.push({ type, v, a: a.n, b: b?.n })); watch?.(balls); } return ev; };
const shot = (o) => ({ angle: 0, power: 2, side: 0, top: 0, elev: 0, ...o });

// branca bate em cheio na bola 1
function headOn(o) {
  const b = [makeBall(0, -0.5, 0), makeBall(1, -0.2, 0)];
  strike(b[0], shot(o)); run(b, null, 0.8); return b;
}
test('seguida: branca avança depois do choque', () => assert.ok(headOn({ top: 0.4, power: 1.2 })[0].x > -0.17));
test('puxada: branca volta', () => assert.ok(headOn({ top: -0.4, power: 1.8 })[0].x < -0.35));
test('parada: branca quase não sai do contato', () => { const x = headOn({ top: -0.07, power: 2 })[0].x; assert.ok(Math.abs(x - (-0.2 - 2 * R)) < 0.12, `x=${x}`); });
test('massé: taco inclinado com efeito curva a branca', () => {
  const b = [makeBall(0, -0.7, 0)];
  strike(b[0], shot({ side: 0.4, elev: 45, power: 1.5 }));
  let maxZ = 0, x0; run(b, ([c]) => { maxZ = Math.max(maxZ, Math.abs(c.z)); }, 1.2);
  const dir = Math.atan2(b[0].vz, b[0].vx);
  assert.ok(Math.abs(dir + 0.4 * 0.08) > 0.08, `direção ${dir}`);
});
test('salto: branca passa por cima de outra bola', () => {
  const b = [makeBall(0, -0.5, 0), makeBall(1, -0.3, 0)];
  strike(b[0], shot({ elev: 40, power: 3 }));
  let over = false; run(b, ([c, o]) => { if (c.y > 2.2 * R && c.x > o.x) over = true; }, 1);
  assert.ok(over); assert.ok(Math.abs(b[1].x + 0.3) < 0.02, `bola mexeu: ${b[1].x}`);
});
test('efeito lateral muda a saída na tabela', () => {
  const vx = side => { const b = [makeBall(0, -0.3, 0)]; strike(b[0], shot({ angle: Math.PI / 2, side })); let got = null; for (let i = 0; i < 9000 && got === null; i++) step(b, 0.0005, t => { if (t === 'cushion') got = b[0].vx; }); return got; };
  assert.ok(Math.abs(vx(0.4) - vx(-0.4)) > 0.3, `${vx(0.4)} ${vx(-0.4)}`);
});
for (const [nome, x, z] of [['canto', 0.8, 0.24], ['meio', 0, 0.2]]) test(`cai na caçapa do ${nome}`, () => {
  const b = [makeBall(0, x, z)];
  const tx = nome === 'canto' ? TABLE.L / 2 : 0, tz = TABLE.W / 2;
  strike(b[0], shot({ angle: Math.atan2(tz - z, tx - x), power: 1 }));
  run(b); assert.equal(b[0].in, false);
});
test('saída forte: nada atravessa nem escapa', () => {
  for (let k = 0; k < 25; k++) {
    const s = newState();
    const { rec, time } = playShot(s, shot({ angle: (k - 12) * 0.004, power: 6 }));
    assert.ok(time < 29, 'não parou');
    assert.equal(rec.off.length, 0, `fora: ${rec.off}`);
    const on = s.balls.filter(b => b.in);
    for (const a of on) {
      assert.ok([a.x, a.y, a.z].every(Number.isFinite));
      assert.ok(Math.abs(a.x) < TABLE.L / 2 + 0.08 && Math.abs(a.z) < TABLE.W / 2 + 0.08);
      for (const b of on) if (a.n < b.n) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 1.9 * R, 'sobrepostas');
    }
  }
});
test('tacadas aleatórias terminam sempre', () => {
  let s = newState(), seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let k = 0; k < 60; k++) {
    const { time } = playShot(s, shot({ angle: rnd() * 6.28, power: 0.3 + rnd() * 5.7, side: rnd() - 0.5, top: rnd() - 0.5, elev: rnd() < 0.3 ? rnd() * 60 : 0 }));
    assert.ok(time < 29, 'não parou');
    if (s.winner !== null) s = newState();
  }
});

test('taco sobe quando há bola ou tabela atrás', () => {
  const c = makeBall(0, 0, 0);
  assert.ok(minElevation([c], 0) <= 6, 'mesa livre');
  assert.ok(minElevation([c, makeBall(3, -0.12, 0)], 0) > 8, 'bola atrás');
  assert.ok(minElevation([makeBall(0, -TABLE.L / 2 + R, 0)], 0) > 12, 'colada na tabela');
});

test('efeito lateral abre pelo menos 18 graus na tabela', () => {
  const b = [makeBall(0, 0.5, 0.2)]; strike(b[0], shot({ side: 0.45 })); let ang;
  for (let i = 0; i < 6000 && ang === undefined; i++) step(b, 0.0005, t => { if (t === 'cushion') ang = Math.atan2(b[0].vz, -b[0].vx) * 180 / Math.PI; });
  assert.ok(ang > 18 && ang < 35, `ângulo ${ang}`);
});

// rádio
test('rádio: fila, ordem, pausa e avanço', () => {
  const r = newRadio();
  assert.ok(parseLink('https://youtu.be/dQw4w9WgXcQ').vid);
  for (const bad of ['javascript:alert(1)', 'https://open.spotify.com/track/1', 'https://youtube.com/watch?v=x', 'oi']) assert.equal(parseLink(bad), null);
  control(r, { op: 'add', url: 'http://x.com/a.mp3' }, 0); control(r, { op: 'add', url: 'http://x.com/b.mp3' }, 0);
  control(r, { op: 'pause' }, 5000); assert.equal(position(r, 9000), 5);
  control(r, { op: 'play' }, 9000); assert.equal(position(r, 10000), 6);
  control(r, { op: 'move', id: 2, dir: -1 }, 0); assert.equal(r.queue[0].title, 'b');
  control(r, { op: 'play', id: 2 }, 0); control(r, { op: 'ended', id: 2 }, 0); assert.equal(r.current, 1);
  assert.equal(control(r, { op: 'ended', id: 2 }, 0), false);
  control(r, { op: 'ended', id: 1 }, 0); control(r, { op: 'add', url: 'http://x.com/c.mp3' }, 0); assert.equal(r.current, 3); control(r, { op: 'remove', id: 3 }, 0); control(r, { op: 'play', id: 1 }, 0);
  control(r, { op: 'remove', id: 1 }, 0); assert.equal(r.playing, false);
});

// regras
const rules = (groups, rec, setup) => { const s = newState(); s.breakShot = false; s.groups = groups; setup?.(s); endShot(s, { first: null, pocketed: [], off: [], onBlack: false, ...rec }); return s; };
const G = ['lisas', 'listradas'];
const count = (s, g) => s.balls.filter(b => b.in && groupOf(b.n) === g).length;
test('falta simples tira a menor do adversário', () => { const s = rules([...G], { first: 9 }); assert.equal(s.balls[9].in, false); assert.equal(s.turn, 1); });
test('falta proposital tira duas', () => assert.equal(count(rules([...G], { first: 9, intent: true }), 'listradas'), 5));
test('proposital com adversário na última perde', () => assert.equal(rules([...G], { first: 9, intent: true }, s => { for (let n = 10; n <= 15; n++) s.balls[n].in = false; }).winner, 1));
test('branca caída dá bola na mão', () => { const s = rules([...G], { first: 1, pocketed: [0] }); assert.ok(s.inHand && s.balls[0].in); assert.equal(s.balls[9].in, false); });
test('só a preta na mesa: branca encaçapada perde', () => assert.equal(rules([...G], { first: 8, pocketed: [0], onBlack: true }, s => { for (const b of s.balls) if (b.n && b.n !== 8) b.in = false; }).winner, 1));
test('antes dos grupos não há castigo', () => { const s = rules([null, null], {}); assert.equal(s.balls.filter(b => b.in).length, 16); assert.equal(s.turn, 1); });
test('primeira bola define grupo e continua', () => { const s = rules([null, null], { first: 11, pocketed: [11] }); assert.deepEqual(s.groups, ['listradas', 'lisas']); assert.equal(s.turn, 0); });
test('preta antes da hora perde', () => assert.equal(rules([...G], { first: 1, pocketed: [8] }).winner, 1));
test('preta na hora vence', () => assert.equal(rules([...G], { first: 8, pocketed: [8], onBlack: true }).winner, 0));
test('preta junto com branca perde', () => assert.equal(rules([...G], { first: 8, pocketed: [8, 0], onBlack: true }).winner, 1));

// ---------- outros jogos ----------
const variant = (game, rec, setup) => { const s = newState(0, game); s.breakShot = false; setup?.(s); endShot(s, { first: null, pocketed: [], off: [], ...rec }); return s; };
test('cada jogo arma as bolas certas e nenhuma sobreposta', () => {
  for (const [game, total, on] of [['bola8', 16, 16], ['bola9', 16, 10], ['bola10', 16, 11], ['straight', 16, 16], ['snooker', 22, 22]]) {
    const b = newState(0, game).balls, live = b.filter(x => x.in);
    assert.equal(b.length, total); assert.equal(live.length, on); b.forEach((x, i) => assert.equal(x.n, i));
    for (const p of live) for (const q of live) if (p !== q) assert.ok(Math.hypot(p.x - q.x, p.z - q.z) >= 2 * R, game + ' ' + p.n + '-' + q.n);
  }
});
test('bola 9: tem de bater na menor, e a falta dá bola na mão em qualquer lugar', () => { const s = variant('bola9', { first: 2 }); assert.ok(s.inHand && s.anywhere && s.turn === 1); assert.ok(place(s, 0.3, 0.3)); });
test('bola 9: encaçapar a 9 numa tacada limpa vence', () => assert.equal(variant('bola9', { first: 1, pocketed: [9] }).winner, 0));
test('bola 9: três faltas seguidas perdem', () => assert.equal(variant('bola9', {}, s => { s.fouls[0] = 2; }).winner, 1));
test('bola 10: a 10 na saída não vence, volta à mesa', () => { const s = variant('bola10', { first: 1, pocketed: [10] }, s => { s.breakShot = true; s.balls[10].in = false; }); assert.equal(s.winner, null); assert.ok(s.balls[10].in); });
test('14.1: ponto por bola e rearma quando sobra uma', () => { const s = variant('straight', { first: 2, pocketed: [1] }, s => { for (let n = 1; n < 15; n++) s.balls[n].in = false; }); assert.equal(s.score[0], 1); assert.equal(s.balls.filter(b => b.in && b.n).length, 15); });
test('14.1: falta tira um ponto', () => assert.equal(variant('straight', {}).score[0], -1));
test('snooker: vermelha vale 1 e libera uma colorida', () => { const s = variant('snooker', { first: 3, pocketed: [3] }, s => { s.balls[3].in = false; }); assert.deepEqual([s.score[0], s.on, s.turn], [1, 'colour', 0]); });
test('snooker: preta depois da vermelha vale 7 e volta à marca', () => { const s = variant('snooker', { first: 21, pocketed: [21] }, s => { s.on = 'colour'; s.balls[21].in = false; }); assert.deepEqual([s.score[0], s.on], [7, 'red']); assert.ok(s.balls[21].in); });
test('snooker: falta dá no mínimo 4 ao adversário', () => { const s = variant('snooker', {}); assert.deepEqual([s.score[1], s.turn], [4, 1]); });
test('snooker: bater na preta querendo vermelha dá 7', () => assert.equal(variant('snooker', { first: 21 }).score[1], 7));
test('snooker: na limpeza a ordem é amarela primeiro', () => { const s = variant('snooker', { first: 16, pocketed: [16] }, s => { for (let n = 1; n <= 15; n++) s.balls[n].in = false; s.on = 16; s.balls[16].in = false; }); assert.deepEqual([s.score[0], s.on, s.balls[16].in], [2, 17, false]); });
test('snooker: a preta final decide pelos pontos', () => { const s = variant('snooker', { first: 21, pocketed: [21] }, s => { for (let n = 1; n <= 20; n++) s.balls[n].in = false; s.balls[21].in = false; s.on = 21; s.score = [10, 12]; }); assert.equal(s.winner, 0); });
test('snooker: a branca só vai dentro do D', () => { const s = newState(0, 'snooker'); assert.ok(place(s, -0.75, 0.05)); assert.ok(!place(s, -0.75, 0.3)); assert.ok(!place(s, -0.5, 0)); });
test('cada jogo joga uma saída completa sem quebrar', () => { for (const game of ['bola9', 'bola10', 'straight', 'snooker']) { const s = newState(0, game); playShot(s, shot({ angle: Math.atan2(-s.balls[0].z, s.balls[1].x - s.balls[0].x), power: 4 })); assert.ok(s.balls.every(b => !b.in || Math.abs(b.x) <= TABLE.L / 2), game); } });



// ---------- lições de efeito ----------
{
  const play = (i, o) => { const s = lessonState(); const rec = beginShot(s, shot({ angle: AIM, ...o })); for (let t = 0; isMoving(s.balls) && t < 30; t += 1 / 2000) step(s.balls, 1 / 2000, rec.hit); return judge(i, s, rec); };
  test('lição parada: um pouco abaixo do centro', () => assert.ok(play(0, { top: -0.07, power: 2.4 }).ok));
  test('lição seguida: em cima', () => assert.ok(play(1, { top: 0.4, power: 1.2 }).ok));
  test('lição puxada: embaixo', () => assert.ok(play(2, { top: -0.4, power: 2.6 }).ok));
  test('lição: tacada errada não passa', () => assert.ok(!play(2, { top: 0.4, power: 1.2 }).ok));
}

// ---------- mata-mata ----------
{
  const mata = (rec, setup, n = 3) => { const s = newState(0, 'matamata', n); s.breakShot = false; setup?.(s); endShot(s, { first: null, pocketed: [], off: [], ...rec }); return s; };
  const out = (s, ...balls) => balls.forEach(n => { s.balls[n].in = false; });
  test('mata-mata: encaçapar bola dos outros mantém a vez', () => { const s = mata({ first: 6, pocketed: [6] }, s => out(s, 6)); assert.deepEqual([s.cur, s.turn, s.winner], [0, 0, null]); });
  test('mata-mata: falta tira uma bola sua e passa a vez', () => { const s = mata({}); assert.equal(s.balls[1].in, false); assert.deepEqual([s.cur, s.turn], [1, 1]); });
  test('mata-mata: bater primeiro na própria bola é falta', () => assert.match(mata({ first: 2 }).msg, /bola sua/));
  test('mata-mata: quem fica sem bolas sai, e o próximo é pulado', () => { const s = mata({ first: 6, pocketed: [10] }, s => out(s, 6, 7, 8, 9, 10)); assert.match(s.msg, /fora do jogo/); assert.equal(s.cur, 0); });
  test('mata-mata: o último com bolas vence', () => { const s = mata({ first: 6, pocketed: [6] }, s => out(s, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15)); assert.equal(s.winner, 0); });
  test('mata-mata: com 5 jogadores cada um tem 3 bolas', () => { const s = mata({}, null, 5); assert.equal(s.players, 5); assert.equal(s.balls.filter(b => b.in && b.n).length, 14); });
  test('mata-mata: uma partida inteira de bot termina', () => { const s = newState(0, 'matamata', 3); for (let i = 0; i < 80 && s.winner === null; i++) { const c = s.balls[0]; const t = s.balls.filter(b => b.in && b.n)[i % 5] ?? s.balls[1]; playShot(s, shot({ angle: Math.atan2(t.z - c.z, t.x - c.x), power: 3 })); } assert.ok(s.winner !== null || s.balls.filter(b => b.in && b.n).length < 15); });
}
// taco do bot e do adversário: encosta na branca em movimento, no instante em que a bola sai
for (const power of [0.3, 1, 3.4, 6]) test(`taco: força ${power} chega na branca sem parar antes`, () => {
  for (const at of [t => botStroke(t, power), t => netStroke(t, null, power), t => netStroke(t, 0.15, power)]) {
    let t = 0; while (!at(t).hit && t < 5) t += 0.001;
    assert.ok(t < 2.5);
    assert.ok(at(t).pull < 0.002);
    assert.ok(at(t - 0.03).pull > 0.01, 'parado na branca antes do toque');
  }
  const line = { x: 1.05, y: R, z: 0, angle: 0, elev: 5, top: 0, power };
  assert.ok(through(0, line) > -1e-9 && through(0.4, line) < 0 && through(0.4, line) >= -0.0703);
});
test('treino: a branca vai para qualquer lugar da mesa, em qualquer jogo', () => { for (const game of ['bola8', 'snooker']) { const s = newState(0, game); s.balls = [s.balls[0]]; assert.ok(!place(s, 0.9, 0.4)); s.free = true; assert.ok(place(s, 0.9, 0.4) && place(s, -0.9, -0.4)); assert.ok(!place(s, 1.12, 0)); } });
test('taco: sem recuo visível a bola sai na hora', () => assert.equal(netStroke(0, 0, 3).hit, true));

process.exit(failed ? 1 : 0);
