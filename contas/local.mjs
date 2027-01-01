// roda o mesmo código da Cloudflare neste PC (banco em memória), só para testar
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from './worker.js';

export function localEnv(vars = {}) {
  const db = new DatabaseSync(':memory:');
  for (const file of ['./schema.sql', './migrate-2.sql']) db.exec(readFileSync(new URL(file, import.meta.url), 'utf8'));
  const prepare = sql => ({ bind: (...args) => ({ first: async () => db.prepare(sql).get(...args) ?? null, run: async () => db.prepare(sql).run(...args), all: async () => ({ results: db.prepare(sql).all(...args) }) }) });
  return { DB: { prepare }, ...vars };
}
export function serve(port, env = localEnv()) {
  return createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const request = new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined });
    const answer = await worker.fetch(request, env);
    res.writeHead(answer.status, Object.fromEntries(answer.headers)); res.end(Buffer.from(await answer.arrayBuffer()));
  }).listen(port, '127.0.0.1');
}
if (process.argv[1]?.endsWith('local.mjs')) { const port = +process.env.PORT || 8790; serve(port); console.log('contas em http://localhost:' + port); }
