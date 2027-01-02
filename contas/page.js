// janela de cadastro e login: fica na Cloudflare (HTTPS), então a senha nunca passa pelo PC de quem hospeda a sala
export const page = (google) => `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Conta Sinuca 3D</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Afacad+Flux:wght@700&family=Instrument+Sans:wght@400;600&display=swap">
<style>
body{margin:0;min-height:100vh;display:flex;justify-content:center;align-items:center;font:15px "Instrument Sans","Segoe UI",system-ui,sans-serif;background:#17130f;color:#ebe0da}
main{box-sizing:border-box;width:min(360px,92vw);margin:16px 0;padding:22px;border:2px solid #c09038;border-radius:12px;background:radial-gradient(circle at 50% 0%,rgba(129,217,161,.12),transparent 72%),repeating-linear-gradient(45deg,rgba(0,0,0,.13) 0 1px,transparent 1px 3px),#0d3a23;box-shadow:inset 0 1px 0 #ffe0a438,0 0 0 5px #2e150c,0 0 0 6.5px #7d5915,0 8px 0 5px #080301b0}
h1{font:700 24px "Afacad Flux","Segoe UI",sans-serif;margin:0 0 14px;padding-bottom:12px;border-bottom:1px solid #c0903859}
label{display:block;margin:10px 0 4px;font-size:13px;font-weight:600;color:#bec9be}
input{width:100%;box-sizing:border-box;margin-top:4px;padding:10px 12px;border-radius:8px;border:1px solid #c0903859;background:#072214;color:inherit;font:inherit;box-shadow:inset 0 2px 4px #000a}
input:focus{outline:none;border-color:#f5be48}
button,a.g{display:block;width:100%;box-sizing:border-box;margin-top:14px;min-height:44px;padding:10px;border-radius:999px;border:1.5px solid #b88a34;background:linear-gradient(#4e2b1c,#321910 58%,#210f09);color:#f5ebe3;font:600 14px "Instrument Sans","Segoe UI",sans-serif;text-align:center;text-decoration:none;cursor:pointer;box-shadow:inset 0 1px 0 #ffdea438,0 3px 0 #100703}
a.g{line-height:22px}
button.p{background:linear-gradient(#258f57,#15623a 58%,#0c4025);border:2px solid #d8a742;color:#f4fff7}
nav{display:flex;gap:4px;padding:5px;background:#072214;border:1px solid #c0903859;border-radius:12px}
nav button{margin:0;min-height:34px;font-size:13px;padding:6px;background:none;border-color:transparent;box-shadow:none}
nav button.on{background:linear-gradient(#f5be48,#c89228 58%,#8a6400);border:2px solid #ffe29e;color:#231400}
#msg{color:#ffb3b2;min-height:1.3em;margin-top:10px}
.code{font:700 22px ui-monospace,monospace;letter-spacing:2px;text-align:center;padding:12px;border:1px dashed #f5be48;border-radius:8px;background:#072214;user-select:all}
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
if (back.get('e')) { $('msg').textContent = back.get('e'); history.replaceState(null, '', location.pathname + location.search); }
if (back.get('t')) { session = { token: back.get('t'), name: back.get('n') }; history.replaceState(null, '', location.pathname + location.search); ask().catch(err => { $('msg').textContent = err.message; }); }
</script></html>`;

// página inicial e de privacidade (o Google exige as duas para liberar o login a qualquer pessoa)
const doc = (title, body) => `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{margin:0 auto;max-width:640px;padding:24px;font:16px/1.6 system-ui,sans-serif;background:#0f1412;color:#e8eee9}a{color:#ffd98a}</style>
<h1>${title}</h1>${body}</html>`;
export const home = doc('Sinuca 3D', `<p>Jogo de sinuca em 3D para Windows, com partidas contra o computador e em rede local. A conta é opcional.</p>
<p><a href="https://github.com/GabrielBandeiraJunior/sinuca-3d/releases/latest">Baixar o jogo</a> · <a href="/privacidade">Privacidade</a></p>`);
export const privacy = doc('Privacidade do Sinuca 3D', `<p>A conta serve só para identificar o jogador. O que fica guardado:</p>
<ul><li>o nome de usuário;</li>
<li>um resumo criptográfico da senha e do código de backup (os originais não são guardados);</li>
<li>quem entra com o Google: um identificador da conta e o primeiro nome. Não pedimos nem guardamos e-mail, contatos ou arquivos;</li>
<li>as sessões abertas, por até 90 dias;</li>
<li>suas partidas (jogo, adversários, resultado, bolas e data), a pontuação do ranking, a lista de amigos, a hora em que você esteve online pela última vez, em que sala está, e as preferências do jogo;</li>
<li>a contagem de tentativas de login e cadastro, junto com o endereço de internet, para bloquear abusos.</li></ul>
<p>Na voz das salas, o serviço guarda por alguns segundos o apelido e os dados de conexão para um PC encontrar o outro. O áudio vai direto entre os jogadores e não é gravado.</p>
<p>Os dados ficam no serviço da Cloudflare e não são vendidos nem compartilhados para publicidade.</p>
<p>Para pedir a exclusão da sua conta, abra um pedido em <a href="https://github.com/GabrielBandeiraJunior/sinuca-3d/issues">github.com/GabrielBandeiraJunior/sinuca-3d/issues</a> informando o nome de usuário.</p>`);
