// "Instalar neste PC": copia o jogo para uma pasta fixa e cria os atalhos na área de trabalho e no menu Iniciar.
import { copyFile, mkdir } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import path from 'node:path';

export const installDir = () => process.env.SINUCA_INSTALL_DIR || path.join(process.env.LOCALAPPDATA || '.', 'Sinuca3D');
export const installed = exe => path.resolve(path.dirname(exe)).toLowerCase() === path.resolve(installDir()).toLowerCase();

// os caminhos vão por variáveis de ambiente, nunca dentro do texto do comando
const SCRIPT = `$ErrorActionPreference = 'Stop'
$shell = New-Object -ComObject WScript.Shell
$dirs = if ($env:SINUCA_LINK_DIR) { @($env:SINUCA_LINK_DIR) } else { @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs')) }
foreach ($dir in $dirs) {
  $link = $shell.CreateShortcut((Join-Path $dir 'Sinuca 3D.lnk'))
  $link.TargetPath = $env:SINUCA_TARGET
  $link.WorkingDirectory = Split-Path $env:SINUCA_TARGET
  $link.Save()
}`;
export const shortcuts = target => new Promise((ok, no) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', SCRIPT],
  { env: { ...process.env, SINUCA_TARGET: target }, windowsHide: true }, error => error ? no(new Error('Não consegui criar o atalho.')) : ok()));

export async function install(exe) {
  const target = path.join(installDir(), path.basename(exe));
  await mkdir(installDir(), { recursive: true });
  if (!installed(exe)) await copyFile(exe, target);
  await shortcuts(target);
  return target;
}
