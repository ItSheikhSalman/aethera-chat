import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { DisconnectReason, DEFAULT_CONNECTION_CONFIG } from '@whiskeysockets/baileys';
import { createWhatsAppConnection } from './connection.mjs';

const flush = () => new Promise(resolve => setImmediate(resolve));
async function until(check) {
  const deadline = Date.now() + 1000;
  while (!check()) {
    if (Date.now() > deadline) throw new Error('Test condition timed out');
    await new Promise(resolve => setTimeout(resolve, 5));
  }
}
function fixture(overrides = {}) {
  const clients = [], options = [];
  const connection = createWhatsAppConnection({
    authDir: 'unused-test-auth', loadAuth: async () => ({ state: {}, saveCreds: async () => {} }),
    fetchVersion: async () => ({ version: [2, 3000, 1234567890] }),
    renderQR: async qr => 'data:image/png;base64,' + qr,
    makeSocket: config => {
      options.push(config);
      const client = { ev: new EventEmitter(), ended: false, end() { this.ended = true; } };
      clients.push(client); return client;
    },
    connectionTimeoutMs: 500, retryMs: 10, ...overrides,
  });
  return { connection, clients, options, ready: () => until(() => clients.length > 0) };
}

test('Connect returns immediately and renders a rotating QR with the current web version', async () => {
  const f = fixture();
  try {
    assert.equal(f.connection.connect(), undefined);
    assert.equal(f.connection.status().state, 'connecting');
    await f.ready();
    assert.deepEqual(f.options[0].version, [2, 3000, 1234567890]);
    assert.equal(f.options[0].browser[1], 'Chrome');
    f.clients[0].ev.emit('connection.update', { qr: 'first' }); await flush();
    assert.equal(f.connection.status().state, 'pairing');
    assert.match(f.connection.status().qrImage, /first$/);
    f.clients[0].ev.emit('connection.update', { qr: 'second' }); await flush();
    assert.match(f.connection.status().qrImage, /second$/);
    f.connection.connect(); await flush(); assert.equal(f.clients.length, 1);
  } finally { f.connection.disconnect(); }
});

test('A stalled version fetch is aborted and falls back without blocking QR generation', async () => {
  let signal;
  const f = fixture({ versionTimeoutMs: 10, fetchVersion: options => { signal = options.signal; return new Promise(() => {}); } });
  try {
    f.connection.connect(); await f.ready();
    assert.equal(signal.aborted, true);
    assert.deepEqual(f.options[0].version, DEFAULT_CONNECTION_CONFIG.version);
    f.clients[0].ev.emit('connection.update', { qr: 'fallback' }); await flush();
    assert.equal(f.connection.status().state, 'pairing');
  } finally { f.connection.disconnect(); }
});

test('Disconnect during setup prevents a late socket from reconnecting', async () => {
  let resolveVersion;
  const f = fixture({ fetchVersion: () => new Promise(resolve => { resolveVersion = resolve; }) });
  f.connection.connect(); await until(() => resolveVersion);
  f.connection.disconnect(); resolveVersion({ version: [2, 3000, 123] }); await flush();
  assert.equal(f.clients.length, 0); assert.equal(f.connection.status().state, 'disconnected');
});

test('A late QR cannot replace a connected state or revive a disconnected client', async () => {
  let resolveQR;
  const f = fixture({ renderQR: () => new Promise(resolve => { resolveQR = resolve; }), onConnected: async () => '923001234567' });
  try {
    f.connection.connect(); await f.ready();
    f.clients[0].ev.emit('connection.update', { qr: 'slow' }); await flush();
    f.clients[0].ev.emit('connection.update', { connection: 'open' }); await flush();
    resolveQR('data:image/png;base64,stale'); await flush();
    assert.equal(f.connection.status().state, 'connected'); assert.equal(f.connection.status().qrImage, null);
    assert.equal(f.connection.status().phone, '923001234567');
    f.connection.disconnect(); f.clients[0].ev.emit('connection.update', { qr: 'old-client' }); await flush();
    assert.equal(f.connection.status().state, 'disconnected'); assert.equal(f.connection.status().phone, '');
  } finally { f.connection.disconnect(); }
});

test('Invalid sessions stop retries and are backed up on the next Connect', async () => {
  let archives = 0;
  const f = fixture({ archiveAuth: async () => { archives++; } });
  try {
    f.connection.connect(); await f.ready();
    f.clients[0].ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: DisconnectReason.loggedOut } } } });
    assert.match(f.connection.status().lastError, /fresh QR/);
    await new Promise(resolve => setTimeout(resolve, 25)); assert.equal(f.clients.length, 1);
    f.connection.connect(); await until(() => f.clients.length === 2);
    assert.equal(archives, 1);
    f.clients[1].ev.emit('connection.update', { qr: 'fresh' }); await flush();
    assert.equal(f.connection.status().state, 'pairing'); assert.equal(f.connection.status().lastError, '');
  } finally { f.connection.disconnect(); }
});

test('Fresh QR stops the old socket and preserves its session before starting again', async () => {
  let archives = 0;
  const f = fixture({ archiveAuth: async () => { archives++; } });
  try {
    f.connection.connect(); await f.ready(); f.connection.relink();
    await until(() => f.clients.length === 2);
    assert.equal(f.clients[0].ended, true); assert.equal(archives, 1);
    f.clients[0].ev.emit('connection.update', { connection: 'close' });
    assert.equal(f.connection.status().state, 'connecting');
  } finally { f.connection.disconnect(); }
});

test('Pairing restart waits for credential writes and reuses the saved session', async () => {
  let finishSave, archives = 0;
  const f = fixture({
    loadAuth: async () => ({ state: {}, saveCreds: () => new Promise(resolve => { finishSave = resolve; }) }),
    archiveAuth: async () => { archives++; },
  });
  try {
    f.connection.connect(); await f.ready();
    f.clients[0].ev.emit('creds.update', {}); await until(() => finishSave);
    f.clients[0].ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: DisconnectReason.restartRequired } } } });
    await new Promise(resolve => setTimeout(resolve, 25)); assert.equal(f.clients.length, 1);
    finishSave(); await until(() => f.clients.length === 2); assert.equal(archives, 0);
  } finally { f.connection.disconnect(); }
});

test('Connection failures and missing QR timeouts are visible in the panel', async () => {
  const f = fixture({ connectionTimeoutMs: 30, retryMs: 1000 });
  try {
    f.connection.connect(); await f.ready();
    f.clients[0].ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 408 } } } });
    assert.match(f.connection.status().lastError, /408/);
    f.connection.connect(); await until(() => f.clients.length === 2);
    await until(() => f.connection.status().state === 'disconnected');
    assert.match(f.connection.status().lastError, /in time/); assert.equal(f.clients[1].ended, true);
  } finally { f.connection.disconnect(); }
});

test('QR encoding errors are handled without unhandled event rejections', async () => {
  const f = fixture({ renderQR: async () => { throw new Error('QR rendering failed'); }, retryMs: 1000 });
  try {
    f.connection.connect(); await f.ready(); f.clients[0].ev.emit('connection.update', { qr: 'broken' }); await flush();
    assert.equal(f.connection.status().state, 'disconnected'); assert.match(f.connection.status().lastError, /QR rendering failed/);
  } finally { f.connection.disconnect(); }
});
