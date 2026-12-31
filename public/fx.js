// Efeitos de realismo, cada um com liga/desliga em Configurações > Gráficos.
// Aqui ficam os de material e cena; oclusão, desfoque e cor são feitos no passe final (effects.js).
import * as THREE from 'three';
import { renderer, scene, camera, lamp, ballMeshes, cueStick } from './scene.js';
import { graphics, weakGpu } from './graphics.js';
import { skinSSS } from './skin.js';

export const FX = [
  ['normal', 'Mapa de normais (ruído procedural)'], ['rough', 'Mapa de rugosidade'], ['ao', 'Oclusão ambiental'], ['shell', 'Pelos do feltro (shell)'],
  ['hdri', 'Reflexos do ambiente (HDRI do bar)'], ['soft', 'Sombras suaves'], ['mirror', 'Reflexo no piso'], ['sss', 'Luz por dentro da pele'],
  ['dust', 'Partículas de pó'], ['volume', 'Luz volumétrica'], ['motion', 'Desfoque de movimento'], ['grade', 'Correção de cor'],
];
const heavy = ['ao', 'shell', 'mirror', 'motion'];
export const fx = Object.fromEntries(FX.map(([k]) => [k, graphics.fx?.[k] ?? !(weakGpu && heavy.includes(k))]));
export function setFx(key, on) { fx[key] = on; graphics.fx = { ...graphics.fx, [key]: on }; localStorage.graphics = JSON.stringify(graphics); dirty = true; }
let dirty = true;
const FLOOR = -0.8;

// ---------- ruído procedural ----------
function noise(size, cells, octaves = 4) {
  const out = new Float32Array(size * size);
  for (let o = 0, n = cells, amp = 0.5; o < octaves; o++, n *= 2, amp /= 2) {
    const grid = Float32Array.from({ length: n * n }, Math.random);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const gx = x / size * n, gy = y / size * n, x0 = gx | 0, y0 = gy | 0, u = gx - x0, v = gy - y0, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
      const at = (i, j) => grid[(j % n) * n + (i % n)];
      out[y * size + x] += amp * ((at(x0, y0) * (1 - su) + at(x0 + 1, y0) * su) * (1 - sv) + (at(x0, y0 + 1) * (1 - su) + at(x0 + 1, y0 + 1) * su) * sv);
    }
  }
  return out;
}
function dataTexture(size, pixel, like) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) data.set(pixel(x, y), (y * size + x) * 4);
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  if (like) { t.repeat.copy(like.repeat); t.flipY = false; }
  t.needsUpdate = true;
  return t;
}
function normalFrom(height, size, strength, like) {
  const h = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  return dataTexture(size, (x, y) => {
    const n = new THREE.Vector3((h(x - 1, y) - h(x + 1, y)) * strength, (h(x, y - 1) - h(x, y + 1)) * strength, 1).normalize();
    return [n.x * 127 + 128, n.y * 127 + 128, n.z * 127 + 128, 255];
  }, like);
}
// altura tirada do próprio desenho (rejunte, veios) somada ao ruído
function heightOf(map, size, grain) {
  const out = noise(size, 8), image = map?.image;
  for (let i = 0; i < out.length; i++) out[i] *= grain;
  if (image?.getContext || image instanceof HTMLImageElement) {
    const c = Object.assign(document.createElement('canvas'), { width: size, height: size }), g = c.getContext('2d');
    g.translate(0, size); g.scale(1, -1); g.drawImage(image, 0, 0, size, size);
    const d = g.getImageData(0, 0, size, size).data;
    for (let i = 0; i < out.length; i++) out[i] += (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 765;
  }
  return out;
}

// ---------- materiais ----------
let surfaces = null;
function findSurfaces() {
  surfaces = [];
  const seen = new Set(), grainHeight = noise(256, 6), roughNoise = noise(256, 5);
  const rough = dataTexture(256, (x, y) => { const v = Math.min(255, Math.max(20, (roughNoise[y * 256 + x] - 0.5) * 520 + 130)); return [v, v, v, 255]; });
  const woodNormal = normalFrom(grainHeight.map((v, i) => v + 0.25 * Math.sin((i % 256) * 0.35 + v * 14)), 256, 2);
  scene.traverse(o => {
    const m = o.material;
    if (!o.isMesh || o.isSkinnedMesh || !m?.isMeshStandardMaterial || seen.has(m) || m.transparent || ballMeshes.includes(o)) return;
    seen.add(m);
    const big = o.geometry.type === 'PlaneGeometry' && o.geometry.parameters.width > 2;
    const wood = !m.map && m.color.r > m.color.g * 1.5 && m.color.g > m.color.b && m.color.r < 0.4;
    const table = m.map && o.position.y > -0.2 && o.position.y < 0.05;
    let normalMap = null;
    if (big && m.map) normalMap = normalFrom(heightOf(m.map, 256, 0.12), 256, 4, m.map);
    else if (table) normalMap = normalFrom(noise(256, 64, 2), 256, 2.5, m.map);
    else if (wood) normalMap = woodNormal;
    if (normalMap) surfaces.push({ m, normalMap, roughnessMap: big || wood ? rough : null, roughness: m.roughness, emissive: m.emissiveIntensity, shine: big ? 1 : 0.9 });
  });
}
function materials() {
  for (const s of surfaces) {
    s.m.normalMap = fx.normal ? s.normalMap : null;
    s.m.normalScale.set(1, 1);
    s.m.roughnessMap = fx.rough ? s.roughnessMap : null;
    s.m.roughness = fx.rough && s.roughnessMap ? s.shine : s.roughness;
    // o brilho próprio do cenário achata o relevo: com os mapas ligados ele diminui
    s.m.emissiveIntensity = fx.normal ? s.emissive * 0.55 : s.emissive;
    s.m.needsUpdate = true;
  }
}

// ---------- pelos do feltro: camadas finas, cada uma com menos fios que a de baixo ----------
const shell = new THREE.Group();
{
  const strands = noise(256, 128, 1);
  for (let i = 1; i <= 7; i++) {
    const map = dataTexture(256, (x, y) => { const on = strands[y * 256 + x] > 0.3 + i * 0.07 ? 255 : 0; return [on, on, on, on]; });
    map.repeat.set(8, 4);
    const layer = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.94).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(0x1d7a50).multiplyScalar(0.6 + i * 0.14), roughness: 1, alphaMap: map, alphaTest: 0.5 }));
    layer.position.y = i * 0.0011; layer.receiveShadow = true;
    shell.add(layer);
  }
}
scene.add(shell);

