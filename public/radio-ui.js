// Rádio do bar: menu, fila e som (YouTube ou link direto de áudio)
import { label } from './icons.js';
import * as THREE from 'three';
import { events } from './settings.js';
import { volume } from './sound.js';
import { camera } from './scene.js';
import { radio, radioLight } from './bar.js';

const $ = id => document.getElementById(id);
const panel = $('radio'), list = $('queue'), note = $('radionote');
let state = null, receivedAt = 0, inMatch = false, loaded = null, audio = null, fx = null, yt = null, ytReady = null, ytVid = null;

// sozinho, o rádio é o do servidor local; numa sala, é o da sala
let roomSend = null, localState = null;
const send = msg => roomSend ? Promise.resolve(roomSend(msg), note.textContent = '').then(() => true)
  : fetch('/radio', { method: 'POST', headers: { 'X-Sinuca': '1' }, body: JSON.stringify(msg) })
    .then(async r => { note.textContent = r.ok ? '' : await r.text(); return r.ok; }).catch(() => { note.textContent = 'Sem resposta do servidor.'; });
export function setRadioRoom(sendToRoom) {
  roomSend = sendToRoom;
  if (!sendToRoom && localState) show(localState);
}
// no menu o rádio fica mudo: a música é do bar, só toca para quem está numa mesa
export function enterMatch() { inMatch = true; apply(); }
export function leaveMatch() {
  inMatch = false;
  audio?.pause(); audio = fx = loaded = null;
  yt?.stopVideo(); ytVid = null;
  radioLight(false);
}
export const radioError = text => { note.textContent = text; };
export function show(next) { state = next; receivedAt = Date.now(); draw(); apply(); }

// ---------- menu ----------
export function openRadio(x, y) {
  panel.hidden = false;
  const box = panel.getBoundingClientRect();
  panel.style.left = Math.max(8, Math.min(x ?? 150, innerWidth - box.width - 8)) + 'px';
  panel.style.top = Math.max(8, Math.min(y ?? 60, innerHeight - box.height - 8)) + 'px';
}
export const closeRadio = () => { const open = !panel.hidden; panel.hidden = true; return open; };
$('radiobtn').onclick = () => { if (!closeRadio()) openRadio(); };
$('radioclose').onclick = closeRadio;
addEventListener('pointerdown', e => { if (!e.target.closest('#radio, #radiobtn')) closeRadio(); }, true);
$('radioform').onsubmit = async e => {
  e.preventDefault();
  if (await send({ op: 'add', url: $('link').value })) $('link').value = '';
};
$('prev').onclick = () => send({ op: 'prev' });
$('next').onclick = () => send({ op: 'next' });
$('playpause').onclick = () => send({ op: state?.playing ? 'pause' : 'play' });
$('radiovol').oninput = e => { if (state) { state.volume = +e.target.value; mix(); } };
$('radiovol').onchange = e => send({ op: 'volume', value: +e.target.value });

function draw() {
  list.replaceChildren(...state.queue.map((track, i) => {
    const li = document.createElement('li'), name = document.createElement('button');
    li.className = track.id === state.current ? 'now' : '';
    const button = (el, tip, msg, off) => Object.assign(el, { title: tip, disabled: off, onclick: () => send(msg) });
    button(name, 'Tocar agora', { op: 'play', id: track.id }).className = 'name';
    name.textContent = track.title;
    const small = (icon, ...args) => { const el = button(document.createElement('button'), ...args); label(el, icon); return el; };
    li.append(name, small('up', 'Subir', { op: 'move', id: track.id, dir: -1 }, i === 0),
      small('down', 'Descer', { op: 'move', id: track.id, dir: 1 }, i === state.queue.length - 1), small('close', 'Tirar da fila', { op: 'remove', id: track.id }));
    return li;
  }));
  $('nowplaying').textContent = current()?.title ?? (state.queue.length ? 'Parado' : 'Fila vazia: cole um link abaixo');
  label($('playpause'), state.playing ? 'pause' : 'play');
  if (document.activeElement !== $('radiovol')) $('radiovol').value = state.volume;
}

// ---------- som ----------
const expected = () => state.pos + (state.playing ? (Date.now() - receivedAt) / 1000 : 0);
const current = () => state?.queue.find(t => t.id === state.current);
const ended = id => send({ op: 'ended', id });

// o som sai do rádio: quanto mais longe a câmera, mais baixo, e vem do lado em que ele está
const spot = new THREE.Vector3();
function place() {
  camera.updateMatrixWorld();
  radio.getWorldPosition(spot).applyMatrix4(camera.matrixWorldInverse);
  const distance = spot.length();
  return { near: Math.max(0.3, Math.min(1, 1.8 / (0.8 + distance))), pan: Math.max(-1, Math.min(1, spot.x / (distance || 1))) * 0.8, distance };
}

