// Gera dist/Sinuca.exe (Node embutido + jogo): npm run exe
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { buildSync } from 'esbuild';
import { inject } from 'postject';

process.chdir(import.meta.dirname);
mkdirSync('dist', { recursive: true });
buildSync({ entryPoints: ['server.js'], bundle: true, platform: 'node', format: 'cjs', outfile: 'dist/server.cjs', logLevel: 'error' });

const assets = {};
for (const file of readdirSync('public', { recursive: true })) {
  const full = path.join('public', file);
  if (statSync(full).isFile()) assets[file.replaceAll('\\', '/')] = full;
}
writeFileSync('dist/sea.json', JSON.stringify({ main: 'dist/server.cjs', output: 'dist/sinuca.blob', disableExperimentalSEAWarning: true, assets }));
execFileSync(process.execPath, ['--experimental-sea-config', 'dist/sea.json'], { stdio: 'inherit' });

const exe = 'dist/Sinuca.exe';
copyFileSync(process.execPath, exe);
const { readFileSync } = await import('node:fs');
await inject(exe, 'NODE_SEA_BLOB', readFileSync('dist/sinuca.blob'), { sentinelFuse: 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2' });
// marca o .exe como programa de janela (subsistema 2), para o Windows não abrir o console
const bin = readFileSync(exe);
bin.writeUInt16LE(2, bin.readUInt32LE(0x3c) + 24 + 68);
writeFileSync(exe, bin);
console.log(`Pronto: ${exe} (${(statSync(exe).size / 1e6).toFixed(0)} MB)`);
