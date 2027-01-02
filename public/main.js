// Controles, câmera, sons e modos de jogo
import { label } from './icons.js';
import * as THREE from 'three';
import { renderer, scene, camera, cueStick, setCue, syncBalls, lamp, updateFalls } from './scene.js';
import { R, makeBall, step, isMoving } from './shared/physics.js';
import { initSound, play, ui, rolling, setListener } from './sound.js';
import { prefs } from './settings.js';
import { newState, place, beginShot, endShot, cloneState, minElevation } from './shared/game.js';
import { GAMES, gameName, legal, randomSpot, value, STRAIGHT_TARGET } from './shared/variants.js';
import * as inHandZone from './placing.js';
import * as botwalk from './botwalk.js';
import * as tutorial from './tutorial.js';
import { radio } from './bar.js';
import { openRadio, closeRadio, setRadioRoom, radioError, enterMatch, leaveMatch, show as showRadio } from './radio-ui.js';
import * as people from './people.js';
import { botStroke, netStroke, through, FOLLOW } from './stroke.js';
import { openWheel, closeWheel } from './wheel.js';
import { initFesta, setScore, chime, claps, toggleDarts, throwDart, throwingDarts, otherDart, updateFesta } from './festa.js';
import { initFicha, setFicha, setFichaId, useFicha, updateFicha } from './ficha.js';
import { dropBall, clearBalls, updateFloorBalls } from './floorballs.js';
import { chalk, hold, overChalk, chalked, usedTip, dragChalk, overCube } from './chalk.js';
import { aimRay, setFrameRoom } from './frames.js';
import { initSocial, socialRoom, chatMessage, tableInfo } from './social.js';
import { graphics, applyGraphics, minimal } from './graphics.js';
import * as effects from './effects.js';
import { initAccount, ticket, reportSolo, URL_ as ACCOUNTS } from './account.js';
import { initProfile, refreshProfileButton } from './profile.js';
import { LESSONS, lessonState, judge } from './shared/lessons.js';
import { ballsOf, nextPlayer } from './shared/variants.js';

