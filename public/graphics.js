// Opções de gráficos, guardadas no navegador
import * as THREE from 'three';
import { renderer, scene, ballMeshes, cueStick } from './scene.js';

// vídeo integrado ou fraco começa numa configuração mais leve (o visual é o mesmo)
export const weakGpu = /intel(?!.*\barc\b)|swiftshader|software|basic render|radeon\(tm\) graphics|vega [368]\b/i.test(gpuName());
const saved = JSON.parse(localStorage.graphics || '{}');
// níveis prontos. "No talo" é o visual completo; "Leve" roda em vídeo integrado antigo (i5 de 3ª geração)
export const LEVELS = {
  talo: { scale: 1.5, shadows: 2048, effects: 1, antialias: 1, lights: 1, simple: 0, fps: 0, fx: 'tudo' },
  medio: { scale: 1, shadows: 1024, effects: 1, antialias: 1, lights: 1, simple: 0, fps: 0, fx: 'sem os pesados' },
  leve: { scale: 0.75, shadows: 0, effects: 0, antialias: 0, lights: 0, simple: 1, fps: 60, fx: 'nada' },
};
const oldGpu = /intel(?!.*\b(arc|iris|uhd)\b).*\bhd graphics|swiftshader|software|basic render/i.test(gpuName());
export const graphics = { scale: weakGpu ? 1 : 1.5, shadows: weakGpu ? 1024 : 2048, fps: 0, antialias: 1, effects: 1, auto: 1, lights: 1, simple: 0, power: 'high-performance', quality: 'auto', ...saved };
// primeira vez num vídeo antigo: já começa no nível leve
if (oldGpu && !saved.quality) Object.assign(graphics, pick('leve'), { level: 'leve' });
graphics.level ??= weakGpu ? 'medio' : 'talo';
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

// materiais simples no nível leve: o cálculo de luz por pixel fica bem mais barato. Bolas e personagens ficam como são
const plainer = new Map();
function materials() {
  for (const mesh of ballMeshes) mesh.userData.fine = true;
  cueStick.traverse(o => { o.userData.fine = true; });
  scene.traverse(o => {
    if (!o.isMesh || o.isSkinnedMesh || o.userData.fine) return;
    const full = o.userData.full;
    if (graphics.simple && !full && o.material.isMeshStandardMaterial) {
      if (!plainer.has(o.material)) {
        const m = o.material, n = new THREE.MeshLambertMaterial();
        for (const key of ['color', 'emissive']) n[key].copy(m[key]);
        for (const key of ['map', 'emissiveMap', 'emissiveIntensity', 'transparent', 'opacity', 'side', 'visible', 'depthWrite', 'alphaTest', 'vertexColors']) n[key] = m[key];
        plainer.set(m, n);
      }
      o.userData.full = o.material; o.material = plainer.get(o.material);
    } else if (!graphics.simple && full) { o.material = full; delete o.userData.full; }
  });
}

export function applyGraphics() {
  materials();
  renderer.setPixelRatio(Math.min(graphics.scale, Math.max(1, devicePixelRatio)));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = graphics.shadows > 0;
  scene.traverse(o => {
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
      graphics[key] = typeof graphics[key] === 'number' ? +select.value : select.value;
      if (key !== 'power' && key !== 'auto') graphics.quality = 'custom';
      store();
      if (!reload) applyGraphics();
      else if (confirm('Essa opção só vale depois de recarregar o jogo. A partida neste PC será perdida. Recarregar agora?')) location.reload();
    };
    row.append(label, select); panel.append(row);
  };
  const quality = document.createElement('select'), qualityRow = document.createElement('label');
  for (const [value, text] of [['auto', 'Automática'], ['talo', 'No talo'], ['medio', 'Média'], ['leve', 'Leve (PC fraco)'], ['custom', 'Personalizada']]) quality.append(new Option(text, value));
  quality.value = graphics.quality;
  quality.onchange = async () => {
    graphics.quality = quality.value;
    if (LEVELS[quality.value]) await setLevel(quality.value);
    else if (quality.value === 'auto') await setLevel(oldGpu ? 'leve' : weakGpu ? 'medio' : 'talo');
    store();
    panel.replaceChildren(); graphicsPanel(panel); // mostra os valores que o nível escolheu
  };
  qualityRow.append('Qualidade', quality); panel.append(qualityRow);
  choice('Resolução', 'scale', [[0.75, 'Baixa'], [1, 'Média'], [1.5, 'Alta'], [2, 'Máxima']]);
  choice('Resolução automática', 'auto', [[1, 'Ligada'], [0, 'Desligada']]);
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
  const name = gpuName(), software = /swiftshader|software|basic render/i.test(name);
  panel.append(Object.assign(document.createElement('small'), {
    textContent: software ? 'Aceleração gráfica DESLIGADA: ligue nas configurações do Edge, em Sistema e desempenho.' : `Aceleração gráfica ativa: ${name.replace(/^ANGLE \((.*)\)$/, '$1').split(',').slice(0, 2).join(',')}`,
  }));
}
