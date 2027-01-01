import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import worker from './worker.js';
import { localEnv } from './local.mjs';

const env = localEnv();
const key = p => createHash('sha256').update(p).digest('hex');
const call = async (path, body, token, ip = '1.1.1.1') => {
  const r = await worker.fetch(new Request('http://x' + path, { method: body ? 'POST' : 'GET', headers: { 'cf-connecting-ip': ip, ...(token && { authorization: 'Bearer ' + token }) }, body: body && JSON.stringify(body) }), env);
  return { status: r.status, ...await r.json() };
};
let failed = 0;
const test = async (name, fn) => { try { await fn(); console.log('ok   ', name); } catch (e) { failed++; console.log('FALHA', name, '-', e.message); } };

let backup, token;
await test('conta: cadastro entrega código de backup', async () => { const r = await call('/register', { name: 'Zé Bola', key: key('senha123') }); assert.equal(r.status, 200); assert.match(r.backup, /^[2-9A-Z]{4}(-[2-9A-Z]{4}){3}$/); ({ backup, token } = r); });
await test('conta: usuário repetido é recusado, mesmo com outra caixa', async () => assert.equal((await call('/register', { name: 'zé bola', key: key('x') })).status, 409));
await test('conta: senha certa entra, errada não', async () => { assert.equal((await call('/login', { name: 'ZÉ BOLA', key: key('senha123') })).name, 'Zé Bola'); assert.equal((await call('/login', { name: 'Zé Bola', key: key('outra') })).status, 401); });
await test('conta: o jogo só recebe a sessão depois da confirmação', async () => {
  const s = await call('/start', {});
  assert.ok((await call('/result', { id: s.id, secret: s.secret })).waiting);
  assert.equal((await call('/result', { id: s.id, secret: 'errado' })).status, 403);
  assert.equal((await call('/request', { id: s.id, token })).code, s.code);
  await call('/confirm', { id: s.id, token });
  const r = await call('/result', { id: s.id, secret: s.secret });
  assert.equal(r.name, 'Zé Bola'); assert.equal((await call('/me', null, r.token)).name, 'Zé Bola');
  assert.equal((await call('/result', { id: s.id, secret: s.secret })).status, 410);
});
await test('conta: código de backup troca a senha, vale uma vez e derruba as sessões', async () => {
  const r = await call('/recover', { name: 'Zé Bola', key: key('nova12345'), code: backup.toLowerCase().replace(/-/g, ' ') });
  assert.equal(r.status, 200); assert.notEqual(r.backup, backup);
  assert.equal((await call('/me', null, token)).status, 401);
  assert.equal((await call('/recover', { name: 'Zé Bola', key: key('a'), code: backup })).status, 401);
  assert.equal((await call('/login', { name: 'Zé Bola', key: key('nova12345') })).status, 200);
});
await test('conta: só usuário e código também entra, sem mudar a senha', async () => { const s = await call('/register', { name: 'Ana', key: key('segredo99') }, null, '2.2.2.2'); const r = await call('/recover', { name: 'Ana', code: s.backup }); assert.equal(r.status, 200); assert.equal((await call('/login', { name: 'Ana', key: key('segredo99') })).status, 200); });
await test('conta: sair encerra a sessão', async () => { const r = await call('/login', { name: 'Zé Bola', key: key('nova12345') }); await call('/logout', {}, r.token); assert.equal((await call('/me', null, r.token)).status, 401); });
await test('conta: muitas tentativas travam', async () => { for (let i = 0; i < 8; i++) await call('/login', { name: 'Zé Bola', key: key('chute' + i) }, null, '9.9.9.9'); assert.equal((await call('/login', { name: 'Zé Bola', key: key('nova12345') }, null, '9.9.9.9')).status, 429); });
if (failed) process.exit(1);

