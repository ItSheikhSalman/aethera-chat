import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { prepareDependencies, availablePort, prepareLocalSettings } from './local-bootstrap.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const children = [];
let closing;
async function stop(code = 0) {
  if (closing) return closing;
  closing = (async () => {
    await Promise.all(children.map(async child => {
      if (child.exitCode !== null || child.signalCode) return;
      const exited = new Promise(resolve => child.once('exit', resolve));
      if (child.connected) child.send({ type: 'stop' }, () => {});
      const deadline = setTimeout(() => child.kill(), 12000);
      try { await exited; } finally { clearTimeout(deadline); }
    }));
    process.exitCode = code;
    if (process.connected) process.disconnect();
  })();
  return closing;
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { void stop(); });
process.on('message', message => { if (message?.type === 'stop') void stop(); });
process.once('disconnect', () => { void stop(); });

function run(service, env) {
  const child = fork(path.join(root, 'scripts/local-service.mjs'), [service], {
    cwd: root, env, windowsHide: true, execArgv: [], stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  children.push(child);
  for (const [stream, output] of [[child.stdout, process.stdout], [child.stderr, process.stderr]]) {
    let pending = '';
    stream.on('data', bytes => {
      pending += bytes.toString(); const lines = pending.split(/\r?\n/); pending = lines.pop();
      for (const line of lines) output.write('[' + service + '] ' + line + '\n');
    });
    stream.on('end', () => { if (pending) output.write('[' + service + '] ' + pending + '\n'); });
  }
  child.once('error', () => { console.error('[' + service + '] Could not start.'); void stop(1); });
  child.once('exit', code => { if (!closing) { console.error('[' + service + '] Stopped.'); void stop(code || 1); } });
}

try {
  if (process.env.RENDER || process.env.VERCEL || process.env.NODE_ENV === 'production') throw new Error('npm run dev is local-only. Use the production start commands on a host.');
  await prepareDependencies(root);
  if (!closing) {
    const web = await availablePort(Number(process.env.MUVLK_DEV_PORT || 3000));
    const signaling = await availablePort(Number(process.env.MUVLK_DEV_SIGNALING_PORT || 8080), [web]);
    const bot = await availablePort(Number(process.env.MUVLK_DEV_BOT_PORT || 3001), [web, signaling]);
    const settingsFile = prepareLocalSettings(root, web, bot);
    const origin = 'http://127.0.0.1:' + web;
    const env = { ...process.env, NODE_ENV: 'development', MUVLK_BOT_SETTINGS_FILE: settingsFile,
      MUVLK_DATA_DIR: process.env.MUVLK_DATA_DIR || path.join(root, '.local/data'),
      MUVLK_STATE_BACKEND: process.env.MUVLK_STATE_BACKEND || 'file',
      WHATSAPP_AUTH_DIR: process.env.WHATSAPP_AUTH_DIR || path.join(path.dirname(settingsFile), 'auth_session'),
      MUVLK_PUBLIC_URL: origin, MUVLK_API_URL: origin, MUVLK_OWNER_ORIGIN: origin,
      NEXT_PUBLIC_SIGNALING_URL: 'ws://127.0.0.1:' + signaling + '/v1',
      NEXT_PUBLIC_MUVLK_SIGNALING_ORIGIN: 'ws://127.0.0.1:' + signaling,
      WHATSAPP_BRIDGE_URL: 'http://127.0.0.1:' + bot + '/api/send' };
    console.log('\nMuvlk local workspace: ' + root);
    console.log('Website: ' + origin);
    console.log('WhatsApp panel: http://127.0.0.1:' + bot);
    console.log('Panel password file: ' + (env.WHATSAPP_PASSWORD_FILE || path.join(path.dirname(settingsFile), 'admin-password.txt')));
    console.log('Ctrl+C stops this local stack.\n');
    run('signaling', { ...env, PORT: String(signaling), SIGNALING_HOST: '127.0.0.1', ALLOWED_ORIGINS: origin + ',http://localhost:' + web });
    run('website', { ...env, PORT: String(web) });
    run('bot', { ...env, PORT: String(bot), WHATSAPP_HOST: '127.0.0.1' });
    if (process.connected) process.send({ type: 'started', ports: { web, signaling, bot } }, () => {});
    if (process.argv.includes('--check')) {
      const urls = [origin + '/', origin + '/api/auth/session', 'http://127.0.0.1:' + signaling + '/healthz', 'http://127.0.0.1:' + bot + '/healthz'];
      for (const url of urls) {
        const deadline = Date.now() + 90000;
        let ready = false;
        while (!closing && Date.now() < deadline) {
          try {
            const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
            await response.arrayBuffer();
            const expectedServer = !url.startsWith(origin + '/') || response.headers.get('x-muvlk-local-server') === '1';
            if (response.ok && expectedServer) { ready = true; break; }
          } catch {}
          await new Promise(resolve => setTimeout(resolve, 250));
        }
        if (!ready) throw new Error('Local startup check failed for ' + new URL(url).pathname);
      }
      console.log('PASS: website, account API, signaling and local WhatsApp panel are ready.');
      await stop();
    }
  }
} catch (error) { console.error('[Muvlk] ' + error.message); await stop(1); }
