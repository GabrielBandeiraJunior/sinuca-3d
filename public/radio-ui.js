// Rádio do bar: menu, fila e som (YouTube ou link direto de áudio)
import { label } from './icons.js';
import * as THREE from 'three';
import { events } from './settings.js';
import { volume } from './sound.js';
import { camera } from './scene.js';
import { radio, radioLight } from './bar.js';

const $ = id => document.getElementById(id);
const panel = $('radio'), list = $('queue'), note = $('radionote');
let state = null, receivedAt = 0, inMatch = false, loaded = null, audio = null, filtered = false, yt = null, ytReady = null, ytVid = null;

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
  audio?.pause(); audio = loaded = null;
  box?.air.gain.setValueAtTime(0, ctx.currentTime);
  yt?.stopVideo(); ytVid = null;
  radioLight(false);
}
export const radioError = text => { note.textContent = text; };
export function show(next) { state = next; receivedAt = Date.now(); draw(); apply(); }

// ---------- menu ----------
export function openRadio() {
  panel.hidden = false; // janela sempre no centro (ver ui.css)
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
  label($('playpause'), state.playing ? 'pause' : 'play', state.playing ? 'Pausar' : 'Tocar');
  $('radiostate').hidden = !(state.playing && current());
  $('queuecap').textContent = state.queue.length ? `Fila de músicas (${state.queue.length})` : '';
  clockTrack();
  if (document.activeElement !== $('radiovol')) $('radiovol').value = state.volume;
}

const mmss = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function clockTrack() {
  const track = state && current();
  if (!track) { $('tracktime').textContent = ''; return; }
  const total = track.kind === 'audio' ? audio?.duration : yt?.getDuration?.();
  const time = Number.isFinite(total) && total > 0 ? `${mmss(Math.min(expected(), total))} / ${mmss(total)}` : mmss(Math.max(0, expected()));
  $('tracktime').textContent = time + (track.by ? ` · Adicionada por ${track.by}` : '');
}
setInterval(() => { if (!panel.hidden) clockTrack(); }, 1000);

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

// caixinha de rádio velho: mono, sem graves nem agudos, caixa de plástico, alto-falante saturando, chiado e o eco do salão.
// A música só passa por aqui se for arquivo de áudio; no YouTube o navegador não entrega o som, então vai só o chiado junto.
let ctx = null, box = null;
function speaker() {
  if (box) return box;
  ctx = new AudioContext();
  const node = (type, options) => Object.assign(ctx[type](), options);
  const filter = (type, frequency, Q = 0.7, gain = 0) => {
    const f = node('createBiquadFilter', { type });
    f.frequency.value = frequency; f.Q.value = Q; f.gain.value = gain;
    return f;
  };
  const chain = (...nodes) => nodes.reduce((from, to) => (from.connect(to), to));

  const input = node('createGain', { channelCount: 1, channelCountMode: 'explicit' }); // um alto-falante só
  const drive = node('createWaveShaper', { curve: Float32Array.from({ length: 1024 }, (_, i) => Math.tanh(2.2 * (i / 511.5 - 1)) / Math.tanh(2.2)), oversample: '4x' });
  const squash = ctx.createDynamicsCompressor();
  squash.threshold.value = -22; squash.ratio.value = 6;
  const flutter = node('createDelay', {}), lfo = ctx.createOscillator(), depth = ctx.createGain(); // leve tremida no tom
  flutter.delayTime.value = 0.005; lfo.frequency.value = 4.3; depth.gain.value = 0.00018;
  lfo.connect(depth).connect(flutter.delayTime); lfo.start();

  const pan = ctx.createStereoPanner(), out = ctx.createGain(), dry = ctx.createGain(), wet = ctx.createGain(), room = ctx.createConvolver();
  const impulse = ctx.createBuffer(2, ctx.sampleRate * 0.9, ctx.sampleRate);
  for (let c = 0; c < 2; c++) impulse.getChannelData(c).forEach((_, i, d) => { d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3; });
  room.buffer = impulse;

  const voice = ctx.createGain();
  chain(input, filter('highpass', 330), filter('highpass', 330), filter('peaking', 620, 2.5, 5), filter('peaking', 1800, 1.2, 6),
    drive, squash, filter('lowpass', 3600), filter('lowpass', 3600), flutter, voice);
  voice.connect(dry).connect(pan);
  voice.connect(room).connect(wet).connect(pan);
  pan.connect(out).connect(ctx.destination);

  // chiado de estação com estalinhos
  const noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
  noise.getChannelData(0).forEach((_, i, d) => {
    d[i] += (Math.random() * 2 - 1) * 0.12;
    if (Math.random() < 0.00012) for (let k = 0, a = Math.random(); k < 90 && i + k < d.length; k++) d[i + k] += a * (Math.random() * 2 - 1) * (1 - k / 90);
  });
  const hiss = node('createBufferSource', { buffer: noise, loop: true }), air = ctx.createGain();
  air.gain.value = 0;
  chain(hiss, filter('highpass', 900), filter('lowpass', 4500), air, pan);
  hiss.start();

  return box = { input, pan, out, dry, wet, air, noise };
}

