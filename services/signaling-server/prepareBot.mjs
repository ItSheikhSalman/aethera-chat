import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

export function prepareBot({ directory = path.dirname(fileURLToPath(import.meta.url)), env = process.env,
  run = spawnSync, exists = fs.existsSync, log = console.log } = {}) {
  const bot = path.resolve(directory, '../whatsapp-bot');
  if (!exists(path.join(bot, 'package.json'))) {
    if (env.npm_lifecycle_event === 'postinstall') {
      log('[Muvlk build] Standalone signaling package; no sibling bot to install.'); return;
    }
    throw new Error('WhatsApp source is missing from this checkout.');
  }
  for (const file of ['package-lock.json', 'checkRuntime.mjs', 'ownerProtocol.mjs']) {
    if (!exists(path.join(bot, file))) throw new Error('WhatsApp deployment files are incomplete.');
  }
  const options = { cwd: bot, env, stdio: 'inherit', windowsHide: true, timeout: 180000 };
  const check = () => run(process.execPath, ['--max-old-space-size=128', path.join(bot, 'checkRuntime.mjs')], { ...options, timeout: 30000 });
  if (env.npm_lifecycle_event !== 'postinstall') {
    const result = check();
    if (result.status === 0) return;
    if (result.status !== 2) throw new Error('WhatsApp runtime import failed; check the build log.');
  }
  if (!env.npm_execpath) throw new Error('Run npm start so the locked WhatsApp dependencies can be installed.');
  log('[Muvlk build] Installing locked WhatsApp dependencies.');
  const install = run(process.execPath, [env.npm_execpath, '--prefix', bot, 'ci', '--omit=dev', '--include=optional', '--no-audit', '--no-fund'], options);
  if (install.status !== 0) throw new Error('WhatsApp dependency installation failed; check the build log.');
  if (check().status !== 0) throw new Error('Installed WhatsApp runtime could not load; check the build log.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { prepareBot(); }
  catch (error) { console.error('[Muvlk build] ' + error.message); process.exitCode = 1; }
}
