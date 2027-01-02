// Sons de sinuca: gravações em sounds/ (CC0, ver sounds/LICENSE.txt); o que o pacote não tem é sintetizado.
const range = (name, n) => Array.from({ length: n }, (_, i) => `${name}_${i + 1}`);
const SAMPLES = {
  ball: range('ball_collide_ball', 6), cushion: range('ball_collide_wall', 3), cue: range('ball_shoot', 4),
  pocket: ['ball_dropped_in_hole'], inside: ['ball_roll_in_hole'],
  botao: ['botao'], mensagem: ['mensagem'], falta: ['falta'],
};

// modos ressonantes [frequência, decaimento(s), volume] + estalo de ruído filtrado, somados a partir de t0
function hit(out, sr, t0, modes, noise, gain = 1) {
  const start = Math.floor(t0 * sr);
  for (const [f, tau, a] of modes) {
    const ph = Math.random() * 0.5;
    for (let i = start; i < out.length; i++) {
      const t = (i - start) / sr;
      if (t > tau * 7) break;
      out[i] += gain * a * Math.sin(2 * Math.PI * f * t + ph) * Math.exp(-t / tau) * Math.min(1, t * 8000);
    }
  }
  if (!noise) return;
  const [lo, hi, tau, a] = noise; // passa-faixa simples
  const k1 = 1 - Math.exp(-2 * Math.PI * hi / sr), k2 = 1 - Math.exp(-2 * Math.PI * lo / sr);
  let s1 = 0, s2 = 0;
  for (let i = start; i < out.length; i++) {
    const t = (i - start) / sr;
    if (t > tau * 7) break;
    s1 += k1 * (Math.random() * 2 - 1 - s1); s2 += k2 * (s1 - s2);
    out[i] += gain * a * (s1 - s2) * Math.exp(-t / tau);
  }
}

const RECIPES = {
  // resina contra resina: estalo agudo e curtíssimo
  ball: [0.09, (o, sr) => hit(o, sr, 0, [[2350, 0.006, 0.5], [3870, 0.004, 0.4], [5900, 0.0025, 0.25], [1180, 0.008, 0.15]], [1500, 9000, 0.0015, 1.2])],
  // ponteira de couro + madeira do taco
  cue: [0.16, (o, sr) => hit(o, sr, 0, [[620, 0.018, 0.4], [1450, 0.009, 0.3], [2600, 0.004, 0.2], [210, 0.035, 0.25]], [500, 3500, 0.006, 1])],
  miscue: [0.22, (o, sr) => hit(o, sr, 0, [[900, 0.008, 0.2]], [2500, 9000, 0.05, 1])],
  // borracha: baque abafado
  cushion: [0.22, (o, sr) => hit(o, sr, 0, [[105, 0.045, 0.6], [190, 0.025, 0.35], [420, 0.01, 0.15]], [80, 700, 0.012, 1.4])],
  // bico da caçapa, couro e a bola rolando até parar lá dentro
  pocket: [0.9, (o, sr) => {
    hit(o, sr, 0, [[160, 0.05, 0.5], [340, 0.02, 0.25]], [100, 1200, 0.025, 1.2]);
    hit(o, sr, 0.09, [[95, 0.07, 0.7]], [80, 600, 0.04, 1.5]);
    for (let i = 0, t = 0.2; i < 5; i++, t += 0.11 - i * 0.012) hit(o, sr, t, [[130, 0.03, 0.4], [2200, 0.004, 0.08]], [100, 900, 0.015, 1], 0.6 / (i + 1));
  }],
  // bola caindo na ardósia forrada
  slate: [0.15, (o, sr) => hit(o, sr, 0, [[240, 0.02, 0.5], [760, 0.008, 0.2]], [200, 1800, 0.008, 1])],
  // bola quicando no chão de madeira
  off: [1.1, (o, sr) => {
    for (let i = 0, t = 0; i < 6; i++, t += 0.3 * 0.68 ** i) hit(o, sr, t, [[180, 0.04, 0.6], [1300, 0.006, 0.2]], [150, 2500, 0.01, 1], 0.7 ** i);
  }],
};

