// Voz nas salas: o serviço só apresenta os PCs uns aos outros; o áudio vai direto de um para o outro (WebRTC).
export function voiceRoutes({ one, all, run, Refused }) {
  const check = (v, re) => { if (!re.test(String(v))) throw new Refused('Pedido de voz inválido.'); return String(v); };
  const room = v => check(v, /^[0-9a-f]{24}$/), peer = v => check(v, /^[0-9a-f]{16}$/);
  return {
    async 'POST /voice'(env, body) {
      const r = room(body.room), id = peer(body.id), now = Date.now();
      if (body.leave) { await run(env, 'DELETE FROM voice_peers WHERE room = ? AND id = ?', r, id); return { ok: true }; }
      await run(env, 'DELETE FROM voice_peers WHERE seen < ?', now - 20e3);
      await run(env, 'DELETE FROM voice_signals WHERE at < ?', now - 60e3);
      const me = await one(env, 'SELECT seen FROM voice_peers WHERE room = ? AND id = ?', r, id);
      if (!me) {
        const many = await one(env, 'SELECT COUNT(*) AS n FROM voice_peers WHERE room = ?', r);
        if (many.n >= 8) throw new Refused('A voz desta sala está cheia (8 pessoas).', 409);
        await run(env, 'INSERT INTO voice_peers (room, id, name, seen) VALUES (?, ?, ?, ?)', r, id, String(body.name || 'Visitante').slice(0, 20), now);
      } else if (me.seen < now - 6e3) await run(env, 'UPDATE voice_peers SET seen = ? WHERE room = ? AND id = ?', now, r, id);
      for (const s of (Array.isArray(body.signals) ? body.signals : []).slice(0, 8)) {
        const data = String(s.data || '');
        if (data.length > 12000) throw new Refused('Pedido de voz grande demais.');
        await run(env, 'INSERT INTO voice_signals (room, dest, sender, data, at) VALUES (?, ?, ?, ?, ?)', r, peer(s.to), id, data, now);
      }
      const inbox = await all(env, 'SELECT id, sender, data FROM voice_signals WHERE room = ? AND dest = ? ORDER BY id', r, id);
      if (inbox.length) await run(env, 'DELETE FROM voice_signals WHERE room = ? AND dest = ? AND id <= ?', r, id, inbox.at(-1).id);
      return { peers: await all(env, 'SELECT id, name FROM voice_peers WHERE room = ? AND id != ?', r, id), signals: inbox.map(s => ({ from: s.sender, data: s.data })) };
    },
  };
}

