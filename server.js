// Servidor da partida em LAN (Radmin): serve o jogo e é o juiz das tacadas
import http from 'node:http';
import { readFile, writeFile, rename, rm, mkdir } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { networkInterfaces, homedir } from 'node:os';
import { exec, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as sea from 'node:sea';
import { WebSocketServer } from 'ws';
import pkg from './package.json' with { type: 'json' };
import { newState, place, playShot, cloneState, validShot } from './public/shared/game.js';
import { GAMES, gameName, dropPlayer } from './public/shared/variants.js';
import { ACCOUNTS_URL } from './public/account-config.js';
import { install, installed, shortcuts } from './install.js';
import { newRadio, control, position } from './public/shared/radio.js';

const isExe = sea.isSea();
const root = isExe ? null : path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const PORT = Number(process.env.PORT) || 3000;
const hidden = isExe || process.argv.includes('--hidden'); // sem janela: encerra junto com o jogo
const updated = !!process.env.SINUCA_UPDATED; // reiniciado pela atualização: a janela já está aberta
const autoOpen = (hidden || process.argv.includes('--open')) && !process.env.SINUCA_NO_OPEN && !updated;
const isLocal = req => /^(::1|(::ffff:)?127\.)/.test(req.socket.remoteAddress);
// a própria página do jogo neste PC (vale localhost e 127.0.0.1)
const ownPage = req => isLocal(req) && [`localhost:${PORT}`, `127.0.0.1:${PORT}`].includes(req.headers.host);
const radminIp = () => Object.values(networkInterfaces()).flat().find(i => i.family === 'IPv4' && i.address.startsWith('26.'))?.address;

// cada página aberta neste PC mantém uma conexão; sem nenhuma por um tempo, o servidor fecha
let viewers = 0, idle;
const quitAfter = ms => { if (hidden) idle = setTimeout(() => process.exit(0), ms); };
quitAfter(3 * 60000);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

// no .exe os arquivos do jogo vão embutidos; fora dele, vêm da pasta public
async function asset(name) {
  if (isExe) return Buffer.from(sea.getRawAsset(name));
  const file = path.join(root, name);
  if (!file.startsWith(root + path.sep)) throw new Error('fora da pasta');
  return readFile(file);
}

// última versão publicada: o GitHub redireciona /releases/latest para /releases/tag/vX.Y.Z (sem o limite da API)
const RELEASES = 'https://github.com/GabrielBandeiraJunior/sinuca-3d/releases';
let release, checkedAt = 0;
function latestRelease() {
  if (Date.now() - checkedAt < 55000) return release;
  checkedAt = Date.now();
  return release = fetch(`${RELEASES}/latest`, { redirect: 'manual', signal: AbortSignal.timeout(5000) })
    .then(r => r.headers.get('location')?.match(/\/tag\/v(\d+\.\d+\.\d+)$/)?.[1] ?? null).catch(() => null);
}

// baixa o .exe novo, confere o conteúdo, troca os arquivos e reinicia
let updating = false;
async function update() {
  checkedAt = 0;
  const version = await latestRelease();
  if (!version) throw new Error('Não encontrei a versão nova no GitHub.');
  const res = await fetch(`${RELEASES}/download/v${version}/Sinuca-${version}.exe`);
  if (!res.ok) throw new Error('O download falhou.');
  const data = Buffer.from(await res.arrayBuffer());
  // confere se veio inteiro e se é mesmo um programa
  if (data.length !== Number(res.headers.get('content-length')) || data.toString('latin1', 0, 2) !== 'MZ') throw new Error('O arquivo baixado veio incompleto.');
  const me = process.execPath;
  // o executável novo leva a versão no nome, na mesma pasta; o antigo é apagado por ele ao abrir
  const next = me.replace(/[^\\/]+$/, `Sinuca-${version}.exe`);
  if (next === me) throw new Error('Esta já é a versão mais nova.');
  await writeFile(next + '.new', data);
  await rm(next, { force: true });
  await rename(next + '.new', next);
  return () => {
    spawn(next, [], { detached: true, stdio: 'ignore', env: { ...process.env, SINUCA_UPDATED: '1', SINUCA_OLD: me } }).unref();
    process.exit(0);
  };
}
// instalado: os atalhos apontam para o .exe que está abrindo (o nome muda a cada atualização)
if (isExe && installed(process.execPath)) shortcuts(process.execPath).catch(() => {});
// sobra da atualização anterior
const old = process.env.SINUCA_OLD;
if (isExe && old && old !== process.execPath && /[\\/]Sinuca[^\\/]*\.exe$/i.test(old)) setTimeout(() => rm(old, { force: true }).catch(() => {}), 5000);
if (isExe) setTimeout(() => rm(process.execPath + '.old', { force: true }).catch(() => {}), 5000);

// rádio do bar: um só para a sala inteira
const radio = newRadio(), listeners = new Set();
const radioEvent = () => `event: radio\ndata: ${JSON.stringify({ ...radio, pos: position(radio, Date.now()) })}\n\n`;
const radioChanged = () => { const event = radioEvent(); listeners.forEach(res => res.write(event)); };
async function videoTitle(track, changed) {
  const query = encodeURIComponent(`https://www.youtube.com/watch?v=${track.vid}`);
  const info = await fetch(`https://www.youtube.com/oembed?format=json&url=${query}`, { signal: AbortSignal.timeout(5000) }).then(r => r.json()).catch(() => null);
  if (info?.title) { track.title = String(info.title).slice(0, 150); changed(); }
}

// ---------- molduras (ficam no PC que hospeda; cada uma só na sala em que foi colocada) ----------
const DATA = path.join(process.env.SINUCA_DATA || path.join(process.env.APPDATA || homedir(), 'Sinuca3D'), 'molduras');
const MEDIA = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/webm': 'webm' };
let frames = [];
try { frames = JSON.parse(readFileSync(path.join(DATA, 'lista.json'), 'utf8')); } catch { /* ainda não há molduras */ }
const saveFrames = () => mkdir(DATA, { recursive: true }).then(() => writeFile(path.join(DATA, 'lista.json'), JSON.stringify(frames)));
async function body(req, max) {
  const chunks = []; let size = 0;
  for await (const chunk of req) { if ((size += chunk.length) > max) return null; chunks.push(chunk); }
  return Buffer.concat(chunks);
}
// sala pedida: 'sala:Nome' (em rede) ou 'bot:...', 'treino:...', 'local:...' (mesa de um navegador só)
const roomKey = v => typeof v === 'string' && /^(sala|bot|treino|local):.{1,64}$/.test(v) ? v : '';
const liveKey = key => key && (!key.startsWith('sala:') || rooms.has(key.slice(5))); // sala encerrada não recebe mais nada
const uploads = new Map(); // arquivo enviado que ainda não foi fixado -> sala
async function dropFrames(gone) {
  const ids = [...frames.filter(f => gone(f.room ?? '')).map(f => f.id), ...[...uploads].filter(([, key]) => gone(key)).map(([id]) => id)];
  if (!ids.length) return;
  frames = frames.filter(f => !ids.includes(f.id)); ids.forEach(id => uploads.delete(id));
  await saveFrames();
  await Promise.all(ids.map(id => rm(path.join(DATA, id), { force: true }).catch(() => {})));
}
const framesIn = key => key ? frames.filter(f => f.room === key) : [];
async function framesRoute(req, res, url) {
  const key = roomKey(new URLSearchParams(req.url.split('?')[1]).get('sala'));
  const reply = (code, data, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' }); res.end(data); };
  const id = url.match(/^\/(?:frames|media)\/([a-f0-9]{16}\.(jpg|png|gif|webp|mp4|webm))$/);
  if (req.method === 'GET') {
    if (url === '/frames') {
      // molduras de antes desta separação não têm sala: ficam na primeira que for aberta
      if (liveKey(key) && frames.some(f => !f.room)) { frames.forEach(f => { f.room ||= key; }); await saveFrames(); }
      return reply(200, JSON.stringify(framesIn(key)));
    }
    const data = id && await readFile(path.join(DATA, id[1])).catch(() => null);
    return data ? reply(200, data, Object.keys(MEDIA).find(t => MEDIA[t] === id[2])) : reply(404, '{}');
  }
  // o cabeçalho próprio impede que outro site aberto no navegador mexa nas molduras
  if (req.headers['x-sinuca'] !== '1') return reply(403, '{}');
  if (req.method === 'POST' && url === '/frames') {
    const ext = MEDIA[req.headers['content-type']];
    if (!ext) return reply(415, 'Tipo de arquivo não aceito.', 'text/plain; charset=utf-8');
    if (!liveKey(key)) return reply(400, 'Entre em uma sala para colocar uma moldura.', 'text/plain; charset=utf-8');
    if (framesIn(key).length >= 24) return reply(409, 'Já há 24 molduras nesta sala. Remova uma.', 'text/plain; charset=utf-8');
    if (frames.length >= 300) return reply(409, 'Este PC já guarda 300 molduras, somando as salas. Remova uma.', 'text/plain; charset=utf-8');
    const data = await body(req, 20e6);
    if (!data) return reply(413, 'O arquivo passa de 20 MB.', 'text/plain; charset=utf-8');
    const name = `${randomBytes(8).toString('hex')}.${ext}`;
    await mkdir(DATA, { recursive: true }); await writeFile(path.join(DATA, name), data);
    if (!liveKey(key)) { await rm(path.join(DATA, name), { force: true }); return reply(409, 'A sala foi encerrada.', 'text/plain; charset=utf-8'); }
    uploads.set(name, key);
    return reply(200, JSON.stringify({ id: name }));
  }
  if (!id) return reply(404, '{}');
  if (req.method === 'PUT') {
    let m; try { m = JSON.parse(await body(req, 2000)); } catch { return reply(400, '{}'); }
    const keys = ['x', 'y', 'z', 'nx', 'ny', 'nz', 'spin', 'w', 'h'];
    if (!existsSync(path.join(DATA, id[1])) || !liveKey(key) || !keys.every(k => Number.isFinite(m?.[k]) && Math.abs(m[k]) < 1000)) return reply(400, '{}');
    const item = { id: id[1], room: key, ...Object.fromEntries(keys.map(k => [k, m[k]])) };
    const at = frames.findIndex(f => f.id === id[1]);
    if (at >= 0 && frames[at].room !== key) return reply(403, '{}'); // é de outra sala
    if (at >= 0) frames[at] = item; else if (framesIn(key).length < 24 && frames.length < 300) frames.push(item);
    uploads.delete(id[1]);
  } else if (req.method === 'DELETE') {
    if (frames.some(f => f.id === id[1] && f.room !== key)) return reply(403, '{}');
    frames = frames.filter(f => f.id !== id[1]); uploads.delete(id[1]);
    await rm(path.join(DATA, id[1]), { force: true });
  }
  await saveFrames();
  reply(200, '{}');
}

const server = http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  if (/^\/(frames|media)(\/|$)/.test(url)) return framesRoute(req, res, url).catch(() => { res.writeHead(500); res.end(); });
  if (url === '/alive') {
    const local = isLocal(req); // só a janela deste PC mantém o jogo aberto
    if (local) { viewers++; clearTimeout(idle); }
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' }).write(radioEvent());
    listeners.add(res);
    return res.on('close', () => { listeners.delete(res); if (local && --viewers === 0) quitAfter(30000); });
  }
  if (url === '/radio') {
    // o cabeçalho próprio impede que outro site mande comandos pelo navegador
    if (req.method !== 'POST' || req.headers['x-sinuca'] !== '1') return res.writeHead(403).end();
    let body = '';
    for await (const chunk of req) if ((body += chunk).length > 2000) return req.destroy();
    let msg;
    try { msg = JSON.parse(body); } catch { return res.writeHead(400).end(); }
    const changed = control(radio, msg ?? {}, Date.now());
    if (changed) radioChanged();
    if (changed && msg.op === 'add' && radio.queue.at(-1).kind === 'yt') videoTitle(radio.queue.at(-1), radioChanged);
    if (!changed && msg?.op === 'add') return res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Use um link do YouTube ou um link direto de áudio (.mp3).');
    return res.writeHead(200).end();
  }
  if (url === '/update') {
    // só a própria página do jogo neste PC: outro site não consegue enviar este cabeçalho
    if (req.method !== 'POST' || !isExe || !ownPage(req) || req.headers['x-sinuca'] !== '1') return res.writeHead(403).end();
    if (updating) return res.writeHead(409).end();
    updating = true;
    try {
      const restart = await update();
      return res.writeHead(200).end('ok', () => setTimeout(restart, 200));
    } catch (e) {
      updating = false;
      return res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }).end(e.code === 'EPERM' || e.code === 'EACCES' ? 'Sem permissão para gravar na pasta do jogo.' : e.message);
    }
  }
  if (url === '/install') {
    if (req.method !== 'POST' || !isExe || !ownPage(req) || req.headers['x-sinuca'] !== '1') return res.writeHead(403).end();
    return install(process.execPath).then(() => res.writeHead(200).end('ok'), e => res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }).end(e.message));
  }
  if (url === '/encerrar') { // só a própria página do jogo neste PC
    if (req.method !== 'POST' || !ownPage(req) || req.headers['x-sinuca'] !== '1') return res.writeHead(403).end();
    const r = rooms.get(new URLSearchParams(req.url.split('?')[1]).get('sala'));
    if (!r) return res.writeHead(404).end();
    await endRoom(r).catch(() => {});
    return res.writeHead(200).end('ok');
  }
  if (url === '/rooms') {
    const list = [...rooms.values()].map(r => ({ name: r.name, kind: 'lan', cup: r.kind === 'cup', running: !!(r.cup && !r.cup.champion), game: label(r.state.game), created: r.created, locked: !!(r.pass && r.members.size), players: r.seats.filter(s => s.ws).map(s => s.name), people: r.members.size }))
      .concat([...solos.values()].map(({ watchers, last, names, table, ...s }) => ({ ...s, people: s.people + watchers.size })));
    return res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' }).end(JSON.stringify(list));
  }
  if (url === '/version') {
    const ip = isLocal(req) && radminIp();
    // o botão "Buscar atualização" consulta na hora, sem a resposta guardada (no máximo a cada 3 s)
    if (req.url.includes('fresh') && isLocal(req) && Date.now() - checkedAt > 3000) checkedAt = 0;
    const latest = await latestRelease();
    // celular: entra pela rede Wi-Fi de casa (o Radmin não existe no celular)
    const home = isLocal(req) && Object.values(networkInterfaces()).flat().find(i => i.family === 'IPv4' && !i.internal && /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address))?.address;
    const body = JSON.stringify({ phone: home ? `http://${home}:${PORT}` : null, version: pkg.version, latest, canUpdate: isExe && ownPage(req), exe: isExe, installed: isExe && installed(process.execPath), friend: ip ? `http://${ip}:${PORT}` : null });
    return res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' }).end(body);
  }
  const name = url === '/' ? 'index.html' : url.slice(1);
  try {
    if (name.split(/[\\/]/).includes('..')) return res.writeHead(403).end();
    const data = await asset(name);
    res.writeHead(200, { 'Content-Type': types[path.extname(name)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(data);
  } catch { res.writeHead(404).end('não encontrado'); }
});

const wss = new WebSocketServer({ server, maxPayload: 16384 });

// ---------- contas: nome verificado e resultados ----------
const ACCOUNTS = (process.env.SINUCA_ACCOUNTS ?? ACCOUNTS_URL).replace(/\/+$/, '');
const accounts = async (route, body) => {
  if (!ACCOUNTS) return null;
  const res = await fetch(ACCOUNTS + route, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(4000) }).catch(() => null);
  return res?.ok ? res.json().catch(() => null) : null;
};
// o nome da conta só vale com ingresso; visitante usando o nome de uma conta fica marcado
async function identify(ws, m) {
  const account = typeof m.ticket === 'string' && m.ticket ? await accounts('/verify', { ticket: m.ticket }) : null;
  if (account) { ws.account = account; return account.name; }
  const name = cleanName(m.name);
  return name && (await accounts('/taken', { name }))?.taken ? `${name.slice(0, 12)} (visitante)` : name;
}
// resultado de uma partida em rede: só vai para o serviço se alguém ali tem conta
function report(r, players, winner) {
  if (!players.some(c => c?.account) || players.some(c => !c)) return;
  accounts('/report', { game: r.game || 'bola8', players: players.map(c => ({ proof: c.account?.proof, name: c.who, won: c === winner, balls: c.balls ?? 0 })) });
}

