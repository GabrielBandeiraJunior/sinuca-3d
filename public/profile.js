// Painel do perfil: estatísticas, histórico, ranking entre amigos e lista de amigos.
import { call, logged } from './account.js';
import { GAMES } from './shared/variants.js';

const $ = id => document.getElementById(id);
const el = (tag, text = '', cls = '') => Object.assign(document.createElement(tag), { textContent: text, className: cls });
const table = (head, rows, empty) => {
  if (!rows.length) return el('p', empty, 'mute');
  const t = el('table'), line = (cells, tag) => { const tr = el('tr'); tr.append(...cells.map(c => el(tag, String(c)))); return tr; };
  t.append(line(head, 'th'), ...rows.map(r => line(r, 'td')));
  return t;
};
const game = g => GAMES[g] ?? g;
const when = at => new Date(at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
let tab = 'stats', data = null;

function draw() {
  const body = $('profilebody');
  for (const b of document.querySelectorAll('#profile nav button')) b.classList.toggle('on', b.dataset.tab === tab);
  if (!data) return;
  $('profilehead').textContent = `${data.name} · ${data.rating} pontos · ${data.streak > 0 ? `${data.streak} vitória(s) seguida(s)` : data.streak < 0 ? `${-data.streak} derrota(s) seguida(s)` : 'sem partidas ainda'}`;
  if (tab === 'stats') body.replaceChildren(table(['Jogo', 'Vitórias', 'Derrotas', 'Bolas'], data.stats.map(s => [game(s.game), s.wins, s.losses, s.balls]), 'Jogue uma partida contra o bot ou em rede para começar.'));
  if (tab === 'history') body.replaceChildren(table(['Quando', 'Jogo', 'Contra', 'Resultado', 'Bolas'], data.history.map(m => [when(m.at), game(m.game), m.opponent, (m.won ? 'venceu' : 'perdeu') + (m.ranked ? ' (ranking)' : ''), m.balls]), 'Nenhuma partida ainda.'));
  if (tab === 'ranking') body.replaceChildren(table(['#', 'Jogador', 'Pontos'], data.ranking.map((r, i) => [i + 1, r.me ? `${r.name} (você)` : r.name, r.rating]), ''), el('p', 'Só partidas 1 contra 1 em rede, com os dois na conta, mudam os pontos.', 'mute'));
  if (tab === 'friends') {
    const form = el('form'), input = Object.assign(el('input'), { placeholder: 'Nome de usuário do amigo', maxLength: 16, required: true }), note = el('p', '', 'mute');
    form.append(input, el('button', 'Adicionar'));
    const change = async (op, name) => { try { await call('/friends', { op, name }); await load(); } catch (e) { note.textContent = e.message; } };
    form.onsubmit = e => { e.preventDefault(); change('add', input.value); };
    const list = el('ul', '', 'friends');
    for (const f of data.friends) {
      const item = el('li'), status = f.incoming ? 'quer ser seu amigo' : f.pending ? 'esperando aceitar' : f.online ? `online${f.place ? ' · ' + f.place : ''}` : 'offline';
      item.append(el('i', '', f.online ? 'dot on' : 'dot'), el('b', f.name), el('span', status, 'mute'));
      if (f.incoming) { const ok = el('button', 'Aceitar'); ok.onclick = () => change('add', f.name); item.append(ok); }
      const out = el('button', f.incoming ? 'Recusar' : 'Remover'); out.onclick = () => change('remove', f.name); item.append(out);
      list.append(item);
    }
    body.replaceChildren(form, note, data.friends.length ? list : el('p', 'Adicione um amigo pelo nome de usuário. Ele precisa aceitar.', 'mute'));
  }
}
async function load() {
  try { data = await call('/profile'); draw(); }
  catch (e) { $('profilebody').replaceChildren(el('p', e.status ? e.message : 'Sem conexão com o serviço de contas.', 'mute')); }
}

export function initProfile() {
  const box = $('profile');
  $('profilebtn').onclick = () => { box.hidden = false; data = null; $('profilehead').textContent = ''; $('profilebody').replaceChildren(el('p', 'Carregando...', 'mute')); load(); };
  $('profileclose').onclick = () => { box.hidden = true; };
  for (const b of box.querySelectorAll('nav button')) b.onclick = () => { tab = b.dataset.tab; draw(); };
}
// chamado quando alguém entra ou sai da conta
export function refreshProfileButton(requests) {
  const b = $('profilebtn');
  b.hidden = !logged();
  if (requests !== undefined) b.textContent = requests ? `Perfil (${requests})` : 'Perfil';
  if (!logged()) $('profile').hidden = true;
}
