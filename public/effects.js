// Acabamento visual: brilho, cor, sombras de contato, relevo, luzes do bar, chuva, poeira e tremor
import * as THREE from 'three';
import { renderer, scene, camera, lamp, ballMeshes } from './scene.js';
import { obstacles, chairs } from './bar.js';
import { graphics } from './graphics.js';
import { R } from './shared/physics.js';

const FLOOR = -0.8;
function canvasTexture(w, h, draw) {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- sombras de contato (oclusão onde as coisas encostam) ----------
const soft = canvasTexture(128, 128, g => {
  const fade = g.createRadialGradient(64, 64, 8, 64, 64, 64);
  fade.addColorStop(0, '#000f'); fade.addColorStop(0.55, '#0009'); fade.addColorStop(1, '#0000');
  g.fillStyle = fade; g.fillRect(0, 0, 128, 128);
});
const flatPlane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
function blob(w, d, x, y, z, opacity) {
  const m = new THREE.Mesh(flatPlane, new THREE.MeshBasicMaterial({ map: soft, transparent: true, opacity, depthWrite: false }));
  m.scale.set(w, 1, d); m.position.set(x, y, z); scene.add(m);
  return m;
}
for (const o of obstacles) {
  if (o.r) blob(o.r * 2.6, o.r * 2.6, o.x, FLOOR + 0.003, o.z, 0.55);
  else blob((o.x1 - o.x0) * 1.35, (o.z1 - o.z0) * 1.5, (o.x0 + o.x1) / 2, FLOOR + 0.002, (o.z0 + o.z1) / 2, 0.6);
}
for (const c of chairs) blob(0.7, 0.7, c.x, FLOOR + 0.004, c.z, 0.45);
const ballShadows = ballMeshes.map(() => blob(R * 3.4, R * 3.4, 0, 0.0008, 0, 0.55));

// ---------- relevo: a própria textura vira ranhura, rejunte e veio ----------
scene.traverse(o => {
  const m = o.material;
  if (m?.isMeshStandardMaterial && m.map && !m.bumpMap && o.geometry.type !== 'SphereGeometry') { m.bumpMap = m.map; m.bumpScale = 0.6; m.needsUpdate = true; }
});

// ---------- luzes do bar: luminária, neon, balcão e televisão ----------
const glow = (color, strength) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength) });
const tube = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.012, 0.24), glow(0xfff0cf, 3));
tube.position.y = -0.037; lamp.add(tube);

const neon = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.34), new THREE.MeshBasicMaterial({
  transparent: true, color: new THREE.Color(2.6, 2.6, 2.6),
  map: canvasTexture(512, 160, g => {
    g.font = 'italic bold 104px Georgia'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = '#ff2d55'; g.shadowBlur = 26; g.strokeStyle = '#ff5c7a'; g.lineWidth = 6;
    for (let i = 0; i < 3; i++) g.strokeText('CHOPP', 256, 84);
  }),
}));
neon.position.set(4.57, 1.55, -0.4); neon.rotation.y = -Math.PI / 2; scene.add(neon);
const light = (color, power, distance, x, y, z) => {
  const l = new THREE.PointLight(color, power, distance, 1.8); l.position.set(x, y, z); scene.add(l);
  return l;
};
const neonLight = light(0xff3a60, 2.2, 4, 4.2, 1.6, -0.4);
light(0xffb45e, 2.4, 4.5, 3.2, 1.5, -0.4); // lâmpada amarela do balcão
const tvLight = light(0x8fd0ff, 0.8, 3, -2.6, 1.4, 3.5);

// ---------- chuva na porta ----------
const drops = canvasTexture(128, 256, g => {
  g.strokeStyle = '#a9c4ff66';
  for (let i = 0; i < 90; i++) { const x = Math.random() * 128, y = Math.random() * 256; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 2, y + 10 + Math.random() * 14); g.stroke(); }
});
drops.wrapS = drops.wrapT = THREE.RepeatWrapping;
const far = drops.clone(); far.repeat.set(2, 2); // segunda camada, mais longe e mais lenta
for (const [map, z, opacity] of [[far, 3.946, 0.45], [drops, 3.943, 0.9]]) {
  const rain = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 2.14), new THREE.MeshBasicMaterial({ map, transparent: true, opacity, depthWrite: false }));
  rain.position.set(1.8, FLOOR + 1.08, z); rain.rotation.y = Math.PI; scene.add(rain);
}