// caixinha de rádio (corta graves e agudos) e o eco do salão; só dá para filtrar arquivo de áudio
let ctx = null;
function radioSound(element) {
  ctx ??= new AudioContext();
  const node = (type, options) => Object.assign(ctx[type](), options);
  const source = ctx.createMediaElementSource(element);
  const low = node('createBiquadFilter', { type: 'highpass' }), high = node('createBiquadFilter', { type: 'lowpass' }), mid = node('createBiquadFilter', { type: 'peaking' });
  low.frequency.value = 280; high.frequency.value = 3800; mid.frequency.value = 1400; mid.gain.value = 5;
  const pan = ctx.createStereoPanner(), out = ctx.createGain(), dry = ctx.createGain(), wet = ctx.createGain(), room = ctx.createConvolver();
  const impulse = ctx.createBuffer(2, ctx.sampleRate * 0.9, ctx.sampleRate);
  for (let c = 0; c < 2; c++) impulse.getChannelData(c).forEach((_, i, d) => { d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3; });
  room.buffer = impulse;
  source.connect(low).connect(high).connect(mid);
  mid.connect(dry).connect(pan);
  mid.connect(room).connect(wet).connect(pan);
  pan.connect(out).connect(ctx.destination);
  return { pan, out, dry, wet };
}

function mix() {
  if (!state || !loaded) return;
  const level = Math.min(1, state.volume * (volume.music ?? 1)), { near, pan, distance } = place();
  if (loaded.kind === 'yt') yt?.setVolume?.(level * near * 100);
  else if (fx) {
    const t = ctx.currentTime;
    fx.out.gain.setTargetAtTime(level * near, t, 0.1);
    fx.pan.pan.setTargetAtTime(pan, t, 0.1);
    fx.wet.gain.setTargetAtTime(Math.min(0.7, 0.15 + distance * 0.09), t, 0.1); // longe, ouve-se mais o salão
  } else if (audio) audio.volume = level * near;
}

function openAudio(url, filtered) {
  audio = new Audio();
  if (filtered) audio.crossOrigin = 'anonymous';
  audio.src = url;
  fx = filtered ? radioSound(audio) : null;
  const element = audio;
  element.onended = () => element === audio && loaded && ended(loaded.id);
  element.onerror = () => {
    if (element !== audio || !loaded) return;
    if (filtered) { openAudio(url, false); apply(); } // o site não libera o filtro: toca sem ele
    else { note.textContent = 'Não consegui tocar esse link; pulei.'; ended(loaded.id); }
  };
}

function youtube() {
  return ytReady ??= new Promise((resolve, reject) => {
    window.onYouTubeIframeAPIReady = () => {
      const player = new window.YT.Player('ytplayer', {
        width: 220, height: 200, playerVars: { playsinline: 1, rel: 0, controls: 0, disablekb: 1 },
        events: {
          onReady: () => resolve(yt = player),
          onStateChange: e => e.data === 0 && loaded?.kind === 'yt' && ended(loaded.id),
          onError: () => { note.textContent = 'O YouTube não deixa tocar esse vídeo aqui; pulei.'; if (loaded) ended(loaded.id); },
        },
      });
    };
    const script = Object.assign(document.createElement('script'), { src: 'https://www.youtube.com/iframe_api' });
    script.onerror = () => { ytReady = null; note.textContent = 'Sem acesso ao YouTube.'; reject(); };
    document.head.append(script);
  });
}

// deixa o som deste computador igual ao estado da sala
async function apply() {
  if (!state || !inMatch) return;
  const track = current();
  if (track?.id !== loaded?.id) {
    loaded = track ?? null;
    audio?.pause(); audio = fx = null;
    yt?.stopVideo(); ytVid = null;
    if (track?.kind === 'audio') openAudio(track.url, true);
  }
  radioLight(!!track && state.playing);
  if (!track) return;
  if (track.kind === 'audio') {
    if (Math.abs(audio.currentTime - expected()) > 3 && expected() < (audio.duration || Infinity)) audio.currentTime = expected();
    if (!state.playing) audio.pause();
    else if (audio.paused) audio.play().catch(() => {});
  } else {
    const player = await youtube().catch(() => null);
    if (!player || !inMatch || current()?.id !== track.id) return;
    // pausado: nunca carregar, buscar ou tocar (buscar num vídeo recém-preparado faz ele começar sozinho)
    if (!state.playing) { if (ytVid === track.vid) player.pauseVideo(); }
    else if (ytVid !== track.vid) { ytVid = track.vid; player.loadVideoById({ videoId: track.vid, startSeconds: expected() }); }
    else {
      if (Math.abs(player.getCurrentTime() - expected()) > 3) player.seekTo(expected(), true);
      if (![1, 3].includes(player.getPlayerState())) player.playVideo();
    }
  }
  mix();
}

events.addEventListener('radio', e => { localState = JSON.parse(e.data); if (!roomSend) show(localState); });
setInterval(apply, 4000); // corrige atrasos
setInterval(mix, 200); // acompanha a câmera
addEventListener('pointerdown', () => { ctx?.resume(); if (state?.playing) apply(); }); // navegador só libera som depois de um clique