// ---------- mata-mata: um lugar só, que passa de jogador em jogador ----------
function seatCurrent(r) {
  const ws = r.order[r.state.cur], i = r.state.turn;
  r.seats.forEach((s, k) => { if (s.ws && (k !== i || s.ws !== ws)) { s.ws.seat = -1; send(s.ws, { type: 'welcome', seat: -1, id: s.ws.id }); s.ws = null; s.token = null; } });
  if (ws && r.seats[i].ws !== ws) sit(r, i, ws);
}
function startMata(r, ws) {
  const players = [...r.members].slice(0, 5);
  if (players.length < 3) return send(ws, { type: 'chat', name: 'Mesa', text: 'O mata-mata precisa de 3 a 5 pessoas na sala.' });
  players.forEach(c => { c.balls = 0; });
  r.order = players; r.state = newState(0, 'matamata', players.length); r.state.names = players.map(c => c.who); r.busyUntil = 0;
  seatCurrent(r);
  sync(r);
}
const waiting = () => Object.assign(newState(0, 'matamata'), { msg: 'Mata-mata: de 3 a 5 jogadores. Quando estiverem na sala, clique em Começar mata-mata.', inHand: false });

// salas: cada uma tem sua partida, seu rádio e quem está dentro dela (jogando ou não)
const rooms = new Map();
const solos = new Map(); // mesas sem rede (bot, treino, mesmo PC): só aparecem na lista
const label = game => game === 'bola8' || !GAMES[game] ? 'Sinuca brasileira' : GAMES[game];
let nextId = 1;
const newRoom = name => ({
  voice: randomBytes(12).toString('hex'), order: null,
  name, created: Date.now(), members: new Set(), pass: '', kind: 'lan', score: {}, lobby: null, teams: null, at: [0, 0], line: [], cup: null, radio: newRadio(), state: newState(), busyUntil: 0, starter: 0,
  // o lugar continua guardado para quem caiu, até outra pessoa precisar dele
  seats: [0, 1].map(i => ({ ws: null, token: null, name: `Jogador ${i + 1}`, wins: 0 })),
});