// ---------- poeira de giz e de pano, onda do impacto e tremor ----------
const bursts = [];
let shake = 0;
function burst(x, y, z, color, count, speed, size) {
  const positions = new Float32Array(count * 3), velocity = [];
  for (let i = 0; i < count; i++) {
    positions.set([x, y, z], i * 3);
    const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.7);
    velocity.push([Math.cos(a) * v, Math.random() * speed * 0.8, Math.sin(a) * v]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const points = new THREE.Points(geometry, new THREE.PointsMaterial({ map: soft, color, size, transparent: true, depthWrite: false }));
  points.frustumCulled = false; scene.add(points);
  bursts.push({ points, velocity, age: 0, life: 0.55 });
}

// chamado a cada batida da física (tipo, velocidade, posição)
export function impact(type, speed, x, z) {
  if (!graphics.effects) return;
  if (type === 'cue') { burst(x, R, z, 0x4d9fe0, 14, 0.25, 0.018); shake = Math.max(shake, Math.min(1, (speed - 2.5) / 4)); }
  else if (type === 'ball' && speed > 1.2) { burst(x, R, z, 0xfff6dd, Math.min(16, 4 + speed * 3), 0.2, 0.012); shake = Math.max(shake, Math.min(0.7, (speed - 3) / 4)); }
  else if (type === 'cushion' && speed > 1) burst(x, R, z, 0x8fe0a8, 8, 0.18, 0.012);
  else if (type === 'pocket') burst(x, R * 0.6, z, 0xd9c4a0, 12, 0.15, 0.014);
}

// ---------- pós-processamento: brilho (bloom), cor e vinheta ----------
const screen = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), stage = new THREE.Scene();
stage.add(quad);
const target = (samples = 0) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples });
const full = target(4), a = target(), b = target();
const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const shader = (uniforms, fragmentShader, extra) => new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, depthTest: false, depthWrite: false, ...extra });
const bright = shader({ map: { value: null } }, `uniform sampler2D map; varying vec2 vUv;
  void main() { vec3 c = texture2D(map, vUv).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(1.0, 2.2, l), 1.0); }`);
const blur = shader({ map: { value: null }, step: { value: new THREE.Vector2() } }, `uniform sampler2D map; uniform vec2 step; varying vec2 vUv;
  void main() {
    vec3 c = texture2D(map, vUv).rgb * 0.227;
    for (int i = 1; i <= 4; i++) {
      float w = i == 1 ? 0.1945 : i == 2 ? 0.1216 : i == 3 ? 0.054 : 0.0162;
      c += (texture2D(map, vUv + step * float(i)).rgb + texture2D(map, vUv - step * float(i)).rgb) * w;
    }
    gl_FragColor = vec4(c, 1.0);
  }`);
const compose = shader({ map: { value: null }, bloom: { value: null } }, `uniform sampler2D map; uniform sampler2D bloom; varying vec2 vUv;
  void main() {
    gl_FragColor = vec4(texture2D(map, vUv).rgb + texture2D(bloom, vUv).rgb * 0.55, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    vec3 c = gl_FragColor.rgb;
    float grey = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(vec3(grey), c, 1.12);                       // cor um pouco mais viva
    c = (c - 0.5) * 1.05 + 0.5;                         // contraste
    c *= vec3(1.03, 1.0, 0.95);                         // tom quente de boteco
    c *= 1.0 - 0.32 * smoothstep(0.35, 0.85, distance(vUv, vec2(0.5))); // vinheta
    gl_FragColor.rgb = c;
  }`);
const size = new THREE.Vector2();
function pass(material, output) {
  quad.material = material;
  renderer.setRenderTarget(output); renderer.render(stage, screen);
}

export function render(dt, now) {
  ballMeshes.forEach((ball, i) => {
    const shadow = ballShadows[i], height = ball.position.y - R;
    shadow.visible = ball.visible && height > -0.005;
    shadow.position.x = ball.position.x; shadow.position.z = ball.position.z;
    shadow.material.opacity = 0.55 * Math.max(0, 1 - height * 8); // bola no ar: sombra some
  });
  drops.offset.y = (now * 0.0016) % 1; far.offset.y = (now * 0.0009) % 1;
  const flicker = Math.sin(now * 0.021) * Math.sin(now * 0.0017) > 0.93 ? 0.35 : 1; // o neon falha de vez em quando
  neon.material.color.setScalar(2.6 * flicker); neonLight.intensity = 2.2 * flicker;
  tvLight.intensity = 0.7 + 0.35 * Math.sin(now * 0.004) * Math.sin(now * 0.013);
  for (let i = bursts.length - 1; i >= 0; i--) {
    const p = bursts[i], position = p.points.geometry.attributes.position;
    p.age += dt;
    p.velocity.forEach((v, k) => { v[1] -= 1.4 * dt; position.setXYZ(k, position.getX(k) + v[0] * dt, Math.max(0.002, position.getY(k) + v[1] * dt), position.getZ(k) + v[2] * dt); });
    position.needsUpdate = true;
    p.points.material.opacity = 1 - p.age / p.life;
    if (p.age > p.life) { scene.remove(p.points); p.points.geometry.dispose(); p.points.material.dispose(); bursts.splice(i, 1); }
  }
  if (shake > 0.01) {
    camera.position.x += (Math.random() - 0.5) * 0.012 * shake; camera.position.y += (Math.random() - 0.5) * 0.012 * shake;
    shake *= Math.exp(-dt * 9);
  }

  if (!graphics.effects) { renderer.setRenderTarget(null); return renderer.render(scene, camera); }
  renderer.getDrawingBufferSize(size);
  if (full.width !== size.x || full.height !== size.y) {
    full.setSize(size.x, size.y); a.setSize(size.x >> 2, size.y >> 2); b.setSize(size.x >> 2, size.y >> 2);
  }
  renderer.setRenderTarget(full); renderer.render(scene, camera);
  bright.uniforms.map.value = full.texture; pass(bright, a);
  for (const spread of [1, 2]) {
    blur.uniforms.map.value = a.texture; blur.uniforms.step.value.set(spread / a.width, 0); pass(blur, b);
    blur.uniforms.map.value = b.texture; blur.uniforms.step.value.set(0, spread / a.height); pass(blur, a);
  }
  compose.uniforms.map.value = full.texture; compose.uniforms.bloom.value = a.texture; pass(compose, null);
}
