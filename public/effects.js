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
  count = Math.round(count); // quantidade quebrada estourava o vetor e parava o jogo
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
  else if (type === 'pocket') { burst(x, R * 0.6, z, 0xd9c4a0, 12, 0.15, 0.014); burst(x, R, z, 0xffd36b, 22, 0.55, 0.016); wave(x, z); }
}

// ---------- luz e ar do bar: facho da luminária, poeira, mariposas e ventilador ----------
const extras = new THREE.Group(); scene.add(extras);
const additive = (color, opacity, more) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, ...more });

const beamFade = canvasTexture(4, 128, g => {
  const fade = g.createLinearGradient(0, 0, 0, 128);
  fade.addColorStop(0, '#fff'); fade.addColorStop(1, '#000');
  g.fillStyle = fade; g.fillRect(0, 0, 4, 128);
});
const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1, 1.5, 4, 1, true).rotateY(Math.PI / 4), additive(0xffdfa0, 0.05, { map: beamFade, side: THREE.DoubleSide }));
beam.scale.set(1.35, 1, 0.55); beam.position.y = -0.8; lamp.add(beam); // presa à luminária: some junto com ela

const motes = new THREE.BufferGeometry();
const home = Array.from({ length: 160 }, () => [(Math.random() - 0.5) * 2.4, 0.15 + Math.random() * 1.35, (Math.random() - 0.5) * 1.4, Math.random() * 6.28]);
motes.setAttribute('position', new THREE.BufferAttribute(new Float32Array(home.length * 3), 3));
const dust = new THREE.Points(motes, new THREE.PointsMaterial({ map: soft, color: 0xffe9bd, size: 0.009, transparent: true, opacity: 0.5, depthWrite: false }));
dust.frustumCulled = false; extras.add(dust);

const moths = [0, 2.1, 4.2].map(phase => {
  const moth = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.016), new THREE.MeshBasicMaterial({ color: 0xd8c9a0, side: THREE.DoubleSide }));
  extras.add(moth);
  return { moth, phase };
});

const fan = new THREE.Group(); fan.position.set(2.9, 2.15, 2.3); scene.add(fan);
const wood = new THREE.MeshStandardMaterial({ color: 0x3b2716, roughness: 0.6 });
fan.add(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.1, 16), wood));
for (let i = 0; i < 4; i++) {
  const arm = new THREE.Group(), blade = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.012, 0.13), wood);
  blade.position.x = 0.36; blade.rotation.x = 0.18; arm.add(blade); arm.rotation.y = i * Math.PI / 2; fan.add(arm);
}

// ---------- bolas: rastro na tacada forte, anel e faíscas na caçapa ----------
const ghosts = Array.from({ length: 90 }, () => {
  const g = new THREE.Mesh(flatPlane, additive(0xffffff, 0, { map: soft }));
  g.visible = false; extras.add(g);
  return { mesh: g, age: 1 };
});
let nextGhost = 0;
const last = ballMeshes.map(ball => ball.position.clone());
const waves = [];
function wave(x, z) {
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 40).rotateX(-Math.PI / 2), additive(new THREE.Color(3, 2.2, 0.8), 1));
  ring.position.set(x, 0.004, z); extras.add(ring);
  waves.push({ ring, age: 0 });
}

// ---------- vitória: confete ----------
const confetti = [];
let celebrated = null;
function party() {
  const piece = new THREE.PlaneGeometry(0.022, 0.012);
  const colors = [0xffd23f, 0xee4266, 0x3bceac, 0x4d9fe0, 0xffffff].map(color => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
  for (let i = 0; i < 260; i++) {
    const m = new THREE.Mesh(piece, colors[i % colors.length]);
    m.position.set((Math.random() - 0.5) * 2.2, 1.1 + Math.random() * 0.9, (Math.random() - 0.5) * 1.4);
    scene.add(m);
    confetti.push({ m, spin: 3 + Math.random() * 8, sway: Math.random() * 6.28, fall: 0.25 + Math.random() * 0.3, age: 0 });
  }
}

function animateExtras(dt, now, winner) {
  const t = now / 1000;
  extras.visible = beam.visible = graphics.effects > 0;
  fan.rotation.y = t * 4.5;
  home.forEach(([x, y, z, p], i) => motes.attributes.position.setXYZ(i, x + Math.sin(t * 0.25 + p) * 0.08, y + Math.sin(t * 0.4 + p * 2) * 0.05, z + Math.cos(t * 0.2 + p) * 0.08));
  motes.attributes.position.needsUpdate = true;
  moths.forEach(({ moth, phase }) => {
    const a = t * 2.4 + phase;
    moth.position.set(Math.cos(a) * (0.5 + 0.3 * Math.sin(t + phase)), lamp.position.y - 0.12 + Math.sin(a * 2.7) * 0.05, Math.sin(a * 1.4) * 0.3);
    moth.rotation.set(Math.sin(t * 40 + phase) * 1.2, -a, 0); // bate as asas
    moth.visible = lamp.visible;
  });
  ballMeshes.forEach((ball, i) => {
    const moved = ball.position.distanceTo(last[i]);
    if (ball.visible && dt > 0 && moved / dt > 1.1 && moved < 0.4) {
      for (let k = 0; k < 3; k++) {
        const g = ghosts[nextGhost++ % ghosts.length];
        g.mesh.position.lerpVectors(last[i], ball.position, k / 3); g.mesh.position.y -= R * 0.5;
        g.age = 0; g.mesh.visible = true;
      }
    }
    last[i].copy(ball.position);
  });
  for (const g of ghosts) if (g.mesh.visible) {
    g.age += dt;
    g.mesh.material.opacity = Math.max(0, 0.16 * (1 - g.age / 0.22)); g.mesh.scale.setScalar(R * 2.2 * Math.max(0.3, 1 - g.age * 2));
    if (g.age > 0.22) g.mesh.visible = false;
  }
  for (let i = waves.length - 1; i >= 0; i--) {
    const w = waves[i];
    w.age += dt;
    w.ring.scale.setScalar(R * (1.5 + w.age * 9)); w.ring.material.opacity = Math.max(0, 1 - w.age / 0.5);
    if (w.age > 0.5) { extras.remove(w.ring); w.ring.geometry.dispose(); w.ring.material.dispose(); waves.splice(i, 1); }
  }
  if (winner !== null && celebrated === null && graphics.effects) party();
  celebrated = winner;
  for (let i = confetti.length - 1; i >= 0; i--) {
    const c = confetti[i];
    c.age += dt;
    if (c.m.position.y > 0.01) {
      c.m.position.y -= c.fall * dt; c.m.position.x += Math.sin(t * 3 + c.sway) * 0.12 * dt;
      c.m.rotation.x += c.spin * dt; c.m.rotation.y += c.spin * 0.6 * dt;
    }
    if (c.age > 6) { scene.remove(c.m); confetti.splice(i, 1); }
  }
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

export function render(dt, now, winner = null) {
  animateExtras(dt, now, winner);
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
