import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';
import { startExample } from '../examples/gharwork/server.mjs';
import { participant } from './storage-harness.mjs';
const output = await fs.mkdtemp(path.resolve('../../artifacts/sdk-phase3-hybrid-'));
const profile = path.join(output, 'customer-profile'), providerProfile = path.join(output, 'provider-profile');
const example = await startExample({ ttlSeconds: 300, grantTtlSeconds: 180, storageFile: path.join(output, 'history.json') });
let customer = await chromium.launchPersistentContext(profile, { channel: 'chrome', headless: true });
const provider = await chromium.launchPersistentContext(providerProfile, { channel: 'chrome', headless: true });
const checks = [];
const check = async (name, operation) => { await operation(); checks.push(name); console.log('PASS: ' + name); };
try {
  const a = await participant(customer, example, 'customer', 'hybrid'), b = await participant(provider, example, 'provider', 'hybrid');
  await b.evaluate(() => h.api('/api/accept', {})); await a.evaluate(() => h.client.connect()); await b.evaluate(() => h.client.connect());
  await expect.poll(() => a.evaluate(() => h.client.connectedPeerIds.length), { timeout: 15000 }).toBe(1);
  assert.equal((await a.evaluate(async () => { const receipt = h.client.sendText(h.client.connectedPeerIds[0], 'Before restart'); await receipt.completion; return receipt.persistence; })).status, 'synced');
  const oldKey = await a.evaluate(() => h.identity.enrollment.encryptionPublicKey);
  await a.evaluate(() => h.client.disconnect()); await customer.setOffline(true);
  await check('network-offline hybrid writes ciphertext durably and exposes failed upload with localSaved=true', async () => {
    const result = await a.evaluate(async () => {
      const before = h.calls, s = h.access.sessions.at(-1), recipient = s.devices.find(d => d.participantId === 'ahmed');
      const receipt = await h.client.history.saveOfflineText(s.sessionId, recipient.peerId, 'Stored while network offline', { cachedAuthorization: true });
      return { receipt, calls: h.calls - before, history: await h.client.history.load({ localOnly: true, cachedAuthorization: true }) };
    }); assert.equal(result.receipt.status, 'failed'); assert.equal(result.receipt.localSaved, true); assert.equal(result.calls, 3);
    assert.ok(result.history.messages.some(m => m.text === 'Stored while network offline'));
    assert.equal(example.history.snapshot().records.length, 2);
  });
  await check('unsynchronized local messages are not deleted without explicit discard approval', async () => {
    assert.equal(await a.evaluate(async () => { try { await h.client.history.deleteLocal({ cachedAuthorization: true }); return false; } catch (error) { return error.code === 'unsynchronized_history'; } }), true);
  });
  await customer.setOffline(false);
  await check('lost upload responses retry at most three times and keep one idempotent external copy per device', async () => {
    const beforeRows = example.history.snapshot().records.length;
    const result = await a.evaluate(async () => {
      h.interrupt = true; const before = h.calls, s = h.access.sessions.at(-1);
      const receipt = await h.client.history.saveOfflineText(s.sessionId, s.devices.find(d => d.participantId === 'ahmed').peerId, 'Upload response was interrupted');
      h.interrupt = false; return { receipt, attempts: h.calls - before };
    }); assert.equal(result.receipt.status, 'failed'); assert.equal(result.receipt.localSaved, true); assert.equal(result.attempts, 3);
    assert.equal(example.history.snapshot().records.length, beforeRows + 2);
  });
  await a.evaluate(async () => { h.client.destroy(); await h.client.history.close(); h.vault.lock(); });
  await customer.close(); customer = await chromium.launchPersistentContext(profile, { channel: 'chrome', headless: true });
  const restored = await participant(customer, example, 'customer', 'hybrid', { restore: true });
  await check('actual Chrome process restart restores the approved identity and durable unsynchronized outbox', async () => {
    assert.equal(await restored.evaluate(() => h.identity.enrollment.encryptionPublicKey), oldKey);
    const local = await restored.evaluate(() => h.client.history.load({ localOnly: true })); assert.equal(local.messages.length, 3);
    assert.equal(local.messages.filter(m => m.persistence === 'failed').length, 2);
  });
  await check('fresh authorization resumes interrupted sync and recipient decrypts offline history without live ACK claims', async () => {
    const synced = await restored.evaluate(() => h.client.history.sync()); assert.equal(synced.uploaded, 2); assert.equal(synced.pending, 0);
    const again = await restored.evaluate(() => h.client.history.sync()); assert.equal(again.uploaded, 0); assert.equal(again.pending, 0);
    assert.equal(example.history.snapshot().records.length, 6);
    const receiver = await b.evaluate(() => h.client.history.load()); assert.equal(receiver.messages.length, 3);
    assert.ok(receiver.messages.some(m => m.text === 'Stored while network offline'));
    assert.equal(await b.evaluate(() => h.messages.length), 1);
  });
  await check('conflicting ciphertext under an existing scoped message ID is rejected without overwriting storage', async () => {
    const envelope = example.history.snapshot().records.find(r => r.envelope.copy === 'sender').envelope;
    assert.equal(await restored.evaluate(async envelope => {
      const changed = { ...envelope, ciphertext: (envelope.ciphertext[0] === 'A' ? 'B' : 'A') + envelope.ciphertext.slice(1) };
      try { await h.realAdapter.save(h.access.scope, [changed], h.access, new AbortController().signal); return false; } catch (error) { return error.code === 'storage_http_409'; }
    }, envelope), true);
    assert.equal(example.history.snapshot().records.length, 6);
  });
  await check('more than one upload batch reports the complete pending count and drains without duplicates', async () => {
    const result = await restored.evaluate(async () => {
      h.block = true;
      const s = h.access.sessions.at(-1), peer = s.devices.find(d => d.participantId === 'ahmed').peerId;
      for (let i = 0; i < 27; i++) await h.client.history.saveOfflineText(s.sessionId, peer, 'Bounded batch ' + i, { cachedAuthorization: true });
      const before = await h.client.history.pendingCount(); h.block = false;
      const first = await h.client.history.sync(), second = await h.client.history.sync();
      return { before, first, second };
    });
    assert.equal(result.before, 27); assert.equal(result.first.uploaded, 25); assert.equal(result.first.pending, 2);
    assert.equal(result.second.uploaded, 2); assert.equal(result.second.pending, 0);
    assert.equal(example.history.snapshot().records.length, 60);
  });
  await check('lost vault keys require explicit backend revocation/reset and cannot recover old history', async () => {
    const result = await restored.evaluate(async () => {
      h.client.destroy(); await h.client.history.close(); h.vault.lock();
      const key = JSON.stringify([h.scope.appId, h.scope.accountId, h.scope.participantId, h.scope.deviceId, h.scope.origin]);
      const db = await new Promise(r => { const req = indexedDB.open('muvlk-sdk-v1'); req.onsuccess = () => r(req.result); });
      await new Promise(r => { const tx = db.transaction('vaults', 'readwrite'); tx.objectStore('vaults').delete(key); tx.oncomplete = r; }); db.close();
      const errors = [];
      for (const fn of [() => h.sdk.DeviceVault.unlock(h.scope, 'test-only safe vault unlock phrase'), () => h.sdk.DeviceVault.create(h.scope, 'test-only safe vault unlock phrase')]) { try { await fn(); errors.push('unsafe'); } catch (error) { errors.push(error.code); } }
      await h.api('/api/reenroll', { deviceId: 'phone' });
      h.vault = await h.sdk.DeviceVault.reset(h.scope, 'test-only safe vault unlock phrase', 'backend-revoked-device-and-approved-reenrollment'); h.identity = h.vault.identity;
      await h.api('/api/authorize', h.identity.enrollment);
      const history = new h.sdk.MessageHistory({ mode: 'external', vault: h.vault, conversationId: 'booking_001', authorize: h.authorize, adapter: new h.sdk.HttpEncryptedStorageAdapter('/api/history') }, () => {});
      const page = await history.load(); await history.close(); return { errors, oldHistoryFailures: page.failures.length, newPublicKey: h.identity.enrollment.encryptionPublicKey };
    }); assert.deepEqual(result.errors, ['vault_missing', 'vault_exists']); assert.notEqual(result.newPublicKey, oldKey); assert.equal(result.oldHistoryFailures, 30);
  });
  await fs.writeFile(path.join(output, 'result.json'), JSON.stringify({ passed: true, checks, realChromeRestart: true, realNetworkOffline: true, boundedRetries: 3 }, null, 2));
  console.log(`Hybrid browser checks: ${checks.length} passed. ${output}`);
} catch (error) { await fs.writeFile(path.join(output, 'result.json'), JSON.stringify({ passed: false, checks, error: error.message }, null, 2)); throw error; }
finally { await customer.close(); await provider.close(); await example.close(); }