// encerra a sala: manda todos ao menu e apaga as molduras dela
const closed = new Set(); // quem estava sem conexão na hora não recria a sala ao voltar
async function endRoom(r) {
  if (rooms.get(r.name) !== r) return;
  rooms.delete(r.name); closed.add(r.name);
  for (const c of r.members) { send(c, { type: 'closed' }); setTimeout(() => c.close(), 2000).unref(); }
  await dropFrames(key => key === `sala:${r.name}`);
}
const send = (ws, msg) => ws?.readyState === 1 && ws.send(JSON.stringify(msg));
const all = (r, msg, except) => r.members.forEach(c => c !== except && send(c, msg));
const info = r => ({
  players: r.seats.map(s => r.game === 'matamata' || !!s.ws), verified: r.seats.map(s => !!s.ws?.account), voice: r.voice, names: r.seats.map((s, i) => r.teams?.[i].map(c => c.who).join(' & ') || s.name), wins: r.seats.map(s => s.wins),
  line: r.line.map(c => c.who), cup: cupText(r), cupRoom: r.kind === 'cup', score: r.score,
  room: r.game === 'matamata' ? [...r.members].map(c => ({ id: c.id, name: c.who })) : undefined,
  lobby: r.lobby && { teams: r.lobby.map(team => team.map(c => ({ id: c.id, name: c.who }))) },
});
const playing = r => r.state.winner === null && r.seats.every(s => s.ws);
// duplas: o lugar passa para o parceiro, sem perder as vitórias do time
function swap(r, i, ws) {
  const { wins } = r.seats[i];
  sit(r, i, ws);
  r.seats[i].wins = wins;
}
function startTeams(r) {
  const teams = r.lobby, before = r.seats.map((s, i) => r.teams?.[i] ?? (s.ws ? [s.ws] : []));
  const same = teams.every((t, i) => t.length === before[i].length && t.every(c => before[i].includes(c)));
  r.lobby = null; r.teams = null;
  r.seats.forEach(s => { if (s.ws) { s.ws.seat = -1; send(s.ws, { type: 'welcome', seat: -1, id: s.ws.id }); } s.ws = null; s.token = null; if (!same) s.wins = 0; });
  r.line = r.line.filter(c => !teams.flat().includes(c));
  teams.forEach((t, i) => swap(r, i, t[0]));
  if (teams[0].length > 1) r.teams = teams;
  r.at = [0, 0]; r.state = newState(0, r.game); r.busyUntil = 0;
}