// chiado de sintonia quando troca de música
function tune() {
  const { noise, pan } = speaker(), t = ctx.currentTime;
  const source = ctx.createBufferSource(), band = ctx.createBiquadFilter(), whistle = ctx.createOscillator(), a = ctx.createGain(), b = ctx.createGain();
  source.buffer = noise; band.type = 'bandpass'; band.Q.value = 2;
  band.frequency.setValueAtTime(600, t); band.frequency.exponentialRampToValueAtTime(3200, t + 0.3); band.frequency.exponentialRampToValueAtTime(1100, t + 0.6);
  whistle.frequency.setValueAtTime(2600, t); whistle.frequency.exponentialRampToValueAtTime(500, t + 0.45);
  for (const [gain, level] of [[a, 0.9], [b, 0.025]]) { gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(level, t + 0.05); gain.gain.linearRampToValueAtTime(0, t + 0.6); }
  source.connect(band).connect(a).connect(pan); whistle.connect(b).connect(pan);
  source.start(t, Math.random() * 3, 0.65); whistle.start(t); whistle.stop(t + 0.65);
}

function mix() {
  if (!state || !loaded || !box) return;
  const level = Math.min(1, state.volume * (volume.master ?? 1) * (volume.music ?? 1)), { near, pan, distance } = place(), t = ctx.currentTime;
  box.out.gain.setTargetAtTime(level * near, t, 0.1);
  box.pan.pan.setTargetAtTime(pan, t, 0.1);
  box.wet.gain.setTargetAtTime(Math.min(0.7, 0.15 + distance * 0.09), t, 0.1); // longe, ouve-se mais o salão
  box.air.gain.setTargetAtTime(state.playing ? 0.16 : 0, t, 0.08);
  if (loaded.kind === 'yt') yt?.setVolume?.(level * near * 100);
  else if (audio && !filtered) audio.volume = level * near;
}

function openAudio(url, filter) {
  audio = new Audio();
  filtered = filter;
  if (filter) audio.crossOrigin = 'anonymous';
  audio.src = url;
  if (filter) ctx.createMediaElementSource(audio).connect(speaker().input);
  const element = audio;
  element.onended = () => element === audio && loaded && ended(loaded.id);
  element.onerror = () => {
    if (element !== audio || !loaded) return;
    if (filter) { openAudio(url, false); apply(); } // o site não libera o filtro: toca sem ele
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
    audio?.pause(); audio = null;
    yt?.stopVideo(); ytVid = null;
    if (track) { speaker(); if (state.playing) tune(); }
    else box?.air.gain.setValueAtTime(0, ctx.currentTime);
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
