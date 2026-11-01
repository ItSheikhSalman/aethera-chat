import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomBytes, createHash } from 'node:crypto';
import { spawn } from 'node:child_process';

// Exercise compiled App Router handlers and middleware against an isolated RAM authority.
const folder = await fs.mkdtemp(path.resolve('artifacts/integration-http-'));
const secret = randomBytes(32).toString('base64url');
const hash = createHash('sha256').update(secret).digest('hex');
const base = 'http://127.0.0.1:3038';
const env = { ...process.env, NODE_ENV: 'development', TRUST_PROXY: '0',
  MUVLK_INTEGRATION_ENABLED: '1', MUVLK_INTEGRATION_APPLICATIONS: JSON.stringify([
    { appId: 'test-app', secretHash: hash, origins: ['https://integration.example'] },
  ]), PORT: '0', SIGNALING_HOST: '127.0.0.1', SELF_PING_URL: '', RENDER_EXTERNAL_URL: '',
  ALLOWED_ORIGINS: base, SESSION_SECRET: randomBytes(32).toString('hex'),
  MUVLK_DATA_DIR: path.join(folder, 'data'), MUVLK_BOT_SETTINGS_FILE: path.join(folder, 'settings.json'),
  NEXT_DIST_DIR: path.relative(process.cwd(), path.join(folder, 'next')).replaceAll('\\', '/'), TEST_PAYMENT_PORT: '3038' };
await fs.writeFile(env.MUVLK_BOT_SETTINGS_FILE, '{}');
const children = [];
const checks = [];
const check = name => { checks.push(name); console.log('PASS: ' + name); };
let next;
let logs = '';
try {
  const signaling = spawn(process.execPath, ['services/signaling-server/server.js'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  children.push(signaling);
  const signalBase = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Isolated authority startup timed out.')), 10000);
    signaling.stdout.on('data', bytes => {
      const match = /Listening on 127\.0\.0\.1:(\d+)/.exec(String(bytes));
      if (match) { clearTimeout(timer); resolve('http://127.0.0.1:' + match[1]); }
    });
    signaling.stderr.resume();
    signaling.once('exit', () => { clearTimeout(timer); reject(new Error('Isolated authority exited.')); });
  });
  next = spawn(process.execPath, ['scripts/serve-payment-test.mjs'], {
    env: { ...env, MUVLK_INTEGRATION_CONTROL_ORIGIN: signalBase }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  children.push(next);
  for (const stream of [next.stdout, next.stderr]) stream.on('data', bytes => { logs = (logs + bytes).slice(-4000); });
  const deadline = Date.now() + 90000;
  while (true) {
    if (next.exitCode !== null) throw new Error('Isolated Next server exited: ' + logs);
    try { if ((await fetch(base + '/api/status', { signal: AbortSignal.timeout(2000) })).ok) break; } catch {}
    if (Date.now() > deadline) throw new Error('Isolated Next startup timed out: ' + logs);
    await new Promise(resolve => setTimeout(resolve, 300));
  }
  const control = (suffix = '/sessions', method = 'POST', body = {}, headers = {}) => fetch(base + '/api/v1/integration' + suffix, {
    method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + secret, 'X-Muvlk-Application': 'test-app', ...headers },
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  });
  const response = await control(); assert.equal(response.status, 201);
  const { data: session } = await response.json(); assert.equal(session.appId, 'test-app');
  assert.equal(response.headers.get('cache-control').startsWith('no-store'), true);
  assert.equal((await control('/sessions/' + session.sessionId, 'GET')).status, 200);
  assert.equal((await control('/sessions', 'POST', {}, { Authorization: 'Bearer invalid' })).status, 401);
  assert.equal((await control('/sessions', 'POST', {}, { Origin: 'https://integration.example' })).status, 403);
  check('compiled Next integration route forwards authenticated operations and rejects browser/invalid credentials');

  for (const roomId of [session.sessionId, session.rendezvousId]) {
    for (const prefix of ['/api/rooms', '/api/v1/rooms']) assert.equal((await fetch(base + prefix + '?roomId=' + encodeURIComponent(roomId))).status, 404);
    const join = await fetch(base + '/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify({ action: 'join', roomId }) });
    assert.equal(join.status, 400);
    assert.equal((await fetch(base + '/api/v1/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customCode: roomId }) })).status, 400);
  }
  check('both public room APIs reject integration IDs, namespace registration and public joins');

  const roomResponse = await fetch(base + '/api/v1/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Standard regression room' }) });
  assert.equal(roomResponse.status, 201); const room = await roomResponse.json();
  for (const field of ['roomId', 'hostUrl', 'roomUrl', 'embedUrl', 'manageToken', 'qrCode']) assert.ok(room[field]);
  assert.equal((await fetch(base + '/api/rooms?roomId=' + room.roomId)).status, 200);
  const joined = await fetch(base + '/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify({ action: 'join', roomId: room.roomId }) });
  assert.equal(joined.status, 200); assert.ok((await joined.json()).secret);
  check('standard room creation, lookup, joining and legacy response fields remain available');

  let limited;
  for (let i = 0; i < 125; i++) {
    const response = await control('/sessions/' + session.sessionId, 'GET');
    if (response.status === 429 && response.headers.has('x-ratelimit-limit')) { limited = response; break; }
    await response.arrayBuffer();
  }
  assert.ok(limited); assert.equal((await limited.json()).error.code, 'rate_limited');
  assert.equal(limited.headers.get('cache-control').startsWith('no-store'), true);
  assert.equal((await fetch(base + '/api/rooms?roomId=' + room.roomId)).status, 200);
  check('integration middleware limiting retains its JSON contract and a separate standard request budget');
  await fs.writeFile(path.join(folder, 'result.json'), JSON.stringify({ passed: true, checks }, null, 2));
  console.log('Compiled route checks: ' + checks.length + ' passed, 0 failed');
} catch (error) {
  await fs.writeFile(path.join(folder, 'result.json'), JSON.stringify({ passed: false, checks, error: error.message }, null, 2));
  throw error;
} finally {
  for (const child of children) if (child.exitCode === null) {
    const exited = new Promise(resolve => child.once('exit', resolve)); child.kill(); await exited;
  }
}