const $ = id => document.getElementById(id);
const DT = 1 / 2000, MAX_POWER = 6;
let mode = null, level = 'medio', state = newState(), anim = null, ws = null, seat = 0, players = [true, true];
let bot = null, botAim = null;
let incoming = null; // tacada de outra pessoa que chegou: o taco ainda está indo até a branca
let follow = null;   // taco passando do ponto depois do toque (bot e outras pessoas)
let shooterId = null, latePose = null; // quem está tacando, e a pose dele que espera o fim do movimento
const swinging = () => !!incoming || !!follow;
let yaw = 0, pitch = 0.3, dist = 0.9, topView = false, snap = false;
let side = 0, top = 0, elev = 0, pull = 0, drag = null, remoteAim = null;
// câmera livre (fora da sua vez), separada da mira para não mexer nela
let freeYaw = 0, freePitch = 0.75, freeDist = 2.2;
const keys = new Set();
let names = [], wins = [0, 0], counted = false, lastShot = null, replaying = null, moving = null, arranging = false, lastMsg = '', bannerTimer = 0, retry = 0;
const token = sessionStorage.token ??= Math.random().toString(36).slice(2) + Date.now().toString(36);
const myName = () => $('name').value.replace(/[<>&"']/g, '').trim().slice(0, 16);
$('name').value = localStorage.name || '';
$('name').oninput = () => { localStorage.name = myName(); };
initProfile();
initAccount({ place: () => mode === 'lan' ? `Sala ${room}` : mode ? 'Jogando' : 'No menu', onRequests: refreshProfileButton, onChange: () => refreshProfileButton() });
let verified = [], voiceKey = '', lesson = null, myBalls = 0;
const mata = () => state.game === 'matamata';
// mata-mata no mesmo PC ou contra o bot: quantos jogam e como se chamam
function newMatch() {
  const game = chosenGame(), next = newState(0, game, +$('matacount').value);
  if (next.game === 'matamata') next.names = Array.from({ length: next.players }, (_, i) => i === 0 ? myName() || (mode === 'bot' ? 'Você' : 'Jogador 1') : mode === 'bot' ? `Bot ${i}` : `Jogador ${i + 1}`);
  next.free = mode === 'treino'; // no treino a branca vai para qualquer lugar
  myBalls = 0;
  return next;
}
$('matacount').value = localStorage.matas || '3';
$('matacount').onchange = () => { localStorage.matas = $('matacount').value; };
const showMataCount = () => { $('mataplayers').hidden = chosenGame() !== 'matamata'; };
// lições de efeito
function openLesson(i) {
  if (lesson === null) start('treino');
  lesson = i;
  state = lessonState(); syncBalls(state.balls); faceCue(); hud();
  document.body.classList.add('lesson');
  $('lesson').hidden = false; $('lessonstep').textContent = `Lição ${i + 1} de ${LESSONS.length}`; $('lessontitle').textContent = LESSONS[i].title;
  $('lessontext').textContent = LESSONS[i].text; $('lessonresult').textContent = '';
}
$('lessonsbtn').onclick = () => { lesson = null; openLesson(0); };
$('lessonagain').onclick = () => openLesson(lesson);
$('lessonnext').onclick = () => openLesson((lesson + 1) % LESSONS.length);
$('matastart').onclick = () => ws?.readyState === 1 && ws.send(JSON.stringify({ type: 'mata' }));
$('voicebtn').onclick = () => { const w = window.open(`${ACCOUNTS}/voz#${new URLSearchParams({ s: voiceKey, n: myName() || 'Visitante' })}`, 'sinuca-voz', 'width=360,height=480'); if (w) w.opener = null; };
fetch('/version').then(r => r.json()).then(v => { $('install').hidden = !v.canUpdate || v.installed; }).catch(() => {});
$('install').onclick = async () => {
  const b = $('install'); b.disabled = true; b.textContent = 'Instalando...';
  const r = await fetch('/install', { method: 'POST', headers: { 'x-sinuca': '1' } }).catch(() => null);
  b.textContent = r?.ok ? 'Instalado. Use o atalho "Sinuca 3D" da próxima vez.' : (await r?.text().catch(() => '')) || 'Não consegui instalar.';
  b.disabled = !!r?.ok;
};

// passear pelo bar: câmera atrás do seu personagem
const walk = people.walk;
let walkDist = 1.7, walkPitch = 0.3, room = '', secret = '', watching = 0, mirrored = '', playing = true, posed = '', posedAt = 0;
function setView(first) {
  walk.first = first; snap = true;
  walkPitch = first ? 0.1 : 0.3;
}
// G: levanta, se afasta da mira e passa o giz em primeira pessoa; termina sozinho e volta para onde estava
let chalking = false, backToTable = false, backFirst = false;
function useChalk() {
  if (!mode || !chalk.held || chalking || anim && !walk.on) return;
  backToTable = !walk.on;
  if (!walk.on) setWalk(true);
  backFirst = walk.first; setView(true);
  if (people.me.sit >= 0) people.sit();
  const me = people.me;
  me.ry = Math.atan2(me.x, me.z); freeYaw = Math.atan2(me.z, me.x); // de costas para a mesa
  me.moving = false; me.chalks = (me.chalks ?? 0) + 1; me.chalkT = people.CHALKING;
  me.seenChalk = me.chalks; chalking = true;
}
function setWalk(on) {
  closeWheel();
  walk.on = on && !!mode;
  if (!walk.on) people.me.moving = false; // voltou à mesa andando: para o passo (e o som) na hora
  document.body.classList.toggle('walking', walk.on);
  if (walk.on) { drag = null; pull = 0; topView = false; snap = true; if (Math.abs(people.me.x) < 1.35 && Math.abs(people.me.z) < 0.8) people.me.z = 1.5; }
}
const spectator = () => mode === 'lan' && seat < 0;
const myTurn = () => mode === 'local' || mode === 'treino' || (mode === 'bot' && state.turn === 0) || (mode === 'lan' && state.turn === seat);
const canAct = () => mode && !arranging && !walk.on && !anim && state.winner === null && myTurn() && (mode !== 'lan' || players.every(Boolean));

// ---------- fluxo da partida ----------
function playerName(i) {
  if (mata() && mode) return (state.names?.[i] ?? `Jogador ${i + 1}`) + (mode === 'lan' && i === state.cur && seat === state.turn ? ' (você)' : '');
  if (mode === 'bot') return i ? `Bot (${level.replace('facil', 'fácil').replace('medio', 'médio').replace('dificil', 'difícil')})` : myName() || 'Você';
  if (mode === 'lan') return (names[i] || `Jogador ${i + 1}`) + (verified[i] ? ' ✔' : '') + (i === seat ? ' (você)' : '');
  return i === 0 && myName() || `Jogador ${i + 1}`;
}
const SNOOKER_COLORS = { 16: '#f2c200', 17: '#117a3d', 18: '#6b3a14', 19: '#1456c4', 20: '#ef7fa0', 21: '#111111' };
const SNOOKER_NAMES = { 16: 'Amarela', 17: 'Verde', 18: 'Marrom', 19: 'Azul', 20: 'Rosa', 21: 'Preta' };
const chosenGame = () => gameName(localStorage.game);
const COLORS = ['', '#f2b807', '#1456c4', '#d62828', '#5a2a8c', '#f26a1b', '#117a3d', '#7a1420', '#111111'];
function miniBall(n) {
  if (state.game === 'snooker') return `<span class="mini" style="--c:${SNOOKER_COLORS[n] ?? '#b3121b'}"><i>${n >= 16 ? value(n) : 1}</i></span>`;
  const c = COLORS[n > 8 ? n - 8 : n] || '#f5efe2';
  return `<span class="mini${n > 8 ? ' stripe' : ''}" style="--c:${c}"><i>${n || ''}</i></span>`;
}
// listas laterais: jogador 1 à esquerda, jogador 2 à direita
// o que aparece embaixo do nome de cada jogador
function standing_(i) {
  if (state.game === 'snooker') return `${state.score[i]} pontos`;
  if (state.game === 'straight') return `${state.score[i]} de ${STRAIGHT_TARGET}`;
  if (state.game === 'bola9' || state.game === 'bola10') return state.fouls[i] ? `${state.fouls[i]} falta(s) seguida(s)` : GAMES[state.game];
  return state.groups[i];
}
const alive = () => Array.from({ length: state.players }, (_, i) => i).filter(i => ballsOf(state, i).length).length;
// mata-mata em rede antes de começar: quem está na sala
let roster = [], myId = 0;
const lobbyMata = () => mode === 'lan' && mata() && !state.names;
function roomCard() {
  const card = $('roomcard');
  card.hidden = !lobbyMata();
  if (card.hidden) return;
  const el = (tag, text, cls = '') => Object.assign(document.createElement(tag), { textContent: text, className: cls });
  const row = (name, tag, cls) => { const line = el('div', '', 'mrow' + cls); line.append(el('b', name), el('em', tag)); return line; };
  const head = el('div', '', 'mhead'); head.append(el('b', 'Jogadores na mesa'), el('span', '3 a 5 jogadores'));
  card.replaceChildren(head, ...roster.map((p, i) => row(p.id === myId ? `${p.name} (você)` : p.name, i < 5 ? 'Na mesa' : 'Espera a próxima', p.id === myId ? ' on' : '')),
    ...(roster.length < 5 ? [el('div', 'Vaga aberta (até 5)', 'vaga')] : []));
}
// treino, lições e mata-mata trocam o placar de dois por um cartão
function modeCard() {
  const card = $('modecard');
  let html = '';
  if (lesson !== null) html = `<span class="mini"></span><div><b>Lições de efeito</b><small>Exercício guiado · ${LESSONS.length} lições</small></div><span class="pill">${lesson + 1} / ${LESSONS.length}</span>`;
  else if (mode === 'treino') html = '<span class="mini" style="--c:#6b2c91"></span><div><b>Treino livre</b><small>Sem regras: pratique tacadas à vontade</small></div><span class="pill">Treino</span>';
  else if (lobbyMata()) html = `<div><b>Mata-mata em rede · Sala de espera</b><small>${roster.length < 3 ? `Faltam ${3 - roster.length} para começar` : 'Já dá para começar: qualquer um pode clicar'}</small></div><span class="pill">${Math.min(5, roster.length)} / 5</span>`;
  else if (mode && mata()) html = `<span class="pill gold">Mata-mata · ${state.players} jogadores</span><b></b><small>${alive()} ativos · ${state.players - alive()} fora</small>`;
  if (card.dataset.html !== html) { card.dataset.html = html; card.innerHTML = html; }
  const turn = card.querySelector(':scope > b');
  if (turn) turn.textContent = `Vez de: ${playerName(state.cur)}`;
}
function panels() {
  $('points').textContent = '';
  $('side1').hidden = mata();
  if (mata()) { // um painel só, com todo mundo e as bolas de cada um
    const el = $('side0'); el.className = 'box side on mata';
    el.innerHTML = `<div class="mhead">Jogadores e bolas<span>${alive()} / ${state.players}</span></div>`;
    for (let i = 0; i < state.players; i++) {
      const mine = ballsOf(state, i), line = document.createElement('div'), head = document.createElement('b'), row = document.createElement('div');
      line.className = 'mrow' + (i === state.cur ? ' on' : '') + (mine.length ? '' : ' out');
      head.textContent = (i === state.cur ? '▶ ' : '') + playerName(i);
      row.className = 'balls'; row.innerHTML = mine.length ? mine.map(miniBall).join('') : '<em>(fora)</em>';
      line.append(head, row); el.append(line);
    }
    return;
  }
  if (state.game !== 'bola8') { // os dois jogam nas mesmas bolas: a lista mostra o que está na mesa e a bola da vez
    const on = state.balls.filter(b => b.in && b.n).map(b => b.n), aim = legal(state).map(b => b.n);
    const out = state.game === 'snooker' ? [] : state.balls.filter(b => !b.in && b.n && b.n <= (state.game === 'bola9' ? 9 : state.game === 'bola10' ? 10 : 15)).map(b => b.n);
    const reds = on.filter(n => n <= 15).length;
    const table = state.game === 'snooker' ? [...(reds ? [1] : []), ...on.filter(n => n >= 16)] : on;
    const left = reds * 8 + table.filter(n => n >= 16).reduce((a, n) => a + value(n), 0);
    const nextName = aim.length && state.game === 'snooker' ? (aim.every(n => n <= 15) ? 'Vermelha' : aim.length > 1 ? 'Colorida' : SNOOKER_NAMES[aim[0]]) : '';
    $('points').textContent = state.game === 'snooker' ? `Na mesa: ${left} pts possíveis` : '';
    for (let i = 0; i < 2; i++) {
      const el = $('side' + i);
      if (state.game === 'snooker') $('p' + i).dataset.next = state.turn === i && nextName ? `Próx: ${nextName}` : 'Snooker';
      $('p' + i).dataset.ball = (state.game === 'snooker' ? table[0] : aim[0]) ?? on[0] ?? 0;
      el.className = 'box side' + (state.turn === i ? ' on' : '');
      if (state.game === 'snooker' && state.turn === i && aim.length) {
        el.innerHTML = `<b>${playerName(i)}</b>${standing_(i)}<small>Próxima bola</small><div class="balls big">${miniBall(aim[0])}</div><p>${nextName}${aim.every(n => n <= 15) ? ' (1 pt)' : ''}</p>`;
        continue;
      }
      el.innerHTML = `<b>${playerName(i)}</b>${standing_(i)}
        <small>Na mesa${state.game === 'snooker' ? ` (${reds} vermelhas)` : ` (${on.length})`}</small><div class="balls">${table.map(miniBall).join('')}</div>
        ${out.length ? `<small>Encaçapadas (${out.length})</small><div class="balls out">${out.map(miniBall).join('')}</div>` : ''}`;
    }
    return;
  }
  for (let i = 0; i < 2; i++) {
    const g = state.groups[i];
    const stripes = g ? g === 'listradas' : i === 1; // grupo em aberto: mostra um conjunto de cada lado
    const mine = state.balls.filter(b => (stripes ? b.n >= 9 : b.n >= 1 && b.n <= 7));
    const on = mine.filter(b => b.in).map(b => b.n), out = mine.filter(b => !b.in).map(b => b.n);
    if (g && !on.length && state.balls[8].in) on.push(8); // só falta a preta
    const el = $('side' + i);
    $('p' + i).dataset.ball = on[0] ?? 8; // bola que representa o jogador no placar
    el.className = 'box side' + (state.turn === i ? ' on' : '');
    el.innerHTML = `<b>${playerName(i)}</b>${g || 'grupo em aberto'}
      <small>Na mesa (${on.length})</small><div class="balls">${on.map(miniBall).join('')}</div>
      <small>Encaçapadas (${out.length})</small><div class="balls out">${out.map(miniBall).join('')}</div>`;
  }
}

function hud() {
  panels();
  const waiting = mode === 'lan' && !mata() && !players[1];
  if (waiting) { $('side1').className = 'box side'; $('side1').innerHTML = '<b>Vaga aberta</b>aguardando<small>Sem jogador</small>'; }
  for (let i = 0; i < 2; i++) {
    const g = state.groups[i], who = mata() ? (i ? nextPlayer(state) : state.cur) : i;
    const box = $('p' + i), text = document.createElement('div'), name = document.createElement('div');
    const tag = (kind, content, cls = '') => Object.assign(document.createElement(kind), { textContent: content, className: cls });
    name.append(tag('b', playerName(who)), tag('span', state.game === 'bola8' ? g || 'em aberto' : state.game === 'snooker' ? box.dataset.next : mata() ? (i ? 'próximo' : 'joga agora') : standing_(i), 'chip'));
    text.append(name, tag('small', mata() ? `${ballsOf(state, who).length} bola(s)` : `${wins[i]} vitória${wins[i] === 1 ? '' : 's'}`));
    box.innerHTML = miniBall(mata() ? ballsOf(state, who)[0] ?? 8 : +box.dataset.ball);
    box.append(text);
    $('w' + i).textContent = state.game === 'snooker' ? state.score[i] : wins[i];
    $('p' + i).className = 'p' + ((mata() ? !i : state.turn === i) ? ' on' : '');
    if (i === 1 && waiting) { name.textContent = 'Esperando adversário...'; $('p1').className = 'p waiting'; text.querySelector('small').textContent = ''; }
  }
  if (state.winner !== null && !counted && mode !== 'lan' && mode !== 'treino') { counted = true; wins[state.winner] = (wins[state.winner] ?? 0) + 1;
    if (mode === 'bot') reportSolo({ game: state.game, won: state.winner === 0, balls: myBalls, opponent: mata() ? `${state.players - 1} bots` : `Bot ${level}` });
    const champ = mata() ? playerName(state.winner) : mode === 'bot' && state.winner === 1 ? 'Bot' : names[state.winner] || (mode === 'bot' ? myName() || 'Você' : `Jogador ${state.winner + 1}`);
    offlineScore[champ] = (offlineScore[champ] ?? 0) + 1; setScore(offlineScore); return hud(); }
  let msg = state.msg.replace(/Jogador ([1-5])/g, (_, n) => playerName(n - 1)).replace('Vez do Você', 'Sua vez').replace(/(para|Vez do|o) o? ?Você/g, '$1 você');
  if (msg !== lastMsg && !replaying) { // a falta aparece grande no meio da tela; o fim de partida tem a própria janela
    lastMsg = msg;
    if (mode && /\bfalta\b/i.test(msg)) ui('falta');
    if (mode && state.winner !== null) $('banner').className = '';
    else if (mode && msg.startsWith('Falta')) banner(msg);
  }
  const over = !!mode && !replaying && state.winner !== null;
  document.body.classList.toggle('ended', over);
  document.body.classList.toggle('watching', !!mode && spectator() && !lobbyMata());
  if (over) { const { lost, tag } = result(); $('endtag').textContent = tag; $('endtag').className = lost ? 'lost' : ''; }
  modeCard(); roomCard();
  document.body.classList.toggle('mataroom', lobbyMata());
  if (mode === 'lan' && !spectator() && !players.every(Boolean)) msg = ws?.readyState === 1 ? 'Esperando o outro jogador entrar...' : 'Conexão perdida. Reconectando...';
  else if (spectator() && !lobbyMata()) msg = mata() && state.names && !watching ? `${msg} Espere a sua vez.` : `Sala ${room}: você está assistindo.`;
  else if (state.inHand && canAct()) msg += ` (bola na mão: arraste a branca ${inHandZone.where(state)}; V muda a vista)`;
  $('msg').textContent = msg;
  const inRoom = mode === 'lan' && !watching;
  $('closeroom').hidden = !inRoom || !isHost;
  document.body.classList.toggle('walking', walk.on);
  $('matastart').hidden = !(inRoom && mata() && (!state.names || state.winner !== null));
  $('voicebtn').hidden = !(inRoom && ACCOUNTS && voiceKey);
  $('again').style.display = state.winner !== null && (mata() && inRoom ? false : !spectator()) ? 'inline-block' : 'none';
  $('tomenu').style.display = mode && (state.winner !== null || (spectator() && !lobbyMata()) || lesson !== null) ? 'inline-block' : 'none';
  for (let i = 0; i < 2; i++) $('p' + i).classList.toggle('champ', state.winner === i);
  buttons();
}

// quem ganhou, do ponto de vista de quem está olhando
function result() {
  const mine = mode === 'bot' ? 0 : mode === 'lan' && !spectator() ? seat : null;
  if (mine === null) return { title: `${playerName(state.winner)} venceu!`, lost: false, tag: '' };
  const won = state.winner === mine;
  return { title: won ? 'Você venceu!' : 'Derrota', lost: !won, tag: won ? 'Vitória' : 'Derrota' };
}
function banner(text, win) {
  const el = $('banner');
  el.textContent = text;
  el.className = 'show' + (win ? ' win' : '');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { el.className = win ? 'win' : ''; }, 2500);
}

const canReplay = () => !!lastShot && !anim && !botAim && !incoming && (mode !== 'bot' || state.turn === 0 || state.winner !== null);
function buttons() {
  $('replay').hidden = !canReplay();
  $('undo').hidden = !(mode === 'treino' && lastShot && !anim);
  $('rack').hidden = mode !== 'treino';
  trayUpdate();
}

// ---------- replay e treino ----------
function replay() {
  if (!canReplay()) return;
  replaying = state;
  state = cloneState(lastShot.before);
  anim = { rec: beginShot(state, lastShot.shot), acc: 0 };
  syncBalls(state.balls);
  play('cue', lastShot.shot.power * 1.3, state.balls[0].x, state.balls[0].z);
  banner('Replay', true); buttons();
}
function endReplay() {
  if (!replaying) return;
  state = replaying; replaying = anim = null;
  syncBalls(state.balls); hud();
}
function undo() {
  if (mode !== 'treino' || anim || !lastShot) return;
  state = cloneState(lastShot.before); lastShot = null;
  syncBalls(state.balls); faceCue(); hud();
}
function rack() {
  if (anim) return;
  state = newState(0, chosenGame()); state.free = true; state.msg = 'Treino livre.'; lastShot = null;
  syncBalls(state.balls); faceCue(); hud();
}
// editar a mesa (só no treino livre): arrastar qualquer bola, tirar e devolver
function trayUpdate() {
  const can = mode === 'treino' && lesson === null && !replaying;
  if (!can || walk.on) arranging = false;
  $('arrange').hidden = !can || walk.on;
  $('arrange').classList.toggle('primary', arranging);
  $('tray').hidden = !arranging;
  if (!arranging) return;
  $('trayballs').replaceChildren(...state.balls.slice(1).map(b => {
    const chip = Object.assign(document.createElement('button'), { type: 'button', innerHTML: miniBall(b.n), title: b.in ? 'Tirar da mesa' : 'Colocar na mesa' });
    chip.className = b.in ? 'in' : '';
    chip.onclick = () => { if (anim) return; if (b.in) b.in = false; else addBall(b); edited(); };
    return chip;
  }));
}
function edited() { lastShot = null; state.breakShot = false; syncBalls(state.balls); hud(); }
// devolve no lugar livre mais perto do meio da mesa
function addBall(ball) {
  for (let i = 0; i < 600; i++) {
    const d = 2.1 * R * Math.sqrt(i) * 0.6, a = i * 2.4, x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (Math.abs(x) > 1.12 - R || Math.abs(z) > 0.56 - R || state.balls.some(o => o.in && Math.hypot(o.x - x, o.z - z) < 2 * R)) continue;
    return Object.assign(ball, makeBall(ball.n, x, z));
  }
}
$('arrange').onclick = () => {
  if (anim) return;
  arranging = !arranging; drag = moving = null; pull = 0; topView = arranging;
  if (!arranging) faceCue();
  hud();
};
function moveBall(b, p) {
  const x = Math.max(-1.12 + R, Math.min(1.12 - R, p.x)), z = Math.max(-0.56 + R, Math.min(0.56 - R, p.z));
  if (state.balls.every(o => o === b || !o.in || Math.hypot(o.x - x, o.z - z) >= 2 * R)) { b.x = x; b.z = z; syncBalls(state.balls); }
}

function faceCue() {
  // vira a câmera para a bola mais próxima (só orienta, sem linha guia)
  if (!myTurn()) return;
  const c = state.balls[0], d = b => Math.hypot(b.x - c.x, b.z - c.z);
  const near = state.breakShot ? state.balls[1] : legal(state).sort((a, b) => d(a) - d(b))[0];
  if (near) yaw = Math.atan2(near.z - c.z, near.x - c.x);
}

function startShot(shot, from, after) {
  clearBalls();
  endReplay();
  if (from) state = cloneState(from);
  lastShot = { before: cloneState(state), shot };
  const rec = beginShot(state, shot);
  anim = { rec, after, acc: 0, strike: 0 };
  syncBalls(state.balls);
  if (beacon?.readyState === 1 && !replaying) tell2({ type: 'mirror', state: lastShot.before, shot });
  play(Math.hypot(shot.side, shot.top) > 0.52 ? 'miscue' : 'cue', shot.power * 1.3, state.balls[0].x, state.balls[0].z);
  effects.impact('cue', shot.power, state.balls[0].x, state.balls[0].z);
  pull = 0; remoteAim = botAim = null; follow = null;
  side = top = 0; setElev(0); moveDot();
  hud();
}

// tacada do bot ou de outra pessoa: o taco aparece batendo e passando do ponto
function startOthersShot(shot, from, after) {
  const { x, y, z } = (from ?? state).balls[0];
  const line = { x, y, z, ...shot, elev: shownCue.elev ?? shot.elev };
  startShot(shot, from, after);
  follow = { ...line, t: 0 };
}
// chegou outra mensagem da mesa antes de o taco encostar: a tacada sai já
function flushIncoming() {
  if (!incoming) return;
  const { shot, before, after } = incoming;
  incoming = null;
  startOthersShot(shot, before, after);
}
function receiveShot({ shot, before, after }) {
  endReplay(); flushIncoming();
  if (anim) state = anim.after ?? state;
  anim = follow = null;
  if (myTurn() && !watching) return startShot(shot, before, after); // a sua: o taco já bateu na sua tela
  if (before) { state = cloneState(before); syncBalls(state.balls); }
  incoming = { shot, before, after, pull: remoteAim ? shownCue.pull : null, t: 0 };
}
const shownCue = { angle: 0, pull: 0, elev: null, side: 0, top: 0 }; // taco do adversário como aparece agora

function finishShot() {
  if (replaying) return endReplay();
  const { rec, after } = anim;
  anim = null;
  const shooter = mata() ? state.cur : state.turn;
  if (after) state = after;
  else if (mode !== 'treino') { endShot(state, rec); if (shooter === 0) myBalls += rec.pocketed.filter(n => n).length; }
  else if (lesson !== null) {
    const result = judge(lesson, state, rec), i = lesson;
    $('lessonresult').textContent = result.text; $('lessonresult').className = result.ok ? 'ok' : 'no';
    if (!result.ok) setTimeout(() => { if (lesson === i && !anim) { state = lessonState(); syncBalls(state.balls); faceCue(); hud(); } }, 1800);
  }
  else { // treino: sem regras; só a branca volta
    for (const b of state.balls) b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0;
    state.breakShot = false; state.msg = 'Treino livre.';
    if (!state.balls[0].in) {
      state.inHand = true;
      for (let i = 0, spot; i < 80; i++) { spot = randomSpot(state); if (place(state, spot.x, spot.z)) break; }
    }
  }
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
  asked = false; topView = false; botwalk.reset(); tutorial.show();
  mode = m; level = lv || level;
  initSound();
  enterMatch();
  $('menu').style.display = 'none';
  document.body.classList.add('inmatch'); socialRoom(m === 'lan' && !watching);
  setWalk(false); people.clearOthers(); setRadioRoom(null); posed = '';
  bot?.terminate(); botAim = anim = incoming = follow = latePose = null;
  if (ws) { ws.onclose = null; ws.close(); ws = null; }
  lesson = null; $('lesson').hidden = true; document.body.classList.remove('lesson'); verified = []; voiceKey = '';
  state = newMatch(); seat = 0; players = [true, true];
  clearTimeout(retry); roster = []; lastShot = replaying = null; counted = false; lastMsg = state.msg; $('banner').className = '';
  if (mode !== start.last) wins = [0, 0];
  start.last = mode; names = [];
  if (m === 'treino') state.msg = 'Treino livre.';
  if (m === 'lan') { seat = -1; rejoining = false; setFrameRoom(''); connect(); }
  announce();
  syncBalls(state.balls); faceCue(); hud();
}

// sai da mesa de vez: deixa a sala, silencia o rádio e volta para a lista de mesas
function toMenu() {
  tutorial.hide();
  setFicha(null);
  mode = null; watching = 0; lesson = null; $('lesson').hidden = true; document.body.classList.remove('lesson'); verified = []; voiceKey = '';
  document.body.classList.remove('inmatch'); socialRoom(false);
  leaveMatch();
  setWalk(false); people.clearOthers(); setRadioRoom(null);
  bot?.terminate(); botAim = anim = lastShot = replaying = incoming = follow = latePose = null;
  if (ws) { ws.onclose = null; ws.close(); ws = null; }
  clearTimeout(retry); announce();
  state = newState(0, chosenGame()); seat = 0; players = [true, true]; names = []; wins = [0, 0]; lastMsg = state.msg; $('banner').className = '';
  syncBalls(state.balls); hud();
  $('menu').style.display = 'flex'; listRooms();
}

// encerrar sala: só na janela do PC que hospeda o jogo
const isHost = ['localhost', '127.0.0.1'].includes(location.hostname);
let tableName = '', rejoining = false, closing = false;
async function closeRoom(name) {
  if (!confirm(`Encerrar a sala "${name}"? Todos voltam ao menu e as molduras dela são apagadas.`)) return;
  closing = true;
  const res = await fetch(`/encerrar?sala=${encodeURIComponent(name)}`, { method: 'POST', headers: { 'X-Sinuca': '1' } }).catch(() => null);
  setTimeout(() => { closing = false; }, 1000);
  if (!res?.ok) alert('Não deu para encerrar a sala.');
  listRooms();
}
$('closeroom').onclick = () => closeRoom(tableName);
function connect() {
  players = [false, false];
  ws = new WebSocket(`ws://${location.host}`);
  const socket = ws;
  ws.onopen = async () => {
    const pass = await ticket();
    if (ws !== socket || ws.readyState !== 1) return;
    ws.send(JSON.stringify({ type: 'join', ticket: pass, token, name: myName(), room, back: rejoining, pass: secret, cup: cupWanted, game: chosenGame(), watch: watching, play: playing }));
    if (!watching) setRadioRoom(msg => ws.readyState === 1 && ws.send(JSON.stringify({ type: 'radio', msg })));
    posed = '';
  };
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.type === 'state') flushIncoming();
    if (m.names) { names = m.names; wins = m.wins; }
    if (m.verified) verified = m.verified;
    if (m.voice) voiceKey = m.voice;
    if (m.room) roster = m.room;
    if (m.line) tableInfo(m, seat >= 0);
    if (m.type === 'welcome') { setFichaId(m.id); myId = m.id; setFrameRoom(m.table); tableName = m.table?.replace(/^sala:/, '') ?? ''; }
    if (m.score) setScore(m.score);
    if (m.type === 'dart') return otherDart(m);
    const table = 'lobby' in m ? m : null;
    if (m.type === 'denied') { toMenu(); return alert(m.text); }
    if (m.type === 'closed') { toMenu(); if (!closing) alert('A sala foi encerrada.'); return; }
    if (m.type === 'chat') { if (m.from !== myId) ui('mensagem'); return chatMessage(m.name, m.text); }
    if (m.type === 'welcome') { seat = m.seat; setWalk(seat < 0 && !watching); }
    else if (m.type === 'pose') {
      if (m.shooting) shooterId = m.id;
      else if (m.id === shooterId && swinging()) { latePose = m; return; } // só levanta da mesa depois de terminar o movimento
      if (m.id === latePose?.id) latePose = null;
      return people.addOther(m);
    }
    else if (m.type === 'gone') { if (latePose?.id === m.id) latePose = null; return people.removeOther(m.id); }
    else if (m.type === 'radio') return showRadio(m.radio);
    else if (m.type === 'radioerror') return radioError(m.text);
    else if (m.type === 'aim') { if (!incoming) remoteAim = { ...m, shown: remoteAim?.shown }; }
    else if (m.type === 'state' && watching && anim) anim.after = m.state; // mostra o resultado quando as bolas pararem
    else if (m.type === 'state' && sameShot(m.state)) { players = m.players; anim.after = m.state; }
    else if (m.type === 'state') {
      const turnChanged = m.state.turn !== state.turn || m.state.breakShot !== state.breakShot;
      players = m.players; endReplay(); anim = null; state = m.state; syncBalls(state.balls);
      if (turnChanged) faceCue();
    } else if (m.type === 'shot') receiveShot(m);
    if (table) setFicha({ lobby: table.lobby, can: !table.cupRoom && !table.lobby && ((table.after ?? table.state).winner !== null || !table.players.every(Boolean)) });
    hud();
  };
  ws.onclose = () => { // tenta voltar sozinho; o servidor guarda a partida
    people.clearOthers();
    endReplay(); state.msg = 'Conexão perdida. Reconectando...'; players = [false, false]; hud();
    rejoining = true; retry = setTimeout(connect, 2000);
  };
}

