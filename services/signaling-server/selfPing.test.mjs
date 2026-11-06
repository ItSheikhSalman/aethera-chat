import assert from 'node:assert/strict';
import { test } from 'node:test';
import http from 'node:http';
import { selfPingConfig, startSelfPing } from './selfPing.js';
import { createSignalingServer } from './server.js';

const env = { RENDER_EXTERNAL_URL: 'https://muvlk.onrender.com' };
const flush = () => new Promise(resolve => setImmediate(resolve));
function logs() {
  const lines = [];
  return { lines, logger: { log: line => lines.push(line), warn: line => lines.push(line) } };
}

test('Render auto-configuration restores legacy settings with a three-minute default', () => {
  assert.equal(selfPingConfig({}), null);
  assert.equal(selfPingConfig({ ...env, SELF_PING_ENABLED: '0' }), null);
  assert.deepEqual(selfPingConfig(env), { url: env.RENDER_EXTERNAL_URL + '/healthz', intervalMs: 180000 });
  assert.deepEqual(selfPingConfig({ ...env, SELF_PING_URL: 'https://custom.example/healthz/', SELF_PING_INTERVAL_MS: '120000' }), {
    url: 'https://custom.example/healthz', intervalMs: 120000,
  });
  for (const interval of ['NaN', '0', '-1', '59999', '600001', 'Infinity', '180000.5']) {
    assert.equal(selfPingConfig({ ...env, SELF_PING_INTERVAL_MS: interval }).intervalMs, 180000);
  }
});

test('Invalid URLs disable only the ping and never expose configuration secrets', () => {
  for (const url of ['not-a-url', 'http://example.com', 'https://user:SECRET@example.com', 'https://example.com/?token=SECRET', 'https://example.com/#SECRET', 'https://example.com/admin']) {
    const log = logs();
    const stop = startSelfPing({ env: { SELF_PING_URL: url }, logger: log.logger, fetchImpl: () => assert.fail('Unexpected request') });
    stop();
    assert.match(log.lines[0], /Disabled/);
    assert(!log.lines.join('').includes('SECRET'));
  }
});

test('Pings immediately and every three minutes, releases bodies and stops cleanly', async t => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const log = logs(), requests = [];
  let released = 0;
  const stop = startSelfPing({ env, logger: log.logger, fetchImpl: async (url, options) => {
    requests.push({ url, options });
    return { ok: true, status: 200, body: { cancel: async () => { released++; } } };
  } });
  try {
    await flush();
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, env.RENDER_EXTERNAL_URL + '/healthz');
    assert.equal(requests[0].options.redirect, 'error');
    assert.equal(requests[0].options.cache, 'no-store');
    assert.equal(requests[0].options.headers['user-agent'], 'muvlk-self-ping');
    t.mock.timers.tick(179999); await flush(); assert.equal(requests.length, 1);
    t.mock.timers.tick(1); await flush(); assert.equal(requests.length, 2);
    assert.equal(released, 2);
    stop(); stop();
    t.mock.timers.tick(600000); await flush(); assert.equal(requests.length, 2);
    assert.match(log.lines.join('\n'), /Health ping OK/);
  } finally { stop(); }
});

test('HTTP and network failures retry on the next interval without leaking errors', async t => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const log = logs(); let calls = 0;
  const stop = startSelfPing({ env, logger: log.logger, fetchImpl: async () => {
    calls++;
    if (calls === 1) throw new Error('SECRET network details');
    return new Response('', { status: calls === 2 ? 503 : 200 });
  } });
  try {
    await flush();
    t.mock.timers.tick(180000); await flush();
    t.mock.timers.tick(180000); await flush();
    assert.equal(calls, 3);
    assert.match(log.lines.join('\n'), /HTTP 503/);
    assert.match(log.lines.join('\n'), /Health ping OK/);
    assert(!log.lines.join('').includes('SECRET'));
  } finally { stop(); }
});

test('Hung requests abort after 30 seconds and later intervals recover', async t => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const log = logs(); let signal, calls = 0;
  const stop = startSelfPing({ env, logger: log.logger, fetchImpl: async (_url, options) => {
    calls++;
    if (calls > 1) return new Response('');
    signal = options.signal;
    return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true }));
  } });
  try {
    t.mock.timers.tick(29999); assert.equal(signal.aborted, false);
    t.mock.timers.tick(1); await flush(); assert.equal(signal.aborted, true);
    t.mock.timers.tick(150000); await flush(); assert.equal(calls, 2);
  } finally { stop(); }
});

test('Requests cannot overlap and shutdown aborts an in-flight ping', async t => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  let calls = 0, signal, finish;
  const log = logs();
  const stop = startSelfPing({ env, logger: log.logger, fetchImpl: (_url, options) => {
    calls++; signal = options.signal;
    return new Promise(resolve => { finish = resolve; });
  } });
  t.mock.timers.tick(360000); await flush(); assert.equal(calls, 1);
  stop(); assert.equal(signal.aborted, true);
  finish(new Response('')); await flush();
  t.mock.timers.tick(360000); await flush(); assert.equal(calls, 1);
  assert.equal(log.lines.length, 1);
});

test('Server starts pings only after listening and cancels them on close', async t => {
  const previous = { ...process.env };
  Object.assign(process.env, env, { SELF_PING_URL: '', SELF_PING_ENABLED: '1', MUVLK_INTEGRATION_ENABLED: '0' });
  let calls = 0, signal;
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    calls++; signal = options.signal;
    return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true }));
  });
  const server = createSignalingServer({ listen: false, signals: false });
  try {
    assert.equal(calls, 0);
    await new Promise(resolve => server.httpServer.listen(0, '127.0.0.1', resolve));
    assert.equal(calls, 1);
    const health = await new Promise((resolve, reject) => {
      http.get(`http://127.0.0.1:${server.httpServer.address().port}/healthz`, response => {
        let body = ''; response.on('data', chunk => { body += chunk; });
        response.on('end', () => resolve({ status: response.statusCode, cache: response.headers['cache-control'], body: JSON.parse(body) }));
      }).on('error', reject);
    });
    assert.equal(health.status, 200); assert.equal(health.body.status, 'ok'); assert.equal(health.cache, 'no-store');
    await server.close(); assert.equal(signal.aborted, true);
  } finally {
    await server.close();
    for (const key of Object.keys(process.env)) if (!(key in previous)) delete process.env[key];
    Object.assign(process.env, previous);
  }
});
