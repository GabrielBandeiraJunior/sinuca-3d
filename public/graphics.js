// Opções de gráficos, guardadas no navegador
import * as THREE from 'three';
import { renderer, scene, ballMeshes, cueStick, headLine } from './scene.js';

// vídeo integrado ou fraco começa numa configuração mais leve (o visual é o mesmo)
export const weakGpu = /intel(?!.*\barc\b)|swiftshader|software|basic render|radeon\(tm\) graphics|vega [368]\b/i.test(gpuName());
const saved = JSON.parse(localStorage.graphics || '{}');
// níveis prontos. "No talo" é o visual completo; "Leve" roda em vídeo integrado antigo (i5 de 3ª geração)
export const LEVELS = {
  talo: { scale: 1.5, shadows: 2048, effects: 1, antialias: 1, lights: 1, simple: 0, fps: 0, fx: 'tudo' },
  medio: { scale: 1, shadows: 1024, effects: 1, antialias: 1, lights: 1, simple: 0, fps: 0, fx: 'sem os pesados' },
  leve: { scale: 0.75, shadows: 0, effects: 0, antialias: 0, lights: 0, simple: 1, fps: 60, fx: 'nada' },
  // para PC sem aceleração gráfica (o processador desenha tudo): sem cálculo de luz no cenário, imagem reduzida e só redesenha quando algo muda
  minimo: { scale: 0.4, shadows: 0, effects: 0, antialias: 0, lights: 0, simple: 2, fps: 30, fx: 'nada' },
};
const software = /swiftshader|software|basic render/i.test(gpuName());
const oldGpu = /intel(?!.*\b(arc|iris|uhd)\b).*\bhd graphics|swiftshader|software|basic render/i.test(gpuName());
export const graphics = { scale: weakGpu ? 1 : 1.5, shadows: weakGpu ? 1024 : 2048, fps: 0, antialias: 1, effects: 1, auto: 1, lights: 1, simple: 0, power: 'high-performance', quality: 'auto', ...saved };
// primeira vez num vídeo antigo: já começa no nível leve
if (oldGpu && !saved.quality) Object.assign(graphics, pick('leve'), { level: 'leve' });
// aceleração gráfica é escolha à parte, ligada por padrão em qualquer qualidade. Desligada, vale o modo 'minimo'
graphics.accel ??= 1;
const autoLevel = () => software ? 'minimo' : oldGpu ? 'leve' : weakGpu ? 'medio' : 'talo';
// 'Mínima' já foi uma qualidade: quem ficou nela, e tem a aceleração ligada, volta ao automático
if (graphics.accel && !software && (graphics.quality === 'minimo' || graphics.level === 'minimo')) Object.assign(graphics, pick(autoLevel()), { level: autoLevel(), quality: 'auto' });
if (software && graphics.quality === 'minimo') graphics.quality = 'auto';
// navegador sem aceleração (o processador desenha tudo): no automático, usa o modo leve para dar para jogar
if (software && graphics.quality === 'auto') Object.assign(graphics, pick('minimo'), { level: 'minimo' });
graphics.level ??= weakGpu ? 'medio' : 'talo';
// resolução é escolha à parte: os níveis de qualidade não mexem nela. Um número é fixo (1 = a da tela; acima disso,
// desenha maior e reduz, o que alisa tudo); 'auto' segue o nível e encolhe se o PC não der conta
graphics.res ??= weakGpu || oldGpu || software ? 'auto' : 1;
export const pixelRatio = () => graphics.res === 'auto' ? Math.min(graphics.scale, Math.max(1, devicePixelRatio)) : devicePixelRatio * graphics.res;
function pick(level) {
  const { fx, ...values } = LEVELS[level];
  const on = key => fx === 'tudo' || (fx === 'sem os pesados' && !['ao', 'shell', 'mirror', 'motion'].includes(key));
  return { ...values, fx: Object.fromEntries(['normal', 'rough', 'ao', 'shell', 'hdri', 'soft', 'mirror', 'sss', 'volume', 'motion', 'grade'].map(k => [k, on(k)])) };
}
// aplica um nível na hora (suavizar bordas só muda de todo ao recarregar)
export async function setLevel(level) {
  const { fx, ...values } = pick(level);
  Object.assign(graphics, values, { level });
  const { setFx } = await import('./fx.js');
  for (const [key, on] of Object.entries(fx)) setFx(key, on);
  store(); applyGraphics();
}
const store = () => { localStorage.graphics = JSON.stringify(graphics); };