// ---------- perfil ----------
{
  const senv = localEnv();
  const api = async (path, body, token) => { const r = await worker.fetch(new Request('http://x' + path, { method: body ? 'POST' : 'GET', headers: token ? { authorization: 'Bearer ' + token } : {}, body: body && JSON.stringify(body) }), senv); return { status: r.status, ...await r.json() }; };
  const a = await api('/register', { name: 'Ana', key: key('1') }), b = await api('/register', { name: 'Beto', key: key('2') });
  const proof = async who => (await api('/verify', { ticket: (await api('/ticket', {}, who.token)).ticket }));
  let pa, pb;
  await test('perfil: ingresso vira nome verificado e só vale uma vez', async () => { const { ticket } = await api('/ticket', {}, a.token); pa = await api('/verify', { ticket }); assert.equal(pa.name, 'Ana'); assert.equal((await api('/verify', { ticket })).status, 401); pb = await proof(b); });
  await test('perfil: nome com conta é reconhecido', async () => { assert.equal((await api('/taken', { name: 'ANA' })).taken, true); assert.equal((await api('/taken', { name: 'Zeca' })).taken, false); });
  await test('perfil: partida entre duas contas mexe no ranking', async () => { const r = await api('/report', { game: 'bola9', players: [{ proof: pa.proof, name: 'Ana', won: true, balls: 5 }, { proof: pb.proof, name: 'Beto', balls: 3 }] }); assert.equal(r.ranked, true); const p = await api('/profile', null, a.token); assert.equal(p.rating, 1016); assert.equal(p.streak, 1); assert.deepEqual([p.stats[0].wins, p.stats[0].balls], [1, 5]); assert.equal(p.history[0].opponent, 'Beto'); assert.equal((await api('/profile', null, b.token)).rating, 984); });
  await test('perfil: repetir o resultado na hora é recusado, e sem comprovante também', async () => { assert.equal((await api('/report', { game: 'bola9', players: [{ proof: pa.proof, won: true }, { proof: pb.proof }] })).status, 429); assert.equal((await api('/report', { game: 'bola9', players: [{ proof: 'falso', won: true }, { proof: 'falso2' }] })).status, 400); });
  await test('perfil: amizade precisa ser aceita para mostrar quem está online', async () => {
    await api('/friends', { name: 'beto', op: 'add' }, a.token); await api('/ping', { place: 'Salão' }, b.token);
    let p = await api('/profile', null, a.token); assert.deepEqual([p.friends[0].pending, p.friends[0].online], [true, false]);
    assert.equal((await api('/ping', {}, b.token)).requests, 1); await api('/friends', { name: 'Ana', op: 'add' }, b.token); await api('/ping', { place: 'Salão' }, b.token);
    p = await api('/profile', null, a.token); assert.deepEqual([p.friends[0].online, p.friends[0].place], [true, 'Salão']); assert.deepEqual(p.ranking.map(x => x.name), ['Ana', 'Beto']);
    await api('/friends', { name: 'Beto', op: 'remove' }, a.token); assert.equal((await api('/profile', null, b.token)).friends.length, 0);
  });
  await test('perfil: preferências vão e voltam', async () => { await api('/prefs', { prefs: { look: '{"shirt":2}' } }, a.token); assert.equal((await api('/prefs', null, a.token)).prefs.look, '{"shirt":2}'); assert.equal((await api('/prefs', { prefs: { x: 'y'.repeat(5000) } }, a.token)).status, 400); });
}

// ---------- voz ----------
await test('voz: dois na mesma sala se veem e trocam mensagens', async () => {
  const venv = localEnv(), room = 'a'.repeat(24);
  const say = async body => (await worker.fetch(new Request('http://x/voice', { method: 'POST', body: JSON.stringify({ room, ...body }) }), venv)).json();
  await say({ id: '1'.repeat(16), name: 'Ana' });
  const two = await say({ id: '2'.repeat(16), name: 'Beto', signals: [{ to: '1'.repeat(16), data: 'oi' }] });
  assert.equal(two.peers[0].name, 'Ana');
  const one = await say({ id: '1'.repeat(16) }); assert.deepEqual(one.signals, [{ from: '2'.repeat(16), data: 'oi' }]); assert.equal((await say({ id: '1'.repeat(16) })).signals.length, 0);
  await say({ id: '2'.repeat(16), leave: true }); assert.equal((await say({ id: '1'.repeat(16) })).peers.length, 0);
  assert.equal((await worker.fetch(new Request('http://x/voice', { method: 'POST', body: '{"room":"curta","id":"x"}' }), venv)).status, 400);
});

