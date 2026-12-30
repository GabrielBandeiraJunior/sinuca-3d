// Ajustes do jogador (sensibilidade e volumes), guardados no navegador
import { volume } from './sound.js';

export const prefs = { aim: 1, power: 1 };
const saved = JSON.parse(localStorage.prefs || '{}');
const sliders = [
  ['Sensibilidade da mira', prefs, 'aim', 0.3, 2], ['Sensibilidade da força', prefs, 'power', 0.5, 2],
  ['Volume geral', volume, 'master'], ['Taco', volume, 'cue'], ['Bolas', volume, 'ball'], ['Tabela', volume, 'cushion'],
  ['Caçapa', volume, 'pocket'], ['Rolamento', volume, 'roll'], ['Quique e chão', volume, 'other'],
];
const panel = document.getElementById('settings');
for (const [label, obj, key, min = 0, max = 1.5] of sliders) {
  if (Number.isFinite(saved[key])) obj[key] = saved[key];
  const row = document.createElement('label'), input = document.createElement('input');
  Object.assign(input, { type: 'range', min, max, step: 0.05, value: obj[key] });
  input.oninput = () => { obj[key] = saved[key] = +input.value; localStorage.prefs = JSON.stringify(saved); };
  row.append(label, input); panel.append(row);
}
// versão no menu; avisa quando há uma mais nova publicada
const newer = (a, b) => a.localeCompare(b, undefined, { numeric: true }) > 0;
new EventSource('/alive'); // enquanto a página está aberta, o servidor fica no ar
fetch('/version').then(r => r.json()).then(({ version, latest, friend }) => {
  if (friend) document.getElementById('friend').textContent = `Seu amigo entra por: ${friend}`;
  const update = latest && newer(latest, version);
  document.getElementById('version').textContent = update ? `Versão ${version}. Há uma nova: ${latest}` : `Versão ${version}`;
  document.getElementById('update').className = update ? 'new' : '';
}).catch(() => {});

document.getElementById('gear').onclick = () => { panel.style.display = panel.style.display === 'block' ? 'none' : 'block'; };
