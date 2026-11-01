import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { build } from 'esbuild';
import { startExample } from '../examples/gharwork/server.mjs';

const sdkRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(sdkRoot);
const output = await fs.mkdtemp(path.resolve('../../artifacts/sdk-phase2-'));
await build({ entryPoints: ['tests/fixture.ts'], outfile: '.test-build/fixture.js', bundle: true, format: 'esm', platform: 'browser' });
const checks = [], children = [], contexts = [];
let browser;
const check = async (name, fn) => { await fn(); checks.push(name); console.log('PASS: ' + name); };
async function pageFor(example, role) {
  const context = await browser.newContext(); contexts.push(context);
  await context.addInitScript(() => {
    window.__channels = []; window.__sockets = []; window.__wire = []; window.__drop = false;
    const Peer = window.RTCPeerConnection;
    window.RTCPeerConnection = class extends Peer {
      constructor(...args) { super(...args); this.addEventListener('datachannel', e => window.__channels.push(e.channel)); }
      createDataChannel(...args) { const channel = super.createDataChannel(...args); window.__channels.push(channel); return channel; }
    };
    const Socket = window.WebSocket;
    window.WebSocket = class extends Socket { constructor(...args) { super(...args); window.__sockets.push(this); } };
    const send = RTCDataChannel.prototype.send;
    RTCDataChannel.prototype.send = function (data) {
      if (window.__drop) return;
      if (window.__wire.length < 1000 && data instanceof ArrayBuffer) window.__wire.push(Array.from(new Uint8Array(data)));
      return send.call(this, data);
    };
  });
  const page = await context.newPage();
  await page.goto(example.origin);
  await page.evaluate(async role => {
    const sdk = await import('/sdk.js');
    const api = async (url, body, signal) => {
      const response = await fetch(url, { method: body === undefined ? 'GET' : 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error); return result;
    };
    const user = await api('/api/login', { user: role });
    const identity = await sdk.DeviceIdentity.generate(user.participantId, 'phone', location.origin);
    const h = { sdk, api, user, identity, messages: [], errors: [], deliveries: [], envelopes: [], auth: undefined };
    const options = {
      enabled: true, appId: user.appId, signalingUrl: user.signalingUrl, identity,
      authorize: async (enrollment, signal) => { const auth = await api('/api/authorize', enrollment, signal); h.auth = structuredClone(auth); return auth; },
      fetchSession: (_id, signal) => api('/api/session', undefined, signal), iceServers: [],
    };
    h.options = options; h.pins = new sdk.IdentityPins(); options.pins = h.pins;
    h.bind = client => {
      client.on('message', message => { h.messages.push(message); const li = document.createElement('li'); li.textContent = message.text; document.querySelector('#messages').append(li); });
      client.on('error', error => h.errors.push(error.code)); client.on('delivery', event => h.deliveries.push(event));
      client.on('envelope', event => { if (event.direction === 'outbound') h.envelopes.push(event.envelope); });
      return client;
    };
    h.client = h.bind(new sdk.MuvlkClient(options)); window.h = h;
  }, role);
  return page;
}
const connect = page => page.evaluate(() => window.h.client.connect());
const linked = page => expect.poll(() => page.evaluate(() => window.h.client.connectedPeerIds.length), { timeout: 15000 }).toBe(1);
const channelsClosed = page => page.evaluate(() => window.__channels.every(c => c.readyState === 'closed'));
const send = (page, text) => page.evaluate(async text => {
  const h = window.h; return await h.client.sendText(h.client.connectedPeerIds[0], text).completion;
}, text);

try {
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const example = await startExample({ ttlSeconds: 300, grantTtlSeconds: 120, testFixture: true }); children.push(example);
  const alice = await pageFor(example, 'customer'), bob = await pageFor(example, 'provider');
  await check('backend rejects login-free, non-member and unaccepted booking enrollment', async () => {
    await assert.rejects(connect(alice));
    const outsider = await pageFor(example, 'outsider'); await assert.rejects(connect(outsider)); await outsider.context().close();
    const result = await fetch(example.origin + '/api/session'); assert.equal(result.status, 401);
    assert.equal(example.getSession(), undefined);
    await bob.evaluate(() => window.h.api('/api/accept', {}));
    assert.equal(example.getSession().state, 'active');
  });
  await check('two device-proved browser peers establish real native WebRTC channels', async () => {
    await connect(alice); await connect(bob); await linked(alice); await linked(bob);
    assert.equal(await alice.evaluate(() => window.h.client.status), 'connected');
  });
  await check('bidirectional authenticated encrypted text and acknowledgments reach their intended devices', async () => {
    assert.equal((await send(alice, 'Customer private message')).status, 'delivered');
    assert.equal((await send(bob, 'Provider private reply')).status, 'delivered');
    assert.equal(await bob.evaluate(() => window.h.messages[0].text), 'Customer private message');
    assert.equal(await alice.evaluate(() => window.h.messages[0].text), 'Provider private reply');
    assert.equal(await alice.evaluate(() => JSON.stringify(window.__wire).includes('Customer private message')), false);
    const statuses = await alice.evaluate(() => window.h.deliveries.slice(0, 3).map(e => e.status)); assert.deepEqual(statuses, ['queued', 'sent', 'delivered']);
  });
  await check('untrusted text renders safely and ordered messages retain per-peer order', async () => {
    const text = '<img src=x onerror="window.unsafe=true">'; await send(alice, text);
    assert.equal(await bob.locator('#messages img').count(), 0); assert.equal(await bob.evaluate(() => window.unsafe), undefined);
    await alice.evaluate(async () => { const h = window.h, peer = h.client.connectedPeerIds[0]; await Promise.all(Array.from({ length: 30 }, (_, i) => h.client.sendText(peer, 'ordered-' + i).completion)); });
    assert.deepEqual(await bob.evaluate(() => window.h.messages.filter(m => m.text.startsWith('ordered-')).map(m => m.text)), Array.from({ length: 30 }, (_, i) => 'ordered-' + i));
  });
  await check('tampered ciphertext/context are rejected and duplicate encrypted messages do not redisplay', async () => {
    const before = await bob.evaluate(() => window.h.messages.length);
    await alice.evaluate(async () => {
      const { sendTestEnvelope } = await import('/test-fixture.js');
      const e = window.h.envelopes[0], channel = window.__channels.find(c => c.readyState === 'open');
      sendTestEnvelope(channel, { ...e, ciphertext: (e.ciphertext[0] === 'A' ? 'B' : 'A') + e.ciphertext.slice(1) });
      sendTestEnvelope(channel, { ...e, appId: 'foreign' }); sendTestEnvelope(channel, e);
    });
    await expect.poll(() => bob.evaluate(() => window.h.errors.length)).toBeGreaterThanOrEqual(2);
    assert.equal(await bob.evaluate(() => window.h.messages.length), before);
  });
  await check('backpressure reports queued until real frames drain; payload and aggregate queue limits reject overflow', async () => {
    await alice.evaluate(() => { const c = window.__channels.find(c => c.readyState === 'open'); Object.defineProperty(c, 'bufferedAmount', { configurable: true, get: () => 2097152 });
      const h = window.h; h.queueReceipt = h.client.sendText(h.client.connectedPeerIds[0], 'queued during backpressure'); });
    assert.equal(await alice.evaluate(() => window.h.deliveries.at(-1).status), 'queued');
    await alice.evaluate(() => { delete window.__channels.find(c => c.readyState === 'open').bufferedAmount; });
    assert.equal((await alice.evaluate(() => window.h.queueReceipt.completion)).status, 'delivered');
    assert.equal(await alice.evaluate(() => { try { window.h.client.sendText(window.h.client.connectedPeerIds[0], 'x'.repeat(16385)); return false; } catch { return true; } }), true);
    assert.equal(await alice.evaluate(() => {
      const c = window.__channels.find(c => c.readyState === 'open'); Object.defineProperty(c, 'bufferedAmount', { configurable: true, get: () => 2097152 });
      try { for (let i = 0; i < 80; i++) window.h.client.sendText(window.h.client.connectedPeerIds[0], 'x'.repeat(16000)); return false; }
      catch (e) { return e.code === 'queue_full'; } finally { window.h.client.disconnect(); }
    }), true);
    await expect.poll(() => channelsClosed(alice)).toBe(true);
    await alice.evaluate(() => window.h.client.reconnect()); await linked(alice); await linked(bob);
  });
  await check('grant refresh closes previous channels and reconnects under fresh device proof', async () => {
    const oldToken = await alice.evaluate(() => window.h.auth.grant.token);
    await alice.evaluate(() => { window.h.oldChannels = [...window.__channels]; return window.h.client.refresh(); });
    await linked(alice); await linked(bob);
    assert.notEqual(await alice.evaluate(() => window.h.auth.grant.token), oldToken);
    assert.equal(await alice.evaluate(() => window.h.oldChannels.every(c => c.readyState === 'closed')), true);
    assert.equal((await send(bob, 'after refresh')).status, 'delivered');
  });
  await check('reconnect retains opaque replay tombstones and rejects old encrypted messages', async () => {
    const before = await alice.evaluate(() => window.h.messages.length);
    await bob.evaluate(async () => {
      const { sendTestEnvelope } = await import('/test-fixture.js');
      sendTestEnvelope(window.__channels.find(c => c.readyState === 'open'), window.h.envelopes[0]);
    });
    await send(bob, 'fresh after replay check');
    assert.equal(await alice.evaluate(() => window.h.messages.length), before + 1);
  });
  await check('signaling loss closes direct channels and explicit reconnect obtains fresh authorization', async () => {
    await alice.evaluate(() => window.__sockets.at(-1).close());
    await expect.poll(() => alice.evaluate(() => window.h.client.status)).toBe('disconnected');
    await expect.poll(() => channelsClosed(alice)).toBe(true);
    assert.equal(await alice.evaluate(() => { try { window.h.client.sendText('a'.repeat(32), 'blocked'); return false; } catch { return true; } }), true);
    await alice.evaluate(() => window.h.client.reconnect()); await linked(alice); await linked(bob);
  });
  await check('invalid grants, foreign scopes and wrong-key challenge signatures cannot establish SDK connections', async () => {
    await alice.evaluate(() => window.h.client.disconnect());
    const results = await alice.evaluate(async () => {
      const h = window.h, results = [];
      for (const mutate of [a => { a.grant.appId = 'foreign'; }, a => { a.grant.sessionId = 'z'.repeat(43); }, a => { a.grant.deviceId = 'other'; }, a => { a.grant.origin = 'https://foreign.example'; }, a => { a.grant.expiresAt = Date.now() - 1; }, a => { a.grant.token = 'a'.repeat(43); }]) {
        const client = new h.sdk.MuvlkClient({ ...h.options, authorize: async (enrollment, signal) => { const a = await h.options.authorize(enrollment, signal); mutate(a); return a; } });
        try { await client.connect(); results.push(false); } catch { results.push(true); } finally { client.destroy(); }
      }
      const original = h.identity.signProof; h.identity.signProof = async () => btoa(String.fromCharCode(...new Uint8Array(64))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
      const client = new h.sdk.MuvlkClient(h.options); try { await client.connect(); results.push(false); } catch { results.push(true); } finally { client.destroy(); h.identity.signProof = original; }
      return results;
    });
    assert.deepEqual(results, Array(7).fill(true));
    await alice.evaluate(() => window.h.client.reconnect()); await linked(alice); await linked(bob);
  });
  await check('backend-approved changed peer keys still require explicit client pin approval', async () => {
    await alice.evaluate(() => window.h.client.disconnect());
    assert.equal(await alice.evaluate(async () => {
      const h = window.h, replacement = await h.sdk.DeviceIdentity.generate('ahmed', 'phone', location.origin);
      const client = new h.sdk.MuvlkClient({ ...h.options, authorize: async (enrollment, signal) => {
        const a = await h.options.authorize(enrollment, signal), d = a.session.devices.find(d => d.participantId === 'ahmed');
        d.encryptionPublicKey = replacement.enrollment.encryptionPublicKey;
        const input = JSON.stringify(['muvlk-integration-peer-v1', a.grant.appId, a.grant.sessionId, d.participantId, d.deviceId, d.authenticationPublicKey, d.encryptionPublicKey]);
        d.peerId = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input)))).map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32); return a;
      } });
      try { await client.connect(); return false; } catch (e) { return e.code === 'key_changed'; } finally { client.destroy(); replacement.destroy(); }
    }), true);
    await alice.evaluate(() => window.h.client.reconnect()); await linked(alice); await linked(bob);
  });
  await check('cancelling delayed authorization cannot resurrect a WebSocket or stale client session', async () => {
    await alice.evaluate(() => window.h.client.disconnect());
    assert.equal(await alice.evaluate(async () => {
      const h = window.h, a = await h.options.authorize(h.identity.enrollment, new AbortController().signal);
      let release, entered; const started = new Promise(r => { entered = r; });
      const client = new h.sdk.MuvlkClient({ ...h.options, authorize: () => { entered(); return new Promise(r => { release = r; }); } });
      const count = window.__sockets.length, pending = client.connect(); pending.catch(() => {});
      await started; client.disconnect(); release(a);
      try { await pending; return false; } catch { return client.status === 'disconnected' && window.__sockets.length === count; } finally { client.destroy(); }
    }), true);
    await alice.evaluate(() => window.h.client.reconnect()); await linked(alice); await linked(bob);
  });
  await check('missing acknowledgments fail explicitly instead of claiming delivery', async () => {
    await bob.evaluate(() => { window.__drop = true; });
    const receipt = await send(alice, 'ack intentionally dropped by test');
    assert.equal(receipt.status, 'failed'); assert.equal(receipt.reason, 'ack_timeout');
    await bob.evaluate(() => { window.__drop = false; });
  });
  await check('participant revocation shuts down SDK-controlled channels and stale access cannot reconnect', async () => {
    const stale = await alice.evaluate(() => window.h.auth);
    await bob.evaluate(() => window.h.api('/api/revoke-customer', {}));
    await expect.poll(() => alice.evaluate(() => window.h.client.status)).toBe('revoked');
    await expect.poll(() => channelsClosed(alice)).toBe(true); await expect.poll(() => channelsClosed(bob)).toBe(true);
    assert.equal(await alice.evaluate(async stale => { const h = window.h, c = new h.sdk.MuvlkClient({ ...h.options, authorize: async () => stale });
      try { await c.connect(); return false; } catch { return true; } finally { c.destroy(); } }, stale), true);
  });
  await check('one-second grant expiry independently closes direct channels and blocks messaging', async () => {
    await bob.evaluate(() => window.h.api('/api/accept', {}));
    const enrollment = await alice.evaluate(() => window.h.identity.enrollment);
    const grant = await example.control(`/sessions/${example.getSession().sessionId}/participants`, 'POST', { ...enrollment, ttlSeconds: 1 });
    const metadata = await example.control(`/sessions/${grant.sessionId}`, 'GET');
    await alice.evaluate(async auth => { const h = window.h; h.client = h.bind(new h.sdk.MuvlkClient({ ...h.options, authorize: async () => auth })); await h.client.connect(); }, { grant, session: metadata });
    await expect.poll(() => alice.evaluate(() => window.h.client.status)).toBe('expired');
    await expect.poll(() => channelsClosed(alice)).toBe(true);
  });
  await check('session termination and expiration stop both browsers without relying on socket close alone', async () => {
    const fresh = await startExample({ ttlSeconds: 5, grantTtlSeconds: 10, testFixture: true }); children.push(fresh);
    const a = await pageFor(fresh, 'customer'), b = await pageFor(fresh, 'provider'); await b.evaluate(() => window.h.api('/api/accept', {}));
    await connect(a); await connect(b); await linked(a); await linked(b);
    await expect.poll(() => a.evaluate(() => window.h.client.status), { timeout: 10000 }).toBe('expired');
    await expect.poll(() => channelsClosed(a)).toBe(true); await expect.poll(() => channelsClosed(b)).toBe(true);
    await fresh.newSession(60); await b.evaluate(() => window.h.api('/api/accept', {}));
    await a.evaluate(() => window.h.client.reconnect()); await b.evaluate(() => window.h.client.reconnect()); await linked(a); await linked(b);
    await b.evaluate(() => window.h.api('/api/end', {}));
    await expect.poll(() => a.evaluate(() => window.h.client.status)).toBe('revoked');
    await expect.poll(() => channelsClosed(a)).toBe(true); await expect.poll(() => channelsClosed(b)).toBe(true);
  });
  await fs.writeFile(path.join(output, 'result.json'), JSON.stringify({ passed: true, checks, realBrowserWebRTC: true, syntheticNetworkFaults: true }, null, 2));
  console.log(`SDK browser checks: ${checks.length} passed, 0 failed. Evidence: ${output}`);
} catch (error) {
  await fs.writeFile(path.join(output, 'result.json'), JSON.stringify({ passed: false, checks, error: error.message }, null, 2)); throw error;
} finally {
  for (const context of contexts) await context.close().catch(() => {});
  await browser?.close(); for (const example of children.reverse()) await example.close();
}