// ---------- ambiente HDR capturado do próprio bar ----------
const studio = scene.environment;
let captured = null;
function capture() {
  const hidden = [...ballMeshes, cueStick, lamp, shell, floorMirror, dust, cones].filter(o => o.visible);
  hidden.forEach(o => o.visible = false);
  scene.environment = studio;
  captured = new THREE.PMREMGenerator(renderer).fromScene(scene, 0, 0.05, 30, { position: new THREE.Vector3(0, 0.35, 0) }).texture;
  hidden.forEach(o => o.visible = true);
}

// ---------- reflexo no piso ----------
const mirrorTarget = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
const virtual = new THREE.PerspectiveCamera(), mirrorMatrix = new THREE.Matrix4();
const floorMirror = new THREE.Mesh(new THREE.PlaneGeometry(9.2, 8).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
  uniforms: { map: { value: mirrorTarget.texture }, matrix: { value: mirrorMatrix } }, transparent: true, depthWrite: false,
  vertexShader: 'uniform mat4 matrix; varying vec4 vUv; varying vec3 vWorld; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; vUv = matrix * w; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: `uniform sampler2D map; varying vec4 vUv; varying vec3 vWorld;
    void main() {
      vec2 uv = vUv.xy / vUv.w; vec3 c = vec3(0.0);
      for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) c += texture2D(map, uv + vec2(x, y) * 0.004).rgb;
      float graze = 1.0 - abs(normalize(cameraPosition - vWorld).y);
      gl_FragColor = vec4(c / 9.0, 0.12 + 0.4 * graze * graze);
    }`,
}));
floorMirror.position.y = FLOOR + 0.002;
scene.add(floorMirror);
const size = new THREE.Vector2(), dir = new THREE.Vector3();
function reflect() {
  renderer.getDrawingBufferSize(size).multiplyScalar(0.5).round();
  if (mirrorTarget.width !== size.x || mirrorTarget.height !== size.y) mirrorTarget.setSize(size.x, size.y);
  camera.updateMatrixWorld();
  camera.getWorldDirection(dir);
  virtual.position.copy(camera.position); virtual.position.y = 2 * FLOOR - camera.position.y;
  virtual.up.set(0, 1, 0).applyQuaternion(camera.quaternion); virtual.up.y *= -1;
  dir.y *= -1;
  virtual.lookAt(dir.add(virtual.position));
  virtual.projectionMatrix.copy(camera.projectionMatrix); virtual.updateMatrixWorld();
  mirrorMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(virtual.projectionMatrix).multiply(virtual.matrixWorldInverse);
  // corta tudo que está no nível do piso ou abaixo: senão ele taparia a câmera espelhada
  floorMirror.visible = false;
  renderer.clippingPlanes = cut;
  renderer.setRenderTarget(mirrorTarget); renderer.render(scene, virtual);
  renderer.clippingPlanes = none;
  floorMirror.visible = true;
}
const cut = [new THREE.Plane(new THREE.Vector3(0, 1, 0), -(FLOOR + 0.01))], none = [];

// ---------- pó no ar e luz volumétrica sob a luminária ----------
const COUNT = 1100, spots = Float32Array.from({ length: COUNT * 3 });
for (let i = 0; i < COUNT; i++) {
  const h = Math.random(), spread = 0.15 + h * 0.75, a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * spread;
  spots.set([(Math.random() < 0.5 ? -0.5 : 0.5) + Math.cos(a) * r, 1.55 - h * 1.5, Math.sin(a) * r], i * 3);
}
const dustGeometry = new THREE.BufferGeometry();
dustGeometry.setAttribute('position', new THREE.BufferAttribute(spots.slice(), 3));
const dot = dataTexture(32, (x, y) => { const v = Math.max(0, 1 - Math.hypot(x - 15.5, y - 15.5) / 15.5) * 255; return [255, 240, 205, v]; });
const dust = new THREE.Points(dustGeometry, new THREE.PointsMaterial({ map: dot, size: 0.008, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
scene.add(dust);
const cones = new THREE.Group();
for (const x of [-0.5, 0.5]) {
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.95, 1.6, 40, 1, true), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec3 vN, vView; varying float vH; void main() { vec4 v = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vView = -v.xyz; vH = position.y / 1.6 + 0.5; gl_Position = projectionMatrix * v; }',
    fragmentShader: 'varying vec3 vN, vView; varying float vH; void main() { float edge = pow(abs(dot(normalize(vN), normalize(vView))), 2.5); gl_FragColor = vec4(vec3(1.0, 0.86, 0.6), edge * smoothstep(0.0, 0.45, vH) * 0.11); }',
  }));
  cone.position.set(x, 0.8, 0);
  cones.add(cone);
}
scene.add(cones);

const PCF = renderer.shadowMap.type;
function apply() {
  if (!surfaces) findSurfaces();
  materials();
  shell.visible = fx.shell;
  floorMirror.visible = fx.mirror;
  dust.visible = fx.dust;
  if (fx.hdri && !captured) capture();
  scene.environment = fx.hdri ? captured : studio;
  scene.environmentIntensity = fx.hdri ? 0.8 : 0.7;
  renderer.shadowMap.type = fx.soft ? PCF : THREE.BasicShadowMap;
  scene.traverse(o => {
    if (o.isLight && o.shadow) { o.shadow.radius = fx.soft ? 7 : 1; o.shadow.map?.dispose(); o.shadow.map = null; }
    if (o.material) for (const m of [o.material].flat()) m.needsUpdate = true;
  });
  renderer.shadowMap.needsUpdate = true;
  skinSSS.value = fx.sss ? 1 : 0;
}

let frames = 0;
export function updateFx(now) {
  if (dirty && ++frames > 90) { apply(); dirty = false; } // espera as texturas e os modelos carregarem
  cones.visible = fx.volume && lamp.visible;
  if (dust.visible) {
    const t = now / 1000, p = dustGeometry.attributes.position;
    for (let i = 0; i < COUNT; i++) p.setXYZ(i, spots[i * 3] + Math.sin(t * 0.2 + i) * 0.05, spots[i * 3 + 1] + Math.sin(t * 0.31 + i * 1.7) * 0.04, spots[i * 3 + 2] + Math.cos(t * 0.17 + i * 2.3) * 0.05);
    p.needsUpdate = true;
  }
  if (fx.mirror && surfaces) reflect();
}
