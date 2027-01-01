// Contas do Sinuca 3D (Cloudflare Worker + D1): usuário e senha, código de backup e Google.
import { page, home, privacy } from './page.js';
import { socialRoutes } from './social.js';
import { voiceRoutes, voicePage } from './voice.js';

const DAY = 864e5, SESSION = 90 * DAY, REQUEST = 10 * 60e3, LOCK = 15 * 60e3, MAX_TRIES = 8;
const enc = new TextEncoder();
const hex = bytes => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
const random = (n = 32) => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha = async text => hex(await crypto.subtle.digest('SHA-256', enc.encode(text)));
// sem 0/O e 1/I, para copiar à mão sem errar
const ABC = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const readable = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => ABC[b % 32]).join('');
const newBackup = () => readable(16).match(/.{4}/g).join('-');
const plain = code => String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type,authorization', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...CORS } });
class Refused extends Error { constructor(message, status = 400) { super(message); this.status = status; } }

const one = (env, sql, ...args) => env.DB.prepare(sql).bind(...args).first();
const run = (env, sql, ...args) => env.DB.prepare(sql).bind(...args).run();
const all = async (env, sql, ...args) => (await env.DB.prepare(sql).bind(...args).all()).results;

function validName(name) {
  name = String(name || '').trim();
  if (!/^[\p{L}\p{N}_. -]{3,16}$/u.test(name)) throw new Refused('Usuário: de 3 a 16 letras, números, espaço, ponto ou traço.');
  return name;
}
const validKey = key => { if (!/^[0-9a-f]{64}$/.test(key)) throw new Refused('Senha inválida.'); return key; };

// trava quem fica tentando: por usuário e por endereço
async function guard(env, keys) {
  for (const key of keys) {
    const t = await one(env, 'SELECT n, until FROM tries WHERE key = ?', key);
    if (t && t.n >= MAX_TRIES && t.until > Date.now()) throw new Refused('Muitas tentativas. Espere 15 minutos.', 429);
  }
}
const failed = async (env, keys) => { for (const key of keys) await run(env, 'INSERT INTO tries (key, n, until) VALUES (?1, 1, ?2) ON CONFLICT(key) DO UPDATE SET n = CASE WHEN until > ?3 THEN n + 1 ELSE 1 END, until = ?2', key, Date.now() + LOCK, Date.now()); };

async function startSession(env, user) {
  const token = random();
  await run(env, 'INSERT INTO sessions (hash, user, expires) VALUES (?, ?, ?)', await sha(token), user.id, Date.now() + SESSION);
  return { token, name: user.name };
}
async function sessionUser(env, token) {
  const user = token && await one(env, 'SELECT users.id, users.name FROM sessions JOIN users ON users.id = sessions.user WHERE hash = ? AND expires > ?', await sha(String(token)), Date.now());
  if (!user) throw new Refused('Sessão encerrada. Entre de novo.', 401);
  return user;
}
async function newCode(env, id) {
  const backup = newBackup();
  await run(env, 'UPDATE users SET backup = ? WHERE id = ?', await sha(plain(backup)), id);
  return backup;
}
async function setPassword(env, id, key) {
  const salt = random(16);
  await run(env, 'UPDATE users SET salt = ?, pass = ? WHERE id = ?', salt, await sha(salt + key), id);
  return newCode(env, id);
}
const openRequest = async (env, id) => {
  const request = await one(env, 'SELECT * FROM requests WHERE id = ? AND expires > ?', String(id || ''), Date.now());
  if (!request) throw new Refused('Este pedido de login venceu. Clique em Entrar no jogo outra vez.', 410);
  return request;
};

