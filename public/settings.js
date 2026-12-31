// Ajustes do jogador (sensibilidade e volumes), guardados no navegador
import { label } from './icons.js';
import { volume } from './sound.js';
import { graphicsPanel } from './graphics.js';
import { LOOKS, setLook } from './people.js';
import { CHANGES } from './changelog.js';

export const prefs = { aim: 1, power: 1 };
const saved = JSON.parse(localStorage.prefs || '{}');
const sliders = [
  ['Sensibilidade da mira', prefs, 'aim', 0.3, 2], ['Sensibilidade da força', prefs, 'power', 0.5, 2],
  ['Volume geral', volume, 'master'], ['Taco', volume, 'cue'], ['Bolas', volume, 'ball'], ['Tabela', volume, 'cushion'],
  ['Caçapa', volume, 'pocket'], ['Rolamento', volume, 'roll'], ['Quique e chão', volume, 'other'], ['Rádio (só para você)', volume, 'music', 0, 1], ['Passos, bebida e cigarro', volume, 'people'],
];
const panel = document.getElementById('settings');
const make = (tag, props) => Object.assign(document.createElement(tag), props);
// abas: cada uma é uma página do painel
const bar = make('div', { id: 'tabs' });
panel.append(bar);
const tabs = ['Som', 'Gráficos', 'Controles', 'Personagem', 'Novidades'].map((name, i) => {
  const page = make('div', { hidden: i > 0 }), button = make('button', { type: 'button', textContent: name, className: i ? '' : 'on' });
  button.onclick = () => { for (const t of tabs) { t.page.hidden = t.page !== page; t.button.className = t.page === page ? 'on' : ''; } };
  bar.append(button); panel.append(page);
  return { page, button };
});
const [soundTab, graphicsTab, controlsTab, lookTab, newsTab] = tabs.map(t => t.page);
graphicsPanel(graphicsTab);

const muted = JSON.parse(localStorage.muted || '{}');
for (const [label, obj, key, min = 0, max = 1.5] of sliders) {
  const sound = obj === volume;
  if (Number.isFinite(saved[key])) obj[key] = saved[key];
  let level = obj[key];
  const row = make('label'), input = make('input', { type: 'range', min, max, step: 0.05, value: level });
  const apply = () => { obj[key] = muted[key] ? 0 : level; };
  input.oninput = () => { level = saved[key] = +input.value; apply(); localStorage.prefs = JSON.stringify(saved); };
  row.append(make('span', { textContent: label }), input);
  if (sound) { // caixinha de mudo: guarda o volume para quando voltar
    const mute = make('input', { type: 'checkbox', checked: !!muted[key], title: 'Mudo' });
    mute.onchange = () => { muted[key] = mute.checked; localStorage.muted = JSON.stringify(muted); apply(); };
    row.append(mute);
  }
  apply();
  (sound ? soundTab : controlsTab).append(row);
}
soundTab.prepend(make('small', { textContent: 'Marque a caixa à direita para deixar um som mudo.' }));

for (const [version, items] of CHANGES) {
  const list = make('ul');
  list.append(...items.map(textContent => make('li', { textContent })));
  newsTab.append(make('h4', { textContent: `Versão ${version}` }), list);
}

