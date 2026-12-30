// Servidor da partida em LAN (Radmin): serve o jogo e é o juiz das tacadas
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { exec, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as sea from 'node:sea';
import { WebSocketServer } from 'ws';
import pkg from './package.json' with { type: 'json' };
import { newState, place, playShot, cloneState, validShot } from './public/shared/game.js';

const isExe = sea.isSea();
const root = isExe ? null : path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const PORT = Number(process.env.PORT) || 3000;
const hidden = isExe || process.argv.includes('--hidden'); // sem janela: encerra junto com o jogo
const autoOpen = (hidden || process.argv.includes('--open')) && !process.env.SINUCA_NO_OPEN;
const isLocal = req => /^(::1|(::ffff:)?127\.)/.test(req.socket.remoteAddress);
const radminIp = () => Object.values(networkInterfaces()).flat().find(i => i.family === 'IPv4' && i.address.startsWith('26.'))?.address;

// cada página aberta neste PC mantém uma conexão; sem nenhuma por um tempo, o servidor fecha
let viewers = 0, idle;
const quitAfter = ms => { if (hidden) idle = setTimeout(() => process.exit(0), ms); };
quitAfter(3 * 60000);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.wav': 'audio/wav' };

// no .exe os arquivos do jogo vão embutidos; fora dele, vêm da pasta public
async function asset(name) {
  if (isExe) return Buffer.from(sea.getRawAsset(name));
  const file = path.join(root, name);
  if (!file.startsWith(root + path.sep)) throw new Error('fora da pasta');
  return readFile(file);
}

// última release publicada no GitHub
let latest;
const latestRelease = () => latest ??= fetch('https://api.github.com/repos/GabrielBandeiraJunior/sinuca-3d/releases/latest', { signal: AbortSignal.timeout(5000) })
  .then(r => r.ok ? r.json() : null).then(j => j?.tag_name?.replace(/^v/, '') ?? null).catch(() => null);

const server = http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/alive') {
    if (!isLocal(req)) return res.writeHead(204).end();
    viewers++; clearTimeout(idle);
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' }).write(':\n\n');
    return res.on('close', () => { if (--viewers === 0) quitAfter(30000); });
  }
  if (url === '/version') {
    const ip = isLocal(req) && radminIp();
    const body = JSON.stringify({ version: pkg.version, latest: await latestRelease(), friend: ip ? `http://${ip}:${PORT}` : null });
    return res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' }).end(body);
  }
  const name = url === '/' ? 'index.html' : url.slice(1);
  try {
    if (name.split(/[\\/]/).includes('..')) return res.writeHead(403).end();
    const data = await asset(name);
    res.writeHead(200, { 'Content-Type': types[path.extname(name)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(data);
  } catch { res.writeHead(404).end('não encontrado'); }
});

const wss = new WebSocketServer({ server, maxPayload: 4096 });
// o lugar continua guardado para quem caiu, até outra pessoa precisar dele
const seats = [0, 1].map(i => ({ ws: null, token: null, name: `Jogador ${i + 1}`, wins: 0 }));
let state = newState(), busyUntil = 0, starter = 0;

const send = (ws, msg) => ws?.readyState === 1 && ws.send(JSON.stringify(msg));
const all = (msg, except) => wss.clients.forEach(c => c !== except && send(c, msg));
const info = () => ({ players: seats.map(s => !!s.ws), names: seats.map(s => s.name), wins: seats.map(s => s.wins) });
const sync = () => all({ type: 'state', state, ...info() });
const cleanName = v => String(v ?? '').replace(/[<>&"'\n\r]/g, '').trim().slice(0, 16);

function join(ws, token, name) {
  const free = s => !s.ws;
  let seat = seats.findIndex(s => s.token === token);
  if (seat < 0 && name) seat = seats.findIndex(s => free(s) && s.name === name);
  if (seat < 0) seat = seats.findIndex(s => free(s) && !s.token);
  if (seat < 0) seat = seats.findIndex(free);
  if (seat < 0) return seat;
  const s = seats[seat];
  if (s.token && s.token !== token && s.name !== name) s.wins = 0; // entrou outra pessoa
  const old = s.ws;
  Object.assign(s, { ws, token, name: name || `Jogador ${seat + 1}` });
  old?.terminate();
  return seat;
}

wss.on('connection', ws => {
  let seat = -1;
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  send(ws, { type: 'state', state, ...info() });

  ws.on('message', data => {
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!m) return;
    if (m.type === 'join' && typeof m.token === 'string' && seat < 0) {
      seat = join(ws, m.token.slice(0, 64), cleanName(m.name));
      send(ws, { type: 'welcome', seat });
      return sync();
    }
    if (seat < 0 || seats[seat].ws !== ws) return;
    if (m.type === 'restart' && state.winner !== null) {
      starter = 1 - starter; state = newState(starter); busyUntil = 0;
      return sync();
    }
    if (state.turn !== seat || state.winner !== null || Date.now() < busyUntil) return;
    if (m.type === 'aim' && ['angle', 'pull', 'elev', 'side', 'top'].every(k => Number.isFinite(m[k]))) {
      all({ type: 'aim', angle: m.angle, pull: m.pull, elev: m.elev, side: m.side, top: m.top }, ws);
    } else if (m.type === 'place' && place(state, m.x, m.z)) {
      sync();
    } else if (m.type === 'shot' && validShot(m.shot)) {
      const before = cloneState(state);
      const { time } = playShot(state, m.shot);
      busyUntil = Date.now() + time * 900;
      if (state.winner !== null) seats[state.winner].wins++;
      all({ type: 'shot', shot: m.shot, before, after: state, ...info() });
    }
  });
  ws.on('close', () => {
    if (seat >= 0 && seats[seat].ws === ws) { seats[seat].ws = null; sync(); }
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
server.on('error', e => {
  // já está aberto: só mostra o jogo
  if (hidden && e.code === 'EADDRINUSE') { if (autoOpen) open(); return setTimeout(() => process.exit(0), 1000); }
  console.log(e.code === 'EADDRINUSE' ? `A porta ${PORT} já está em uso. A sinuca já deve estar aberta.` : e.message);
  setTimeout(() => process.exit(1), 8000);
});
wss.on('error', () => {});

server.listen(PORT, '0.0.0.0', () => {
  const ips = Object.entries(networkInterfaces()).flatMap(([name, list]) =>
    list.filter(i => i.family === 'IPv4' && !i.internal).map(i => ({ name, ip: i.address })));
  const radmin = ips.filter(i => i.ip.startsWith('26.'));
  console.log(`\nSinuca rodando!\n  Neste PC:  http://localhost:${PORT}`);
  if (radmin.length) console.log(`  Amigo (Radmin):  http://${radmin[0].ip}:${PORT}`);
  else console.log('  Radmin VPN não detectado. Abra o Radmin e reinicie. Outros IPs: ' + ips.map(i => `${i.ip} (${i.name})`).join(', '));
  console.log('\nDeixe esta janela aberta enquanto jogam.\n');
  if (autoOpen) open();
});