// ---------- fila (quem perde dá a vez) e torneio mata-mata ----------
function sit(r, i, ws) {
  const s = r.seats[i], old = s.ws;
  if (old && old !== ws) { old.seat = -1; send(old, { type: 'welcome', seat: -1, id: old.id }); }
  r.line = r.line.filter(c => c !== ws);
  Object.assign(s, { ws, token: ws.token, name: ws.who, wins: old === ws ? s.wins : 0 });
  if (ws.seat !== i) { ws.seat = i; send(ws, { type: 'welcome', seat: i, id: ws.id }); }
}
function cupText(r) {
  const c = r.cup;
  if (!c) return '';
  if (c.champion) return `Campeão do torneio: ${c.champion}`;
  const pairs = [];
  for (let i = 0; i < c.round.length; i += 2) pairs.push(c.round[i + 1] ? `${c.round[i].who} x ${c.round[i + 1].who}` : `${c.round[i].who} (passa direto)`);
  return `Torneio, fase ${c.phase}: ${pairs.join(' | ')}`;
}
// quem venceu avança; fecha a fase quando todos os jogos dela acabaram
function advance(r, winner) {
  const c = r.cup;
  c.winners.push(winner); c.at += 2;
  if (c.at === c.round.length - 1) { c.winners.push(c.round[c.at]); c.at++; }
  if (c.at < c.round.length) return;
  if (c.winners.length === 1) { c.champion = winner.who; return; }
  Object.assign(c, { round: c.winners, winners: [], at: 0, phase: c.phase + 1 });
}
function nextGame(r) {
  const c = r.cup;
  r.lobby = null;
  if (c?.champion) r.cup = null;
  else if (c) { sit(r, 0, c.round[c.at]); sit(r, 1, c.round[c.at + 1]); }
  else if (r.line.length && !r.teams && r.kind !== 'cup') {
    const i = 1 - r.state.winner, loser = r.seats[i].ws, next = r.line.shift();
    sit(r, i, next);
    if (loser) r.line.push(loser);
  }
}
const sync = r => all(r, { type: 'state', state: r.state, ...info(r) });
const roomRadio = r => ({ type: 'radio', radio: { ...r.radio, pos: position(r.radio, Date.now()) } });
const cleanName = (v, max = 16) => String(v ?? '').replace(/[<>&"'\n\r]/g, '').trim().slice(0, max);

function join(r, ws, token, name) {
  const free = s => !s.ws;
  let seat = r.seats.findIndex(s => s.token === token);
  if (seat < 0 && name) seat = r.seats.findIndex(s => free(s) && s.name === name);
  if (seat < 0) seat = r.seats.findIndex(s => free(s) && !s.token);
  if (seat < 0) seat = r.seats.findIndex(free);
  if (seat < 0) return seat;
  const s = r.seats[seat];
  if (s.token && s.token !== token && s.name !== name) s.wins = 0; // entrou outra pessoa
  const old = s.ws;
  Object.assign(s, { ws, token, name: name || `Jogador ${seat + 1}` });
  old?.terminate();
  return seat;
}

// onde a pessoa está e o que está fazendo no bar
function cleanPose(m) {
  if (![m.x, m.z, m.ry].every(Number.isFinite)) return null;
  const int = (v, min, max) => Number.isInteger(v) && v >= min && v <= max ? v : min;
  return {
    x: Math.max(-4.5, Math.min(4.5, m.x)), z: Math.max(-3.9, Math.min(3.9, m.z)), ry: m.ry,
    look: { skin: int(m.look?.skin, 0, 3), shirt: int(m.look?.shirt, 0, 7), hair: int(m.look?.hair, 0, 4), style: int(m.look?.style, 0, 2), body: int(m.look?.body, 0, 1), outfit: int(m.look?.outfit, 0, 5) },
    chalks: int(m.chalks, 0, 1e6),
    shooting: !!m.shooting, ficha: !!m.ficha, gesture: int(m.gesture, 0, 3), gid: int(m.gid, 0, 1e9),
    moving: !!m.moving, smoking: !!m.smoking, sit: int(m.sit, -1, 20), drink: int(m.drink, 0, 3), sips: int(m.sips, 0, 1e9), tipsy: Number.isFinite(m.tipsy) ? Math.max(0, Math.min(1, m.tipsy)) : 0,
  };
}

wss.on('connection', ws => {
  let r = null, seat = -1;
  const id = nextId++;
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', async data => {
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!m) return;
    if (!r) {
      if (m.type === 'mirror') { // mesa de bot ou treino repassando a jogada a quem assiste
        const solo = solos.get(ws);
        if (!solo || !m.state) return;
        const msg = m.shot ? { type: 'shot', shot: m.shot, before: m.state } : { type: 'state', state: m.state };
        solo.last = { type: 'state', state: m.state, players: [true, true], names: solo.names, wins: [0, 0] };
        if (Array.isArray(m.names)) solo.names = m.names.slice(0, 2).map(cleanName);
        return solo.watchers.forEach(c => send(c, m.shot ? msg : solo.last));
      }
      if (m.type === 'join' && m.watch) {
        const solo = [...solos.values()].find(s => s.id === m.watch);
        if (!solo) return send(ws, { type: 'denied', text: 'Essa mesa já fechou.' });
        solo.watchers.add(ws); ws.watched = solo;
        send(ws, { type: 'welcome', seat: -1, id, table: solo.table });
        return solo.last && send(ws, solo.last);
      }
      if (m.type === 'solo' && ['bot', 'treino', 'local'].includes(m.kind)) {
        if (solos.size >= 20 && !solos.has(ws)) return ws.close();
        const who = cleanName(m.name);
        send(ws, { type: 'mesa', id });
        return solos.set(ws, {
          id, watchers: solos.get(ws)?.watchers ?? new Set(), names: ['', ''],
          name: who ? `Mesa de ${who}` : `Mesa ${id}`, kind: m.kind, table: roomKey(m.table), level: ['facil', 'medio', 'dificil'].includes(m.level) ? m.level : 'medio',
          game: label(gameName(m.game)), created: solos.get(ws)?.created ?? Date.now(), players: [], people: m.kind === 'local' ? 2 : 1,
        });
      }
      if (m.type !== 'join' || typeof m.token !== 'string' || ws.joining) return;
      ws.joining = true;
      const who = await identify(ws, m);
      ws.joining = false;
      if (ws.readyState !== 1) return;
      const name = cleanName(m.room, 24) || 'Salão';
      const pass = String(m.pass ?? '').slice(0, 16);
      if (rooms.get(name)?.pass && rooms.get(name).pass !== pass && rooms.get(name).members.size) return send(ws, { type: 'denied', text: 'Senha incorreta.' });
      if (m.back && closed.has(name) && !rooms.has(name)) return send(ws, { type: 'denied', text: 'A sala foi encerrada.' });
      if (!rooms.has(name)) {
        // muitas salas: a vazia mais antiga dá lugar
        if (rooms.size >= 20) { const empty = [...rooms.values()].find(o => !o.members.size); if (!empty) return ws.close(); await endRoom(empty).catch(() => {}); if (rooms.has(name)) return ws.close(); }
        rooms.set(name, newRoom(name)); closed.delete(name);
        rooms.get(name).game = gameName(m.game);
        rooms.get(name).state = rooms.get(name).game === 'matamata' ? waiting() : newState(0, rooms.get(name).game);
        if (m.cup && rooms.get(name).game !== 'matamata') rooms.get(name).kind = 'cup';
      }
      r = rooms.get(name);
      if (!r.members.size) r.pass = pass;
      ws.id = id; ws.token = m.token.slice(0, 64); ws.seat = -1;
      r.members.add(ws);
      ws.who = who || `Visitante ${id}`;
      seat = r.game !== 'matamata' && (m.play || r.kind === 'cup') ? join(r, ws, m.token.slice(0, 64), who) : -1;
      if (seat >= 0) { ws.who = r.seats[seat].name; ws.seat = seat; }
      send(ws, { type: 'welcome', seat, id, table: `sala:${name}` });
      send(ws, roomRadio(r));
      r.members.forEach(c => c !== ws && c.pose && send(ws, c.pose));
      return sync(r);
    }
    if (m.type === 'pose') {
      const pose = cleanPose(m);
      if (pose) all(r, ws.pose = { type: 'pose', id, name: ws.who, ...pose }, ws);
      return;
    }
    if (m.type === 'radio') {
      const { radio } = r, msg = m.msg ?? {};
      const changed = () => all(r, roomRadio(r));
      if (control(radio, msg, Date.now())) {
        if (msg.op === 'add') radio.queue.at(-1).by = ws.who;
        changed();
        if (msg.op === 'add' && radio.queue.at(-1).kind === 'yt') videoTitle(radio.queue.at(-1), changed);
      } else if (msg.op === 'add') send(ws, { type: 'radioerror', text: 'Use um link do YouTube ou um link direto de áudio (.mp3).' });
      return;
    }
    if (m.type === 'dart') { // só repassa onde o dardo cravou
      if (![m.y, m.z].every(Number.isFinite) || Date.now() - (ws.threw ?? 0) < 300) return;
      ws.threw = Date.now();
      return all(r, { type: 'dart', name: ws.who, y: m.y, z: m.z }, ws);
    }
    if (m.type === 'chat') {
      const text = String(m.text ?? '').replace(/[<>\n\r]/g, '').trim().slice(0, 120);
      if (!text || Date.now() - (ws.said ?? 0) < 700) return;
      ws.said = Date.now();
      return all(r, { type: 'chat', name: ws.who, from: ws.id, text });
    }
    if (m.type === 'line') {
      if (ws.seat >= 0 || r.cup || r.kind === 'cup' || r.teams) return;
      r.line = r.line.includes(ws) ? r.line.filter(c => c !== ws) : [...r.line, ws];
      const free = r.seats.findIndex(s => !s.ws);
      if (free >= 0 && r.line.includes(ws)) sit(r, free, ws);
      return sync(r);
    }
    // ficha na mesa: qualquer pessoa da sala abre e monta uma partida nova, se não há uma em andamento
    if (m.type === 'ficha') {
      if (r.kind === 'cup' || r.lobby || playing(r)) return;
      r.lobby = [[], []];
      return sync(r);
    }
    if (m.type === 'lobby') {
      if (!r.lobby || playing(r)) return;
      if (m.op === 'join' && (m.team === 0 || m.team === 1)) {
        const team = r.lobby[m.team], was = team.includes(ws);
        r.lobby = r.lobby.map(t => t.filter(c => c !== ws));
        if (!was && r.lobby[m.team].length < 2) r.lobby[m.team].push(ws);
      } else if (m.op === 'start') {
        const [a, b] = r.lobby;
        if (!a.length || a.length !== b.length) return;
        startTeams(r);
      } else if (m.op === 'cancel') r.lobby = null;
      return sync(r);
    }
    if (r.game === 'matamata' && (m.type === 'mata' || m.type === 'restart')) {
      if (!r.order || r.state.winner !== null) startMata(r, ws);
      return;
    }
    // daqui para baixo é a partida: só quem está jogando
    seat = ws.seat ?? -1;
    if (seat < 0 || r.seats[seat].ws !== ws) return;
    if (m.type === 'cup') {
      // sala de torneio: todo mundo que está nela compete
      const players = [...new Set([...r.seats.map(s => s.ws).filter(Boolean), ...r.members])];
      if (r.kind !== 'cup' || (r.cup && !r.cup.champion)) return;
      if (players.length < 3) return send(ws, { type: 'chat', name: 'Mesa', text: 'O torneio precisa de 3 ou mais pessoas na sala.' });
      r.cup = { round: players, winners: [], at: 0, phase: 1 };
      r.line = []; nextGame(r); r.state = newState(0, r.game); r.busyUntil = 0;
      return sync(r);
    }
    if (m.type === 'restart' && r.state.winner !== null) {
      nextGame(r);
      r.starter = 1 - r.starter; r.state = newState(r.starter, r.game); r.busyUntil = 0;
      r.members.forEach(c => { c.balls = 0; });
      return sync(r);
    }
    const state = r.state;
    if (state.turn !== seat || state.winner !== null || Date.now() < r.busyUntil) return;
    if (m.type === 'aim' && ['angle', 'pull', 'elev', 'side', 'top'].every(k => Number.isFinite(m[k]))) {
      all(r, { type: 'aim', angle: m.angle, pull: m.pull, elev: m.elev, side: m.side, top: m.top }, ws);
    } else if (m.type === 'place' && Number.isFinite(m.x) && Number.isFinite(m.z) && place(state, m.x, m.z)) {
      sync(r);
    } else if (m.type === 'shot' && validShot(m.shot)) {
      const before = cloneState(state);
      const { rec, time } = playShot(state, m.shot);
      r.busyUntil = Date.now() + time * 900;
      ws.balls = (ws.balls ?? 0) + rec.pocketed.filter(n => n).length;
      const mata = state.game === 'matamata';
      if (state.winner !== null) {
        const champ = mata ? r.order[state.winner]?.who : info(r).names[state.winner];
        r.score[champ] = (r.score[champ] ?? 0) + 1;
        if (mata) report(r, r.order, r.order[state.winner]);
        else { r.seats[state.winner].wins++; if (!r.teams) report(r, r.seats.map(s => s.ws), r.seats[state.winner].ws); if (r.cup) advance(r, r.seats[state.winner].ws); }
      }
      all(r, { type: 'shot', shot: m.shot, before, after: state, ...info(r) });
      // no mata-mata o lugar passa para o próximo depois que as bolas param
      if (mata) setTimeout(() => { if (r.state === state && state.winner === null) { seatCurrent(r); sync(r); } }, time * 1000 + 300).unref();
      // em dupla, depois que as bolas param, o parceiro assume a próxima vez do time que acabou de jogar
      if (r.teams?.[seat].length > 1 && state.winner === null && state.turn !== seat) setTimeout(() => {
        if (r.state !== state || !r.teams) return;
        r.at[seat] = (r.at[seat] + 1) % r.teams[seat].length;
        swap(r, seat, r.teams[seat][r.at[seat]]);
        sync(r);
      }, time * 1000 + 300).unref();
    }
  });
  ws.on('close', () => {
    solos.delete(ws); ws.watched?.watchers.delete(ws);
    if (!r) return;
    r.members.delete(ws);
    r.line = r.line.filter(c => c !== ws);
    if (r.cup && !r.cup.champion && [...r.cup.round, ...r.cup.winners].includes(ws)) { r.cup = null; all(r, { type: 'chat', name: 'Mesa', text: `Torneio cancelado: ${ws.who} saiu.` }); }
    seat = ws.seat ?? -1;
    all(r, { type: 'gone', id });
    if (r.game === 'matamata' && r.order?.includes(ws) && r.state.winner === null) {
      dropPlayer(r.state, r.order.indexOf(ws));
      all(r, { type: 'chat', name: 'Mesa', text: `${ws.who} saiu do mata-mata.` });
      if (r.state.winner === null) { if (seat >= 0) r.seats[seat].ws = null; seat = -1; seatCurrent(r); }
    }
    if (r.lobby) r.lobby = r.lobby.map(t => t.filter(c => c !== ws));
    if (r.teams) r.teams = r.teams.map(t => t.filter(c => c !== ws));
    if (seat >= 0 && r.seats[seat].ws === ws) {
      r.seats[seat].ws = null;
      const partner = r.teams?.[seat][0];
      if (partner) { r.at[seat] = 0; swap(r, seat, partner); }
    }
    if (r.teams?.some(t => !t.length) || r.teams?.every(t => t.length < 2)) r.teams = null;
    sync(r);
    // a sala vazia continua aberta: só o botão Encerrar fecha
  });
});