// desligar guarda os ajustes em uso; ligar devolve exatamente os mesmos
const KEPT = ['level', 'scale', 'shadows', 'effects', 'antialias', 'lights', 'simple', 'fps', 'res'];
async function setAccel(on) {
  const { fx, setFx } = await import('./fx.js');
  let next;
  if (on) next = graphics.kept ?? { ...pick(autoLevel()), level: autoLevel() };
  else {
    graphics.kept = { ...Object.fromEntries(KEPT.map(key => [key, graphics[key]])), fx: { ...fx } };
    next = { ...pick('minimo'), level: 'minimo', res: 'auto' };
  }
  const { fx: effects, ...values } = next;
  Object.assign(graphics, values, { accel: +on });
  if (on) delete graphics.kept;
  for (const [key, value] of Object.entries(effects)) setFx(key, value);
  store(); applyGraphics();
}

// materiais simples no nível leve: o cálculo de luz por pixel fica bem mais barato. Bolas e personagens ficam como são.
// No mínimo, o cenário não calcula luz nenhuma; só bolas, taco e personagens mantêm um sombreado simples
const plainer = [null, new Map(), new Map()];
function materials() {
  for (const mesh of ballMeshes) mesh.userData.fine = true;
  cueStick.traverse(o => { o.userData.fine = true; });
  scene.traverse(o => {
    if (!o.isMesh || o.userData.asis || !(o.userData.full || o.material).isMeshStandardMaterial) return;
    const source = o.userData.full || o.material, fine = o.isSkinnedMesh || o.userData.fine;
    const level = graphics.simple === 2 ? 2 : graphics.simple && !fine ? 1 : 0;
    if (!level) { if (o.userData.full) { o.material = source; delete o.userData.full; } return; }
    const Type = level === 2 && !fine ? THREE.MeshBasicMaterial : THREE.MeshLambertMaterial, cache = plainer[level];
    if (!cache.has(source) || !(cache.get(source) instanceof Type)) {
      const n = new Type();
      n.color.copy(source.color);
      if (n.emissive) n.emissive.copy(source.emissive); else n.color.multiplyScalar(0.85);
      for (const key of ['map', 'transparent', 'opacity', 'side', 'visible', 'depthWrite', 'alphaTest', 'vertexColors']) n[key] = source[key];
      if (n.emissive) for (const key of ['emissiveMap', 'emissiveIntensity']) n[key] = source[key];
      cache.set(source, n);
    }
    o.userData.full = source; o.material = cache.get(source);
  });
}

// no mínimo, uma luz só (sem as luminárias) para dar volume às bolas e às pessoas
const sun = new THREE.DirectionalLight(0xfff1d6, 1.4);
sun.position.set(0.5, 2, 0.8); sun.visible = false; scene.add(sun);
let environment = null;
export const minimal = () => graphics.simple === 2;
// de vez em quando, no mínimo, alcança o que entrou depois na cena (gente que chegou na sala)
export const refreshMaterials = materials;

export function applyGraphics() {
  const low = minimal();
  for (const hook of scene.userData.onGraphics ?? []) hook(low);
  materials();
  environment ??= scene.environment;
  scene.environment = low ? null : environment;
  renderer.toneMapping = low ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  document.body.classList.toggle('minimal', low);
  renderer.setPixelRatio(pixelRatio());
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = graphics.shadows > 0;
  sun.visible = low;
  headLine.scale.x = low ? 2.5 : 1; headLine.position.y = low ? 0.002 : 0.0004; // com a imagem menor, a linha fina sumia
  scene.traverse(o => {
    if (o.isSpotLight) o.visible = !low;
    if (o.isHemisphereLight) o.intensity = low ? 2 : 0.5;
    if (o.isPointLight) o.visible = !!graphics.lights; // luzes extras (neon, TV): cada uma pesa em todos os pixels
    if (o.isLight && o.castShadow && graphics.shadows) { o.shadow.mapSize.set(graphics.shadows, graphics.shadows); o.shadow.map?.dispose(); o.shadow.map = null; }
    if (o.material) o.material.needsUpdate = true;
  });
}