// manda para a sala só se a conexão estiver de pé (senão o envio dá erro)
const tell = msg => ws?.readyState === 1 && ws.send(JSON.stringify(msg));
// o estado que chegou é o resultado da tacada que ainda está sendo mostrada?
const sameShot = next => !!anim?.after && next.turn === anim.after.turn
  && next.balls.every((b, i) => b.in === anim.after.balls[i].in && Math.abs(b.x - anim.after.balls[i].x) < 1e-6 && Math.abs(b.z - anim.after.balls[i].z) < 1e-6);

function shoot(power) {
  const shot = { angle: yaw, power, side, top, elev: overCube(state.balls[0], yaw, elev), chalk: chalk.shots > 0 };
  usedTip();
  if (mode === 'lan') { tell({ type: 'shot', shot }); pull = 0; }
  else startShot(shot);
}

// câmera presa atrás da branca: só quando é você quem está mirando
const aiming = () => !!mode && !walk.on && !anim && state.winner === null && state.balls[0].in && myTurn();

// ---------- controles ----------
const dot = $('dot'), ballEl = $('ball');
function moveDot(s = side, t = top) { dot.style.left = 50 + s * 75 + '%'; dot.style.top = 50 - t * 75 + '%'; }
function pickSpin(e) {
  const r = ballEl.getBoundingClientRect();
  let x = ((e.clientX - r.left) / r.width - 0.5) / 0.75, y = (0.5 - (e.clientY - r.top) / r.height) / 0.75;
  const k = Math.min(1, 0.6 / (Math.hypot(x, y) || 1)); // além de 0,52 (anel vermelho) o taco espirra
  side = x * k; top = y * k; moveDot();
}
ballEl.onpointerdown = e => { ballEl.setPointerCapture(e.pointerId); pickSpin(e); };
ballEl.onpointermove = e => e.buttons && pickSpin(e);
function setElev(v) { elev = Math.max(0, Math.min(70, v)); $('elev').value = elev; $('elevTxt').textContent = Math.round(elev) + '°'; }
$('elev').oninput = e => setElev(+e.target.value);
// o jogo escolhido vale para partida neste PC, contra o bot, treino e mesa nova
for (const select of document.querySelectorAll('.gamekind')) {
  for (const [key, label] of Object.entries(GAMES)) select.append(new Option(label, key));
  select.value = chosenGame();
  select.onchange = () => { localStorage.game = select.value; for (const other of document.querySelectorAll('.gamekind')) other.value = select.value; showMataCount(); };
}
showMataCount();
$('menu').onclick = e => { const b = e.target.closest('button[data-mode]'); if (b) start(b.dataset.mode, b.dataset.level); };