export const voicePage = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Voz · Sinuca 3D</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Afacad+Flux:wght@700&family=Instrument+Sans:wght@400;600&display=swap">
<style>
body{margin:0;min-height:100vh;display:flex;justify-content:center;align-items:center;font:15px "Instrument Sans","Segoe UI",system-ui,sans-serif;background:#17130f;color:#ebe0da}
main{box-sizing:border-box;width:min(360px,92vw);margin:16px 0;padding:22px;border:2px solid #c09038;border-radius:12px;background:radial-gradient(circle at 50% 0%,rgba(129,217,161,.12),transparent 72%),repeating-linear-gradient(45deg,rgba(0,0,0,.13) 0 1px,transparent 1px 3px),#0d3a23;box-shadow:inset 0 1px 0 #ffe0a438,0 0 0 5px #2e150c,0 0 0 6.5px #7d5915,0 8px 0 5px #080301b0}
h1{font:700 24px "Afacad Flux","Segoe UI",sans-serif;margin:0 0 14px;padding-bottom:12px;border-bottom:1px solid #c0903859}
label{display:block;margin:10px 0 4px;font-size:13px;font-weight:600;color:#bec9be}
input{width:100%;box-sizing:border-box;margin-top:4px;padding:10px 12px;border-radius:8px;border:1px solid #c0903859;background:#072214;color:inherit;font:inherit;box-shadow:inset 0 2px 4px #000a}
input:focus{outline:none;border-color:#f5be48}
button,a.g{display:block;width:100%;box-sizing:border-box;margin-top:14px;min-height:44px;padding:10px;border-radius:999px;border:1.5px solid #b88a34;background:linear-gradient(#4e2b1c,#321910 58%,#210f09);color:#f5ebe3;font:600 14px "Instrument Sans","Segoe UI",sans-serif;text-align:center;text-decoration:none;cursor:pointer;box-shadow:inset 0 1px 0 #ffdea438,0 3px 0 #100703}
a.g{line-height:22px}
button.p{background:linear-gradient(#258f57,#15623a 58%,#0c4025);border:2px solid #d8a742;color:#f4fff7}
ul{list-style:none;padding:0;margin:12px 0 0}li{margin-top:8px;padding:9px 12px;background:#072214;border:1px solid #c0903859;border-radius:10px}
#msg{color:#f5be48;font-size:13px}
[hidden]{display:none}
</style>
<main>
<h1>Voz na sala</h1>
<button class="p" id="join">Entrar com o microfone</button>
<button id="mute" hidden>Desligar o microfone</button>
<p id="msg">Deixe esta janela aberta enquanto joga.</p>
<ul id="list"></ul>
</main>
<script>
const $ = i => document.getElementById(i), q = new URLSearchParams(location.hash.slice(1));
const id = [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');
const peers = new Map(), out = [];
let mic, timer, active = false;
const post = body => fetch('/voice', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error); return d; });
// espera juntar os caminhos antes de mandar, assim vai uma mensagem só
const gathered = pc => new Promise(ok => { if (pc.iceGatheringState === 'complete') return ok(); pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && ok()); setTimeout(ok, 2500); });
function draw() {
  $('list').replaceChildren(...[...peers.values()].map(p => Object.assign(document.createElement('li'), { textContent: p.name + ' · ' + (p.pc.connectionState === 'connected' ? 'ouvindo' : 'conectando...') })));
}
function connect(other, name) {
  const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] }), audio = new Audio(), p = { pc, audio, name };
  audio.autoplay = true;
  for (const t of mic.getTracks()) pc.addTrack(t, mic);
  pc.ontrack = e => { audio.srcObject = e.streams[0]; audio.play().catch(() => {}); };
  pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') { drop(other); } draw(); };
  peers.set(other, p);
  return p;
}
function drop(other) { const p = peers.get(other); if (!p) return; p.pc.close(); p.audio.srcObject = null; peers.delete(other); draw(); }
async function offer(other, name) {
  const { pc } = connect(other, name);
  await pc.setLocalDescription(await pc.createOffer()); await gathered(pc);
  out.push({ to: other, data: JSON.stringify(pc.localDescription) });
}
async function receive(from, data, name) {
  const d = JSON.parse(data);
  if (d.type === 'offer') {
    drop(from);
    const { pc } = connect(from, name);
    await pc.setRemoteDescription(d); await pc.setLocalDescription(await pc.createAnswer()); await gathered(pc);
    out.push({ to: from, data: JSON.stringify(pc.localDescription) });
  } else if (peers.has(from)) await peers.get(from).pc.setRemoteDescription(d).catch(() => {});
}
async function tick() {
  if (!active) return;
  try {
    const r = await post({ room: q.get('s'), id, name: q.get('n'), signals: out.splice(0, 8) });
    for (const other of [...peers.keys()]) if (!r.peers.some(p => p.id === other)) drop(other);
    const names = new Map(r.peers.map(p => [p.id, p.name]));
    for (const s of r.signals) await receive(s.from, s.data, names.get(s.from) || 'Jogador');
    // só um dos dois faz a oferta: o de menor identificador
    for (const p of r.peers) if (!peers.has(p.id) && id < p.id) await offer(p.id, p.name);
    $('msg').textContent = r.peers.length ? 'Conectado à sala.' : 'Esperando os outros entrarem na voz...';
    draw();
  } catch (e) { $('msg').textContent = e.message; }
  timer = setTimeout(tick, [...peers.values()].every(p => p.pc.connectionState === 'connected') && peers.size ? 4000 : 1500);
}
$('join').onclick = async () => {
  try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
  catch { $('msg').textContent = 'Não consegui usar o microfone. Libere a permissão e tente de novo.'; return; }
  active = true; $('join').hidden = true; $('mute').hidden = false; tick();
};
$('mute').onclick = () => { const t = mic.getAudioTracks()[0]; t.enabled = !t.enabled; $('mute').textContent = t.enabled ? 'Desligar o microfone' : 'Ligar o microfone'; };
addEventListener('pagehide', () => { active = false; navigator.sendBeacon('/voice', JSON.stringify({ room: q.get('s'), id, leave: true })); });
</script></html>`;
