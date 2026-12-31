// Roda de animações: passeando pelo bar, segure G (ou clique no botão), aponte e solte
import * as people from './people.js';

const $ = id => document.getElementById(id);
const ITEMS = [
  ['Aplaudir', '5', () => people.gesture(1)], ['Apontar', '6', () => people.gesture(2)], ['Zoar', '7', () => people.gesture(3)],
  ['Cigarro', '1', () => people.smoke()], ['Cerveja', '2', () => people.drink(1)], ['Cachaça', '3', () => people.drink(2)],
  ['Caipirinha', '4', () => people.drink(3)], ['Sentar', 'E', () => people.sit()],
];
const wheel = $('wheel');
let picked = null;

export const closeWheel = () => { wheel.hidden = true; picked = null; };
export function openWheel() { picked = null; $('wheelname').textContent = 'Escolha a animação'; wheel.hidden = false; }
// soltar a tecla faz a opção apontada; sem nenhuma, só fecha
export function releaseWheel() {
  if (wheel.hidden) return;
  const run = picked;
  closeWheel();
  run?.();
}

ITEMS.forEach(([name, key, run], i) => {
  const angle = i / ITEMS.length * Math.PI * 2 - Math.PI / 2;
  const button = Object.assign(document.createElement('button'), { type: 'button', textContent: name });
  button.append(Object.assign(document.createElement('kbd'), { textContent: key }));
  button.style.left = 50 + Math.cos(angle) * 37 + '%';
  button.style.top = 50 + Math.sin(angle) * 40 + '%';
  button.onpointerenter = () => { picked = run; $('wheelname').textContent = name; };
  button.onpointerleave = () => { picked = null; $('wheelname').textContent = 'Escolha a animação'; };
  button.onclick = () => { closeWheel(); run(); };
  wheel.append(button);
});
$('wheelbtn').onclick = () => wheel.hidden ? openWheel() : closeWheel();
addEventListener('keyup', e => { if (e.key.toLowerCase() === 'g') releaseWheel(); });
addEventListener('blur', closeWheel);
