// Molduras com foto, GIF ou vídeo, em paredes, móveis ou no chão; cada uma aparece só na sala em que foi colocada
import * as THREE from './vendor/three.module.js';
import { scene, camera, renderer } from './scene.js';
import { TABLE } from './shared/physics.js';

const $ = id => document.getElementById(id), canvas = renderer.domElement, ray = new THREE.Raycaster();
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/webm': 'webm' };
const api = (path, options = {}) => fetch(path, { ...options, headers: { 'X-Sinuca': '1', ...options.headers } });
const shown = new Map(); // id -> { group, item, alive }
let room = ''; // sala atual; vazio = fora de qualquer sala
const inRoom = path => `${path}?sala=${encodeURIComponent(room)}`;
let placing = null, down = null, mouse = { clientX: 0, clientY: 0 };

export function aimRay(e) {
  const r = canvas.getBoundingClientRect();
  ray.setFromCamera({ x: (e.clientX - r.left) / r.width * 2 - 1, y: 1 - (e.clientY - r.top) / r.height * 2 }, camera);
  return ray;
}
// primeira superfície sob o mouse (menos o pano, onde as bolas correm)
export function surface(e) {
  for (const hit of aimRay(e).intersectObjects(scene.children, true)) {
    // efeitos (feixe de luz, fumaça) não são superfície
    let o = hit.object, skip = !o.isMesh || o.material.visible === false || o.material.transparent && !o.material.depthWrite;
    for (; o && !skip; o = o.parent) skip = !o.visible || !!o.userData.skip;
    if (skip || !hit.face) continue;
    const p = hit.point, n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    if (n.dot(ray.ray.direction) > 0) n.negate();
    if (Math.abs(p.x) < TABLE.L / 2 + 0.02 && Math.abs(p.z) < TABLE.W / 2 + 0.02 && p.y > -0.02 && p.y < 0.06) return null;
    return { point: p, normal: n };
  }
  return null;
}

// ---------- imagem, GIF e vídeo ----------
async function media(entry, id) {
  const blob = await (await fetch(`/media/${id}`)).blob(), url = URL.createObjectURL(blob);
  if (/\.(mp4|webm)$/.test(id)) {
    const video = Object.assign(document.createElement('video'), { src: url, muted: true, loop: true, playsInline: true });
    await new Promise((ok, fail) => { video.onloadeddata = ok; video.onerror = fail; });
    video.play().catch(() => {});
    entry.stop = () => { video.pause(); URL.revokeObjectURL(url); };
    return [new THREE.VideoTexture(video), video.videoHeight / video.videoWidth];
  }
  const sheet = document.createElement('canvas'), pen = sheet.getContext('2d');
  let sized = false;
  const draw = (image, w, h) => {
    const k = Math.min(1, 1024 / Math.max(w, h));
    if (!sized) { sized = true; sheet.width = Math.max(1, Math.round(w * k)); sheet.height = Math.max(1, Math.round(h * k)); }
    pen.drawImage(image, 0, 0, sheet.width, sheet.height);
  };
  const texture = new THREE.CanvasTexture(sheet);
  if (id.endsWith('.gif') && window.ImageDecoder) {
    const decoder = new ImageDecoder({ data: await blob.arrayBuffer(), type: 'image/gif' });
    await decoder.completed; await decoder.tracks.ready;
    const count = decoder.tracks.selectedTrack.frameCount;
    const step = async i => {
      if (!entry.alive) return decoder.close();
      const { image } = await decoder.decode({ frameIndex: i });
      draw(image, image.displayWidth, image.displayHeight); texture.needsUpdate = true;
      const wait = (image.duration || 1e5) / 1000; image.close();
      if (count > 1) setTimeout(step, Math.max(30, wait), (i + 1) % count);
    };
    await step(0);
  } else {
    const image = new Image(); image.src = url; await image.decode();
    draw(image, image.naturalWidth, image.naturalHeight);
  }
  URL.revokeObjectURL(url);
  return [texture, sheet.height / sheet.width];
}