// ---------- salas ----------
// mesas sem rede (bot, treino, mesmo PC) também avisam o servidor, para aparecer na lista
let beacon = null, beaconRetry = 0;
// mesa sem rede: as molduras são deste navegador, separadas por modo
localStorage.casa ??= Math.random().toString(36).slice(2) + Date.now().toString(36);
const soloTable = () => `${mode}:${localStorage.casa}`;
let beaconId = 0; // número da minha mesa sem rede na lista
// a mesa da lista é a que está aberta aqui, atrás do menu?
const isMine = r => !!mode && (mode !== 'lan' ? r.id === beaconId : watching ? r.id === watching : r.kind === 'lan' && r.name === tableName);
function announce() {
  beaconId = 0;
  if (mode !== 'lan') setFrameRoom(mode ? soloTable() : ''); // em rede, quem diz a sala é o servidor
  clearTimeout(beaconRetry);
  if (beacon) { beacon.onclose = null; beacon.close(); beacon = null; }
  if (!mode || mode === 'lan') return;
  beacon = new WebSocket(`ws://${location.host}`);
  mirrored = '';
  beacon.onopen = () => beacon.send(JSON.stringify({ type: 'solo', kind: mode, table: soloTable(), level, name: myName(), game: state.game }));
  beacon.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.type === 'mesa') { beaconId = m.id; listRooms(); } };
  beacon.onclose = () => { beaconRetry = setTimeout(announce, 3000); };
}
const tell2 = msg => beacon.send(JSON.stringify(msg));
// quem assiste uma mesa de bot ou treino recebe as bolas sempre que algo muda
setInterval(() => {
  if (beacon?.readyState !== 1 || anim || !mode) return;
  const next = JSON.stringify({ type: 'mirror', state, names: [playerName(0), playerName(1)] });
  if (next !== mirrored) beacon.send(mirrored = next);
}, 500);
const LEVELS = { facil: 'fácil', medio: 'médio', dificil: 'difícil' };
const modeText = r => r.kind === 'bot' ? `Contra o bot · ${LEVELS[r.level]}` : r.kind === 'treino' ? 'Treino' : r.kind === 'local' ? '2 jogadores no mesmo PC' : 'Partida em rede';
const TABLE_ICON = `<svg viewBox="0 0 100 60" aria-hidden="true"><rect x="2" y="2" width="96" height="56" rx="8" fill="#6b3f22"/><rect x="10" y="10" width="80" height="40" rx="3" fill="#178a52"/>
  <g fill="#07110b"><circle cx="11" cy="11" r="4"/><circle cx="50" cy="10" r="3.5"/><circle cx="89" cy="11" r="4"/><circle cx="11" cy="49" r="4"/><circle cx="50" cy="50" r="3.5"/><circle cx="89" cy="49" r="4"/></g>
  <circle cx="32" cy="30" r="3" fill="#f6f1e4"/><circle cx="66" cy="27" r="3" fill="#f2b807"/><circle cx="71" cy="31" r="3" fill="#d62828"/><circle cx="66" cy="35" r="3" fill="#1456c4"/></svg>`;