const routes = {
  // o jogo abre um pedido, mostra o código e fica perguntando pelo resultado
  async 'POST /start'(env) {
    await run(env, 'DELETE FROM requests WHERE expires < ?', Date.now());
    await run(env, 'DELETE FROM sessions WHERE expires < ?', Date.now());
    const id = random(16), secret = random(), code = readable(4);
    await run(env, 'INSERT INTO requests (id, secret, code, expires) VALUES (?, ?, ?, ?)', id, await sha(secret), code, Date.now() + REQUEST);
    return { id, secret, code };
  },
  async 'POST /result'(env, body) {
    const request = await openRequest(env, body.id);
    if (request.secret !== await sha(String(body.secret || ''))) throw new Refused('Pedido inválido.', 403);
    if (!request.user) return { waiting: true };
    await run(env, 'DELETE FROM requests WHERE id = ?', request.id);
    return startSession(env, await one(env, 'SELECT id, name FROM users WHERE id = ?', request.user));
  },
  async 'POST /request'(env, body) { await sessionUser(env, body.token); return { code: (await openRequest(env, body.id)).code }; },
  async 'POST /confirm'(env, body) {
    const user = await sessionUser(env, body.token), request = await openRequest(env, body.id);
    await run(env, 'UPDATE requests SET user = ? WHERE id = ? AND user IS NULL', user.id, request.id);
    return { ok: true };
  },
  async 'POST /register'(env, body, ip) {
    const name = validName(body.name), key = validKey(body.key), keys = ['new:' + ip];
    await guard(env, keys);
    if (await one(env, 'SELECT id FROM users WHERE lower = ?', name.toLowerCase())) throw new Refused('Este usuário já existe.', 409);
    await failed(env, keys); // conta também os cadastros, para ninguém criar contas em massa
    await run(env, 'INSERT INTO users (name, lower) VALUES (?, ?)', name, name.toLowerCase());
    const user = await one(env, 'SELECT id, name FROM users WHERE lower = ?', name.toLowerCase());
    const backup = await setPassword(env, user.id, key);
    return { ...await startSession(env, user), backup };
  },
  async 'POST /login'(env, body, ip) {
    const name = validName(body.name), key = validKey(body.key), keys = ['user:' + name.toLowerCase(), 'ip:' + ip];
    await guard(env, keys);
    const user = await one(env, 'SELECT * FROM users WHERE lower = ?', name.toLowerCase());
    if (!user?.pass || user.pass !== await sha(user.salt + key)) { await failed(env, keys); throw new Refused('Usuário ou senha incorretos.', 401); }
    await run(env, 'DELETE FROM tries WHERE key = ?', keys[0]);
    return startSession(env, user);
  },
  // esqueceu a senha: entra com usuário + código de backup; senha nova é opcional. O código vale uma vez e vem outro
  async 'POST /recover'(env, body, ip) {
    const name = validName(body.name), key = body.key ? validKey(body.key) : null, keys = ['user:' + name.toLowerCase(), 'ip:' + ip];
    await guard(env, keys);
    const user = await one(env, 'SELECT * FROM users WHERE lower = ?', name.toLowerCase());
    if (!user?.backup || user.backup !== await sha(plain(body.code))) { await failed(env, keys); throw new Refused('Usuário ou código de backup incorretos.', 401); }
    await run(env, 'DELETE FROM tries WHERE key = ?', keys[0]);
    await run(env, 'DELETE FROM sessions WHERE user = ?', user.id); // derruba quem estava com a senha antiga
    const backup = key ? await setPassword(env, user.id, key) : await newCode(env, user.id);
    return { ...await startSession(env, user), backup };
  },
  async 'GET /me'(env, body, ip, request) { return { name: (await sessionUser(env, bearer(request))).name }; },
  async 'POST /logout'(env, body, ip, request) { await run(env, 'DELETE FROM sessions WHERE hash = ?', await sha(bearer(request))); return { ok: true }; },
};
const bearer = request => (request.headers.get('authorization') || '').replace(/^Bearer /, '');

Object.assign(routes, socialRoutes({ one, all, run, sha, random, sessionUser, bearer: r => bearer(r), validName, Refused }));

