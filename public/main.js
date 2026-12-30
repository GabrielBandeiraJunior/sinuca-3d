// Controles, câmera, sons e os três modos de jogo
import * as THREE from 'three';
import { renderer, scene, camera, cueStick, setCue, syncBalls, lamp } from './scene.js';
import { R, step, isMoving } from './shared/physics.js';
import { initSound, play, rolling } from './sound.js';
import { newState, place, beginShot, endShot, cloneState, minElevation } from './shared/game.js';

const $ = id => document.getElementById(id);
const DT = 1 / 2000, MAX_POWER = 6;
let mode = null, level = 'medio', state = newState(), anim = null, ws = null, seat = 0, players = [true, true];
let bot = null, botAim = null;
let yaw = 0, pitch = 0.3, dist = 0.9, topView = false, snap = false;
let side = 0, top = 0, elev = 0, pull = 0, drag = null, remoteAim = null;
const keys = new Set();

const myTurn = () => mode === 'local' || (mode === 'bot' && state.turn === 0) || (mode === 'lan' && state.turn === seat);
const canAct = () => mode && !anim && state.winner === null && myTurn() && (mode !== 'lan' || players.every(Boolean));

// ---------- fluxo da partida ----------
function playerName(i) {
  if (mode === 'bot') return i ? `Bot (${level.replace('facil', 'fácil').replace('medio', 'médio').replace('dificil', 'difícil')})` : 'Você';
  if (mode === 'lan') return i === seat ? `Jogador ${i + 1} (você)` : `Jogador ${i + 1}`;
  return `Jogador ${i + 1}`;
}
const COLORS = ['', '#f2b807', '#1456c4', '#d62828', '#5a2a8c', '#f26a1b', '#117a3d', '#7a1420', '#111111'];
function miniBall(n) {
  const c = COLORS[n > 8 ? n - 8 : n];
  const bg = n > 8 ? `linear-gradient(#f6f1e4 22%, ${c} 22% 78%, #f6f1e4 78%)` : c;
  return `<span class="mini" style="background:${bg}"><i>${n}</i></span>`;
}
// listas laterais: jogador 1 à esquerda, jogador 2 à direita
function panels() {
  for (let i = 0; i < 2; i++) {
    const g = state.groups[i];
    const stripes = g ? g === 'listradas' : i === 1; // grupo em aberto: mostra um conjunto de cada lado
    const mine = state.balls.filter(b => (stripes ? b.n >= 9 : b.n >= 1 && b.n <= 7));
    const on = mine.filter(b => b.in).map(b => b.n), out = mine.filter(b => !b.in).map(b => b.n);
    if (g && !on.length && state.balls[8].in) on.push(8); // só falta a preta
    const el = $('side' + i);
    el.className = 'box side' + (state.turn === i ? ' on' : '');
    el.innerHTML = `<b>${playerName(i)}</b>${g || 'grupo em aberto'}
      <small>Na mesa (${on.length})</small><div class="balls">${on.map(miniBall).join('')}</div>
      <small>Encaçapadas (${out.length})</small><div class="balls out">${out.map(miniBall).join('')}</div>`;
  }
}

function hud() {
  panels();
  for (let i = 0; i < 2; i++) {
    const g = state.groups[i];
    $('p' + i).textContent = `${playerName(i)}: ${g || 'grupo em aberto'}`;
    $('p' + i).className = 'p' + (state.turn === i ? ' on' : '');
  }
  let msg = mode === 'bot' ? state.msg.replace('Vez do Jogador 1', 'Sua vez').replace('Vez do Jogador 2', 'Vez do bot').replace('Jogador 1', 'Você').replace('Jogador 2', 'O bot') : state.msg;
  if (mode === 'lan' && seat < 0) msg = 'Mesa cheia: você está assistindo.';
  else if (mode === 'lan' && !players.every(Boolean)) msg = 'Esperando o outro jogador entrar...';
  else if (state.inHand && canAct()) msg += ' (bola na mão: clique atrás da linha)';
  $('msg').textContent = msg;
  $('again').style.display = state.winner !== null ? 'inline-block' : 'none';
}

function faceCue() {
  // vira a câmera para a bola mais próxima (só orienta, sem linha guia)
  if (!myTurn()) return;
  const c = state.balls[0], d = b => Math.hypot(b.x - c.x, b.z - c.z);
  const near = state.breakShot ? state.balls[1] : state.balls.filter(b => b.in && b.n).sort((a, b) => d(a) - d(b))[0];
  if (near) yaw = Math.atan2(near.z - c.z, near.x - c.x);
}

function startShot(shot, from, after) {
  if (from) state = cloneState(from);
  const rec = beginShot(state, shot);
  anim = { rec, after, acc: 0, strike: 0 };
  syncBalls(state.balls);
  play(Math.hypot(shot.side, shot.top) > 0.52 ? 'miscue' : 'cue', shot.power * 1.3, state.balls[0].x);
  pull = 0; remoteAim = botAim = null;
  side = top = 0; setElev(0); moveDot();
  hud();
}

