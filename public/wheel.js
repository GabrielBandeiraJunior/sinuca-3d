// Roda de animações: passeando pelo bar, segure G (ou clique no botão), aponte e solte
import * as people from './people.js';

const $ = id => document.getElementById(id);
const ITEMS = [
  ['Aplaudir', '5', () => people.gesture(1), 'clap'], ['Apontar', '6', () => people.gesture(2), 'point'], ['Zoar', '7', () => people.gesture(3), 'mock'],
  ['Cigarro', '1', () => people.smoke(), 'cigarette'], ['Cerveja', '2', () => people.drink(1), 'beer'], ['Cachaça', '3', () => people.drink(2), 'cachaca'],
  ['Caipirinha', '4', () => people.drink(3), 'caipirinha'], ['Sentar', 'E', () => people.sit(), 'chair'],
];
const wheel = $('wheel'), IDLE = 'Animações';
let picked = null;

export const closeWheel = () => { wheel.hidden = true; picked = null; };
export function openWheel() { point(-1); wheel.hidden = false; }
// soltar a tecla faz a opção apontada; sem nenhuma, só fecha
export function releaseWheel() {
  if (wheel.hidden) return;
  const run = picked;
  closeWheel();
  run?.();
}

ITEMS.forEach(([name, key, run, icon], i) => {
  const angle = i / ITEMS.length * Math.PI * 2 - Math.PI / 2;
  const button = Object.assign(document.createElement('button'), { type: 'button', textContent: name });
  const top = document.createElement('span');
  top.append(Object.assign(document.createElement('kbd'), { textContent: key }), Object.assign(new Image(), { src: `icons/${icon}.svg`, alt: '', className: 'ic solo' }));
  button.append(top);
  button.style.left = 50 + Math.cos(angle) * 37 + '%';
  button.style.top = 50 + Math.sin(angle) * 40 + '%';
  button.onclick = () => { closeWheel(); run(); };
  wheel.append(button);
});
// vale a fatia inteira, não só o texto: o ângulo do ponteiro diz a ação; no miolo e fora da roda, nenhuma
const buttons = [...wheel.querySelectorAll('button')];
function sector(e) {
  const r = wheel.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5, d = Math.hypot(x, y);
  if (d < 0.15 || d > 0.5) return -1;
  return (Math.round((Math.atan2(y, x) / (Math.PI * 2) + 0.25) * ITEMS.length) + ITEMS.length) % ITEMS.length;
}
function point(i) {
  buttons.forEach((b, k) => b.classList.toggle('on', k === i));
  picked = ITEMS[i]?.[2] ?? null;
  $('wheelname').textContent = ITEMS[i]?.[0] ?? IDLE;
}
wheel.onpointermove = e => point(sector(e));
wheel.onpointerleave = () => point(-1);
wheel.addEventListener('click', e => { if (!e.target.closest('button')) buttons[sector(e)]?.click(); });
$('wheelbtn').onclick = () => wheel.hidden ? openWheel() : closeWheel();
addEventListener('keyup', e => { if (e.key.toLowerCase() === 'g') releaseWheel(); });
addEventListener('blur', closeWheel);