export function synth(name, sr) {
  const [len, make] = RECIPES[name];
  const out = new Float32Array(Math.ceil(len * sr));
  make(out, sr);
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < out.length; i++) out[i] *= 0.9 / peak;
  return out;
}
export const SOUNDS = Object.keys(RECIPES);

const LOUD = { ball: 0.9, cue: 0.8, miscue: 0.6, cushion: 0.65, pocket: 0.9, slate: 0.5, off: 0.8 };
let ctx = null, bus = null, roll = null, rollTone = null, buffers = {}, samples = {};
const loading = {};
const lastPlay = {};
const GROUP = { miscue: 'cue', slate: 'other', off: 'other' };
export const volume = { master: 1, cue: 1, ball: 1, cushion: 1, pocket: 1, roll: 1, other: 1, people: 1 };
const gainOf = type => volume.master * volume[GROUP[type] || type];

// de onde se ouve: o jogo informa o lado e a distância (em relação à câmera) de cada ponto da mesa
let locate = null;
export const setListener = fn => { locate = fn; };
// contexto e entrada da mixagem, para os outros sons soarem no mesmo salão
export const audio = () => ({ ctx, bus });

// eco de um bar pequeno: primeiras reflexões nas paredes e uma cauda curta que vai perdendo agudos
function barImpulse() {
  const sr = ctx.sampleRate, b = ctx.createBuffer(2, Math.floor(sr * 0.7), sr);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = Math.floor(sr * 0.012), s = 0; i < d.length; i++) {
      const t = i / sr, k = 0.15 + 0.7 * Math.exp(-t / 0.12);
      s += k * (Math.random() * 2 - 1 - s);
      d[i] = s * Math.exp(-t / 0.09);
    }
    [7, 11, 17, 23, 31].forEach((ms, i) => { d[Math.floor(sr * (ms + c * 1.3) / 1000)] += (i % 2 ? -1 : 1) * 2.2 * 0.75 ** i; });
  }
  return b;
}

// carrega uma gravação, corta o silêncio do começo e iguala o volume
async function load(name) {
  const res = await fetch(`./sounds/${name}.wav`);
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  const a = await ctx.decodeAudioData(await res.arrayBuffer());
  const chans = Array.from({ length: a.numberOfChannels }, (_, c) => a.getChannelData(c));
  let peak = 0;
  for (const d of chans) for (const v of d) peak = Math.max(peak, Math.abs(v));
  let start = 0;
  while (start < a.length && chans.every(d => Math.abs(d[start]) < peak * 0.04)) start++;
  const out = ctx.createBuffer(chans.length, a.length - start, a.sampleRate);
  chans.forEach((d, c) => out.copyToChannel(d.subarray(start).map(v => v * 0.9 / peak), c));
  return out;
}

// chamar a partir de um clique (exigência do navegador)
export function initSound() {
  if (ctx) return ctx.resume();
  ctx = new AudioContext();
  // o compressor só age nos picos (estouro), para a diferença entre tacada fraca e forte continuar
  const limit = ctx.createDynamicsCompressor(), room = ctx.createConvolver(), wet = ctx.createGain(), master = ctx.createGain();
  Object.assign(limit.threshold, { value: -10 }); limit.knee.value = 8; limit.ratio.value = 5; limit.attack.value = 0.002; limit.release.value = 0.15;
  bus = ctx.createGain();
  room.buffer = barImpulse(); wet.gain.value = 0.2; master.gain.value = 1.3;
  bus.connect(limit); bus.connect(room).connect(wet).connect(limit);
  limit.connect(master).connect(ctx.destination);
  for (const n of SOUNDS) {
    const data = synth(n, ctx.sampleRate), b = ctx.createBuffer(1, data.length, ctx.sampleRate);
    b.copyToChannel(data, 0); buffers[n] = b;
  }
  for (const [type, names] of Object.entries(SAMPLES)) {
    loading[type] = Promise.all(names.map(load)).then(list => { samples[type] = list; }).catch(e => console.warn('som sintetizado:', type, e));
  }
  // rolamento no pano: ruído grave contínuo
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = noise.getChannelData(0);
  for (let i = 0, s = 0; i < d.length; i++) { s += 0.04 * (Math.random() * 2 - 1 - s); d[i] = s * 3; }
  const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
  src.buffer = noise; src.loop = true; filter.type = 'lowpass'; filter.frequency.value = 400; rollTone = filter;
  roll = ctx.createGain(); roll.gain.value = 0;
  src.connect(filter).connect(roll).connect(bus); src.start();
}