function finishShot() {
  const { rec, after } = anim;
  anim = null;
  if (after) state = after; else endShot(state, rec);
  syncBalls(state.balls);
  faceCue(); hud(); askBot();
}

function askBot() {
  if (mode !== 'bot' || state.turn !== 1 || state.winner !== null || anim) return;
  bot?.terminate();
  bot = new Worker('./bot-worker.js', { type: 'module' });
  bot.onmessage = ({ data }) => {
    if (data.spot) { place(state, data.spot.x, data.spot.z); syncBalls(state.balls); }
    botAim = { ...data.shot, t: 0 };
  };
  bot.postMessage({ state, level });
}

function start(m, lv) {
  mode = m; level = lv || level;
  initSound();
  $('menu').style.display = 'none';
  bot?.terminate(); botAim = anim = null;
  if (ws) { ws.onclose = null; ws.close(); ws = null; }
  state = newState(); seat = 0; players = [true, true];
  if (m === 'lan') connect();
  syncBalls(state.balls); faceCue(); hud();
}

function connect() {
  players = [false, false];
  ws = new WebSocket(`ws://${location.host}`);
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.type === 'welcome') seat = m.seat;
    else if (m.type === 'aim') remoteAim = m;
    else if (m.type === 'state') {
      const turnChanged = m.state.turn !== state.turn || m.state.breakShot !== state.breakShot;
      players = m.players; anim = null; state = m.state; syncBalls(state.balls);
      if (turnChanged) faceCue();
    } else if (m.type === 'shot') { if (anim) state = anim.after; anim = null; startShot(m.shot, m.before, m.after); }
    hud();
  };
  ws.onclose = () => { state.msg = 'Conexão perdida. Aperte Esc e entre de novo.'; players = [true, true]; seat = -2; hud(); };
}

function shoot(power) {
  const shot = { angle: yaw, power, side, top, elev };
  if (mode === 'lan') { ws.send(JSON.stringify({ type: 'shot', shot })); pull = 0; }
  else startShot(shot);
}

// ---------- controles ----------
const dot = $('dot'), ballEl = $('ball');
function moveDot() { dot.style.left = 50 + side * 90 + '%'; dot.style.top = 50 - top * 90 + '%'; }
function pickSpin(e) {
  const r = ballEl.getBoundingClientRect();
  let x = (e.clientX - r.left) / r.width - 0.5, y = 0.5 - (e.clientY - r.top) / r.height;
  const k = Math.min(1, 0.5 / (Math.hypot(x, y) || 1));
  side = x * k; top = y * k; moveDot();
}
ballEl.onpointerdown = e => { ballEl.setPointerCapture(e.pointerId); pickSpin(e); };
ballEl.onpointermove = e => e.buttons && pickSpin(e);
function setElev(v) { elev = Math.max(0, Math.min(70, v)); $('elev').value = elev; $('elevTxt').textContent = Math.round(elev) + '°'; }
$('elev').oninput = e => setElev(+e.target.value);
$('menu').onclick = e => { const b = e.target.closest('button'); if (b) start(b.dataset.mode, b.dataset.level); };
$('again').onclick = () => mode === 'lan' ? ws.send('{"type":"restart"}') : start(mode, level);

const canvas = renderer.domElement, ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), -R);
function tablePoint(e) {
  ray.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), camera);
  return ray.ray.intersectPlane(ground, new THREE.Vector3());
}
canvas.oncontextmenu = e => e.preventDefault();
canvas.onpointerdown = e => {
  canvas.setPointerCapture(e.pointerId);
  drag = { button: e.button, x: e.clientX, y: e.clientY, moved: 0 };
};
canvas.onpointermove = e => {
  if (!drag) return;
  drag.moved = Math.max(drag.moved, Math.hypot(e.clientX - drag.x, e.clientY - drag.y));
  if (drag.button === 0) {
    if (canAct()) {
      pull = Math.max(0, Math.min(1, (e.clientY - drag.y) / 260));
      if (pull > 0.02 && topView) { topView = false; snap = true; }
    }
  } else if (!(topView && canAct())) {
    yaw += e.movementX * (e.shiftKey ? 0.0006 : 0.005);
    pitch = Math.max(0.07, Math.min(1.45, pitch + e.movementY * 0.004));
  }
};
canvas.onpointerup = e => {
  if (drag?.button === 0 && canAct()) {
    if (pull > 0.03) shoot(0.15 + Math.pow(pull, 1.5) * (MAX_POWER - 0.15));
    else if (drag.moved < 6 && state.inHand) {
      const p = tablePoint(e);
      if (p && place(state, p.x, p.z)) {
        if (mode === 'lan') ws.send(JSON.stringify({ type: 'place', x: p.x, z: p.z }));
        syncBalls(state.balls);
      }
    }
  }
  drag = null; if (!anim) pull = 0;
};
canvas.onwheel = e => { dist = Math.max(0.3, Math.min(3.2, dist * (1 + Math.sign(e.deltaY) * 0.1))); };
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  keys.add(k);
  if (k === 'v') topView = !topView;
  if (k === 'escape') {
    if (pull) { pull = 0; drag = null; }
    else $('menu').style.display = $('menu').style.display === 'none' && mode ? 'flex' : mode ? 'none' : 'flex';
  }
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));

