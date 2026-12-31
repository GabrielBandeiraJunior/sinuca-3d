// Opções de gráficos, guardadas no navegador
import { renderer, scene } from './scene.js';

// vídeo integrado ou fraco começa numa configuração mais leve (o visual é o mesmo)
export const weakGpu = /intel(?!.*\barc\b)|swiftshader|software|basic render|radeon\(tm\) graphics|vega [368]\b/i.test(gpuName());
const saved = JSON.parse(localStorage.graphics || '{}');
export const graphics = { scale: weakGpu ? 1 : 1.5, shadows: weakGpu ? 1024 : 2048, fps: 0, antialias: 1, effects: 1, auto: 1, power: 'high-performance', ...saved };
const store = () => { localStorage.graphics = JSON.stringify(graphics); };

export function applyGraphics() {
  renderer.setPixelRatio(Math.min(graphics.scale, Math.max(1, devicePixelRatio)));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = graphics.shadows > 0;
  scene.traverse(o => {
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
      store();
      if (!reload) applyGraphics();
      else if (confirm('Essa opção só vale depois de recarregar o jogo. A partida neste PC será perdida. Recarregar agora?')) location.reload();
    };
    row.append(label, select); panel.append(row);
  };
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
      select.onchange = () => setFx(key, select.value === '1');
      row.append(label, select); panel.append(row);
    }
  });
  const name = gpuName(), software = /swiftshader|software|basic render/i.test(name);
  panel.append(Object.assign(document.createElement('small'), {
    textContent: software ? 'Aceleração gráfica DESLIGADA: ligue nas configurações do Edge, em Sistema e desempenho.' : `Aceleração gráfica ativa: ${name.replace(/^ANGLE \((.*)\)$/, '$1').split(',').slice(0, 2).join(',')}`,
  }));
}
