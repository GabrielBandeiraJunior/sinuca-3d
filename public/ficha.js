import { label } from './icons.js';
// Ficha: gaveta no balcão (fichas sem fim), ficha na mesa e os botões que flutuam sobre ela para montar a partida
import * as THREE from 'three';
import { scene, camera } from './scene.js';
import * as people from './people.js';

const $ = id => document.getElementById(id);
const gold = new THREE.MeshStandardMaterial({ color: 0xd8b23a, metalness: 0.7, roughness: 0.3, emissive: 0x3a2c08 });
const coin = () => new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.007, 20), gold);

// gaveta na frente do balcão, perto da estufa
const DRAWER = { x: 3.34, z: 0.55 }, SPOT = { x: 3.05, z: 0.55 };
const drawer = new THREE.Group();
drawer.position.set(DRAWER.x, -0.06, DRAWER.z);
const wood = new THREE.MeshStandardMaterial({ color: 0x8a5529, roughness: 0.6, emissive: 0x8a5529, emissiveIntensity: 0.15 });
const part = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wood); m.position.set(x, y, z); drawer.add(m); return m; };
part(0.03, 0.16, 0.42, 0, 0, 0); part(0.2, 0.02, 0.38, 0.11, -0.06, 0);
const knob = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 10), gold);
knob.position.x = -0.035; drawer.add(knob);
for (let i = 0; i < 14; i++) { const c = coin(); c.position.set(0.05 + (i % 3) * 0.05, -0.043 + (i % 2) * 0.007, -0.13 + (i % 5) * 0.065); drawer.add(c); }
scene.add(drawer);

const onTable = coin();
onTable.scale.set(1.3, 1.3, 1.3); onTable.position.set(0, 0.052, 0.69); onTable.visible = false; scene.add(onTable);

let send = () => {}, table = null, myId = 0, open = 0;
export function initFicha(sender) {
  send = sender;
  $('fichabtn').onclick = useFicha;
}
export const setFichaId = id => { myId = id; };
// o que o servidor disse sobre a mesa: { can, lobby: { teams: [[{id,name}], [...]] } }
export function setFicha(info) {
  table = info;
  if (!info?.can) people.me.ficha = false;
  drawLobby();
}

// o que dá para fazer de onde a pessoa está
function action() {
  if (!table?.can) return null;
  const { x, z } = people.me;
  if (!people.me.ficha) return Math.hypot(x - SPOT.x, z - SPOT.z) < 0.75 ? 'take' : null;
  return Math.abs(x) < 2.1 && Math.abs(z) < 1.55 ? 'put' : null;
}
export function useFicha() {
  const a = action();
  if (a === 'take') people.me.ficha = true;
  if (a === 'put') { people.me.ficha = false; send({ type: 'ficha' }); }
  return !!a;
}

function drawLobby() {
  const box = $('lobby'), lobby = table?.lobby;
  onTable.visible = !!lobby;
  box.hidden = !lobby;
  if (!lobby) return;
  const el = (tag, text, cls = '') => Object.assign(document.createElement(tag), { textContent: text, className: cls });
  const [a, b] = lobby.teams, ready = a.length && a.length === b.length;
  box.replaceChildren(el('b', 'Nova partida: escolha de times'), el('p', 'Monte 1 contra 1 ou dupla contra dupla com a ficha na mesa', 'sub'), ...lobby.teams.map((team, i) => {
    const mine = team.some(p => p.id === myId), column = el('div', '', 'team');
    const head = el('div', '', 'th');
    head.append(el('span', i ? 'Time B' : 'Time A'), el('small', `${team.length} / 2 vagas`));
    column.append(head, ...(team.length ? team.map(p => { const who = el('div', '', 'who'); who.append(el('span', p.name), el('em', 'Pronto')); return who; }) : [el('div', 'vazio', 'who mute')]));
    const join = el('button', mine ? 'Sair' : team.length >= 2 ? 'Completo' : `Entrar no Time ${i ? 'B' : 'A'}`, mine ? '' : 'primary');
    join.disabled = !mine && team.length >= 2;
    join.onclick = () => send({ type: 'lobby', op: 'join', team: i });
    column.append(join);
    return column;
  }));
  const start = el('button', 'Começar partida', 'primary');
  start.disabled = !ready;
  start.onclick = () => send({ type: 'lobby', op: 'start' });
  const cancel = el('button', 'Cancelar');
  cancel.onclick = () => send({ type: 'lobby', op: 'cancel' });
  const note = el('small', ready ? `Times iguais (${a.length} vs ${a.length}): pronto para começar.` : 'Os times precisam ter o mesmo tamanho.', 'note');
  const acts = el('div', '', 'acts');
  acts.append(cancel, start);
  box.append(note, acts);
}

const point = new THREE.Vector3();
export function updateFicha(dt, walking) {
  const a = walking ? action() : null, button = $('fichabtn');
  button.hidden = !a;
  if (a) label(button, 'table', a === 'take' ? 'Pegar ficha (E)' : 'Colocar ficha na mesa (E)');
  // a gaveta abre quando alguém chega perto para pegar
  open += ((a === 'take' ? 1 : 0) - open) * Math.min(1, dt * 6);
  drawer.position.x = DRAWER.x - open * 0.17;
  if (!table?.lobby) return;
  onTable.rotation.y += dt * 2;
  point.set(0, 0.42, 0).project(camera); // botões flutuando sobre a mesa
  const behind = point.z > 1, box = $('lobby');
  const clamp = (v, edge) => Math.max(edge, Math.min(1 - edge, v));
  box.style.left = clamp(behind ? 0.5 : (point.x + 1) / 2, 0.22) * 100 + '%';
  box.style.top = clamp(behind ? 0.4 : (1 - point.y) / 2, 0.36) * 100 + '%';
}
