import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import http from 'node:http';
import { createSignalingServer } from './server.js';
import { createBotRoutes } from './botRoutes.mjs';
const require = createRequire(import.meta.url), WebSocket = require('ws');

test('Single HTTP listener has no public bot routes and preserves authenticated WebSocket upgrades', async () => {
  let stops = 0;
  const healthToken = 'test-only-'.repeat(8);
  const runtime = { server: http.createServer((req, res) => { res.writeHead(req.headers.authorization === 'Bearer bridge-test' ? 200 : 401); res.end(req.url); }),
    health: () => ({ status: 'ready', initialized: true, authentication: 'authenticated', connected: true, billingReady: true,
      queue: { pending: 0, uncertain: 0 }, storageAvailable: true, diagnostics: [], phone: 'PRIVATE', qrImage: 'SECRET' }) };
  const signal = createSignalingServer({ listen: false, signals: false, beforeClose: async () => { stops++; }, handleHttp: createBotRoutes({ runtime, healthToken }) });
  await new Promise(resolve => signal.httpServer.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + signal.httpServer.address().port;
  const clients = [];
  try {
    for (const route of ['/health', '/healthz']) assert.equal((await fetch(base + route)).status, 200);
    assert.deepEqual(await (await fetch(base + '/health')).json(), { status: 'ok' });
    for (const route of ['/bot', '/bot/', '/bot/health', '/bot/control.js', '/bot/control.css', '/bot/api/login', '/bot/api/control', '/bot/api/send', '/bot/webhook', '/botx/health', '/bot/health?token=secret', '/api/send', '/botwa', '/v1/bot']) {
      for (const method of ['GET', 'POST']) {
        const response = await fetch(base + route, { method, headers: { Authorization: 'Bearer ' + healthToken } });
        assert.equal(response.status, 404, method + ' ' + route);
        assert(!/PRIVATE|SECRET|qrImage|phone/.test(await response.text()));
      }
    }
    const ws = new WebSocket(base.replace('http:', 'ws:') + '/v1', { origin: 'http://localhost:3000' }); clients.push(ws);
    await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
    const reply = new Promise(resolve => ws.once('message', data => resolve(JSON.parse(data))));
    ws.send(JSON.stringify({ type: 'PING', timestamp: Date.now() })); assert.equal((await reply).type, 'PONG');
    for (const route of ['/bot/v1', '/v1?token=forbidden']) {
      await new Promise(resolve => { const denied = new WebSocket(base.replace('http:', 'ws:') + route, { origin: 'http://localhost:3000' }); denied.on('open', () => assert.fail('Unexpected upgrade')); denied.on('error', resolve); });
    }
    const closed = new Promise(resolve => ws.once('close', resolve)); await signal.close(); await closed; assert.equal(stops, 1);
    await signal.close(); assert.equal(stops, 1);
  } finally { clients.forEach(ws => ws.terminate()); await signal.close(); }
});
test('Disabled bot exposes the same generic health and no control routes', async () => {
  const signal = createSignalingServer({ listen: false, signals: false, handleHttp: createBotRoutes() });
  await new Promise(resolve => signal.httpServer.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + signal.httpServer.address().port;
  try { assert.equal((await fetch(base + '/bot/health')).status, 404); assert.equal((await fetch(base + '/bot/api/control')).status, 404); assert.deepEqual(await (await fetch(base + '/health')).json(), { status: 'ok' }); }
  finally { await signal.close(); }
});
