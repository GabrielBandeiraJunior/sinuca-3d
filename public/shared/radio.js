// Fila do rádio: o servidor guarda o estado e todos na sala controlam
const AUDIO = /\.(mp3|ogg|oga|opus|m4a|aac|wav|flac)$/i;

export function parseLink(text) {
  let url;
  try { url = new URL(String(text).trim()); } catch { return null; }
  if (!/^https?:$/.test(url.protocol) || url.href.length > 500) return null;
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  const id = host === 'youtu.be' ? url.pathname.slice(1)
    : host === 'youtube.com' ? url.searchParams.get('v') ?? url.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)/)?.[1] : undefined;
  if (id !== undefined) return /^[\w-]{11}$/.test(id ?? '') ? { kind: 'yt', vid: id, url: url.href, title: `YouTube ${id}` } : null;
  if (host === 'youtube.com' || host === 'spotify.com' || host === 'open.spotify.com') return null;
  let name = url.pathname.split('/').pop() || url.hostname;
  try { name = decodeURIComponent(name); } catch {}
  return { kind: 'audio', url: url.href, title: AUDIO.test(name) ? name.replace(AUDIO, '') : url.hostname };
}

export const newRadio = () => ({ queue: [], current: null, playing: false, volume: 0.6, pos: 0, at: 0, next: 1 });
export const position = (r, now) => r.playing ? r.pos + (now - r.at) / 1000 : r.pos;

// aplica um comando; devolve false se não mudou nada
export function control(r, msg, now) {
  const i = r.queue.findIndex(t => t.id === msg.id), cur = r.queue.findIndex(t => t.id === r.current);
  const play = (track, pos = 0) => { r.current = track?.id ?? null; r.playing = !!track; r.pos = pos; r.at = now; };
  const stop = () => { r.playing = false; r.pos = 0; };
  switch (msg.op) {
    case 'add': {
      const track = parseLink(msg.url);
      if (!track || r.queue.length >= 100) return false;
      r.queue.push({ id: r.next++, ...track });
      if (!r.playing && r.current === null) play(r.queue.at(-1));
      return true;
    }
    case 'remove':
      if (i < 0) return false;
      r.queue.splice(i, 1);
      if (i === cur) { const next = r.queue[i]; if (next && r.playing) play(next); else { r.current = next?.id ?? null; stop(); } }
      return true;
    case 'move': {
      const j = i + (msg.dir < 0 ? -1 : 1);
      if (i < 0 || j < 0 || j >= r.queue.length) return false;
      [r.queue[i], r.queue[j]] = [r.queue[j], r.queue[i]];
      return true;
    }
    case 'play':
      if (i >= 0) play(r.queue[i]);
      else if (cur >= 0) play(r.queue[cur], r.pos);
      else if (r.queue.length) play(r.queue[0]);
      else return false;
      return true;
    case 'pause':
      if (!r.playing) return false;
      r.pos = position(r, now); r.playing = false;
      return true;
    case 'next': case 'prev': {
      const track = r.queue[cur + (msg.op === 'next' ? 1 : -1)];
      if (!track) return false;
      play(track);
      return true;
    }
    case 'ended': // vários jogadores avisam; só o primeiro avança
      if (msg.id !== r.current || !r.playing) return false; // pausado continua pausado
      if (r.queue[cur + 1]) play(r.queue[cur + 1]); else { r.current = null; stop(); } // a próxima adicionada já toca
      return true;
    case 'volume':
      if (!Number.isFinite(msg.value)) return false;
      r.volume = Math.max(0, Math.min(1, msg.value));
      return true;
    default: return false;
  }
}
