import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';
import { startExample } from '../examples/gharwork/server.mjs';
import { participant } from './storage-harness.mjs';
const output = await fs.mkdtemp(path.resolve('../../artifacts/sdk-phase3-security-'));
const checks = [], contexts = [], examples = [];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const check = async (name, operation) => { await operation(); checks.push(name); console.log('PASS: ' + name); };
const linked = page => expect.poll(() => page.evaluate(() => h.client.connectedPeerIds.length), { timeout: 15000 }).toBe(1);
const send = (page, text) => page.evaluate(async text => { const r = h.client.sendText(h.client.connectedPeerIds[0], text); return { live: await r.completion, storage: await r.persistence }; }, text);
async function pair(mode, options = {}) {
  const example = await startExample({ ttlSeconds: 300, grantTtlSeconds: 180, storageFile: path.join(output, `${examples.length}.json`), ...options }); examples.push(example);
  const ca = await browser.newContext(), cb = await browser.newContext(); contexts.push(ca, cb);
  const a = await participant(ca, example, 'customer', mode), b = await participant(cb, example, 'provider', mode);
  await b.evaluate(() => h.api('/api/accept', {})); await a.evaluate(() => h.client.connect()); await b.evaluate(() => h.client.connect()); await linked(a); await linked(b);
  return { example, a, b };
}
try {
  const { example, a, b } = await pair('hybrid');
  assert.equal((await send(a, 'Long-lived encrypted historical text')).storage.status, 'synced');
  const expiredAccess = await a.evaluate(() => h.access);
  const expiryTime = expiredAccess.expiresAt + 1000;
  await check('local IndexedDB and developer file contain ciphertext, never message text or raw private keys', async () => {
    const local = await a.evaluate(async () => { const db = await new Promise(r => { const req = indexedDB.open('muvlk-sdk-v1'); req.onsuccess = () => r(req.result); }); const rows = await new Promise(r => { const req = db.transaction('messages').objectStore('messages').getAll(); req.onsuccess = () => r(req.result); }); db.close(); return JSON.stringify(rows); });
    assert.equal(local.includes('Long-lived encrypted historical text'), false);
    const external = await fs.readFile(path.join(output, '0.json'), 'utf8'); assert.equal(external.includes('Long-lived encrypted historical text'), false); assert.equal(external.includes('encryptionKey'), false);
  });
  await check('history backend rejects missing credentials, foreign accounts/conversations, wrong devices and proof replay', async () => {
    const results = await a.evaluate(async () => {
      const scope = h.access.scope, failures = [];
      const calls = [
        () => h.api('/api/history/list', { scope, query: {} }),
        () => h.api('/api/history/list', { scope: { ...scope, accountId: 'ahmed-account' }, query: {} }, undefined, { 'X-Muvlk-History': h.access.token }),
        () => h.api('/api/history/list', { scope: { ...scope, conversationId: 'other-booking' }, query: {} }, undefined, { 'X-Muvlk-History': h.access.token }),
        () => h.api('/api/history/authorize', h.signed),
        () => h.api('/api/history/challenge', { scope, enrollment: { ...h.identity.enrollment, encryptionPublicKey: 'a'.repeat(43) } }),
      ];
      for (const call of calls) { try { await call(); failures.push(false); } catch { failures.push(true); } } return failures;
    }); assert.deepEqual(results, [true, true, true, true, true]);
    assert.equal((await fetch(example.origin + '/api/history/list', { method: 'POST', headers: { Origin: example.origin, 'Content-Type': 'application/json' }, body: '{}' })).status, 401);
  });
  await check('ciphertext schemas reject plaintext fields, malformed metadata and oversized requests', async () => {
    assert.equal(await a.evaluate(async () => {
      const scope = h.access.scope;
      try { await h.api('/api/history/save', { scope, envelopes: [{ text: 'Forbidden plaintext' }] }, undefined, { 'X-Muvlk-History': h.access.token }); return false; } catch (error) { return error.status === 400; }
    }), true);
    assert.equal(await a.evaluate(async () => {
      try { await h.api('/api/history/save', { scope: h.access.scope, envelopes: ['x'.repeat(150000)] }, undefined, { 'X-Muvlk-History': h.access.token }); return false; } catch (error) { return error.status === 413; }
    }), true);
  });
  await check('external pagination has opaque scoped cursors and idempotent writes do not duplicate history', async () => {
    for (let i = 0; i < 7; i++) assert.equal((await send(a, 'page-' + i)).storage.status, 'synced');
    const result = await a.evaluate(async () => {
      const first = await h.client.history.load({ limit: 3 }), second = await h.client.history.load({ limit: 3, cursor: first.cursor }), third = await h.client.history.load({ limit: 3, cursor: second.cursor });
      const db = await new Promise(r => { const req = indexedDB.open('muvlk-sdk-v1'); req.onsuccess = () => r(req.result); });
      const row = await new Promise(r => { const req = db.transaction('messages').objectStore('messages').getAll(); req.onsuccess = () => r(req.result[0]); }); db.close();
      const duplicate = await h.realAdapter.save(h.access.scope, [row.envelope], h.access, new AbortController().signal);
      return { ids: [...first.messages, ...second.messages, ...third.messages].map(m => m.id), duplicate, cursor: first.cursor };
    }); assert.equal(result.ids.length, 8); assert.equal(new Set(result.ids).size, 8); assert.equal(result.duplicate.inserted, false); assert.ok(result.cursor.includes('.'));
  });
  await check('corrupted local ciphertext is reported as undecryptable without overwriting history', async () => {
    await a.evaluate(async () => {
      const db = await new Promise(r => { const req = indexedDB.open('muvlk-sdk-v1'); req.onsuccess = () => r(req.result); });
      const tx = db.transaction('messages', 'readwrite'), req = tx.objectStore('messages').getAll();
      await new Promise(r => { req.onsuccess = () => { h.originalRow = req.result[0]; const row = structuredClone(h.originalRow); row.envelope.ciphertext = (row.envelope.ciphertext[0] === 'A' ? 'B' : 'A') + row.envelope.ciphertext.slice(1); tx.objectStore('messages').put(row); }; tx.oncomplete = r; }); db.close();
    });
    assert.equal((await a.evaluate(() => h.client.history.load({ localOnly: true }))).failures.length, 1);
    await a.evaluate(async () => { const db = await new Promise(r => { const req = indexedDB.open('muvlk-sdk-v1'); req.onsuccess = () => r(req.result); }); await new Promise(r => { const tx = db.transaction('messages', 'readwrite'); tx.objectStore('messages').put(h.originalRow); tx.oncomplete = r; }); db.close(); });
  });
  await check('quota failures report failed persistence while keeping live delivery distinct', async () => {
    const receipt = await a.evaluate(async () => {
      const original = IDBObjectStore.prototype.add;
      IDBObjectStore.prototype.add = function (...args) { if (this.name === 'messages') throw new DOMException('Test quota', 'QuotaExceededError'); return original.apply(this, args); };
      try { const r = h.client.sendText(h.client.connectedPeerIds[0], 'Quota failure text'); return { live: await r.completion, stored: await r.persistence }; }
      finally { IDBObjectStore.prototype.add = original; }
    }); assert.equal(receipt.live.status, 'delivered'); assert.equal(receipt.stored.status, 'failed'); assert.equal(receipt.stored.reason, 'storage_quota');
  });
  await check('unavailable IndexedDB fails explicitly and does not switch to ephemeral mode', async () => {
    assert.equal(await a.evaluate(async () => { const original = indexedDB; Object.defineProperty(window, 'indexedDB', { configurable: true, value: undefined });
      try { await h.sdk.DeviceVault.unlock(h.scope, 'test-only safe vault unlock phrase'); return false; } catch (error) { return error.code === 'storage_unavailable'; }
      finally { Object.defineProperty(window, 'indexedDB', { configurable: true, value: original }); }
    }), true);
  });
  const retention = await pair('hybrid', { retentionSeconds: 1 });
  await check('retention expiration removes local and external ciphertext history', async () => {
    assert.equal((await send(retention.a, 'Short retained message')).storage.status, 'synced');
    await new Promise(r => setTimeout(r, 1200));
    assert.equal((await retention.a.evaluate(() => h.client.history.load({ localOnly: true }))).messages.length, 0);
    assert.equal((await retention.b.evaluate(() => h.client.history.load())).messages.length, 0);
    assert.equal(retention.example.history.snapshot().records.length, 0);
  });
  const external = await pair('external');
  await check('external failed persistence retries identical encrypted IDs without claiming live delivery', async () => {
    await external.a.evaluate(() => { h.block = true; });
    const first = await send(external.a, 'Retry encrypted external record');
    assert.equal(first.live.status, 'delivered'); assert.equal(first.storage.status, 'failed');
    assert.equal(await external.a.evaluate(() => h.client.history.pendingCount()), 1);
    const retry = await external.a.evaluate(async id => { h.block = false; return h.client.history.retryFailed(id); }, first.storage.id);
    assert.equal(retry.id, first.storage.id); assert.equal(retry.status, 'synced');
    assert.equal(await external.a.evaluate(() => h.client.history.pendingCount()), 0);
    assert.equal(external.example.history.snapshot().records.length, 2);
  });
  await check('late external history responses cannot release plaintext after logout even if an adapter ignores cancellation', async () => {
    assert.equal(await external.a.evaluate(async () => {
      let start; const started = new Promise(resolve => { start = resolve; });
      let release;
      const adapter = { version: 2, save: (...args) => h.realAdapter.save(...args), delete: (...args) => h.realAdapter.delete(...args), close: async () => {}, list: async (...args) => {
        const page = await h.realAdapter.list(...args); start(); await new Promise(resolve => { release = resolve; }); return page;
      } };
      const history = new h.sdk.MessageHistory({ mode: 'external', vault: h.vault, conversationId: 'booking_001', authorize: h.authorize, adapter }, () => {});
      const result = history.load().then(() => false, () => true);
      await started; await history.close(); release(); return result;
    }), true);
  });
  await check('authorization expiring during an external read prevents history release', async () => {
    assert.equal(await external.a.evaluate(async () => {
      const adapter = { version: 2, save: (...args) => h.realAdapter.save(...args), delete: (...args) => h.realAdapter.delete(...args), close: async () => {}, list: async (...args) => {
        const page = await h.realAdapter.list(...args); await new Promise(resolve => setTimeout(resolve, 1200)); return page;
      } };
      const history = new h.sdk.MessageHistory({ mode: 'external', vault: h.vault, conversationId: 'booking_001', authorize: async (...args) => ({ ...await h.authorize(...args), expiresAt: Date.now() + 1000 }), adapter }, () => {});
      try { await history.load(); return false; } catch (error) { return error.code === 'history_authorization_expired'; } finally { await history.close(); }
    }), true);
  });
  await check('local history scopes remain isolated and invalid storage configurations fail explicitly', async () => {
    assert.deepEqual(await a.evaluate(async () => {
      const errors = [];
      for (const config of [ { mode: 'hybrid', adapter: { version: 2 } }, { mode: 'unknown' }, { mode: 'local', extra: true } ]) {
        try { new h.sdk.MessageHistory({ vault: h.vault, conversationId: 'booking_001', authorize: h.authorize, ...config }, () => {}); errors.push(false); } catch { errors.push(true); }
      }
      const scope = { ...h.scope, accountId: 'other-account' }, other = await h.sdk.DeviceVault.create(scope, 'test-only safe vault unlock phrase');
      const history = new h.sdk.MessageHistory({ mode: 'local', vault: other, conversationId: 'booking_001', authorize: h.authorize }, () => {});
      try { await history.load(); errors.push(false); } catch { errors.push(true); }
      await history.close(); other.lock(); return errors;
    }), [true, true, true, true]);
  });
  const local = await pair('local');
  await check('IndexedDB pagination returns every retained local message once and explicit deletion clears the scoped history', async () => {
    for (let i = 0; i < 5; i++) assert.equal((await send(local.a, 'Local page ' + i)).storage.status, 'local');
    const ids = await local.a.evaluate(async () => {
      const ids = []; let cursor;
      do { const page = await h.client.history.load({ limit: 2, ...(cursor ? { cursor } : {}) }); ids.push(...page.messages.map(m => m.id)); cursor = page.cursor; } while (cursor);
      await h.client.history.deleteLocal(); return { ids, remaining: (await h.client.history.load()).messages.length };
    }); assert.equal(ids.ids.length, 5); assert.equal(new Set(ids.ids).size, 5); assert.equal(ids.remaining, 0);
  });
  await check('expired history credentials are rejected while fresh authorization decrypts messages past live expiry', async () => {
    // Other checks above run during this wait; no live replay policy or clock is changed.
    const wait = Math.max(0, expiryTime - Date.now()); if (wait) await new Promise(r => setTimeout(r, wait));
    assert.equal(await a.evaluate(async access => {
      try { await h.api('/api/history/list', { scope: access.scope, query: {} }, undefined, { 'X-Muvlk-History': access.token }); return false; } catch (error) { return error.status === 403; }
    }, expiredAccess), true);
    const history = await a.evaluate(() => h.client.history.load()); assert.ok(history.messages.some(m => m.text === 'Long-lived encrypted historical text'));
  });
  await check('session ending preserves history but stops offline message creation; revocation denies fresh history reads', async () => {
    await b.evaluate(() => h.api('/api/end', {}));
    assert.ok((await a.evaluate(() => h.client.history.load())).messages.length);
    assert.equal(await a.evaluate(async () => { try { await h.client.history.saveOfflineText(h.access.sessions[0].sessionId, h.access.sessions[0].devices.find(d => d.participantId === 'ahmed').peerId, 'Unauthorized offline'); return false; } catch { return true; } }), true);
    await example.history.revoke('ali'); assert.equal(await a.evaluate(async () => { try { await h.client.history.load(); return false; } catch { return true; } }), true);
    await example.history.deleteConversation(); assert.equal(await b.evaluate(async () => { try { await h.client.history.load(); return false; } catch { return true; } }), true);
  });
  await fs.writeFile(path.join(output, 'result.json'), JSON.stringify({ passed: true, checks, realIndexedDB: true, realWebRTC: true, actualExpirationWait: true, syntheticQuotaFailure: true }, null, 2));
  console.log(`Storage security browser checks: ${checks.length} passed. ${output}`);
} catch (error) { await fs.writeFile(path.join(output, 'result.json'), JSON.stringify({ passed: false, checks, error: error.message }, null, 2)); throw error; }
finally { for (const context of contexts) await context.close(); await browser.close(); for (const example of examples) await example.close(); }