let roomData = [], drawn = '';
const SORTS = {
  novas: (a, b) => b.created - a.created,
  antigas: (a, b) => a.created - b.created,
  cheias: (a, b) => b.people - a.people || b.created - a.created,
  nome: (a, b) => a.name.localeCompare(b.name, 'pt-BR'),
  vazias: (a, b) => a.people - b.people || b.created - a.created,
};
const plain = t => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
function drawRooms() {
  const query = plain($('search').value.trim()), filter = $('filter').value;
  const list = roomData.filter(r => plain(r.name).includes(query) && (!filter || (r.kind === 'bot') === (filter === 'bot'))).sort(SORTS[$('sort').value]);
  const next = JSON.stringify([list, roomData.length, list.findIndex(isMine)]);
  if (next === drawn) return; // sem novidade: não troca os botões debaixo do mouse
  drawn = next;
  const el = (tag, text, className = '') => Object.assign(document.createElement(tag), { textContent: text, className });
  const taken = roomData.map(r => r.name); // criar com o nome de uma mesa aberta entraria nela
  if ($('roomname').value === suggested && taken.includes(suggested)) suggestRoom(taken);
  $('roomcount').textContent = list.length === 1 ? '1 mesa' : `${list.length} mesas`;
  $('roomlist').replaceChildren(...list.map(r => {
    const card = el('article', '', 'table'), info = el('div', '', 'info'), title = el('div', '', 'title'), actions = el('div', '', 'actions');
    const full = r.kind === 'lan' && r.players.length >= 2;
    const badge = r.cup ? 'Torneio' : r.locked ? 'Com senha' : r.kind === 'bot' ? 'Com bot' : r.kind === 'treino' ? 'Treino' : full ? 'Em jogo' : r.kind === 'local' ? 'Local' : 'Aberta';
    if (r.locked) title.append(Object.assign(el('img', '', 'ic'), { src: 'icons/lock.svg', alt: '' }));
    title.append(el('b', r.name), el('span', badge, r.locked ? 'badge hot' : 'badge'));
    info.append(title, el('span', [r.players.join(' x '), r.game, modeText(r), `${r.people} ${r.people === 1 ? 'pessoa' : 'pessoas'}`].filter(Boolean).join(' · '), 'dim'));
    const go = (text, play) => Object.assign(el('button', text, play ? 'primary' : ''), { type: 'button', onclick: () => {
      const pass = r.locked ? prompt('Senha da mesa:') : '';
      if (pass !== null) enter(r.name, play, pass);
    } });
    // sala de torneio: quem entra compete, mesmo com os dois lugares da mesa ocupados; só com o torneio em andamento é que se assiste
    if (isMine(r)) { // entrar de novo derrubaria a partida em andamento: só fecha o menu
      actions.append(Object.assign(el('button', 'Voltar', 'primary'), { type: 'button', onclick: () => { $('menu').style.display = 'none'; } }));
      if (mode !== 'lan') actions.append(Object.assign(el('button', 'Encerrar'), { type: 'button', onclick: () => { if (confirm('Encerrar esta mesa? A partida em andamento acaba.')) toMenu(); } }));
    }
    else if (r.cup) actions.append(r.running ? go('Assistir', false) : go('Entrar no torneio', true));
    else if (r.kind === 'lan') actions.append(el('span', `${r.players.length}/2`), ...(full ? [] : [go('Entrar', true)]), go('Assistir', false));
    else actions.append(Object.assign(el('button', 'Assistir'), { type: 'button', onclick: () => { watching = r.id; room = r.name; playing = false; start('lan'); } }));
    if (isHost && r.kind === 'lan') actions.append(Object.assign(el('button', 'Encerrar'), { type: 'button', onclick: () => closeRoom(r.name) }));
    card.append(info, actions);
    return card;
  }));
  if (!list.length) $('roomlist').append(el('p', roomData.length ? 'Nenhuma mesa com esse filtro.' : 'Nenhuma mesa aberta. Crie a primeira.', 'dim'));
}
async function listRooms() {
  if ($('menu').style.display === 'none') return;
  roomData = await fetch('/rooms').then(r => r.json()).catch(() => []);
  drawRooms();
}
$('search').oninput = $('sort').onchange = $('filter').onchange = drawRooms;
$('refreshrooms').onclick = () => { drawn = ''; listRooms(); };
$('copyurl').onclick = () => navigator.clipboard?.writeText($('friend').textContent).then(() => { $('copyurl').title = 'Copiado'; });
$('topviewbtn').onclick = () => { if (mode && !walk.on) topView = !topView; };
$('helpbtn').onclick = () => { $('help').hidden = !$('help').hidden; };
$('helpclose').onclick = $('helpclose2').onclick = () => { $('help').hidden = true; };
$('tutorialbtn').onclick = () => { $('help').hidden = true; tutorial.show(true); };
let cupWanted = false;

// nome de mesa já preenchido, sorteado; quem quiser escreve o seu por cima
const ROOM_NAMES = ['Proibido Acertar', 'Vale o Toba', 'Aposta a Sogrinha', 'Só os Pato', 'Vem pro Pau', 'Taco Torto', 'Caçapa do Capeta',
  'Bola Murcha', 'Só na Cagada', 'Perdeu, Paga', 'Giz na Cara', 'Boteco do Migué', 'Mata a Preta', 'Freguês Fiel', 'Sinuca de Bico'];
let suggested = '';
function suggestRoom(taken = []) {
  const free = ROOM_NAMES.filter(n => n !== suggested && !taken.includes(n));
  $('roomname').value = suggested = free[Math.random() * free.length | 0] ?? 'Salão';
}
suggestRoom();
$('roomname').onfocus = e => e.target.select();
function enter(name, play, pass = '') { room = name; playing = play; secret = pass; watching = 0; start('lan'); }
$('newroom').onsubmit = e => { e.preventDefault(); cupWanted = $('cuproom').checked; enter($('roomname').value.trim() || 'Salão', true, $('roompass').value); };
initSocial(tell);
initFicha(tell);
initFesta(tell);
people.setClapSound(claps);
for (const b of document.querySelectorAll('[data-gesture]')) b.onclick = () => people.gesture(+b.dataset.gesture);
const offlineScore = {};
let wasMine = false;
// avisa com som quando chega a vez de quem está neste computador (em rede ou contra o bot)
function turnAlert() {
  const mine = (mode === 'lan' ? seat >= 0 && players.every(Boolean) : mode === 'bot') && state.turn === (mode === 'lan' ? seat : 0) && state.winner === null && !anim;
  if (mine && !wasMine) {
    chime(); $('toast').textContent = 'Sua vez!';
    setTimeout(() => { if ($('toast').textContent === 'Sua vez!') $('toast').textContent = ''; }, 2500);
  }
  if (!anim) wasMine = mine;
}
$('resume').onclick = () => { $('menu').style.display = 'none'; };
setInterval(listRooms, 2000); listRooms();

