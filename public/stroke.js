// movimento do taco nas tacadas dos outros (bot e adversário): recua, empurra, toca a branca e passa do ponto.
// tudo em metros de recuo: 0 = ponta encostada na branca; negativo = o taco já passou de onde ela estava
import { R } from './shared/physics.js';

const AIM = 0.7, BACK = 0.65, HOLD = 0.1; // segundos: mirando, puxando para trás, parado lá atrás
const soft = k => k * k * (3 - 2 * k);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// quanto se recua para uma tacada dessa força
export const backFor = power => 0.08 + 0.025 * power;
// duração do empurrão: parte parado e chega na branca na velocidade da tacada
export const pushTime = (pull, power) => pull < 0.002 ? 0 : clamp(2 * pull / Math.max(power, 0.1), 0.05, 0.35);
const push = (pull, t, time) => t >= time ? 0 : pull * (1 - (t / time) ** 2);

// tacada inteira do bot; hit = é agora que a ponta encosta na branca
export function botStroke(t, power) {
  const back = backFor(power), time = pushTime(back, power), s = t - AIM - BACK - HOLD;
  if (s >= 0) return { pull: push(back, s, time), hit: s >= time };
  return { pull: back * soft(clamp((t - AIM) / BACK, 0, 1)), hit: false };
}
// tacada que chegou pela rede: continua de onde o taco da pessoa aparece agora.
// pull null = não se viu a pessoa mirar (assistindo a um treino): faz um recuo curto antes
export function netStroke(t, pull, power) {
  const from = pull ?? backFor(power), wait = pull === null ? 0.3 : 0, time = pushTime(from, power);
  if (t < wait) return { pull: from * soft(t / wait), hit: false };
  return { pull: push(from, t - wait, time), hit: t - wait >= time };
}

export const FOLLOW = 0.5; // segundos em que o taco ainda aparece depois do toque
// quanto o taco avança depois do toque, sem entrar no pano nem na tabela
export function through(t, { x, y, z, angle, elev, top, power }) {
  const phi = elev * Math.PI / 180, dx = Math.cos(angle) * Math.cos(phi), dz = Math.sin(angle) * Math.cos(phi);
  let far = 0.04 + 0.03 * power;
  const tip = y + top * R * Math.cos(phi) + R * Math.sin(phi);
  if (phi > 0.001) far = Math.min(far, (tip - 0.008) / Math.sin(phi));
  for (const [p, d, half] of [[x, dx, 1.12], [z, dz, 0.56]]) if (Math.abs(d) > 0.001) far = Math.min(far, (half - Math.sign(d) * p) / Math.abs(d));
  far = Math.max(0.005, far);
  return -far * (1 - Math.exp(-Math.max(power, 0.3) * t / far));
}