// diz se o desenho está sendo feito pela placa de vídeo ou pelo processador
function gpuName() {
  const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

export function graphicsPanel(panel) {
  const title = text => panel.append(Object.assign(document.createElement('h4'), { textContent: text }));
  title('Gráficos');
  const choice = (label, key, options, reload) => {
    const row = document.createElement('label'), select = document.createElement('select');
    for (const [value, text] of options) select.append(new Option(text, value));
    select.value = graphics[key];
    select.onchange = () => {
      graphics[key] = select.value === 'auto' || key === 'power' ? select.value : +select.value;
      if (key !== 'power' && key !== 'res') graphics.quality = 'custom';
      store();
      if (!reload) applyGraphics();
      else if (confirm('Essa opção só vale depois de recarregar o jogo. A partida neste PC será perdida. Recarregar agora?')) location.reload();
    };
    row.append(label, select); panel.append(row);
  };
  const accel = document.createElement('select'), accelRow = document.createElement('label');
  accel.append(new Option('Ligada', 1), new Option('Desligada (PC sem placa de vídeo)', 0));
  accel.value = graphics.accel;
  accel.onchange = async () => { await setAccel(accel.value === '1'); panel.replaceChildren(); graphicsPanel(panel); };
  accelRow.append('Aceleração gráfica', accel); panel.append(accelRow);
  const quality = document.createElement('select'), qualityRow = document.createElement('label');
  for (const [value, text] of [['auto', 'Automática'], ['talo', 'No talo'], ['medio', 'Média'], ['leve', 'Leve (PC fraco)'], ['custom', 'Personalizada']]) quality.append(new Option(text, value));
  quality.value = graphics.quality;
  quality.onchange = async () => {
    graphics.quality = quality.value;
    if (LEVELS[quality.value]) await setLevel(quality.value);
    else if (quality.value === 'auto') await setLevel(autoLevel());
    store();
    panel.replaceChildren(); graphicsPanel(panel); // mostra os valores que o nível escolheu
  };
  qualityRow.append('Qualidade', quality); panel.append(qualityRow);
  quality.disabled = !graphics.accel; // sem aceleração só existe um jeito de desenhar
  choice('Resolução', 'res', [['auto', 'Automática'], [0.5, 'Baixa (50%)'], [0.75, 'Média (75%)'], [1, 'Nativa (100%)'], [1.5, 'Alta (150%)'], [2, 'Máxima (200%)']]);
  choice('Sombras', 'shadows', [[0, 'Desligadas'], [512, 'Baixas'], [1024, 'Médias'], [2048, 'Altas']]);
  choice('Efeitos visuais', 'effects', [[1, 'Ligados'], [0, 'Desligados']]);
  choice('Limite de quadros', 'fps', [[30, '30 por segundo'], [60, '60 por segundo'], [0, 'Sem limite']]);
  choice('Suavizar bordas', 'antialias', [[1, 'Ligado'], [0, 'Desligado']], true);
  choice('Placa de vídeo', 'power', [['high-performance', 'Alto desempenho'], ['default', 'Automático'], ['low-power', 'Economia de energia']], true);
  // cada efeito de realismo liga e desliga na hora
  import('./fx.js').then(({ FX, fx, setFx }) => {
    title('Realismo');
    for (const [key, label] of FX) {
      const row = document.createElement('label'), select = document.createElement('select');
      select.append(new Option('Ligado', 1), new Option('Desligado', 0));
      select.value = fx[key] ? 1 : 0;
      select.onchange = () => { graphics.quality = 'custom'; setFx(key, select.value === '1'); };
      row.append(label, select); panel.append(row);
    }
  });
  const name = gpuName();
  panel.append(Object.assign(document.createElement('small'), {
    textContent: software ? 'O NAVEGADOR está com a aceleração gráfica desligada, e o jogo não consegue ligar por ele: ative nas configurações do navegador (Sistema).' : `Aceleração gráfica ativa: ${name.replace(/^ANGLE \((.*)\)$/, '$1').split(',').slice(0, 2).join(',')}`,
  }));
}
