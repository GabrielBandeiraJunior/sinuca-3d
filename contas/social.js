// Perfil: verificação de nome nas salas, resultados, ranking, amigos e preferências.
const DAY = 864e5, ONLINE = 150e3;

export function socialRoutes({ one, all, run, sha, random, sessionUser, bearer, validName, Refused }) {
  const me = (env, request) => sessionUser(env, bearer(request));
  const GAMES = ['bola8', 'bola9', 'bola10', 'straight', 'snooker', 'matamata'];
  const game = g => { if (!GAMES.includes(g)) throw new Refused('Jogo inválido.'); return g; };
  const count = n => Math.max(0, Math.min(40, Math.floor(Number(n) || 0)));
  const record = (env, user, opponent, g, won, balls, ranked) => run(env, 'INSERT INTO matches (user, opponent, game, won, balls, ranked, at) VALUES (?, ?, ?, ?, ?, ?, ?)', user, opponent.slice(0, 60), g, won ? 1 : 0, balls, ranked ? 1 : 0, Date.now());
  const friendsOf = (env, id) => all(env, `SELECT u.id, u.name, u.seen, u.rating, f.accepted, f.user = ?1 AS mine FROM friends f JOIN users u ON u.id = CASE WHEN f.user = ?1 THEN f.friend ELSE f.user END WHERE f.user = ?1 OR f.friend = ?1`, id);

  return {
    // o jogo pede um ingresso de uso único e entrega à sala; o PC que hospeda troca o ingresso pelo nome
    async 'POST /ticket'(env, body, ip, request) {
      const user = await me(env, request), ticket = random(16);
      await run(env, 'DELETE FROM tickets WHERE expires < ?', Date.now());
      await run(env, 'INSERT INTO tickets (hash, user, proof, expires) VALUES (?, ?, 0, ?)', await sha(ticket), user.id, Date.now() + 60e3);
      return { ticket };
    },
    async 'POST /verify'(env, body) {
      const hash = await sha(String(body.ticket || ''));
      const t = await one(env, 'SELECT t.user, u.name FROM tickets t JOIN users u ON u.id = t.user WHERE t.hash = ? AND t.proof = 0 AND t.expires > ?', hash, Date.now());
      if (!t) throw new Refused('Ingresso inválido.', 401);
      await run(env, 'DELETE FROM tickets WHERE hash = ?', hash);
      // o comprovante vale só para registrar partidas desta pessoa
      const proof = random(16);
      await run(env, 'INSERT INTO tickets (hash, user, proof, expires) VALUES (?, ?, 1, ?)', await sha(proof), t.user, Date.now() + DAY);
      return { name: t.name, proof };
    },
    async 'POST /taken'(env, body) { return { taken: !!await one(env, 'SELECT id FROM users WHERE lower = ?', String(body.name || '').trim().toLowerCase()) }; },

    // partida em rede: quem hospeda informa o resultado, com o comprovante de cada conta presente
    async 'POST /report'(env, body) {
      const g = game(body.game), players = Array.isArray(body.players) ? body.players.slice(0, 5) : [];
      const list = [];
      for (const p of players) {
        const t = p?.proof && await one(env, 'SELECT t.user, u.rating FROM tickets t JOIN users u ON u.id = t.user WHERE t.hash = ? AND t.proof = 1 AND t.expires > ?', await sha(String(p.proof)), Date.now());
        list.push({ user: t ? t.user : null, rating: t?.rating, name: String(p?.name || 'Visitante').slice(0, 20), won: !!p?.won, balls: count(p?.balls) });
      }
      const known = list.filter(p => p.user);
      if (list.length < 2 || !known.length || list.filter(p => p.won).length !== 1) throw new Refused('Resultado incompleto.');
      if (new Set(known.map(p => p.user)).size !== known.length) throw new Refused('A mesma conta não joga contra si.');
      for (const p of known) if (await one(env, 'SELECT id FROM matches WHERE user = ? AND at > ?', p.user, Date.now() - 20e3)) throw new Refused('Partida já registrada.', 429);
      const ranked = list.length === 2 && known.length === 2;
      if (ranked) { // Elo
        const [a, b] = known, expected = 1 / (1 + 10 ** ((b.rating - a.rating) / 400)), delta = Math.round(32 * ((a.won ? 1 : 0) - expected));
        await run(env, 'UPDATE users SET rating = rating + ? WHERE id = ?', delta, a.user);
        await run(env, 'UPDATE users SET rating = rating - ? WHERE id = ?', delta, b.user);
      }
      for (const p of known) await record(env, p.user, list.filter(o => o !== p).map(o => o.name).join(', '), g, p.won, p.balls, ranked);
      return { ok: true, ranked };
    },
    // contra o bot: só entra nas estatísticas de quem jogou, nunca no ranking
    async 'POST /solo'(env, body, ip, request) {
      const user = await me(env, request), g = game(body.game);
      if (await one(env, 'SELECT id FROM matches WHERE user = ? AND at > ?', user.id, Date.now() - 20e3)) throw new Refused('Partida já registrada.', 429);
      await record(env, user.id, String(body.opponent || 'Bot'), g, !!body.won, count(body.balls), false);
      return { ok: true };
    },

    async 'POST /ping'(env, body, ip, request) {
      const user = await me(env, request);
      await run(env, 'UPDATE users SET seen = ?, place = ? WHERE id = ?', Date.now(), String(body.place || '').slice(0, 30), user.id);
      const asking = await one(env, 'SELECT COUNT(*) AS n FROM friends WHERE friend = ? AND accepted = 0', user.id);
      return { requests: asking.n };
    },
    async 'GET /profile'(env, body, ip, request) {
      const user = await me(env, request);
      const full = await one(env, 'SELECT rating FROM users WHERE id = ?', user.id);
      const stats = await all(env, 'SELECT game, SUM(won) AS wins, SUM(1 - won) AS losses, SUM(balls) AS balls FROM matches WHERE user = ? GROUP BY game', user.id);
      const history = await all(env, 'SELECT opponent, game, won, balls, ranked, at FROM matches WHERE user = ? ORDER BY at DESC, id DESC LIMIT 100', user.id);
      let streak = 0;
      for (const m of history) { if (streak && !!m.won !== streak > 0) break; streak += m.won ? 1 : -1; }
      const links = await friendsOf(env, user.id), now = Date.now();
      const friends = [];
      for (const f of links) {
        const on = f.accepted && f.seen > now - ONLINE;
        friends.push({ name: f.name, online: !!on, place: on ? (await one(env, 'SELECT place FROM users WHERE id = ?', f.id)).place : '', pending: !f.accepted, incoming: !f.accepted && !f.mine });
      }
      const ranking = [{ name: user.name, rating: full.rating, me: true }, ...links.filter(f => f.accepted).map(f => ({ name: f.name, rating: f.rating }))].sort((a, b) => b.rating - a.rating);
      return { name: user.name, rating: full.rating, streak, stats, history: history.slice(0, 30), friends, ranking };
    },
    async 'POST /friends'(env, body, ip, request) {
      const user = await me(env, request);
      const other = await one(env, 'SELECT id, name FROM users WHERE lower = ?', validName(body.name).toLowerCase());
      if (!other) throw new Refused('Não existe conta com esse nome.', 404);
      if (other.id === user.id) throw new Refused('Você já é seu amigo.');
      const link = await one(env, 'SELECT user, accepted FROM friends WHERE (user = ?1 AND friend = ?2) OR (user = ?2 AND friend = ?1)', user.id, other.id);
      if (body.op === 'remove') { await run(env, 'DELETE FROM friends WHERE (user = ?1 AND friend = ?2) OR (user = ?2 AND friend = ?1)', user.id, other.id); return { ok: true }; }
      if (!link) {
        const mine = await one(env, 'SELECT COUNT(*) AS n FROM friends WHERE user = ?', user.id);
        if (mine.n >= 100) throw new Refused('Lista de amigos cheia.');
        await run(env, 'INSERT INTO friends (user, friend, accepted) VALUES (?, ?, 0)', user.id, other.id);
      } else if (link.user === other.id) await run(env, 'UPDATE friends SET accepted = 1 WHERE user = ? AND friend = ?', other.id, user.id); // aceita o pedido
      return { ok: true, name: other.name };
    },

    async 'GET /prefs'(env, body, ip, request) {
      const user = await me(env, request), row = await one(env, 'SELECT prefs FROM users WHERE id = ?', user.id);
      return { prefs: row.prefs ? JSON.parse(row.prefs) : null };
    },
    async 'POST /prefs'(env, body, ip, request) {
      const user = await me(env, request), text = JSON.stringify(body.prefs ?? {});
      if (text.length > 4000 || typeof body.prefs !== 'object') throw new Refused('Preferências inválidas.');
      await run(env, 'UPDATE users SET prefs = ? WHERE id = ?', text, user.id);
      return { ok: true };
    },
  };
}
