// Conta do jogador: o cadastro e o login acontecem na janela do serviço de contas; o jogo só recebe a sessão.
import { ACCOUNTS_URL } from './account-config.js';

export const URL_ = (localStorage.accounts || ACCOUNTS_URL).replace(/\/+$/, '');
const $ = id => document.getElementById(id);
const SYNCED = ['look', 'prefs', 'game'];

export const logged = () => !!(URL_ && localStorage.session);
export async function call(path, body, token = localStorage.session) {
  const r = await fetch(URL_ + path, { method: body ? 'POST' : 'GET', headers: { ...(body && { 'content-type': 'application/json' }), ...(token && { authorization: 'Bearer ' + token }) }, body: body && JSON.stringify(body) });
  const data = await r.json();
  if (!r.ok) throw Object.assign(new Error(data.error || 'Não deu certo.'), { status: r.status });
  return data;
}
// ingresso de uso único para a sala saber que o nome é mesmo desta conta
export const ticket = () => logged() ? Promise.race([call('/ticket', {}).then(r => r.ticket, () => ''), new Promise(ok => setTimeout(ok, 3000, ''))]) : Promise.resolve('');
export const reportSolo = result => { if (logged()) call('/solo', result).catch(() => {}); };

// preferências: as da conta valem em qualquer PC
const snapshot = () => Object.fromEntries(SYNCED.filter(k => localStorage[k] !== undefined).map(k => [k, localStorage[k]]));
async function pullPrefs() {
  const { prefs } = await call('/prefs');
  if (!prefs) return pushPrefs();
  const changed = SYNCED.some(k => prefs[k] !== undefined && prefs[k] !== localStorage[k]);
  for (const k of SYNCED) if (prefs[k] !== undefined) localStorage[k] = prefs[k];
  localStorage.synced = JSON.stringify(snapshot());
  if (changed && !document.body.classList.contains('inmatch')) location.reload();
}
async function pushPrefs() {
  const now = JSON.stringify(snapshot());
  if (now === localStorage.synced) return;
  await call('/prefs', { prefs: snapshot() });
  localStorage.synced = now;
}

export function initAccount({ place = () => '', onRequests = () => {}, onChange = () => {} } = {}) {
  if (!URL_) return;
  const name = $('name'), button = $('account'), note = $('accountnote');
  let waiting = 0;

  const show = (user, text = '') => {
    if (user) { name.value = user; name.dispatchEvent(new Event('input')); }
    name.readOnly = !!localStorage.session;
    button.hidden = false;
    button.textContent = localStorage.session ? 'Sair da conta' : waiting ? 'Cancelar' : 'Entrar na conta';
    note.textContent = text;
    onChange();
  };
  const ping = async () => {
    if (!logged() || document.hidden) return;
    try { onRequests((await call('/ping', { place: place() })).requests); await pushPrefs(); } catch { /* sem internet: tenta de novo depois */ }
  };

  button.onclick = async () => {
    if (localStorage.session) {
      await pushPrefs().catch(() => {});
      call('/logout', {}).catch(() => {});
      delete localStorage.session; delete localStorage.account; delete localStorage.synced;
      name.value = localStorage.guest ?? ''; name.dispatchEvent(new Event('input'));
      return show();
    }
    if (waiting) { waiting = 0; return show(); }
    // a janela abre já no clique, senão o navegador bloqueia
    const win = window.open('', 'sinuca-conta', 'width=420,height=640');
    localStorage.guest = name.value;
    const turn = waiting = Date.now();
    try {
      const { id, secret, code } = await call('/start', {});
      const address = `${URL_}/enter?p=${id}`;
      if (win) { win.opener = null; win.location = address; }
      show(null, `Código deste pedido: ${code}`);
      if (!win) note.append(' · ', Object.assign(document.createElement('a'), { href: address, target: '_blank', textContent: 'abrir a janela de login' }));
      while (waiting === turn && Date.now() - turn < 10 * 60e3) {
        await new Promise(done => setTimeout(done, 1500));
        const r = await call('/result', { id, secret });
        if (waiting !== turn) return;
        if (r.token) { waiting = 0; localStorage.session = r.token; localStorage.account = r.name; show(r.name); ping(); return pullPrefs().catch(() => {}); }
      }
      if (waiting === turn) { waiting = 0; show(null, 'O pedido de login venceu.'); }
    } catch (e) {
      if (waiting !== turn) return;
      waiting = 0; win?.close();
      show(null, e.status ? e.message : 'Serviço de contas indisponível. Dá para jogar sem entrar.');
    }
  };

  show(localStorage.session ? localStorage.account : null);
  // confere se a sessão ainda vale; sem internet, mantém o nome
  if (localStorage.session) call('/me').then(r => { localStorage.account = r.name; show(r.name); ping(); return pullPrefs(); })
    .catch(e => { if (e.status !== 401) return; delete localStorage.session; delete localStorage.account; show(null, e.message); });
  setInterval(ping, 60e3);
}
