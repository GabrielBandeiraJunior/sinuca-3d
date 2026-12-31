// Lança uma versão: npm run release -- 1.2.0
// testa, grava a versão, gera o .exe, faz commit + tag + push e publica a release no GitHub
import { execFileSync, execSync } from 'node:child_process';

process.chdir(import.meta.dirname);
const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) throw new Error('Informe a versão, por exemplo: npm run release -- 1.2.0');
const out = cmd => execSync(cmd, { encoding: 'utf8' }).trim();
const run = cmd => execSync(cmd, { stdio: 'inherit' });
if (out('git status --porcelain')) throw new Error('Há mudanças sem commit. Salve-as antes de lançar.');
if (out(`git tag -l v${version}`)) throw new Error(`A versão ${version} já existe.`);

run('npm test');
run(`npm version ${version} --no-git-tag-version --allow-same-version`);
run('npm run exe');
if (out('git status --porcelain')) run(`git commit -am "Versão ${version}"`);
run(`git tag -a v${version} -m "Versão ${version}"`);
run('git push --follow-tags');
execFileSync('gh', ['release', 'create', `v${version}`, `dist/Sinuca-${version}.exe`, 'dist/Sinuca.exe' /* nome antigo: as versões até a 1.10.0 se atualizam por ele */, '--title', `Sinuca 3D ${version}`, '--generate-notes'], { stdio: 'inherit' });
