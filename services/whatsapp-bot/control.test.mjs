import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { randomBytes } from 'node:crypto';

const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'muvlk-admin-security-'));
process.env.MUVLK_BOT_SETTINGS_FILE = path.join(folder, 'settings.json');
process.env.WHATSAPP_CONTROL_PASSWORD = randomBytes(24).toString('hex');
delete process.env.WHATSAPP_CONTROL_ORIGIN;
delete process.env.RENDER_EXTERNAL_URL;
const { createControlServer } = await import('./control.mjs');

test('Admin control authenticates before reading bodies and rejects credential attacks', async () => {
  const server = createControlServer({ status: () => ({ connected: false }), send: () => { throw new Error('No actual delivery allowed'); } });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const request = (route, { method = 'GET', headers = {}, body, leaveOpen = false } = {}) => new Promise((resolve, reject) => {
    const client = http.request({ hostname: '127.0.0.1', port, path: route, method, headers }, response => {
      let raw = '';
      response.on('data', chunk => { raw += chunk; });
      response.on('end', () => { client.destroy(); resolve({ status: response.statusCode, headers: response.headers, raw }); });
    });
    client.setTimeout(2000, () => client.destroy(new Error('Authentication waited for an unauthorized request body')));
    client.on('error', reject);
    if (leaveOpen) client.flushHeaders(); else client.end(body);
  });
  try {
    const health = await request('/healthz', { headers: { Host: 'bot.onrender.com' } });
    assert.equal(health.status, 200);
    assert.deepEqual(JSON.parse(health.raw), { status: 'ok' });
    assert.equal((await request('/healthz', { method: 'HEAD', headers: { Host: 'bot.onrender.com' } })).raw, '');
    assert.equal((await request('/api/control', { headers: { Host: 'bot.onrender.com' } })).status, 403);
    assert.equal((await request('/api/config', { method: 'PUT', headers: { 'Content-Length': '1000000' }, leaveOpen: true })).status, 401);
    assert.equal((await request('/api/send', { method: 'POST', headers: { 'Content-Length': '1000000', Authorization: 'Bearer invalid' }, leaveOpen: true })).status, 401);
    const login = await request('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: process.env.WHATSAPP_CONTROL_PASSWORD }) });
    assert.equal(login.status, 200);
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    assert.match(login.headers['set-cookie'][0], /HttpOnly; SameSite=Strict/);
    assert.equal((await request('/api/control', { headers: { Cookie: cookie } })).status, 200);
    assert.equal((await request('/api/disconnect', { method: 'POST', headers: { Cookie: cookie, Origin: 'https://foreign.invalid' } })).status, 403);
    assert.equal((await request('/api/disconnect', { method: 'POST', headers: { Cookie: cookie, 'Sec-Fetch-Site': 'same-site' } })).status, 403);
    assert.equal((await request('/api/config', { method: 'PUT', headers: { Cookie: cookie, 'Content-Type': 'text/plain' }, body: '{}' })).status, 400);
    assert.equal((await request('/api/config', { method: 'PUT', headers: { Cookie: cookie, 'Content-Length': '20001' }, leaveOpen: true })).status, 413);
    assert.equal((await request('/', { headers: { Host: 'attacker@localhost' } })).status, 403);
    assert.equal((await request('http://user@localhost/')).status, 403);
    assert.equal((await request('/api/logout', { method: 'POST', headers: { Cookie: cookie } })).status, 200);
    assert.equal((await request('/api/control', { headers: { Cookie: cookie } })).status, 401);
    const again = await request('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: process.env.WHATSAPP_CONTROL_PASSWORD }) });
    process.env.WHATSAPP_CONTROL_PASSWORD = randomBytes(24).toString('hex');
    assert.equal((await request('/api/control', { headers: { Cookie: again.headers['set-cookie'][0].split(';')[0] } })).status, 401);
    console.log('PASS: unauthorized streaming bodies, cross-site writes, malformed hosts, non-JSON/oversized bodies, cookie replay and password-change session revocation. No WhatsApp delivery.');
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('Hosted admin panel accepts its platform origin and keeps writes private', async () => {
  process.env.RENDER_EXTERNAL_URL = 'https://bot.onrender.com';
  const server = createControlServer({ status: () => ({ connected: false }) });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    const login = await fetch(base + '/api/login', { method: 'POST', headers: { Host: 'bot.onrender.com', Origin: 'https://bot.onrender.com', 'Content-Type': 'application/json' }, body: JSON.stringify({ password: process.env.WHATSAPP_CONTROL_PASSWORD }) });
    assert.equal(login.status, 200);
    assert.match(login.headers.get('set-cookie'), /; Secure/);
    const denied = await fetch(base + '/api/control', { headers: { Host: 'bot.onrender.com' } });
    assert.equal(denied.status, 401);
    const foreign = await fetch(base + '/api/login', { method: 'POST', headers: { Host: 'bot.onrender.com', Origin: 'https://foreign.example.com', 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(foreign.status, 403);
  } finally {
    delete process.env.RENDER_EXTERNAL_URL;
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});
