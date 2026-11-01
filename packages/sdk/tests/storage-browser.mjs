import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';
import { startExample } from '../examples/gharwork/server.mjs';
const output = await fs.mkdtemp(path.resolve('../../artifacts/sdk-phase3-storage-'));
const checks = [], contexts = [], examples = [];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
async function setup(example, role, mode, context) {
  context ||= await browser.newContext(); if (!contexts.includes(context)) contexts.push(context);
  const page = await context.newPage(); await page.goto(example.origin);
  await page.evaluate(async ({ role, mode }) => {
    const sdk = await import('/sdk.js');
    const api = async (url, body, signal, headers = {}) => {
      const response = await fetch(url, { method: body === undefined ? 'GET' : 'POST', signal, headers: { 'Content-Type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
      const value = await response.json(); if (!response.ok) throw Object.assign(new Error(value.error), { status: response.status }); return value;
    };
    const user = await api('/api/login', { user: role });
    const h = { sdk, api, user, mode, received: [], storage: [] };
    h.scope = { version: 1, appId: user.appId, accountId: user.accountId, participantId: user.participantId, deviceId: 'phone', origin: location.origin };
    if (mode !== 'ephemeral') {
      try { h.vault = await sdk.DeviceVault.unlock(h.scope, 'test-only strong vault passphrase'); }
      catch (error) { if (error.code !== 'vault_missing') throw error; h.vault = await sdk.DeviceVault.create(h.scope, 'test-only strong vault passphrase'); }
      h.identity = h.vault.identity;
    } else h.identity = await sdk.DeviceIdentity.generate(user.participantId, 'phone', location.origin);
    h.historyAuthorize = async (scope, enrollment, signal) => {
      const challenge = await api('/api/history/challenge', { scope, enrollment }, signal);
      const proof = Uint8Array.from(atob(challenge.proof.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
      const signature = await h.identity.signProof(proof);
      const result = await api('/api/history/authorize', { scope, enrollment, challenge: challenge.challenge, signature }, signal); h.access = result; return result;
    };
    h.adapter = mode === 'external' || mode === 'hybrid' ? new sdk.HttpEncryptedStorageAdapter('/api/history') : undefined;
    h.client = new sdk.MuvlkClient({ enabled: true, appId: user.appId, signalingUrl: user.signalingUrl, identity: h.identity,
      authorize: (e, signal) => api('/api/authorize', e, signal), fetchSession: (_id, signal) => api('/api/session', undefined, signal), iceServers: [],
      ...(mode === 'ephemeral' ? {} : { storage: { mode, vault: h.vault, conversationId: user.conversationId, authorize: h.historyAuthorize, ...(h.adapter ? { adapter: h.adapter } : {}) } }),
    });
    h.client.on('message', value => h.received.push(value)); h.client.on('persistence', value => h.storage.push(value));
    window.h = h;
  }, { role, mode }); return page;
}
const linked = page => expect.poll(() => page.evaluate(() => h.client.connectedPeerIds.length), { timeout: 15000 }).toBe(1);
const check = async (name, operation) => { await operation(); checks.push(name); console.log('PASS: ' + name); };
try {
  for (const mode of ['ephemeral', 'local', 'external', 'hybrid']) {
    const example = await startExample({ ttlSeconds: 300, grantTtlSeconds: 120, storageFile: path.join(output, `${mode}.json`) }); examples.push(example);
    const a = await setup(example, 'customer', mode), b = await setup(example, 'provider', mode);
    await b.evaluate(() => h.api('/api/accept', {})); await a.evaluate(() => h.client.connect()); await b.evaluate(() => h.client.connect()); await linked(a); await linked(b);
    await check(`${mode}: real WebRTC encrypted text retains recipient delivery semantics`, async () => {
      const receipt = await a.evaluate(async mode => {
        const r = h.client.sendText(h.client.connectedPeerIds[0], `Private ${mode} history`); h.id = r.id;
        return { live: await r.completion, storage: r.persistence ? await r.persistence : undefined };
      }, mode);
      assert.equal(receipt.live.status, 'delivered');
      if (mode !== 'ephemeral') assert.equal(receipt.storage.status, mode === 'local' ? 'local' : 'synced');
      await expect.poll(() => b.evaluate(() => h.received.length)).toBe(1);
      if (mode === 'ephemeral') { assert.equal(example.history.snapshot().records.length, 0); assert.equal(await a.evaluate(() => h.client.history), undefined); }
    });
    if (mode === 'ephemeral') await check('ephemeral: browser refresh has no SDK database, retained messages or restored keys', async () => {
      const oldKey = await a.evaluate(() => h.identity.enrollment.encryptionPublicKey);
      await a.evaluate(() => h.client.destroy()); await a.reload();
      assert.equal(await a.evaluate(async () => (await indexedDB.databases()).some(db => db.name === 'muvlk-sdk-v1')), false);
      assert.equal(await a.evaluate(() => window.h), undefined);
      const fresh = await setup(example, 'customer', mode, a.context());
      assert.notEqual(await fresh.evaluate(() => h.identity.enrollment.encryptionPublicKey), oldKey);
      assert.equal(await fresh.evaluate(() => h.client.history), undefined); await fresh.close();
    });
    if (mode !== 'ephemeral') {
      await check(`${mode}: authorized encrypted history loads on both intended devices`, async () => {
        await expect.poll(() => b.evaluate(async () => (await h.client.history.load()).messages.length)).toBe(1);
        assert.equal((await a.evaluate(() => h.client.history.load())).messages[0].text, `Private ${mode} history`);
        const dump = JSON.stringify(example.history.snapshot()); assert.equal(dump.includes(`Private ${mode} history`), false);
        assert.equal(dump.includes('encryptionKey'), false);
      });
      await check(`${mode}: page refresh restores keys and locally decrypts authorized history`, async () => {
        const key = await a.evaluate(() => h.identity.enrollment.encryptionPublicKey), context = a.context();
        await a.evaluate(() => { h.client.destroy(); h.vault.lock(); }); await a.close();
        const restored = await setup(example, 'customer', mode, context);
        assert.equal(await restored.evaluate(() => h.identity.enrollment.encryptionPublicKey), key);
        assert.equal((await restored.evaluate(() => h.client.history.load())).messages[0].text, `Private ${mode} history`);
        await restored.close();
      });
    }
  }
  await fs.writeFile(path.join(output, 'result.json'), JSON.stringify({ passed: true, checks, realIndexedDB: true, realWebRTC: true }, null, 2));
  console.log(`Phase 3 storage browser checks: ${checks.length} passed. ${output}`);
} catch (error) { await fs.writeFile(path.join(output, 'result.json'), JSON.stringify({ passed: false, checks, error: error.message }, null, 2)); throw error; }
finally { for (const context of contexts) await context.close().catch(() => {}); await browser.close(); for (const e of examples) await e.close(); }
