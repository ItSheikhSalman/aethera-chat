import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';
import { build } from 'esbuild';
import { startExample } from '../examples/gharwork/server.mjs';
import { participant } from './storage-harness.mjs';

const output = await fs.mkdtemp(path.resolve('../../artifacts/sdk-phase4-storage-hardening-'));
// Isolate this browser build from other agents' shared SDK dist output.
const bundle = path.join(output, 'sdk.js');
await build({ entryPoints: ['src/index.ts'], outfile: bundle, bundle: true, format: 'esm', platform: 'browser', target: 'es2022' });
const source = await fs.readFile(bundle);
const example = await startExample({ ttlSeconds: 300, grantTtlSeconds: 180, storageFile: path.join(output, 'history.json') });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const customer = await browser.newContext(), provider = await browser.newContext();
for (const context of [customer, provider]) await context.route('**/sdk.js', route => route.fulfill({ status: 200, contentType: 'application/javascript', body: source }));
const checks = [];
async function check(name, work) { await work(); checks.push(name); console.log('PASS: ' + name); }
try {
  const a = await participant(customer, example, 'customer', 'hybrid'), b = await participant(provider, example, 'provider', 'hybrid');
  await b.evaluate(() => h.api('/api/accept', {}));
  await a.evaluate(() => h.client.connect()); await b.evaluate(() => h.client.connect());
  await expect.poll(() => a.evaluate(() => h.client.connectedPeerIds.length), { timeout: 15000 }).toBe(1);
  await a.evaluate(async () => {
    const receipt = h.client.sendText(h.client.connectedPeerIds[0], 'Cached before cursor rotation');
    await receipt.completion; await receipt.persistence;
    h.client.disconnect();
    h.authorizations = 0; h.listCalls = []; h.activeLists = 0; h.maxActiveLists = 0; h.listDelay = 0;
    h.failCursor = undefined; h.failWrites = false;
    h.adapter = {
      version: 2,
      save: (...args) => h.failWrites ? Promise.reject(new h.sdk.SdkError('storage_http_503', 'Test outage')) : h.realAdapter.save(...args),
      list: async (...args) => {
        h.listCalls.push(args[1]); h.activeLists++; h.maxActiveLists = Math.max(h.maxActiveLists, h.activeLists);
        try {
          if (h.listDelay) await new Promise(resolve => setTimeout(resolve, h.listDelay));
          if (args[1].cursor && h.failCursor) throw new h.sdk.SdkError(h.failCursor, 'Injected cursor response');
          return await h.realAdapter.list(...args);
        } finally { h.activeLists--; }
      },
      delete: (...args) => h.realAdapter.delete(...args), close: async () => {},
    };
    h.makeHistory = () => new h.sdk.MessageHistory({ mode: 'hybrid', vault: h.vault, conversationId: h.user.conversationId,
      adapter: h.adapter, authorize: (...args) => { h.authorizations++; return h.authorize(...args); } }, event => h.events.push(event));
    h.primary = h.makeHistory();
    h.checkpoint = async value => {
      const scopeKey = JSON.stringify([h.user.appId, h.user.accountId, h.user.conversationId, h.scope.deviceId]);
      const db = await new Promise((resolve, reject) => { const req = indexedDB.open('muvlk-sdk-v1'); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
      try {
        return await new Promise((resolve, reject) => {
          const tx = db.transaction('sync', value === undefined ? 'readonly' : 'readwrite'), store = tx.objectStore('sync');
          let result;
          const request = store.get(scopeKey);
          request.onsuccess = () => { const row = request.result; result = row?.cursor; if (value !== undefined) { row.cursor = value; store.put(row); } };
          tx.oncomplete = () => resolve(result); tx.onabort = () => reject(tx.error);
        });
      } finally { db.close(); }
    };
  });
  await check('explicit expired cursor obtains fresh authorization and preserves encrypted cache/outbox', async () => {
    const result = await a.evaluate(async () => {
      h.failWrites = true;
      const session = h.access.sessions.at(-1), peer = session.devices.find(d => d.participantId === 'ahmed').peerId;
      const pending = await h.primary.saveOfflineText(session.sessionId, peer, 'Durable pending during cursor recovery');
      await h.checkpoint('retired-test-cursor'); h.failCursor = 'storage_cursor_expired';
      const beforeAuth = h.authorizations, beforeList = h.listCalls.length;
      const sync = await h.primary.sync();
      const queries = h.listCalls.slice(beforeList), afterAuth = h.authorizations - beforeAuth;
      h.failCursor = undefined;
      const local = await h.primary.load({ localOnly: true });
      return { pending, sync, queries, afterAuth, checkpoint: await h.checkpoint(), local };
    });
    assert.equal(result.pending.status, 'failed'); assert.equal(result.pending.localSaved, true);
    assert.equal(result.sync.pending, 1); assert.equal(result.sync.failed, 1); assert.equal(result.sync.downloaded, 0);
    assert.equal(result.afterAuth, 2); assert.equal(result.queries.length, 2);
    assert.equal(result.queries[0].cursor, 'retired-test-cursor'); assert.equal(result.queries[1].cursor, undefined);
    assert.notEqual(result.checkpoint, 'retired-test-cursor');
    assert.equal(result.local.messages.length, 2); assert.equal(result.local.failures.length, 0);
    assert.equal(result.local.messages.filter(message => message.persistence === 'failed').length, 1);
  });
  await check('authorization and invalid cursor errors never reset the checkpoint or discard pending data', async () => {
    const results = await a.evaluate(async () => {
      const results = [];
      for (const code of ['storage_http_403', 'storage_cursor_invalid', 'storage_cursor_scope']) {
        await h.checkpoint('preserve-test-cursor'); h.failCursor = code;
        const beforeAuth = h.authorizations, beforeList = h.listCalls.length;
        try { await h.primary.sync(); throw new Error('Rejected cursor was accepted'); }
        catch (error) { if (error.code !== code) throw error; }
        results.push({ code, auth: h.authorizations - beforeAuth, calls: h.listCalls.length - beforeList, cursor: await h.checkpoint(), pending: await h.primary.pendingCount() });
      }
      h.failCursor = undefined; return results;
    });
    for (const result of results) {
      assert.equal(result.auth, 1); assert.equal(result.calls, 1); assert.equal(result.cursor, 'preserve-test-cursor'); assert.equal(result.pending, 1);
    }
    await a.evaluate(async () => { h.failCursor = 'storage_cursor_expired'; await h.primary.sync(); h.failCursor = undefined; h.failWrites = false; });
  });
  await check('independent hybrid controllers serialize synchronization through native Web Locks', async () => {
    const result = await a.evaluate(async () => {
      h.second = h.makeHistory(); h.listDelay = 75; h.maxActiveLists = 0;
      const results = await Promise.all([h.primary.sync(), h.second.sync()]);
      h.listDelay = 0;
      return { locks: Boolean(navigator.locks), results, maxActiveLists: h.maxActiveLists, pending: await h.primary.pendingCount() };
    });
    assert.equal(result.locks, true); assert.equal(result.maxActiveLists, 1); assert.equal(result.pending, 0);
    assert.equal(result.results.reduce((sum, result) => sum + result.uploaded, 0), 1);
    assert.equal(example.history.snapshot().records.length, 4);
  });
  await check('a lock held in another Chrome tab blocks sync until that tab releases it', async () => {
    const lockName = await a.evaluate(() => 'muvlk-history-sync:' + JSON.stringify([h.user.appId, h.user.accountId, h.user.conversationId, h.scope.deviceId]));
    const other = await customer.newPage(); await other.goto(example.origin);
    await other.evaluate(name => {
      window.lockAcquired = false;
      window.lockWork = navigator.locks.request(name, async () => { window.lockAcquired = true; await new Promise(resolve => { window.releaseLock = resolve; }); });
    }, lockName);
    await expect.poll(() => other.evaluate(() => window.lockAcquired)).toBe(true);
    const before = await a.evaluate(() => h.listCalls.length);
    await a.evaluate(() => { h.queuedSyncDone = false; h.queuedSync = h.primary.sync().then(result => { h.queuedSyncDone = true; return result; }); });
    await other.evaluate(() => new Promise(resolve => setTimeout(resolve, 100)));
    assert.equal(await a.evaluate(() => h.queuedSyncDone), false);
    assert.equal(await a.evaluate(() => h.listCalls.length), before);
    await other.evaluate(async () => { window.releaseLock(); await window.lockWork; });
    assert.equal((await a.evaluate(() => h.queuedSync)).pending, 0);
    await other.close();
  });
  await a.evaluate(async () => { await h.primary.close(); await h.second.close(); h.client.destroy(); });
  await b.evaluate(() => h.client.destroy());
  await fs.writeFile(path.join(output, 'result.json'), JSON.stringify({ passed: true, checks, browser: 'Desktop Chrome', nativeWebLocks: true, liveDatabaseEngine: false }, null, 2));
  console.log(`Storage hardening browser checks: ${checks.length} passed. ${output}`);
} catch (error) {
  await fs.writeFile(path.join(output, 'result.json'), JSON.stringify({ passed: false, checks, error: error.message }, null, 2)); throw error;
} finally { await browser.close(); await example.close(); }