function make(item) {
  const group = new THREE.Group(); group.userData.skip = true; scene.add(group);
  const wood = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.016), new THREE.MeshStandardMaterial({ color: 0x4a2812, roughness: 0.6 }));
  const picture = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x222222 }));
  picture.position.z = 0.0095; group.add(wood, picture);
  const entry = { group, wood, picture, item, alive: true };
  shown.set(item.id, entry);
  media(entry, item.id).then(([texture, aspect]) => {
    group.userData.aspect = aspect;
    texture.colorSpace = THREE.SRGBColorSpace;
    picture.material.map = texture; picture.material.color.set(0xdddddd); picture.material.needsUpdate = true;
    arrange(entry);
  }).catch(() => picture.material.color.set(0x551111));
  arrange(entry);
  return entry;
}
function arrange({ group, wood, picture, item }) {
  const w = item.w, h = item.h || item.w * (group.userData.aspect || 1), n = new THREE.Vector3(item.nx, item.ny, item.nz);
  wood.scale.set(w + 0.05, h + 0.05, 1); picture.scale.set(w, h, 1);
  group.position.set(item.x, item.y, item.z).addScaledVector(n, 0.012);
  if (Math.abs(n.y) > 0.9) group.rotation.set(-Math.PI / 2 * Math.sign(n.y), 0, item.spin);
  else { group.rotation.set(0, 0, 0); group.lookAt(group.position.clone().add(n)); group.rotateZ(item.spin); }
}
function drop(id) {
  const entry = shown.get(id);
  if (!entry) return;
  entry.alive = false; entry.stop?.(); scene.remove(entry.group); shown.delete(id);
}
// trocou de sala: some tudo da anterior (o que estava sendo colocado é descartado) e carrega as da nova
export function setFrameRoom(key = '') {
  if (key === room) return;
  if (placing) finish('cancel');
  room = key;
  for (const id of [...shown.keys()]) drop(id);
  sync();
}
async function sync() {
  const from = room;
  if (!from) return;
  const list = await fetch(inRoom('/frames')).then(r => r.json()).catch(() => null);
  if (!list || from !== room) return;
  for (const id of shown.keys()) if (id !== placing?.item.id && !list.some(i => i.id === id)) drop(id);
  for (const item of list) {
    if (item.id === placing?.item.id) continue;
    const entry = shown.get(item.id);
    if (!entry) make(item); else { entry.item = item; arrange(entry); }
  }
}
setInterval(sync, 3000);

// ---------- colocar, mover, redimensionar ----------
const help = text => { $('framehelp').textContent = text; };
function begin(entry, fresh) {
  placing = { entry, item: entry.item, fresh, old: { ...entry.item } };
  help('Clique para fixar · rodinha: tamanho (Shift: largura, Alt: altura) · Q/E: girar · Delete: remover · Esc: cancelar');
}
function follow() {
  const s = placing && surface(mouse);
  if (!s) return;
  const { point: p, normal: n } = s;
  Object.assign(placing.item, { x: p.x, y: p.y, z: p.z, nx: n.x, ny: n.y, nz: n.z });
  arrange(placing.entry);
}
async function finish(action) {
  const { entry, item, fresh, old } = placing;
  placing = null; help('');
  item.h ||= item.w * (entry.group.userData.aspect || 1);
  if (action === 'save') await api(inRoom(`/frames/${item.id}`), { method: 'PUT', body: JSON.stringify(item) });
  else if (action === 'remove' || fresh) { drop(item.id); await api(inRoom(`/frames/${item.id}`), { method: 'DELETE' }); }
  else { entry.item = old; arrange(entry); }
}
$('framebtn').onclick = () => { if (!placing) $('framefile').click(); };
$('framefile').onchange = async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  if (!EXT[file.type]) return alert('Use uma foto (JPG, PNG, WEBP), um GIF ou um vídeo MP4/WEBM.');
  help('Enviando...');
  const from = room, res = await api(inRoom('/frames'), { method: 'POST', body: file, headers: { 'Content-Type': file.type } });
  if (!res.ok) { help(''); return alert(await res.text()); }
  const { id } = await res.json();
  if (from !== room) { help(''); return api(`/frames/${id}?sala=${encodeURIComponent(from)}`, { method: 'DELETE' }); } // saiu da sala durante o envio
  const entry = make({ id, x: 0, y: 0.4, z: -3, nx: 0, ny: 0, nz: 1, spin: 0, w: 0.6, h: 0 });
  begin(entry, true); follow();
};

const inMatch = e => e.target === canvas && document.body.classList.contains('inmatch');
const block = e => { e.preventDefault(); e.stopImmediatePropagation(); };
addEventListener('pointermove', e => { mouse = e; follow(); }, true);
addEventListener('pointerdown', e => {
  if (!inMatch(e)) return;
  down = { x: e.clientX, y: e.clientY };
  if (placing && e.button === 0) { block(e); mouse = e; follow(); finish('save'); }
}, true);
addEventListener('pointerup', e => {
  if (!inMatch(e) || placing || e.button !== 2 || !down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
  const hit = [...shown.values()].find(f => aimRay(e).intersectObject(f.group, true).length);
  if (hit) begin(hit, false);
}, true);
addEventListener('wheel', e => {
  if (!placing || e.target !== canvas) return;
  block(e);
  const k = 1 - Math.sign(e.deltaY || e.deltaX) * 0.08, item = placing.item, size = v => Math.max(0.08, Math.min(3, v * k));
  if (!e.altKey) item.w = size(item.w);
  if (!e.shiftKey) item.h = size(item.h || item.w);
  arrange(placing.entry);
}, { capture: true, passive: false });
addEventListener('keydown', e => {
  if (!placing) return;
  const k = e.key.toLowerCase();
  if (k === 'escape') { block(e); finish('cancel'); }
  else if (k === 'delete') { block(e); finish('remove'); }
  else if (k === 'q' || k === 'e') { block(e); placing.item.spin += (k === 'q' ? 1 : -1) * Math.PI / 36; arrange(placing.entry); }
}, true);