// ---------- laço principal ----------
const target = new THREE.Vector3(), eye = new THREE.Vector3(), look = new THREE.Vector3();
let last = performance.now(), sent = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const fine = (keys.has('shift') ? 0.02 : 0.12) * dt;
  if (!topView && (keys.has('a') || keys.has('arrowleft'))) yaw -= fine;
  if (!topView && (keys.has('d') || keys.has('arrowright'))) yaw += fine;
  if (keys.has('w')) setElev(elev + 30 * dt);
  if (keys.has('s')) setElev(elev - 30 * dt);

  if (anim) {
    anim.acc += dt; anim.strike += dt;
    let n = 0;
    while (anim.acc >= DT && isMoving(state.balls)) {
      step(state.balls, DT, (type, v, a, b) => { anim.rec.hit(type, v, a, b); if (type === 'pocket' || type === 'off') panels(); if (v > 0.05) play(type, v, a.x); });
      anim.acc -= DT;
      if (++n % 8 === 0) syncBalls(state.balls, DT * 8);
    }
    syncBalls(state.balls, DT * (n % 8));
    // quique no pano e ruído das bolas rolando
    let sum = 0;
    for (const b of state.balls) {
      if (b.in && anim.vy?.[b.n] < -0.25 && b.vy >= 0) play('slate', -anim.vy[b.n] * 2.5, b.x);
      (anim.vy ??= [])[b.n] = b.vy;
      if (b.in && b.y <= R + 1e-4) sum += Math.hypot(b.vx, b.vz);
    }
    rolling(isMoving(state.balls) ? sum : 0);
    if (!isMoving(state.balls)) finishShot();
  }

  if (botAim) { // anima o taco do bot antes de jogar
    botAim.t += dt;
    yaw += Math.atan2(Math.sin(botAim.angle - yaw), Math.cos(botAim.angle - yaw)) * Math.min(1, dt * 3);
    if (botAim.t > 1.8) { const { t, ...shot } = botAim; botAim = null; startShot(shot); }
  }

  const cue = state.balls[0];
  // o taco sobe sozinho para não atravessar bolas e tabelas
  const clear = (a, e, s = 0, t = 0) => mode && !anim && cue.in ? Math.max(e, minElevation(state.balls, a, s, t)) : e;
  const shownElev = clear(yaw, elev, side, top);
  $('elevTxt').textContent = Math.round(shownElev) + '°' + (shownElev > elev + 6 ? ' (taco apoiado por cima)' : '');
  cueStick.visible = !(topView && canAct()) && !!mode && !anim && state.winner === null && cue.in;
  if (cueStick.visible) {
    if (botAim) setCue(cue, yaw, clear(yaw, botAim.elev, 0, botAim.top), 0, botAim.top, Math.max(0, Math.sin(botAim.t * 3)) * 0.12);
    else if (!myTurn() && remoteAim) setCue(cue, remoteAim.angle, clear(remoteAim.angle, remoteAim.elev), 0, 0, remoteAim.pull * 0.3);
    else setCue(cue, yaw, shownElev, side, top, pull * 0.3);
  }
  if (mode === 'lan' && canAct() && now - sent > 100) { sent = now; ws.send(JSON.stringify({ type: 'aim', angle: yaw, pull, elev })); }

  // câmera atrás da branca enquanto mira; abre para mostrar a jogada
  if (topView) { eye.set(0, Math.max(2.4, 3.2 / camera.aspect), 0.001); target.set(0, 0, 0); }
  else {
    const aiming = !anim && cue.in && (myTurn() || botAim);
    target.set(aiming ? cue.x + Math.cos(yaw) * 0.25 : 0, 0, aiming ? cue.z + Math.sin(yaw) * 0.25 : 0);
    const d = aiming ? Math.min(dist, 1.3) : Math.max(dist, 1.9), p = aiming ? Math.min(pitch, 0.55) : Math.max(pitch, 0.6);
    eye.set(target.x - Math.cos(yaw) * Math.cos(p) * d, Math.sin(p) * d + 0.05, target.z - Math.sin(yaw) * Math.cos(p) * d);
  }
  const k = snap || (drag && drag.button !== 0) ? 1 : 1 - Math.exp(-dt * 6);
  snap = false;
  camera.position.lerp(eye, k); look.lerp(target, k); camera.lookAt(look);
  $('fill').style.height = pull * 100 + '%';
  lamp.visible = camera.position.y < 1.4; // some quando a câmera passa da altura dela; as luzes continuam
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

camera.position.set(-2, 1.4, 1.2);
syncBalls(state.balls); hud();
requestAnimationFrame(frame);
window.__dbg = () => ({ mode, state, anim: !!anim, yaw });
