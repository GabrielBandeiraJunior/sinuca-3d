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
