// Conta do jogador: o cadastro e o login acontecem na janela do serviço de contas; o jogo só recebe a sessão.
import { ACCOUNTS_URL } from './account-config.js';

const URL_ = (localStorage.accounts || ACCOUNTS_URL).replace(/\/+$/, '');
const $ = id => document.getElementById(id);

export function initAccount() {
  if (!URL_) return;
  const name = $('name'), button = $('account'), note = $('accountnote');
  let waiting = 0;

  const call = async (path, body, token) => {
    const r = await fetch(URL_ + path, { method: body ? 'POST' : 'GET', headers: { ...(body && { 'content-type': 'application/json' }), ...(token && { authorization: 'Bearer ' + token }) }, body: body && JSON.stringify(body) });
    const data = await r.json();
    if (!r.ok) throw Object.assign(new Error(data.error || 'Não deu certo.'), { status: r.status });
    return data;
  };
  const show = (user, text = '') => {
    if (user) { name.value = user; name.dispatchEvent(new Event('input')); }
    name.readOnly = !!localStorage.session;
    button.hidden = false;
    button.textContent = localStorage.session ? 'Sair da conta' : waiting ? 'Cancelar' : 'Entrar na conta';
    note.textContent = text;
  };

  button.onclick = async () => {
    if (localStorage.session) {
      call('/logout', {}, localStorage.session).catch(() => {});
      delete localStorage.session; delete localStorage.account;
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
        if (r.token) { waiting = 0; localStorage.session = r.token; localStorage.account = r.name; return show(r.name); }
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
  if (localStorage.session) call('/me', null, localStorage.session).then(r => { localStorage.account = r.name; show(r.name); })
    .catch(e => { if (e.status !== 401) return; delete localStorage.session; delete localStorage.account; show(null, e.message); });
}