// speed em m/s; x, z = onde na mesa, para o lado e a distância do som
export function play(type, speed, x = 0, z = 0) {
  if (!ctx || !buffers[type]) return;
  const now = ctx.currentTime;
  if (now - (lastPlay[type] ?? -1) < 0.008) return;
  lastPlay[type] = now;
  const force = type === 'pocket' || type === 'off' ? 1 : Math.min(1, (speed / 4) ** 0.8);
  const at = locate?.(x, z) ?? { side: Math.max(-0.6, Math.min(0.6, x / 1.4)), near: 1 };
  // batida fraca soa mais abafada que a forte, não só mais baixa
  const bright = type === 'pocket' || type === 'off' ? 12000 : 1800 + 16000 * force ** 1.3;
  const list = samples[type];
  const buffer = list ? list[Math.random() * list.length | 0] : buffers[type];
  // nunca dois iguais
  emit(buffer, LOUD[type] * force * at.near * gainOf(type), at.side, 0.97 + Math.random() * 0.06, bright);
  if (type === 'pocket' && samples.inside) emit(samples.inside[0], 0.3 * at.near * gainOf(type), at.side, 1, 5000, 0.25, 1.8);
}

// toca um buffer; delay e dur em segundos (dur corta com esmaecimento)
function emit(buffer, volume, side, rate, bright, delay = 0, dur = 0) {
  const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = Math.min(bright, ctx.sampleRate / 2); tone.Q.value = 0.5;
  const src = ctx.createBufferSource(), gain = ctx.createGain(), pan = ctx.createStereoPanner(), t = ctx.currentTime + delay;
  src.buffer = buffer; src.playbackRate.value = rate; pan.pan.value = side;
  gain.gain.setValueAtTime(volume, t);
  if (dur) { gain.gain.setValueAtTime(volume, t + dur * 0.6); gain.gain.linearRampToValueAtTime(0, t + dur); }
  src.connect(tone).connect(gain).connect(pan).connect(bus); src.start(t);
  if (dur) src.stop(t + dur);
}

// sons da interface (botão, mensagem, falta); no primeiro clique espera a gravação carregar
const UI_LOUD = { botao: 0.45, mensagem: 0.6, falta: 0.7 };
export function ui(name) {
  loading[name]?.then(() => { if (samples[name]) emit(samples[name][0], UI_LOUD[name] * gainOf('other'), 0, 1, 20000); });
}
// todo botão faz o mesmo toque
globalThis.document?.addEventListener('click', e => {
  const b = e.target.closest?.('button, [role=button], input[type=button], input[type=submit], summary');
  if (b && !b.disabled) { initSound(); ui('botao'); }
}, true);

export function rolling(totalSpeed) {
  if (rollTone) rollTone.frequency.setTargetAtTime(Math.min(900, 220 + totalSpeed * 90), ctx.currentTime, 0.08); // mais rápida, mais chiada
  if (roll) roll.gain.setTargetAtTime(Math.min(0.14, totalSpeed * 0.022) * volume.master * volume.roll, ctx.currentTime, 0.05);
}
