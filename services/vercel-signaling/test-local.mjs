import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import net from 'node:net';
import crypto from 'node:crypto';

// Legacy protocol compatibility only; this does not establish /v1 authorization.
const port = await new Promise(resolve => {
  const listener = net.createServer();
  listener.listen(0, '127.0.0.1', () => {
    const assigned = listener.address().port;
    listener.close(() => resolve(assigned));
  });
});
const child = spawn(process.execPath, ['.output/server/index.mjs'], {
  cwd: import.meta.dirname,
  env: { ...process.env, HOST: '127.0.0.1', NITRO_HOST: '127.0.0.1', PORT: String(port), NODE_ENV: 'test' },
  windowsHide: true,
  stdio: ['ignore', 'ignore', 'pipe'],
});
child.stderr.resume();
const sockets = [];
const deadline = setTimeout(() => child.kill(), 20000);
const base = `http://127.0.0.1:${port}`;
function message(socket, type) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => finish(new Error('Local legacy message timed out.')), 5000);
    function finish(error, value) { clearTimeout(timeout); socket.removeEventListener('message', receive); error ? reject(error) : resolve(value); }
    function receive(event) { const value = JSON.parse(event.data); if (value.type === type) finish(null, value); }
    socket.addEventListener('message', receive);
  });
}
async function connect() {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/api/signal`);
  sockets.push(socket);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Local legacy upgrade timed out.')), 5000);
    socket.addEventListener('open', () => { clearTimeout(timer); resolve(); }, { once: true });
    socket.addEventListener('error', () => { clearTimeout(timer); reject(new Error('Local legacy upgrade failed.')); }, { once: true });
  });
  return socket;
}
try {
  let ready = false;
  for (let attempt = 0; attempt < 50; attempt++) {
    if (child.exitCode !== null) throw new Error('Local legacy server exited during startup.');
    try { if ((await fetch(base + '/health', { signal: AbortSignal.timeout(500) })).ok) { ready = true; break; } } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(ready);
  const health = await (await fetch(base + '/health')).json();
  assert.equal(health.status, 'ok'); assert.equal(health.service, 'muvlk-nitro-signaling');
  assert.equal((await fetch(base + '/unregistered-path')).status, 404);
  const alice = await connect(), bob = await connect();
  let response = message(alice, 'PONG'); alice.send(JSON.stringify({ type: 'PING' })); await response;
  const rendezvousId = crypto.randomBytes(32).toString('hex');
  response = message(alice, 'PEER_LIST'); alice.send(JSON.stringify({ type: 'ROOM_JOIN', rendezvousId, peerId: 'synthetic-alice' }));
  assert.deepEqual((await response).peers, []);
  const joined = message(alice, 'ROOM_JOIN');
  response = message(bob, 'PEER_LIST'); bob.send(JSON.stringify({ type: 'ROOM_JOIN', rendezvousId, peerId: 'synthetic-bob' }));
  await response; assert.equal((await joined).peerId, 'synthetic-bob');
  response = message(bob, 'OFFER'); alice.send(JSON.stringify({ type: 'OFFER', rendezvousId, synthetic: true }));
  assert.equal((await response).synthetic, true);
  response = message(alice, 'ROOM_LEAVE'); bob.close(); assert.equal((await response).peerId, 'synthetic-bob');
  console.log('PASS: local legacy HTTP health/404, WebSocket upgrade, PING, joins, routing and disconnect; authorization remains a separate unresolved gate.');
} finally {
  clearTimeout(deadline);
  for (const socket of sockets) socket.close();
  if (child.exitCode === null) { const closed = once(child, 'exit'); child.kill(); await closed; }
}
