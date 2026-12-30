// Rádio do bar: painel, fila e som (YouTube ou link direto de áudio)
import { events } from './settings.js';
import { volume } from './sound.js';
import { radioLight } from './bar.js';

const $ = id => document.getElementById(id);
const panel = $('radio'), list = $('queue'), note = $('radionote');
let state = null, receivedAt = 0, loaded = null, audio = new Audio(), yt = null, ytReady = null;

const send = msg => fetch('/radio', { method: 'POST', headers: { 'X-Sinuca': '1' }, body: JSON.stringify(msg) })
  .then(async r => { note.textContent = r.ok ? '' : await r.text(); return r.ok; }).catch(() => { note.textContent = 'Sem resposta do servidor.'; });

export const openRadio = () => { panel.hidden = !panel.hidden; if (!panel.hidden) $('link').focus(); };
$('radiobtn').onclick = openRadio;
$('radioclose').onclick = () => { panel.hidden = true; };
$('radioform').onsubmit = async e => {
  e.preventDefault();
  if (await send({ op: 'add', url: $('link').value })) $('link').value = '';
};
$('prev').onclick = () => send({ op: 'prev' });
$('next').onclick = () => send({ op: 'next' });
$('playpause').onclick = () => send({ op: state?.playing ? 'pause' : 'play' });
$('radiovol').onchange = e => send({ op: 'volume', value: +e.target.value });

const expected = () => state.pos + (state.playing ? (Date.now() - receivedAt) / 1000 : 0);
const current = () => state?.queue.find(t => t.id === state.current);
const ended = id => send({ op: 'ended', id });

function youtube() {
  return ytReady ??= new Promise((resolve, reject) => {
    window.onYouTubeIframeAPIReady = () => {
      const player = new window.YT.Player('ytplayer', {
        width: 220, height: 200, playerVars: { playsinline: 1, rel: 0 },
        events: {
          onReady: () => resolve(yt = player),
          onStateChange: e => e.data === 0 && loaded && ended(loaded.id),
          onError: () => { note.textContent = 'O YouTube não deixa tocar esse vídeo aqui; pulei.'; if (loaded) ended(loaded.id); },
        },
      });
    };
    const script = Object.assign(document.createElement('script'), { src: 'https://www.youtube.com/iframe_api' });
    script.onerror = () => { ytReady = null; note.textContent = 'Sem acesso ao YouTube.'; reject(); };
    document.head.append(script);
  });
}
audio.onended = () => loaded && ended(loaded.id);
audio.onerror = () => { if (loaded?.kind === 'audio') { note.textContent = 'Não consegui tocar esse link; pulei.'; ended(loaded.id); } };

const loudness = () => Math.min(1, state.volume * (volume.music ?? 1));

// deixa o som deste computador igual ao estado da sala
async function apply() {
  if (!state) return;
  const track = current(), changed = track?.id !== loaded?.id;
  if (changed) {
    loaded = track ?? null;
    audio.pause();
    yt?.stopVideo();
    if (track?.kind === 'audio') audio.src = track.url;
  }
  $('yt').hidden = track?.kind !== 'yt';
  radioLight(!!track && state.playing);
  if (!track) return;
  if (track.kind === 'audio') {
    audio.volume = loudness();
    if (Number.isFinite(audio.duration) && Math.abs(audio.currentTime - expected()) > 3) audio.currentTime = expected();
    else if (changed && state.pos) audio.currentTime = expected();
    if (!state.playing) audio.pause();
    else if (audio.paused) audio.play().catch(() => {});
  } else {
    const player = await youtube().catch(() => null);
    if (!player || current()?.id !== track.id) return;
    player.setVolume(loudness() * 100);
    if (player.getVideoData()?.video_id !== track.vid || player.getPlayerState() === -1) {
      player[state.playing ? 'loadVideoById' : 'cueVideoById']({ videoId: track.vid, startSeconds: expected() });
    } else {
      if (Math.abs(player.getCurrentTime() - expected()) > 3) player.seekTo(expected(), true);
      if (!state.playing) player.pauseVideo(); else if (player.getPlayerState() !== 1) player.playVideo();
    }
  }
}

function draw() {
  list.replaceChildren(...state.queue.map((track, i) => {
    const li = document.createElement('li'), name = document.createElement('span');
    li.className = track.id === state.current ? 'now' : '';
    name.textContent = track.title; name.title = track.url;
    const button = (text, tip, msg, off) => Object.assign(document.createElement('button'), { textContent: text, title: tip, disabled: off, onclick: () => send(msg) });
    li.append(name, button('▶', 'Tocar agora', { op: 'play', id: track.id }), button('▲', 'Subir', { op: 'move', id: track.id, dir: -1 }, i === 0),
      button('▼', 'Descer', { op: 'move', id: track.id, dir: 1 }, i === state.queue.length - 1), button('✕', 'Tirar da fila', { op: 'remove', id: track.id }));
    return li;
  }));
  $('playpause').textContent = state.playing ? '⏸' : '▶';
  if (document.activeElement !== $('radiovol')) $('radiovol').value = state.volume;
}

events.addEventListener('radio', e => { state = JSON.parse(e.data); receivedAt = Date.now(); draw(); apply(); });
setInterval(apply, 4000); // corrige atrasos e aplica o volume dos ajustes
addEventListener('pointerdown', () => state?.playing && apply()); // navegador só libera som depois de um clique
