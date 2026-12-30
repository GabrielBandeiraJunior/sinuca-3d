// Servidor da partida em LAN (Radmin): serve o jogo e é o juiz das tacadas
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { exec } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { newState, place, playShot, cloneState, validShot } from './public/shared/game.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const PORT = Number(process.env.PORT) || 3000;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.wav': 'audio/wav' };

const server = http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  const file = path.join(root, url === '/' ? 'index.html' : url);
  if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
  try {
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }).end(data);
  } catch { res.writeHead(404).end('não encontrado'); }
});

const wss = new WebSocketServer({ server, maxPayload: 4096 });
const seats = [null, null];
let state = newState(), busyUntil = 0, starter = 0;

const send = (ws, msg) => ws?.readyState === 1 && ws.send(JSON.stringify(msg));
const all = (msg, except) => wss.clients.forEach(c => c !== except && send(c, msg));
const players = () => seats.map(Boolean);

wss.on('connection', ws => {
  let seat = seats.indexOf(null);
  if (seat >= 0) seats[seat] = ws;
  send(ws, { type: 'welcome', seat });
  all({ type: 'state', state, players: players() });

  ws.on('message', data => {
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (seat < 0 || !m) return;
    if (m.type === 'restart' && state.winner !== null) {
      starter = 1 - starter; state = newState(starter); busyUntil = 0;
      return all({ type: 'state', state, players: players() });
    }
    if (state.turn !== seat || state.winner !== null || Date.now() < busyUntil) return;
    if (m.type === 'aim' && Number.isFinite(m.angle) && Number.isFinite(m.pull) && Number.isFinite(m.elev)) {
      all({ type: 'aim', angle: m.angle, pull: m.pull, elev: m.elev }, ws);
    } else if (m.type === 'place' && place(state, m.x, m.z)) {
      all({ type: 'state', state, players: players() });
    } else if (m.type === 'shot' && validShot(m.shot)) {
      const before = cloneState(state);
      const { time } = playShot(state, m.shot);
      busyUntil = Date.now() + time * 900;
      all({ type: 'shot', shot: m.shot, before, after: state });
    }
  });
  ws.on('close', () => {
    if (seat >= 0) seats[seat] = null;
    all({ type: 'state', state, players: players() });
  });
});

server.listen(PORT, '0.0.0.0', () => {
  const ips = Object.entries(networkInterfaces()).flatMap(([name, list]) =>
    list.filter(i => i.family === 'IPv4' && !i.internal).map(i => ({ name, ip: i.address })));
  const radmin = ips.filter(i => i.ip.startsWith('26.'));
  console.log(`\nSinuca rodando!\n  Neste PC:  http://localhost:${PORT}`);
  if (radmin.length) console.log(`  Amigo (Radmin):  http://${radmin[0].ip}:${PORT}`);
  else console.log('  Radmin VPN não detectado. Abra o Radmin e reinicie. Outros IPs: ' + ips.map(i => `${i.ip} (${i.name})`).join(', '));
  console.log('\nDeixe esta janela aberta enquanto jogam.\n');
  if (process.argv.includes('--open')) exec(`start "" http://localhost:${PORT}`);
});
