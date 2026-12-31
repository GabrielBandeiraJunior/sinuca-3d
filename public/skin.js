// Aparência dos personagens: modelo com esqueleto (Quaternius, CC0) que copia os movimentos do boneco de formas
// simples. Esse continua comandando todas as animações; só fica invisível.
import * as THREE from 'three';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { clone } from './vendor/addons/utils/SkeletonUtils.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
const PARTS = [/^(spine|clavicle)/, /^upperarm/, /^lowerarm/, /^pelvis/, /^thigh/, /^calf/, /^(foot|ball)/];
// nome, camisa, segunda cor, estampa (1 listras, 2 xadrez, 3 mangas), manga (0 regata, 1 curta, 2 longa), calça, bermuda, sapato
export const OUTFITS = [
  ['Boteco', 0xb51d1d, 0xb51d1d, 0, 1, 0x28406b, 0, 0x1b1612],
  ['Pelada', 0xf2f0ea, 0xf2f0ea, 0, 0, 0x1d5fb8, 1, 0xf2f0ea],
  ['Torcedor', 0xf5cb13, 0x128a43, 3, 1, 0x1d3f9c, 1, 0xf2f0ea],
  ['Malandro', 0xf4f1ea, 0xc0231d, 1, 1, 0xf1ece0, 0, 0xf1ece0],
  ['Social', 0xdfe8f5, 0xdfe8f5, 0, 2, 0x17181c, 0, 0x0d0b0a],
  ['Arraial', 0xb3251f, 0x1c1c22, 2, 2, 0x35507d, 0, 0x6a3d1c],
];
// na ordem das opções do menu: parda, negra, clara, retinta / preto, castanho, loiro, ruivo, grisalho (multiplicam a textura)
const SKINS = [[0xffffff, 1], [0xc79a7c, 1], [0xffffff, 1.4], [0x8a6450, 1]], HAIRS = [[0x777777, 1], [0xc08a60, 1.3], [0xffd27a, 3], [0xd0603a, 1.8], [0xd8d8d8, 2.2]];
const tint = ([hex, k]) => new THREE.Color(hex).multiplyScalar(k);

export const skinSSS = { value: 1 }; // luz que atravessa a pele
const models = []; // 0 homem, 1 mulher
const loader = new GLTFLoader();
['male', 'female'].forEach((name, i) => loader.loadAsync(`./models/${name}.glb`).then(g => { models[i] = g.scene; }).catch(() => {}));