// derruba conexões mortas (internet caiu sem avisar)
setInterval(() => wss.clients.forEach(ws => {
  if (!ws.isAlive) return ws.terminate();
  ws.isAlive = false; ws.ping();
}), 5000).unref();

// abre o jogo em janela própria (modo aplicativo do Edge ou do Chrome), sem abas nem barra de endereço
function open() {
  const url = `http://localhost:${PORT}`;
  const browser = ['Microsoft/Edge/Application/msedge.exe', 'Google/Chrome/Application/chrome.exe']
    .flatMap(app => ['ProgramFiles(x86)', 'ProgramFiles', 'LOCALAPPDATA'].map(v => process.env[v] && path.join(process.env[v], app)))
    .find(file => file && existsSync(file));
  if (browser) spawn(browser, [`--app=${url}`, '--start-maximized'], { detached: true, stdio: 'ignore' }).unref();
  else exec(`start "" ${url}`, { windowsHide: true }); // sem Edge nem Chrome: navegador padrão
}
let tries = 0;
server.on('error', e => {
  // depois de atualizar, espera a versão antiga soltar a porta
  if (updated && e.code === 'EADDRINUSE' && tries++ < 20) return setTimeout(() => server.listen(PORT, '0.0.0.0'), 500);
  // já está aberto: só mostra o jogo
  if (hidden && e.code === 'EADDRINUSE') { if (autoOpen) open(); return setTimeout(() => process.exit(0), 1000); }
  console.log(e.code === 'EADDRINUSE' ? `A porta ${PORT} já está em uso. A sinuca já deve estar aberta.` : e.message);
  setTimeout(() => process.exit(1), 8000);
});
wss.on('error', () => {});

server.once('listening', () => {
  // jogo fechado = salas encerradas: as molduras delas saem (menos ao reiniciar por atualização, em que todos voltam)
  if (!updated) dropFrames(key => key.startsWith('sala:')).catch(() => {});
  const ips = Object.entries(networkInterfaces()).flatMap(([name, list]) =>
    list.filter(i => i.family === 'IPv4' && !i.internal).map(i => ({ name, ip: i.address })));
  const radmin = ips.filter(i => i.ip.startsWith('26.'));
  console.log(`\nSinuca rodando!\n  Neste PC:  http://localhost:${PORT}`);
  if (radmin.length) console.log(`  Amigo (Radmin):  http://${radmin[0].ip}:${PORT}`);
  else console.log('  Radmin VPN não detectado. Abra o Radmin e reinicie. Outros IPs: ' + ips.map(i => `${i.ip} (${i.name})`).join(', '));
  console.log('\nDeixe esta janela aberta enquanto jogam.\n');
  if (autoOpen) open();
});
server.listen(PORT, '0.0.0.0');
