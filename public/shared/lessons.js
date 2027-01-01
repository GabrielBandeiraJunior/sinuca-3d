// Lições de efeito: a mesma tacada reta, mudando só onde o taco toca a branca.
import { makeBall } from './physics.js';
import { newState } from './game.js';

// a bola 1 fica na frente da caçapa de canto: ela cai e não volta para atrapalhar a branca
const BALL = { x: 0.72, z: 0.28 }, LEN = Math.hypot(1.12 - BALL.x, 0.56 - BALL.z), U = { x: (1.12 - BALL.x) / LEN, z: (0.56 - BALL.z) / LEN }, TOUCH = -2 * 0.028575;
export const AIM = Math.atan2(U.z, U.x);
// quanto a branca andou, na linha da tacada, contando do lugar da bola 1
export const along = c => (c.x - BALL.x) * U.x + (c.z - BALL.z) * U.z;
export const LESSONS = [
  { title: 'Parada', text: 'No "Ponto da tacada", clique um pouco ABAIXO do centro. Bata reto na bola, com força média: a branca deve parar onde bateu.', ok: x => Math.abs(x - TOUCH) < 0.11, miss: x => x > TOUCH ? 'A branca seguiu. Bata um pouco mais embaixo ou com mais força.' : 'A branca voltou. Bata um pouco mais perto do centro.' },
  { title: 'Seguida', text: 'Agora clique na parte de CIMA e bata de leve. A branca bate e continua andando atrás da outra bola.', ok: x => x > TOUCH + 0.2, miss: () => 'A branca andou pouco depois da batida. Bata mais em cima e acompanhe a tacada.' },
  { title: 'Puxada', text: 'Clique bem EMBAIXO e empurre o taco rápido (tacada forte): depois da batida, a branca volta para você.', ok: x => x < TOUCH - 0.2, miss: () => 'A branca não voltou o bastante. Bata mais embaixo e com mais força.' },
];
export function lessonState() {
  const state = newState();
  for (const b of state.balls) if (b.n > 1) b.in = false;
  Object.assign(state.balls[0], makeBall(0, BALL.x - 0.45 * U.x, BALL.z - 0.45 * U.z));
  Object.assign(state.balls[1], makeBall(1, BALL.x, BALL.z));
  return Object.assign(state, { inHand: false, breakShot: false, msg: 'Lição de efeito.' });
}
// avalia a tacada já simulada
export function judge(i, state, rec) {
  const c = state.balls[0], lesson = LESSONS[i];
  if (rec.first !== 1) return { ok: false, text: 'A branca precisa bater na bola 1.' };
  if (!c.in) return { ok: false, text: 'A branca caiu. Com menos força.' };
  const x = along(c);
  return lesson.ok(x) ? { ok: true, text: `Isso! Essa é a ${lesson.title.toLowerCase()}.` } : { ok: false, text: lesson.miss(x) };
}
