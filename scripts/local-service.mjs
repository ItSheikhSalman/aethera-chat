import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let requested = false, ready = false, stopping;
let shutdown = async () => { process.emit('SIGTERM'); };
function stop() {
  requested = true;
  if (!ready || stopping) return;
  stopping = (async () => {
    const deadline = setTimeout(() => process.exit(1), 10000);
    try { await shutdown(); if (process.connected) process.disconnect(); }
    catch { process.exitCode = 1; }
    finally { clearTimeout(deadline); }
  })();
}
process.on('message', message => { if (message?.type === 'stop') stop(); });
process.once('disconnect', stop);
try {
  if (process.argv[2] === 'website') {
    const { default: next } = await import('next');
    const app = next({ dev: true, dir: root, hostname: '127.0.0.1', port: Number(process.env.PORT) });
    const handle = app.getRequestHandler();
    await app.prepare();
    const server = http.createServer((request, response) => { response.setHeader('X-Muvlk-Local-Server', '1'); void handle(request, response); });
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(Number(process.env.PORT), '127.0.0.1', resolve); });
    console.log('Ready on http://127.0.0.1:' + process.env.PORT);
    shutdown = async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await app.close(); };
  } else if (process.argv[2] === 'signaling') {
    const { default: signaling } = await import('../services/signaling-server/server.js');
    const server = signaling.createSignalingServer({ signals: false });
    shutdown = server.close;
  } else if (process.argv[2] === 'bot') {
    await import('../services/whatsapp-bot/server.mjs');
  } else throw new Error('Unknown local service.');
  ready = true;
  if (requested) stop();
} catch (error) { console.error('Local service failed: ' + error.message); process.exitCode = 1; if (process.connected) process.disconnect(); }
