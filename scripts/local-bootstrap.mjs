import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import net from 'node:net';
import { spawn } from 'node:child_process';

export async function prepareDependencies(root, env = process.env) {
  if (Number(process.versions.node.split('.')[0]) < 22) throw new Error('Install Node.js 22 or 24 LTS, then run npm run dev again.');
  for (const relative of ['', 'services/signaling-server', 'services/whatsapp-bot']) {
    const directory = path.join(root, relative), manifest = JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8'));
    const missing = Object.keys(manifest.dependencies || {}).some(name => !fs.existsSync(path.join(directory, 'node_modules', name, 'package.json')));
    if (!missing) continue;
    if (!env.npm_execpath || !fs.existsSync(env.npm_execpath)) throw new Error('Start with npm run dev so missing dependencies can be installed.');
    console.log('[setup] Installing locked dependencies: ' + (relative || 'website') + '. First run needs internet access.');
    const child = spawn(process.execPath, [env.npm_execpath, 'ci', '--include=dev', '--include=optional', '--no-audit', '--no-fund'],
      { cwd: directory, env, stdio: 'inherit', windowsHide: true });
    const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve); });
    if (code !== 0) throw new Error('Dependency installation failed in ' + (relative || 'website') + '. Check internet access and rerun npm run dev.');
  }
}

export async function availablePort(preferred, reserved = []) {
  if (!Number.isInteger(preferred) || preferred < 1024 || preferred > 65485) throw new Error('Local ports must be integers between 1024 and 65485.');
  for (let port = preferred; port < preferred + 50; port++) {
    if (reserved.includes(port)) continue;
    // Windows can allow a specific loopback bind alongside a wildcard listener.
    // Check for a live listener as well, so an older checkout cannot answer us.
    const occupied = await new Promise(resolve => {
      const socket = net.connect({ host: '127.0.0.1', port });
      const finish = value => { socket.destroy(); resolve(value); };
      socket.once('connect', () => finish(true)); socket.once('error', () => finish(false));
      socket.setTimeout(500, () => finish(true));
    });
    if (occupied) continue;
    const free = await new Promise((resolve, reject) => {
      const server = net.createServer();
      server.once('error', error => error.code === 'EADDRINUSE' ? resolve(false) : reject(error));
      server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
    });
    if (free) return port;
  }
  throw new Error('No free local port near ' + preferred + '. Close the old development server and retry.');
}

export function prepareLocalSettings(root, webPort, botPort, env = process.env) {
  const settingsFile = env.MUVLK_BOT_SETTINGS_FILE || path.join(root, '.local/bot/settings.json');
  if (!fs.existsSync(settingsFile)) {
    fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
    fs.writeFileSync(settingsFile, JSON.stringify({ botNumber: '', adminNumbers: '', autoConnect: false, paymentMethods: [],
      publicUrl: 'http://127.0.0.1:' + webPort, apiUrl: 'http://127.0.0.1:' + webPort,
      bridgeUrl: 'http://127.0.0.1:' + botPort + '/api/send', bridgeSecret: crypto.randomBytes(32).toString('hex'),
      sessionSecret: crypto.randomBytes(32).toString('hex') }, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  }
  return settingsFile;
}
