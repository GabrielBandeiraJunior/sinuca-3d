// janela de cadastro e login: fica na Cloudflare (HTTPS), então a senha nunca passa pelo PC de quem hospeda a sala
export const page = (google) => `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Conta Sinuca 3D</title>
<style>
body{margin:0;font:15px system-ui,sans-serif;background:#0f1412;color:#e8eee9;display:flex;justify-content:center}
main{width:min(340px,92vw);padding:24px 0}
h1{font-size:22px;margin:0 0 16px}
label{display:block;margin:10px 0 4px;font-size:13px;color:#9fb0a6}
input{width:100%;box-sizing:border-box;padding:10px;border-radius:8px;border:1px solid #33423a;background:#161d1a;color:inherit;font:inherit}
button,a.g{display:block;width:100%;box-sizing:border-box;margin-top:12px;padding:11px;border-radius:8px;border:1px solid #33423a;background:#1d2622;color:inherit;font:inherit;text-align:center;text-decoration:none;cursor:pointer}
button.p{background:#1f7a4d;border-color:#1f7a4d}
nav{display:flex;gap:6px}nav button{margin:0;font-size:13px;padding:8px}nav button.on{border-color:#ffd98a}
#msg{color:#ff9b9b;min-height:1.3em;margin-top:10px}
.code{font:700 22px ui-monospace,monospace;letter-spacing:2px;text-align:center;padding:12px;border:1px dashed #ffd98a;border-radius:8px;user-select:all}
[hidden]{display:none}
</style>
<main>
<h1>Conta Sinuca 3D</h1>
<section id="forms">
  <nav><button type="button" data-tab="login">Entrar</button><button type="button" data-tab="register">Criar conta</button><button type="button" data-tab="recover">Esqueci a senha</button></nav>
  <form id="form">
    <label>Usuário<input id="name" autocomplete="username" minlength="3" maxlength="16" required></label>
    <label id="codeBox">Código de backup<input id="code" autocomplete="off" placeholder="XXXX-XXXX-XXXX-XXXX"></label>
    <label id="passLabel"><span>Senha</span><input id="pass" type="password" minlength="8" maxlength="100" required></label>
    <button class="p" id="go"></button>
  </form>
  ${google ? '<a class="g" id="google">Entrar com o Google</a>' : ''}
  <div id="msg"></div>
</section>
<section id="backup" hidden>
  <p><b>Guarde este código de backup.</b> Ele aparece só agora e é o único jeito de entrar se você esquecer a senha.</p>
  <div class="code" id="newCode"></div>
  <button type="button" id="copy">Copiar</button>
  <button type="button" class="p" id="saved">Já guardei</button>
</section>
<section id="confirm" hidden>
  <p>Conectar o jogo à conta <b id="who"></b>?</p>
  <p>Confira se este é o código que aparece no jogo:</p>
  <div class="code" id="check"></div>
  <p><small>Se não for o mesmo, ou se você não pediu para entrar, feche esta janela.</small></p>
  <button type="button" class="p" id="yes">É o mesmo, conectar</button>
</section>
<section id="done" hidden><p>Pronto! Pode voltar ao jogo.</p></section>
</main>
<script>
const $ = id => document.getElementById(id), request = new URLSearchParams(location.search).get('p') || '';
let tab = 'login', session = null;
const show = id => { for (const s of document.querySelectorAll('section')) s.hidden = s.id !== id; };
function pick(t) {
  tab = t;
  for (const b of document.querySelectorAll('[data-tab]')) b.className = b.dataset.tab === t ? 'on' : '';
  $('codeBox').hidden = t !== 'recover'; $('code').required = t === 'recover';
  $('pass').required = t !== 'recover';
  $('passLabel').firstElementChild.textContent = t === 'recover' ? 'Nova senha (opcional)' : t === 'register' ? 'Senha (8 ou mais caracteres)' : 'Senha';
  $('go').textContent = { login: 'Entrar', register: 'Criar conta', recover: 'Entrar com o código' }[t];
  $('msg').textContent = '';
}
for (const b of document.querySelectorAll('[data-tab]')) b.onclick = () => pick(b.dataset.tab);
pick('login');
if ($('google')) $('google').href = '/google?p=' + encodeURIComponent(request);
const api = async (path, body) => {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), d = await r.json();
  if (!r.ok) throw new Error(d.error || 'Não deu certo.');
  return d;
};
// a parte cara do cálculo da senha é feita aqui; a senha em si nunca é enviada
async function derive(name, pass) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt: new TextEncoder().encode('sinuca3d:' + name.trim().toLowerCase()) }, key, 256);
  return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function ask() {
  const info = await api('/request', { id: request, token: session.token });
  $('who').textContent = session.name; $('check').textContent = info.code; show('confirm');
}
$('form').onsubmit = async e => {
  e.preventDefault(); $('msg').textContent = ''; $('go').disabled = true;
  try {
    const name = $('name').value.trim(), key = $('pass').value ? await derive(name, $('pass').value) : '';
    session = await api('/' + tab, { name, key, code: $('code').value });
    if (session.backup) { $('newCode').textContent = session.backup; show('backup'); } else await ask();
  } catch (err) { $('msg').textContent = err.message; }
  $('go').disabled = false;
};
$('copy').onclick = () => navigator.clipboard.writeText($('newCode').textContent).then(() => { $('copy').textContent = 'Copiado'; });
$('saved').onclick = () => ask().catch(err => { show('forms'); $('msg').textContent = err.message; });
$('yes').onclick = async () => { try { await api('/confirm', { id: request, token: session.token }); show('done'); setTimeout(close, 1500); } catch (err) { show('forms'); $('msg').textContent = err.message; } };
// volta do Google: o servidor devolve a sessão depois do #
const back = new URLSearchParams(location.hash.slice(1));
if (back.get('t')) { session = { token: back.get('t'), name: back.get('n') }; history.replaceState(null, '', location.pathname + location.search); ask().catch(err => { $('msg').textContent = err.message; }); }
</script></html>`;