// ---------- Google (simulado: as chaves e o comprovante são criados aqui, no formato do Google) ----------
const genv = localEnv({ GOOGLE_CLIENT_ID: 'id-teste' });
const gcall = async (path, body, form) => { const r = await worker.fetch(new Request('http://x' + path, { method: body || form ? 'POST' : 'GET', body: form ? new URLSearchParams(form) : body && JSON.stringify(body) }), genv); return { status: r.status, location: r.headers.get('location'), text: await r.text() }; };
const algorithm = { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
const pair = await crypto.subtle.generateKey(algorithm, true, ['sign', 'verify']), forger = await crypto.subtle.generateKey(algorithm, true, ['sign', 'verify']);
const jwk = { ...await crypto.subtle.exportKey('jwk', pair.publicKey), kid: 'k1' };
const realFetch = globalThis.fetch;
globalThis.fetch = async () => Response.json({ keys: [jwk] });
const b64 = data => Buffer.from(data).toString('base64url');
const sign = async (claims, key = pair.privateKey) => { const data = b64('{"alg":"RS256","kid":"k1"}') + '.' + b64(JSON.stringify(claims)); return data + '.' + b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(data))); };
const google = async (claims, key) => { const s = JSON.parse((await gcall('/start', {})).text); const token = await sign({ iss: 'https://accounts.google.com', aud: 'id-teste', exp: Date.now() / 1000 + 600, nonce: s.id, ...claims }, key); return { s, back: await gcall('/google/back', null, { state: s.id, id_token: token }) }; };
const finish = async ({ s, back }) => { const h = new URLSearchParams(new URL(back.location).hash.slice(1)); await gcall('/confirm', { id: s.id, token: h.get('t') }); return JSON.parse((await gcall('/result', { id: s.id, secret: s.secret })).text); };

const refused = back => back.status === 303 && back.location.includes('#e=') && !back.location.includes('t=');
await test('google: cancelar no Google volta à janela com aviso', async () => { const s = JSON.parse((await gcall('/start', {})).text); assert.ok(refused(await gcall('/google/back', null, { state: s.id, error: 'access_denied' }))); });
await test('google: sem ID configurado o botão some e a rota não existe', async () => { const page = await worker.fetch(new Request('http://x/enter'), env); assert.ok(!(await page.text()).includes('id="google"')); assert.equal((await worker.fetch(new Request('http://x/google?p=1'), env)).status, 404); });
await test('google: com ID o botão aparece e leva ao Google pedindo só o perfil', async () => { assert.ok((await gcall('/enter?p=1')).text.includes('id="google"')); const r = await gcall('/google?p=pedido1'), to = new URL(r.location); assert.equal(r.status, 302); assert.equal(to.host, 'accounts.google.com'); for (const [k, v] of [['scope', 'openid profile'], ['state', 'pedido1'], ['nonce', 'pedido1'], ['response_type', 'id_token'], ['response_mode', 'form_post'], ['redirect_uri', 'http://x/google/back']]) assert.equal(to.searchParams.get(k), v, k); });
let first;
await test('google: volta cria a conta e o jogo recebe a sessão', async () => { const g = await google({ sub: '111', given_name: 'Maria' }); assert.equal(g.back.status, 303); first = await finish(g); assert.equal(first.name, 'Maria'); });
await test('google: segunda vez entra na mesma conta', async () => { assert.equal((await finish(await google({ sub: '111', given_name: 'Maria' }))).name, first.name); assert.equal((await genv.DB.prepare('SELECT COUNT(*) AS n FROM users').bind().first()).n, 1); });
await test('google: outra pessoa com o mesmo nome ganha outro usuário', async () => assert.ok((await finish(await google({ sub: '222', given_name: 'Maria' }))).name.startsWith('Maria ')));
await test('google: assinatura falsa é recusada', async () => assert.ok(refused((await google({ sub: '111' }, forger.privateKey)).back)));
await test('google: outro aplicativo, comprovante vencido ou de outro pedido são recusados', async () => { for (const bad of [{ aud: 'outro' }, { exp: 1 }, { nonce: 'outro' }, { iss: 'https://falso' }]) assert.ok(refused((await google({ sub: '111', ...bad })).back), JSON.stringify(bad)); });
await test('google: conta do Google não entra com senha', async () => assert.equal((await gcall('/login', { name: 'Maria', key: key('qualquer') })).status, 401));
globalThis.fetch = realFetch;
await test('páginas de início e privacidade existem', async () => { for (const path of ['/', '/privacidade']) assert.equal((await worker.fetch(new Request('http://x' + path), env)).status, 200); });
if (failed) process.exit(1);