// ---------- ações no bar ----------
$('walkbtn').onclick = () => setWalk(!walk.on);
$('sitbtn').onclick = people.sit;
$('viewbtn').onclick = () => setView(!walk.first);
$('smokebtn').onclick = people.smoke;
$('chalkbtn').onclick = useChalk;
for (const b of document.querySelectorAll('[data-drink]')) b.onclick = () => people.drink(+b.dataset.drink);
addEventListener('contextmenu', e => { if (!e.target.closest?.('input[type=text], input:not([type])')) e.preventDefault(); });
$('again').onclick = () => mode === 'lan' ? tell({ type: 'restart' }) : start(mode, level);
$('tomenu').onclick = toMenu;
$('replay').onclick = replay; $('undo').onclick = undo; $('rack').onclick = rack;

const canvas = renderer.domElement, ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), -R);
function tablePoint(e) {
  ray.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), camera);
  return ray.ray.intersectPlane(ground, new THREE.Vector3());
}
// bola na mão: a vista abre por cima (atrás da branca quase não se vê onde clicar) e a área permitida fica marcada
let asked = false;
const placing = () => topView && state.inHand && canAct();
function putCue(e) {
  const p = tablePoint(e);
  if (!p || !place(state, p.x, p.z)) return false;
  syncBalls(state.balls);
  return true;
}
canvas.oncontextmenu = e => e.preventDefault();
// toque: um dedo mira (como o botão direito), dois dedos aproximam; a tacada é na faixa ao lado
const fingers = new Map();
let pinch = 0;
const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
const lift = e => { fingers.delete(e.pointerId); if (fingers.size < 2) pinch = 0; };
canvas.onpointerdown = e => {
  const touch = e.pointerType === 'touch';
  if (touch) {
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 2) { pinch = spread(); drag = moving = null; return; }
    if (fingers.size > 2) return;
  }
  if (throwingDarts()) { if (e.button === 0) throwDart(); return; }
  canvas.setPointerCapture(e.pointerId);
  drag = { button: e.button, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, at: e.timeStamp, moved: 0, touch };
  if (e.button === 0 && mode && !anim && !chalk.held && overChalk(aimRay(e))) drag.button = -2; // arrastando o giz
  if (e.button === 0 && drag.button === 0 && placing()) { drag.button = -3; drag.placed = putCue(e); }
  if (mode === 'treino' && (e.ctrlKey || (arranging && e.button === 0)) && !anim) {
    const p = tablePoint(e);
    moving = p && state.balls.find(b => b.in && Math.hypot(b.x - p.x, b.z - p.z) < 2 * R);
    drag.button = -1;
  }
  // treino, de cima: a branca pode ser arrastada a qualquer hora, não só quando está na mão
  if (drag.button === 0 && topView && mode === 'treino' && lesson === null && !anim) {
    const p = tablePoint(e), c = state.balls[0];
    if (p && c.in && Math.hypot(c.x - p.x, c.z - p.z) < 2 * R) { moving = c; drag.button = -1; }
  }
  if (touch && drag.button === 0) drag.button = 2;
};
// puxa o taco para trás (mouse para baixo) e empurra (para cima): a tacada sai quando o taco chega na branca,
// e a velocidade do empurrão é a força
const STROKE = { depth: 200, min: 120, max: 2600 }; // px de recuo total; px/s da tacada mais fraca e da mais forte
function stroke(e) {
  const y = e.clientY, t = e.timeStamp;
  drag.path ??= [[drag.y, drag.at]];
  drag.path.push([y, t]);
  while (drag.path.length > 2 && t - drag.path[1][1] > 90) drag.path.shift();
  pull = Math.max(0, Math.min(1, (y - drag.y) / STROKE.depth));
  drag.back = Math.max(drag.back ?? 0, pull);
  if (drag.back < 0.1 || y > drag.y) return;
  let dist = 0, time = 0;
  for (let i = 1; i < drag.path.length; i++) {
    dist += drag.path[i - 1][0] - drag.path[i][0];
    time += Math.min(32, drag.path[i][1] - drag.path[i - 1][1]); // parado lá atrás não conta como lentidão
  }
  const speed = dist / Math.max(16, time) * 1000 * prefs.power; // nunca menos que um quadro
  if (speed <= 0) return;
  const force = Math.max(0, Math.min(1, (speed - STROKE.min) / (STROKE.max - STROKE.min)));
  drag.button = -9; // já tacou: o resto do movimento não faz nada
  pull = 0;
  shoot(0.15 + Math.pow(force, 1.3) * (MAX_POWER - 0.15));
}
canvas.onpointermove = e => {
  if (e.pointerType === 'touch' && fingers.has(e.pointerId)) {
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && fingers.size === 2) {
      const now = spread();
      if (Math.abs(now - pinch) > 24) { zoom(now > pinch ? -1 : 1); pinch = now; }
      return;
    }
  }
  if (!drag) return;
  const mx = e.clientX - drag.lx, my = e.clientY - drag.ly;
  drag.lx = e.clientX; drag.ly = e.clientY;
  if (drag.button === -2) return dragChalk(e);
  if (freeHead()) { // recuado ou passando giz: só a cabeça se mexe
    lookSide += mx * 0.005 * prefs.aim;
    lookDown = Math.max(-1.5, Math.min(1.5, lookDown + my * 0.004 * prefs.aim));
    return;
  }
  if (drag.button === -3) { if (putCue(e)) drag.placed = true; return; }
  if (drag.button === -1) { const p = moving && tablePoint(e); if (p) moveBall(moving, p); return; }
  drag.moved = Math.max(drag.moved, Math.hypot(e.clientX - drag.x, e.clientY - drag.y));
  if (walk.on) {
    freeYaw += mx * 0.005 * prefs.aim;
    walkPitch = Math.max(walk.first ? -0.9 : -0.05, Math.min(walk.first ? 1.1 : 1.2, walkPitch + my * 0.004 * prefs.aim));
    return;
  }
  if (drag.button === 0 && aiming() && !standing()) {
    if (canAct()) {
      stroke(e);
      if (pull > 0.02 && topView) { topView = false; snap = true; }
    }
  } else if (!aiming()) { // fora da vez: gira à vontade
    topView = false;
    freeYaw += mx * 0.005 * prefs.aim;
    freePitch = Math.max(0.07, Math.min(1.5, freePitch + my * 0.004 * prefs.aim));
  } else if (!topView) {
    yaw += mx * (e.shiftKey ? 0.0006 : 0.005) * prefs.aim;
    pitch = Math.max(0.07, Math.min(1.45, pitch + my * 0.004 * prefs.aim));
  }
};
// botão direito em cima do rádio abre a fila de músicas
function overRadio(e) {
  const r = canvas.getBoundingClientRect();
  ray.setFromCamera({ x: (e.clientX - r.left) / r.width * 2 - 1, y: 1 - (e.clientY - r.top) / r.height * 2 }, camera);
  return ray.intersectObject(radio, true).length > 0;
}
canvas.onpointerup = e => {
  lift(e);
  if (arranging && moving && drag?.button === -1) { // soltou fora da mesa: tira a bola (a branca sempre fica)
    const p = tablePoint(e);
    if (moving.n && (!p || Math.abs(p.x) > 1.17 || Math.abs(p.z) > 0.61)) moving.in = false;
    edited();
  }
  if (drag?.button === 2 && drag.moved < 6 && overRadio(e)) openRadio(e.clientX, e.clientY);
  else if (drag?.button === 2 && drag.moved < 6 && mode && !chalking && overChalk(ray)) hold(!chalk.held); // overRadio já mirou o raio
  if (drag?.button === -3) {
    if (drag.placed) { // posicionou: volta para trás da branca, mirando
      if (mode === 'lan') tell({ type: 'place', x: state.balls[0].x, z: state.balls[0].z });
      topView = false; faceCue();
    } else {
      const text = `A branca fica ${inHandZone.where(state)}, sem encostar em outra bola.`;
      $('toast').textContent = text; setTimeout(() => { if ($('toast').textContent === text) $('toast').textContent = ''; }, 3000);
    }
  }
  if ((drag?.button === 0 || (drag?.touch && drag.button === 2)) && canAct() && !standing()) {
    // soltar antes de chegar na bola só desiste da tacada
    if (drag.moved < 6 && state.inHand) {
      const p = tablePoint(e);
      if (p && place(state, p.x, p.z)) {
        if (mode === 'lan') tell({ type: 'place', x: p.x, z: p.z });
        syncBalls(state.balls);
      }
    }
  }
  drag = moving = null; if (!anim) pull = 0;
};
function zoom(way) {
  const k = 1 + way * 0.1;
  if (walk.on) walkDist = Math.max(0.6, Math.min(3, walkDist * k));
  else if (aiming()) dist = Math.max(0.25, Math.min(3.2, dist * k));
  else freeDist = Math.max(0.35, Math.min(3.8, freeDist * k));
}
addEventListener('wheel', e => {
  if (!e.target.closest?.('#settings, #settingsback, #menu, #radio, #profile')) zoom(Math.sign(e.deltaY));
});
addEventListener('keydown', e => {
  if (e.key === 'Escape' && closeRadio()) return;
  if (e.target.tagName === 'INPUT' && e.target.type !== 'range') return;
  const k = e.key.toLowerCase();
  // com o menu aberto o teclado não mexe no jogo, e segurar uma tecla não fica ligando e desligando
  if (k !== 'escape' && $('menu').style.display !== 'none') return;
  keys.add(k);
  if (e.repeat && 'fervgz1234567'.includes(k)) return;
  if (k === 'f' && mode && !spectator()) setWalk(!walk.on);
  if (walk.on) {
    if (k === 'e' && !toggleDarts() && !useFicha()) people.sit();
    if (k >= '5' && k <= '7') people.gesture(+k - 4);
    if ('wasd'.includes(k) && throwingDarts()) toggleDarts(false);
    if (k === '1') people.smoke();
    if (k >= '2' && k <= '4') people.drink(+k - 1);
  }
  if (k === 'g') walk.on ? openWheel() : useChalk();
  if (k === 'escape') closeWheel();
  if (k === 'r') replay();
  if (k === 'z') undo();
  if (k === 'v') walk.on ? setView(!walk.first) : topView = !topView;
  if (k === 'escape') {
    if (pull) { pull = 0; drag = null; }
    else $('menu').style.display = $('menu').style.display === 'none' && mode ? 'flex' : mode ? 'none' : 'flex';
    if (!pull) listRooms();
  }
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
// saiu da janela (Alt+Tab): solta tudo, senão o personagem continua andando sozinho
const letGo = () => { keys.clear(); drag = moving = null; pull = 0; };
addEventListener('blur', letGo);
canvas.addEventListener('pointercancel', e => { lift(e); letGo(); });

// ---------- controles de toque ----------
const pad = $('strokepad');
pad.onpointerdown = e => {
  pad.setPointerCapture(e.pointerId);
  if (mode && !anim && canAct() && !standing()) { topView = false; drag = { button: 0, x: e.clientX, y: e.clientY, at: e.timeStamp, moved: 0, pad: true }; }
};
pad.onpointermove = e => { if (drag?.pad && drag.button === 0 && canAct()) stroke(e); };
pad.onpointerup = pad.onpointercancel = () => { if (drag?.pad) { drag = null; if (!anim) pull = 0; } };
// os botões na tela fazem o papel das teclas (segurar vale para andar)
for (const b of document.querySelectorAll('#touchbar [data-key], #walkpad [data-key]')) {
  const key = b.dataset.key, send = type => dispatchEvent(new KeyboardEvent(type, { key }));
  b.onpointerdown = e => { b.setPointerCapture(e.pointerId); send('keydown'); };
  b.onpointerup = b.onpointercancel = () => send('keyup');
}
if (matchMedia('(pointer: coarse)').matches || localStorage.touch === '1') document.body.classList.add('touch');

// ---------- afastado da mesa ----------
const BACK_AT = 1.35; // daqui para trás o jogador levanta o taco e recua
const standing = () => dist > BACK_AT;
let stand = 0, hidMe = false;
const aimed = new THREE.Vector3(), held = new THREE.Vector3(), forward = new THREE.Vector3(), aside = new THREE.Vector3();
const upright = new THREE.Quaternion(), aimedTurn = new THREE.Quaternion();
function backOff(dt, now, cue) {
  stand += Math.max(-dt / 0.9, Math.min(dt / 1.2, (aiming() && standing() ? 1 : 0) - stand));
  const t = stand * stand * (3 - 2 * stand);
  if (t > 0.001 && !walk.on) {
    const far = Math.max(0, Math.min(1, (dist - BACK_AT) / (3.2 - BACK_AT)));
    forward.set(Math.cos(yaw), 0, Math.sin(yaw)); aside.set(-forward.z, 0, forward.x);
    const back = 0.95 + far * 1.7, steps = stand > 0 && stand < 1 ? Math.abs(Math.sin(now * 0.008)) * 0.025 : 0;
    const e = new THREE.Vector3(cue.x, 0, cue.z).addScaledVector(forward, -back);
    e.x = Math.max(-4.4, Math.min(4.4, e.x)); e.z = Math.max(-3.75, Math.min(3.75, e.z));
    e.y = 0.82 + far * 0.45 + steps; // altura dos olhos de quem está em pé, um pouco mais ao inclinar a cabeça para trás
    const at = new THREE.Vector3(cue.x * (1 - far), 0, cue.z * (1 - far)); // abre o olhar para a mesa toda
    at.y += Math.sin(t * Math.PI) * 0.35; // a cabeça vai para trás no meio do movimento
    eye.lerp(e, t); target.lerp(at, t);
    if (cueStick.visible) { // o taco sai da mesa e fica em pé, na mão direita
      held.copy(e).addScaledVector(forward, 0.62).addScaledVector(aside, 0.17); held.y = e.y - 0.16;
      aimed.copy(cueStick.position); aimedTurn.copy(cueStick.quaternion);
      upright.setFromUnitVectors(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0).addScaledVector(forward, -0.22).addScaledVector(aside, 0.12).normalize());
      cueStick.position.copy(aimed).lerp(held, t); cueStick.position.y += Math.sin(t * Math.PI) * 0.12;
      cueStick.quaternion.copy(aimedTurn).slerp(upright, t);
    }
  }
  // o próprio corpo não pode tapar a vista
  if (t > 0.02 && !walk.on) { people.me.root.visible = false; hidMe = true; }
  else if (hidMe) { people.me.root.visible = true; hidMe = false; }
}

const freeHead = () => chalking || (!walk.on && aiming() && standing());
let lookSide = 0, lookDown = 0;
function turnHead() {
  if (!freeHead()) { lookSide = lookDown = 0; return; }
  if (!lookSide && !lookDown) return;
  const x = target.x - eye.x, y = target.y - eye.y, z = target.z - eye.z, flat = Math.hypot(x, z), far = Math.hypot(flat, y);
  const side = Math.atan2(z, x) + lookSide, up = Math.max(-1.45, Math.min(1.45, Math.atan2(y, flat) - lookDown));
  target.set(eye.x + Math.cos(side) * Math.cos(up) * far, eye.y + Math.sin(up) * far, eye.z + Math.sin(side) * Math.cos(up) * far);
}

// ---------- laço principal ----------
const target = new THREE.Vector3(), eye = new THREE.Vector3(), look = new THREE.Vector3();
let last = performance.now(), sent = 0, sentPull = 0, cuePull = 0;
let wasRolling = false;
function frame(now) {
  requestAnimationFrame(frame); // pedido já no começo: um erro num quadro não congela o jogo
  if (graphics.fps && now - last < 1000 / graphics.fps - 2) return;
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const fine = (keys.has('shift') ? 0.02 : 0.12) * dt * prefs.aim;
  if (walk.on) people.move(dt, keys, freeYaw);
  if (!walk.on && !topView && (keys.has('a') || keys.has('arrowleft'))) yaw -= fine;
  if (!walk.on && !topView && (keys.has('d') || keys.has('arrowright'))) yaw += fine;
  if (!walk.on && keys.has('w')) setElev(elev + 30 * dt);
  if (!walk.on && keys.has('s')) setElev(elev - 30 * dt);

  if (anim) {
    anim.acc += dt; anim.strike += dt;
    let n = 0;
    while (anim.acc >= DT && isMoving(state.balls)) {
      step(state.balls, DT, (type, v, a, b) => { anim.rec.hit(type, v, a, b); effects.impact(type, v, a.x, a.z); if (!replaying && (type === 'pocket' || type === 'off')) panels(); if (type === 'off') dropBall(a); else if (v > 0.05) play(type, v, a.x, a.z); });
      anim.acc -= DT;
      if (++n % 8 === 0) syncBalls(state.balls, DT * 8);
    }
    syncBalls(state.balls, DT * (n % 8));
    // quique no pano e ruído das bolas rolando
    let sum = 0;
    for (const b of state.balls) {
      if (b.in && anim.vy?.[b.n] < -0.25 && b.vy >= 0) play('slate', -anim.vy[b.n] * 2.5, b.x, b.z);
      (anim.vy ??= [])[b.n] = b.vy;
      if (b.in && b.y <= R + 1e-4) sum += Math.hypot(b.vx, b.vz);
    }
    rolling(isMoving(state.balls) ? sum : 0);
    if (!isMoving(state.balls)) finishShot();
  }
  // tacada interrompida (saiu da partida, caiu a conexão): o som das bolas rolando precisa parar
  if (!anim && wasRolling) rolling(0);
  wasRolling = !!anim;

  if (follow && (follow.t += dt) > FOLLOW) follow = null;
  if (incoming) {
    incoming.t += dt;
    if (netStroke(incoming.t, incoming.pull, incoming.shot.power).hit) flushIncoming();
  }
  if (latePose && !swinging()) { people.addOther(latePose); latePose = null; }
  if (botAim) { // anima o taco do bot antes de jogar
    if (botwalk.bot.ready) botAim.t += dt; // só mira e taca depois de chegar andando
    yaw += Math.atan2(Math.sin(botAim.angle - yaw), Math.cos(botAim.angle - yaw)) * Math.min(1, dt * 3);
    if (botStroke(botAim.t, botAim.power).hit) { const { t, ...shot } = botAim; botAim = null; startOthersShot(shot); } // a bola sai no toque do taco
  }

  const cue = state.balls[0];
  // o taco sobe sozinho para não atravessar bolas e tabelas
  const clear = (a, e, s = 0, t = 0) => mode && !anim && cue.in ? overCube(cue, a, Math.max(e, minElevation(state.balls, a, s, t))) : e;
  const tipText = chalk.shots ? `Giz na ponta: ${chalk.shots} tacada(s)` : 'Sem giz: espirra mais fácil';
  if (document.body.classList.contains('touch')) { $('strokepad').style.setProperty('--pull', pull); $('padpct').textContent = Math.round(pull * 100) + '%'; }
  if ($('chalkTxt').textContent !== tipText) $('chalkTxt').textContent = tipText;
  const shownElev = clear(yaw, elev, side, top);
  $('elevTxt').textContent = Math.round(shownElev) + '°' + (shownElev > elev + 6 ? ' (taco apoiado por cima)' : '');
  cueStick.visible = !!mode && !!follow || !(topView && canAct()) && !(walk.on && myTurn()) && !(mode === 'bot' && state.turn === 1 && !botwalk.bot.ready) && !!mode && !anim && state.winner === null && cue.in;
  if (cueStick.visible) {
    cuePull = 0;
    if (follow) setCue(follow, follow.angle, follow.elev, follow.side, follow.top, cuePull = through(follow.t, follow));
    else if (botAim) {
      shownCue.elev = clear(yaw, botAim.elev, 0, botAim.top);
      setCue(cue, yaw, shownCue.elev, 0, botAim.top, cuePull = botStroke(botAim.t, botAim.power).pull);
    } else if (incoming) {
      const s = incoming.shot;
      shownCue.elev = clear(s.angle, s.elev, s.side, s.top);
      setCue(cue, s.angle, shownCue.elev, s.side, s.top, cuePull = netStroke(incoming.t, incoming.pull, s.power).pull);
    } else if (!myTurn() && remoteAim) {
      // mostra o taco e o ponto de contato que o adversário escolheu, deslizando entre um aviso da rede e outro
      const r = remoteAim, c = shownCue, k = r.shown ? 1 - Math.exp(-dt * 25) : 1;
      r.shown = true;
      c.angle += Math.atan2(Math.sin(r.angle - c.angle), Math.cos(r.angle - c.angle)) * k;
      c.pull += (r.pull * 0.3 - c.pull) * k; c.side += (r.side - c.side) * k; c.top += (r.top - c.top) * k;
      c.elev = clear(c.angle, r.elev, c.side, c.top);
      setCue(cue, c.angle, c.elev, c.side, c.top, cuePull = c.pull);
      moveDot(r.side, r.top);
    }
    else setCue(cue, yaw, shownElev, side, top, cuePull = pull * 0.3);
  }
  if (mode === 'lan' && canAct() && now - sent > (pull !== sentPull ? 30 : 100)) { sent = now; sentPull = pull; // no vai e vem, avisa mais vezes
    ws.send(JSON.stringify({ type: 'aim', angle: yaw, pull, elev, side, top })); }

  if (!mode || anim || state.winner !== null || !state.inHand || !myTurn()) asked = false;
  else if (!asked && canAct()) { asked = true; topView = true; }
  inHandZone.show(placing(), state);
  // câmera atrás da branca enquanto mira; abre para mostrar a jogada
  const mine = aiming();
  if (walk.on && walk.first) { // pelos olhos do personagem
    const { x, z } = people.me, height = people.me.sit >= 0 ? 0.41 : 0.79;
    const fx = Math.cos(freeYaw), fz = Math.sin(freeYaw), c = Math.cos(walkPitch);
    if (people.me.sit < 0) people.me.ry = Math.atan2(fx, fz); // o corpo vira junto com o olhar
    eye.set(x + fx * 0.11, height + (people.me.moving ? Math.abs(Math.sin(now * 0.0072)) * 0.018 : 0), z + fz * 0.11);
    target.set(eye.x + fx * c, eye.y - Math.sin(walkPitch), eye.z + fz * c);
  } else if (walk.on) {
    const { x, z } = people.me, d = walkDist, c = Math.cos(walkPitch), height = people.me.sit >= 0 ? 0.3 : 0.62;
    target.set(x + Math.cos(freeYaw) * 0.25, height, z + Math.sin(freeYaw) * 0.25);
    eye.set(Math.max(-4.5, Math.min(4.5, x - Math.cos(freeYaw) * c * d)), height + Math.sin(walkPitch) * d + 0.15, Math.max(-3.9, Math.min(3.9, z - Math.sin(freeYaw) * c * d)));
  } else if (mine) freeYaw = yaw; // ao sair da mira, a câmera livre parte do mesmo lado
  if (walk.on) {} else if (topView) { eye.set(0, Math.max(2.4, 3.2 / camera.aspect) * (mine ? 1 : freeDist / 2.2), 0.001); target.set(0, 0, 0); }
  else {
    const a = mine ? yaw : freeYaw, d = mine ? dist : freeDist, p = mine ? Math.min(pitch, 0.55) : freePitch;
    const ahead = mine ? 0.25 * Math.min(1, d) : 0;
    target.set(mine ? cue.x + Math.cos(a) * ahead : 0, 0, mine ? cue.z + Math.sin(a) * ahead : 0);
    eye.set(target.x - Math.cos(a) * Math.cos(p) * d, Math.sin(p) * d + 0.05, target.z - Math.sin(a) * Math.cos(p) * d);
  }
  if (chalking) {
    const me = people.me;
    if (!me.chalkT || !walk.on) { // acabou (ou a pessoa voltou para a mesa antes)
      if (!me.chalkT) { chalked(); if (backToTable && !spectator()) setWalk(false); } else me.chalkT = 0;
      setView(backFirst);
      chalking = false; snap = true;
    } else {
      const fx = Math.sin(me.ry), fz = Math.cos(me.ry), floor = me.root.position.y;
      target.set(me.x + fx * 0.34, floor + (walk.first ? 1.43 : 1.25), me.z + fz * 0.34); // olha para a ponta
      if (walk.first) eye.set(me.x - fx * 0.06 + fz * 0.17, floor + 1.72, me.z - fz * 0.06 - fx * 0.17); // um pouco acima e ao lado, para a mão não tapar o giz
      else eye.set(me.x + fx * 1.15 - fz * 0.75, floor + 1.6, me.z + fz * 1.15 + fx * 0.75); // de frente, meio de lado
    }
  }
  backOff(dt, now, cue);
  turnHead();
  const darting = updateFesta(dt, walk.on, eye, target);
  const k = snap || (walk.on && walk.first) || (drag && drag.button !== 0) ? 1 : 1 - Math.exp(-dt * 6);
  snap = false;
  camera.position.lerp(eye, k); look.lerp(target, k); camera.lookAt(look);
  // tontura: o bar balança e a vista embaça
  const tipsy = people.me.tipsy;
  if (tipsy > 0.01) {
    camera.rotateZ(Math.sin(now * 0.0011) * 0.07 * tipsy);
    camera.rotateY(Math.sin(now * 0.0007) * 0.035 * tipsy);
    camera.rotateX(Math.sin(now * 0.0009) * 0.02 * tipsy);
  }
  const blur = tipsy > 0.05 && !minimal() ? `blur(${(tipsy * (0.8 + 0.8 * Math.abs(Math.sin(now * 0.0006)))).toFixed(1)}px)` : '';
  if (canvas.style.filter !== blur) canvas.style.filter = blur;
  // no modo contra o bot ele também aparece: joga inclinado na vez dele e espera encostado na sua
  if (mode === 'bot') {
    const spot = botAim && !anim && state.winner === null ? people.atTable(state.balls[0], botAim.angle) : null;
    const at = botwalk.step(dt, spot, state.turn !== 1 || state.winner !== null);
    people.addOther({ id: 'bot', name: 'Bot', sit: -1, smoking: false, drink: 0, sips: 0, tipsy: 0, chalks: 0, shooting: botwalk.bot.ready || !!follow, ...at });
  } else people.removeOther('bot');
  people.setCueLine(cueStick.visible && stand < 0.01 ? { pull: cuePull, tip: cueStick.position.clone(), back: new THREE.Vector3(-1, 0, 0).applyQuaternion(cueStick.quaternion) } : null);
  people.updatePeople(dt);
  updateFicha(dt, walk.on);
  turnAlert();
  people.clearCue();
  if (hidMe || darting) people.me.root.visible = false;
  $('chalkbtn').hidden = !mode || !chalk.held || chalking;
  const hint = walk.on ? people.seatHint() : null;
  $('sitbtn').hidden = !hint; if (hint) label($('sitbtn'), 'chair', hint);
  label($('viewbtn'), walk.first ? 'person' : 'eye', walk.first ? '3ª pessoa (V)' : '1ª pessoa (V)');
  $('walkbtn').hidden = !mode || spectator(); label($('walkbtn'), walk.on ? 'table' : 'walk', walk.on ? 'Voltar à mesa (F)' : 'Passear (F)');
  // conta aos outros onde você está (parado, só de vez em quando)
  if (mode === 'lan' && ws?.readyState === 1 && now - posedAt > 90) {
    const mineNow = !walk.on && seat >= 0 && state.turn === seat && !anim && cue.in ? { ...people.pose(), ...people.atTable(cue, yaw), shooting: true } : people.pose();
    const text = JSON.stringify({ type: 'pose', ...mineNow });
    if (text !== posed || now - posedAt > 2000) { ws.send(text); posed = text; posedAt = now; }
  }
  lamp.visible = camera.position.y < 1.4; // some quando a câmera passa da altura dela; as luzes continuam
  updateFalls(dt);
  updateFloorBalls(dt);
  effects.render(dt, now, (replaying || state).winner); // o replay não repete o confete
}

applyGraphics();
camera.position.set(-2, 1.4, 1.2);

// o som da mesa vem do lugar da batida: lado em que aparece na tela e distância até a câmera
const ear = new THREE.Vector3();
setListener((x, z) => {
  camera.updateMatrixWorld();
  ear.set(x, 0, z).applyMatrix4(camera.matrixWorldInverse);
  const distance = ear.length();
  return { side: Math.max(-0.8, Math.min(0.8, ear.x / (distance || 1))), near: Math.max(0.25, Math.min(1, 2.2 / (0.6 + distance))) };
});
syncBalls(state.balls); hud();
requestAnimationFrame(frame);
window.__dbg = () => ({ mode, state, anim: !!anim, yaw });