function prepare(mesh) {
  const g = mesh.geometry;
  if (g.attributes.wearA) return;
  const si = g.attributes.skinIndex, sw = g.attributes.skinWeight, n = g.attributes.position.count, w = new Float32Array(n * 7);
  for (let v = 0; v < n; v++) for (let k = 0; k < 4; k++) {
    const i = PARTS.findIndex(r => r.test(mesh.skeleton.bones[si.getComponent(v, k)].name));
    if (i >= 0) w[v * 7 + i] += sw.getComponent(v, k);
  }
  const pick = (from, size) => new THREE.BufferAttribute(Float32Array.from({ length: n * size }, (_, j) => w[Math.floor(j / size) * 7 + from + j % size]), size);
  g.setAttribute('wearA', pick(0, 3)); g.setAttribute('wearB', pick(3, 4));
}
// roupa pintada no corpo, com o corte feito por pixel
function dress(material, [, top, second, print, sleeve, bottom, short, shoe], tone) {
  const m = material.clone(), c = v => ({ value: new THREE.Color(v) });
  const u = { top: c(top), second: c(second), bottom: c(bottom), shoe: c(shoe), tone: { value: tone }, print: { value: print }, sleeve: { value: sleeve }, shorts: { value: short } };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u, { sss: skinSSS });
    sh.vertexShader = 'attribute vec3 wearA; attribute vec4 wearB; varying vec3 vA, vP; varying vec4 vB;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n vA = wearA; vB = wearB; vP = position; transformed += objectNormal * (0.012 * smoothstep(0.35, 0.65, wearA.x + wearA.y + wearB.x + wearB.y) + 0.014 * smoothstep(0.35, 0.65, wearB.w));');
    sh.fragmentShader = 'uniform float sss; float flesh = 0.0;\nuniform vec3 top, second, bottom, shoe, tone; uniform int print, sleeve, shorts; varying vec3 vA, vP; varying vec4 vB;\n' + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        float up = vA.x + (sleeve > 0 ? vA.y : 0.0) + (sleeve > 1 ? vA.z : 0.0);
        float down = vB.x + vB.y + (shorts == 0 ? vB.z : 0.0);
        if (max(up, max(down, vB.w)) > 0.5) {
          vec3 shirt = top;
          if (print == 1 && fract(vP.y * 16.0) > 0.55) shirt = second;
          if (print == 2) { float k = step(0.5, fract(vP.x * 14.0)) + step(0.5, fract(vP.y * 14.0)); shirt = mix(top, second, k * 0.45); }
          if (print == 3 && vA.y > 0.5) shirt = second;
          diffuseColor.rgb = vB.w > 0.5 ? shoe : up >= down ? shirt : bottom;
        } else { diffuseColor.rgb *= tone; flesh = 1.0; }`)
      // contorno avermelhado, como a luz espalhada por baixo da pele
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += flesh * sss * diffuseColor.rgb * vec3(0.3, 0.07, 0.04) * (0.12 + pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.0));');
  };
  m.customProgramCacheKey = () => 'roupas';
  return m;
}

const wp = o => o.getWorldPosition(V()), wq = o => o.getWorldQuaternion(Q());
function turnWorld(b, q) { const p = wq(b.parent); b.quaternion.premultiply(p.clone().invert().multiply(q).multiply(p)); b.updateWorldMatrix(false, true); }
function setWorld(b, q) { b.quaternion.copy(wq(b.parent).invert().multiply(q)); b.updateWorldMatrix(false, true); }
function point(b, child, dir) { turnWorld(b, Q().setFromUnitVectors(wp(child).sub(wp(b)).normalize(), dir.clone().normalize())); }
function ik(a, b, c, target, pole) {
  const s = wp(a), l1 = wp(b).distanceTo(s), l2 = wp(c).distanceTo(wp(b)), to = target.clone().sub(s), d = Math.min(l1 + l2 - 0.001, Math.max(0.05, to.length())), dir = to.normalize();
  const cos = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))), side = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  point(a, b, dir.clone().multiplyScalar(cos).addScaledVector(side, Math.sqrt(1 - cos * cos)));
  point(b, c, s.clone().addScaledVector(dir, d).sub(wp(b)));
}
const basis = (f, t) => { const x = f.clone().normalize(), y = t.clone().addScaledVector(x, -t.dot(x)).normalize(); return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y))); };

function create(p, look) {
  const model = clone(models[look.body]);
  model.updateMatrixWorld(true);
  const bone = n => model.getObjectByName(n);
  const scale = 1.28 / wp(bone('upperarm_l')).y; // ombros na mesma altura do boneco
  model.scale.setScalar(scale); model.updateMatrixWorld(true);
  model.traverse(o => {
    if (!o.isMesh) return;
    o.frustumCulled = false; o.castShadow = true;
    if (/Body/.test(o.name)) { prepare(o); o.material = dress(o.material, OUTFITS[look.outfit], tint(SKINS[look.skin])); }
    else if (/Hair|Eyebrows/.test(o.name)) { o.material = o.material.clone(); o.material.color.copy(tint(HAIRS[look.hair])); o.visible = !(look.bald && /Hair/.test(o.name)); }
  });
  const rest = []; model.traverse(o => o.isBone && rest.push([o, o.quaternion.clone(), o.position.clone()]));
  const hands = ['l', 'r'].map(s => { const h = bone('hand_' + s), inv = wq(h).invert(), at = n => wp(bone(n)).sub(wp(h)).applyQuaternion(inv); return { fingers: at('middle_01_' + s), thumb: at('thumb_01_' + s) }; });
  const footRest = ['l', 'r'].map(s => wq(bone('foot_' + s)));
  const mouth = new THREE.Object3D(), head = bone('Head');
  head.add(mouth); mouth.position.copy(head.worldToLocal(wp(head).add(V(0, 0.035, 0.1))));
  const lift = { pelvis: wp(bone('pelvis')).y - 0.86, ankle: wp(bone('foot_l')).y - 0.04 };
  p.root.add(model);
  return { key: JSON.stringify(look), model, bone, rest, hands, footRest, mouth, lift };
}

// boneco antigo: escondido quando o modelo novo está no lugar (o que ele segura continua aparecendo)
function plain(p) {
  if (p.plain) return p.plain;
  p.plain = [];
  const held = new Set([p.cigarette, p.coin, p.kit?.kit, ...p.drinks.filter(Boolean)]); // o taco do giz também não é "boneco antigo"
  const walk = o => { if (held.has(o) || o === p.skin?.model) return; if (o.isMesh) p.plain.push(o); o.children.forEach(walk); };
  walk(p.root);
  return p.plain;
}

export function updateSkin(p, look, firstPerson) {
  if (!models[look.body]) return;
  const old = plain(p);
  if (p.skin?.key !== JSON.stringify(look)) {
    if (p.skin) p.root.remove(p.skin.model);
    p.skin = create(p, look);
  }
  const { model, bone, rest, hands, footRest, lift } = p.skin;
  for (const m of old) m.material.visible = false;
  for (const [o, q, pos] of rest) { o.quaternion.copy(q); o.position.copy(pos); }
  bone('Head').scale.setScalar(firstPerson ? 0.001 : 1); // em primeira pessoa a própria cabeça não tapa a visão
  p.root.updateMatrixWorld(true);
  const rootQ = wq(p.root), bodyQ = wq(p.body), chestQ = wq(p.chest), headQ = wq(p.head), pelvis = bone('pelvis');
  pelvis.position.copy(pelvis.parent.worldToLocal(wp(p.body).add(V(0, lift.pelvis, 0))));
  pelvis.updateWorldMatrix(false, true);
  turnWorld(pelvis, bodyQ.clone().multiply(rootQ.clone().invert()));
  const chest = Q().slerp(chestQ.clone().multiply(bodyQ.clone().invert()), 0.5);
  turnWorld(bone('spine_01'), chest); turnWorld(bone('spine_02'), chest);
  turnWorld(bone('Head'), headQ.clone().multiply(chestQ.clone().invert()));
  const ahead = V(0, 0, 1).applyQuaternion(rootQ);
  // braço 1 do boneco (x positivo) é o lado esquerdo do modelo
  [['l', p.arms[1], p.legs[1], 1], ['r', p.arms[0], p.legs[0], -1]].forEach(([s, arm, leg, side], i) => {
    const hip = wp(leg.hip), foot = wp(leg.foot), knee = wp(leg.knee);
    ik(bone('thigh_' + s), bone('calf_' + s), bone('foot_' + s), foot.clone().add(V(0, lift.ankle, 0)), knee.sub(hip.add(foot).multiplyScalar(0.5)).addScaledVector(ahead, 0.08));
    setWorld(bone('foot_' + s), wq(leg.foot).multiply(rootQ.clone().invert()).multiply(rootQ).multiply(footRest[i]));
    const shoulder = wp(arm.shoulder), hand = wp(arm.hand).add(V(0, 0.045, 0).applyQuaternion(wq(arm.hand))), elbow = wp(arm.elbow);
    ik(bone('upperarm_' + s), bone('lowerarm_' + s), bone('hand_' + s), hand, elbow.sub(shoulder.add(wp(arm.hand)).multiplyScalar(0.5)).add(V(side * 0.02, -0.01, 0).applyQuaternion(rootQ)));
    const q = wq(arm.hand), want = basis(V(0, -1, 0).applyQuaternion(q), V(-side * 0.8, 0, 0.6).applyQuaternion(q));
    setWorld(bone('hand_' + s), want.multiply(basis(hands[i].fingers, hands[i].thumb).invert()));
    // dedos dobrados quando a mão segura alguma coisa
    const holds = side > 0 ? p.drink > 0 : p.smoking;
    if (holds || p.lean > 0.5) for (const f of ['index', 'middle', 'ring', 'pinky']) for (const n of ['01', '02', '03']) bone(`${f}_${n}_${s}`).rotateX(n === '01' ? 0.5 : 0.7);
  });
}