Object.assign(routes, voiceRoutes({ one, all, run, Refused }));

// ---------- Google ----------
// O Google devolve um comprovante assinado direto para cá; conferimos a assinatura, então não existe chave secreta para guardar.
const redirectUri = url => url.origin + '/google/back';
function toGoogle(env, url) {
  const to = new URL('https://accounts.google.com/o/oauth2/v2/auth'), id = url.searchParams.get('p') || '';
  to.search = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: redirectUri(url), response_type: 'id_token', response_mode: 'form_post', scope: 'openid profile', state: id, nonce: id, prompt: 'select_account' });
  return Response.redirect(to.href, 302);
}
const unbase = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const readPart = text => JSON.parse(new TextDecoder().decode(unbase(text)));
async function googleClaims(env, token, nonce) {
  try {
    const [head, body, signature] = token.split('.'), { kid, alg } = readPart(head);
    const { keys } = await fetch('https://www.googleapis.com/oauth2/v3/certs').then(r => r.json());
    const jwk = alg === 'RS256' && keys.find(k => k.kid === kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, unbase(signature), enc.encode(head + '.' + body))) return null;
    const who = readPart(body);
    const ok = ['https://accounts.google.com', 'accounts.google.com'].includes(who.iss) && who.aud === env.GOOGLE_CLIENT_ID && who.exp * 1000 > Date.now() && who.nonce === nonce && who.sub;
    return ok ? who : null;
  } catch { return null; }
}
async function fromGoogle(env, url, form) {
  const request = await openRequest(env, form.get('state'));
  const who = await googleClaims(env, String(form.get('id_token') || ''), request.id);
  if (!who) return Response.redirect(`${url.origin}/enter?p=${request.id}#${new URLSearchParams({ e: 'O Google não confirmou o login. Tente de novo.' })}`, 303);
  let user = await one(env, 'SELECT id, name FROM users WHERE google = ?', who.sub);
  if (!user) { // primeira vez: guarda só o identificador e um nome de usuário, sem e-mail
    const base = String(who.given_name || who.name || 'Jogador').replace(/[^\p{L}\p{N}_. -]/gu, '').trim().slice(0, 12) || 'Jogador';
    let name = base.length < 3 ? base + ' 3D' : base;
    while (await one(env, 'SELECT id FROM users WHERE lower = ?', name.toLowerCase())) name = base + ' ' + readable(3);
    await run(env, 'INSERT INTO users (name, lower, google) VALUES (?, ?, ?)', name, name.toLowerCase(), who.sub);
    user = await one(env, 'SELECT id, name FROM users WHERE google = ?', who.sub);
  }
  const { token, name } = await startSession(env, user);
  return Response.redirect(`${url.origin}/enter?p=${request.id}#${new URLSearchParams({ t: token, n: name })}`, 303);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
      if (request.method === 'GET' && url.pathname === '/enter') return new Response(page(!!env.GOOGLE_CLIENT_ID), { headers: { 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' } });
      if (request.method === 'GET' && url.pathname === '/voz') return new Response(voicePage, { headers: { 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' } });
      if (env.GOOGLE_CLIENT_ID && url.pathname === '/google') return toGoogle(env, url);
      if (env.GOOGLE_CLIENT_ID && url.pathname === '/google/back' && request.method === 'POST') return await fromGoogle(env, url, new URLSearchParams(await request.text()));
      if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/privacidade')) return new Response(url.pathname === '/' ? home : privacy, { headers: { 'content-type': 'text/html; charset=utf-8' } });
      const route = routes[`${request.method} ${url.pathname}`];
      if (!route) return json({ error: 'Não encontrado.' }, 404);
      const body = request.method === 'POST' ? await request.json().catch(() => ({})) : {};
      return json(await route(env, body ?? {}, request.headers.get('cf-connecting-ip') || 'local', request));
    } catch (e) {
      if (e instanceof Refused) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'Erro no serviço de contas.' }, 500);
    }
  },
};
