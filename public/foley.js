// Sons das pessoas (passos, bebida, cigarro): gravações em sounds/people; sem elas, sons gerados na hora
import { camera } from './scene.js';
import { volume, audio } from './sound.js';

let ctx = null, noise = null;
function ready() {
  if (!ctx) {
    if (!audio().ctx) return false; // o som liga no primeiro clique
    ctx = audio().ctx;
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    noise.getChannelData(0).forEach((_, i, d) => { d[i] = Math.random() * 2 - 1; });
    addEventListener('keydown', () => ctx.resume());
    addEventListener('pointerdown', () => ctx.resume());
    load();
  }
  return ctx.state === 'running';
}

// um toque de ruído ou de tom, com ataque e queda
function burst(out, { at = 0, length = 0.1, level = 1, type = 'lowpass', from = 1000, to = from, q = 0.7, attack = 0.005, tone }) {
  const t = ctx.currentTime + at, gain = ctx.createGain();
  let source;
  if (tone) {
    source = ctx.createOscillator(); source.type = tone;
    source.frequency.setValueAtTime(from, t); source.frequency.exponentialRampToValueAtTime(to, t + length);
    source.connect(gain);
  } else {
    source = ctx.createBufferSource(); source.buffer = noise;
    const filter = ctx.createBiquadFilter(); filter.type = type; filter.Q.value = q;
    filter.frequency.setValueAtTime(from, t); filter.frequency.exponentialRampToValueAtTime(to, t + length);
    source.connect(filter).connect(gain);
  }
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(level, t + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  gain.connect(out);
  source.start(t, tone ? 0 : Math.random() * 0.5); source.stop(t + length + 0.05);
}
const vary = v => v * (0.85 + Math.random() * 0.3);

const sounds = {
  step(out) {
    burst(out, { length: vary(0.09), level: 0.5, from: vary(900), to: 250 });
    burst(out, { length: 0.07, level: 0.35, tone: 'sine', from: vary(110), to: 55 });
    burst(out, { at: 0.035, length: 0.05, level: 0.12, type: 'bandpass', from: vary(2600), q: 1.5 }); // sola raspando
  },
  gulp(out) {
    burst(out, { length: 0.11, level: 0.5, tone: 'sine', from: vary(190), to: vary(420), attack: 0.02 });
    burst(out, { at: 0.02, length: 0.09, level: 0.25, type: 'bandpass', from: vary(700), to: 350, q: 4 });
  },
  clink(out) { // copo ou garrafa
    for (const f of [2300, 3550, 5100]) burst(out, { length: 0.22, level: 0.07, tone: 'sine', from: vary(f), attack: 0.002 });
  },
  ahh(out) { burst(out, { length: 0.55, level: 0.2, type: 'bandpass', from: 900, to: 600, q: 1.2, attack: 0.08 }); },
  lighter(out) {
    for (const at of [0, 0.07]) burst(out, { at, length: 0.025, level: 0.5, type: 'highpass', from: 3500, attack: 0.001 });
    burst(out, { at: 0.1, length: 0.5, level: 0.14, type: 'bandpass', from: 1600, q: 0.8, attack: 0.05 });
  },
  inhale(out) {
    burst(out, { length: 1.1, level: 0.16, type: 'bandpass', from: 1400, to: 2600, q: 1.1, attack: 0.4 });
    for (let i = 0; i < 14; i++) burst(out, { at: 0.15 + Math.random() * 0.9, length: 0.012, level: vary(0.12), type: 'highpass', from: 5000, attack: 0.001 }); // brasa estalando
  },
  exhale(out) { burst(out, { length: 1.2, level: 0.2, from: 1300, to: 400, attack: 0.15 }); },
};

// ---------- gravações ----------
const takes = {};
// separa os trechos com som (cada passo, cada gole) de uma gravação comprida
function slices(buffer, gap, longest) {
  const data = buffer.getChannelData(0), win = Math.round(buffer.sampleRate * 0.01), level = [];
  for (let i = 0; i + win <= data.length; i += win) {
    let peak = 0;
    for (let k = i; k < i + win; k++) peak = Math.max(peak, Math.abs(data[k]));
    level.push(peak);
  }
  const loud = Math.max(...level), found = [];
  for (let i = 0; i < level.length; i++) {
    if (level[i] < loud * 0.18) continue;
    let end = i, quiet = 0;
    while (end < level.length && quiet < gap * 100 && end - i < longest * 100) quiet = level[end++] < loud * 0.08 ? quiet + 1 : 0;
    found.push({ buffer, at: Math.max(0, i - 1) / 100, length: (end - i + 1) / 100, gain: 0.8 / loud });
    i = end;
  }
  return found;
}
function load() {
  const get = (file, name, gap, longest) => fetch(`sounds/people/${file}.mp3`).then(r => r.arrayBuffer())
    .then(data => ctx.decodeAudioData(data)).then(buffer => { takes[name] = slices(buffer, gap, longest); }).catch(() => {});
  get('steps', 'step', 0.08, 0.4);
  get('drink', 'gulp', 0.1, 0.7);
  get('clink', 'clink', 0.4, 1.2);
  get('lighter', 'lighter', 1, 2);
  get('smoke', 'exhale', 1, 2.5);
}
function playTake(out, name, level) {
  const list = takes[name];
  if (!list?.length) return false;
  const take = list[Math.floor(Math.random() * list.length)], source = ctx.createBufferSource(), gain = ctx.createGain();
  source.buffer = take.buffer; source.playbackRate.value = vary(1) * 0.3 + 0.7; // nunca soa exatamente igual
  const end = ctx.currentTime + take.length / source.playbackRate.value;
  gain.gain.setValueAtTime(take.gain * level, ctx.currentTime);
  gain.gain.setValueAtTime(take.gain * level, Math.max(ctx.currentTime, end - 0.05));
  gain.gain.linearRampToValueAtTime(0, end);
  source.connect(gain).connect(out);
  source.start(0, take.at, take.length);
  return true;
}
const LEVEL = { step: 0.45, gulp: 0.9, clink: 0.5, lighter: 0.6, exhale: 0.7 };

// toca no lugar da pessoa: mais longe, mais baixo
export function foley(name, x, y, z) {
  if (!ready()) return;
  const distance = Math.hypot(camera.position.x - x, camera.position.y - y, camera.position.z - z);
  const out = ctx.createGain();
  out.gain.value = volume.master * (volume.people ?? 1) * Math.min(1, 1.6 / (0.6 + distance));
  out.connect(audio().bus); // mesmo eco do salão que as bolas
  if (!(name in LEVEL && playTake(out, name, LEVEL[name]))) sounds[name](out);
}