// versão no menu; avisa quando há uma mais nova publicada
const newer = (a, b) => a.localeCompare(b, undefined, { numeric: true }) > 0;
export const events = new EventSource('/alive'); // mantém o servidor no ar e recebe o rádio
// consulta de novo a cada minuto, para o botão aparecer sem precisar reabrir o jogo
let updatingNow = false;
function checkVersion(fresh) {
  if (updatingNow) return Promise.resolve();
  return fetch(fresh ? '/version?fresh' : '/version', { cache: 'no-store' }).then(r => r.json()).then(({ version, latest, friend, canUpdate, exe }) => {
    if (updatingNow) return;
    if (friend) document.getElementById('friend').textContent = `Seu amigo entra por: ${friend}`;
    const update = latest && newer(latest, version);
    document.getElementById('version').dataset.old = version;
    document.getElementById('version').textContent = update ? `Versão ${version}. Há uma nova: ${latest}` : `Versão ${version}`;
    document.getElementById('update').className = update ? 'new' : '';
    if (latest) label(document.querySelector('#update a'), 'download', `Baixar a versão ${latest}`);
    document.getElementById('ver').textContent = `v${version}`;
    const link = document.querySelector('#update a');
    // no .exe o botão nunca é um link: mesmo que algo falhe, não abre o navegador para baixar
    if (exe) { link.removeAttribute('href'); link.removeAttribute('target'); link.style.cursor = 'pointer'; }
    if (canUpdate) autoUpdate(update && latest, version);
    else if (exe) { // aberto pelo link: quem atualiza é o PC que está com o jogo, nada para baixar aqui
      link.hidden = true;
      document.getElementById('version').textContent += ' (atualize pelo Sinuca.exe do PC que abriu o jogo)';
    } else link.hidden = false; // rodando pelo código-fonte
    return { update, latest };
  }).catch(err => console.error('checagem de versão', err));
}
checkVersion();
setInterval(checkVersion, 60000);
const checkButton = document.getElementById('check');
checkButton.onclick = async () => {
  checkButton.disabled = true; checkButton.textContent = 'Buscando...';
  const found = await checkVersion(true);
  checkButton.textContent = !found?.latest ? 'Não consegui consultar o GitHub' : found.update ? `Versão ${found.latest} encontrada` : 'Você já tem a mais recente';
  setTimeout(() => { checkButton.disabled = false; label(checkButton, 'refresh', 'Buscar atualização'); }, 4000);
};

// no .exe o botão atualiza o próprio jogo, sem fechar a janela
function autoUpdate(latest, version) {
  const link = document.querySelector('#update a'), status = document.getElementById('version');
  link.hidden = !latest;
  if (!latest) { status.textContent += ' (a mais recente)'; return; }
  label(link, 'download', `Atualizar da ${version} para a ${latest}`);
  link.onclick = async e => {
    e.preventDefault();
    if (!confirm('O jogo vai reiniciar e a partida atual será perdida. Atualizar agora?')) return;
    updatingNow = true;
    link.hidden = true; status.textContent = 'Baixando a versão nova...';
    try {
      const res = await fetch('/update', { method: 'POST', headers: { 'X-Sinuca': '1' } });
      if (!res.ok) throw new Error(await res.text());
      status.textContent = 'Reiniciando...';
      for (let i = 0; i < 60; i++) { // espera o servidor novo responder e recarrega
        await new Promise(r => setTimeout(r, 1000));
        const now = await fetch('/version', { cache: 'no-store' }).then(r => r.json()).catch(() => null);
        if (now && now.version !== status.dataset.old) return location.reload();
      }
      throw new Error('O jogo não voltou. Abra o Sinuca.exe de novo.');
    } catch (err) { updatingNow = false; status.textContent = err.message; link.hidden = false; }
  };
}

// aparência do seu personagem (vale na hora e os outros veem)
const look = { skin: 0, shirt: 0, hair: 0, style: 0, ...JSON.parse(localStorage.look || '{}') };
const names = { skin: 'Pele', shirt: 'Camisa', hair: 'Cabelo', style: 'Penteado' };
for (const key of Object.keys(names)) {
  const row = document.createElement('label'), select = document.createElement('select');
  LOOKS[key].forEach(([text], i) => select.append(new Option(text, i)));
  select.value = look[key];
  select.onchange = () => { look[key] = +select.value; localStorage.look = JSON.stringify(look); setLook(look); };
  row.append(names[key], select); lookTab.append(row);
}
setLook(look);

const toggle = () => { panel.style.display = panel.style.display === 'block' ? 'none' : 'block'; };
document.getElementById('gear').onclick = toggle;
document.getElementById('menugear').onclick = toggle;
addEventListener('keydown', e => { if (e.key === 'Escape') panel.style.display = 'none'; });
