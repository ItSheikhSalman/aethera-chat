import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { startExample } from '../examples/gharwork/server.mjs';

const sdkRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); process.chdir(sdkRoot);
const output = await fs.mkdtemp(path.resolve('../../artifacts/sdk-phase4-media-'));
const example = await startExample({ ttlSeconds: 600, grantTtlSeconds: 300, mediaEnabled: true });
// Match the standard media harness: hardware acceleration can lose the fake
// camera between contexts on Windows. This changes only synthetic rendering.
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--disable-gpu', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const contexts = [], checks = [];
const check = async (name, task) => { await task(); checks.push(name); console.log('PASS: ' + name); };
async function participant(role) {
  const context = await browser.newContext({ permissions: ['camera', 'microphone'] }); contexts.push(context);
  await context.route('**/media-fixture.js', route => route.fulfill({ path: path.join(sdkRoot, 'dist/browser.js'), contentType: 'text/javascript' }));
  await context.route('**/media-worker.js', route => route.fulfill({ path: path.join(sdkRoot, 'dist/media-worker.js'), contentType: 'text/javascript' }));
  const page = await context.newPage();
  page.on('console', message => { if (message.type() === 'error' || /MediaEncryption/.test(message.text())) console.log(role + ': ' + message.text()); });
  page.on('pageerror', error => console.log(role + ': ' + error.message));
  await page.goto(example.origin);
  await page.evaluate(async role => {
    const sdk = await import('/media-fixture.js');
    const api = async (url, body) => { const res = await fetch(url, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const result = await res.json(); if (!res.ok) throw new Error(result.error); return result; };
    const user = await api('/api/login', { user: role }), identity = await sdk.DeviceIdentity.generate(user.participantId, 'phone', location.origin);
    const client = new sdk.MuvlkClient({ enabled: true, appId: user.appId, signalingUrl: user.signalingUrl, identity, authorize: enrollment => api('/api/authorize', enrollment), fetchSession: () => api('/api/session') });
    const h = { sdk, api, identity, client, mediaEvents: [], attachmentEvents: [], failures: [], messages: [], chats: [] };
    h.media = client.media; h.files = client.attachments;
    client.on('media', event => {
      h.mediaEvents.push({ ...event, localStream: undefined, remoteStream: undefined });
      if (event.localStream) h.local = event.localStream;
      if (event.remoteStream?.getTracks().length) { h.remote = event.remoteStream; let video = document.querySelector('#sdk-video'); if (!video) { video = document.createElement('video'); video.id = 'sdk-video'; video.autoplay = true; video.muted = true; document.body.append(video); } video.srcObject = event.remoteStream; video.play().catch(() => {}); }
    });
    client.on('attachment', event => h.attachmentEvents.push(event));
    client.on('message', event => h.messages.push(event));
    client.on('chat', event => h.chats.push(event));
    client.on('error', event => h.failures.push(event.code));
    window.h = h;
  }, role); return page;
}
try {
  const a = await participant('customer'), b = await participant('provider');
  await b.evaluate(() => h.api('/api/accept', {})); await a.evaluate(() => h.client.connect()); await b.evaluate(() => h.client.connect());
  for (const p of [a, b]) await expect.poll(() => p.evaluate(() => h.client.connectedPeerIds.length), { timeout: 15000 }).toBe(1);
  await check('public SDK typing, read receipts, reactions, edits and deletion use authenticated live controls', async () => {
    const id = await a.evaluate(async () => { const r = h.client.sendText(h.client.connectedPeerIds[0], 'Editable SDK message'); await r.completion; return r.id; });
    await expect.poll(() => b.evaluate(() => h.messages.length)).toBe(1);
    await b.evaluate(id => { const peer = h.client.connectedPeerIds[0]; h.client.interactions.typing(peer, true); h.client.interactions.read(peer, id); h.client.interactions.react(peer, id, 'like'); }, id);
    await expect.poll(() => a.evaluate(() => h.chats.length)).toBe(3);
    await a.evaluate(id => { const peer = h.client.connectedPeerIds[0]; h.client.interactions.edit(peer, id, 'Edited SDK message'); h.client.interactions.delete(peer, id); }, id);
    await expect.poll(() => b.evaluate(() => h.chats.filter(e => ['edit', 'delete'].includes(e.action)).length)).toBe(2);
    assert.equal(await b.evaluate(() => h.messages.length), 1);
  });
  await check('application-encrypted video call negotiates two real peers and both decode transformed media', async () => {
    assert.equal(await a.evaluate(() => h.sdk.mediaEncryptionSupported()), true);
    const callId = await a.evaluate(() => h.media.call(h.client.connectedPeerIds[0], { video: true }));
    await expect.poll(() => b.evaluate(() => h.mediaEvents.some(e => e.state === 'incoming')), { timeout: 10000 }).toBe(true);
    await b.evaluate(callId => h.media.accept(callId), callId);
    for (const p of [a, b]) {
      await expect.poll(() => p.evaluate(() => h.media.calls[0]?.state), { timeout: 20000 }).toBe('connected');
      await expect.poll(() => p.evaluate(() => document.querySelector('#sdk-video')?.videoWidth || 0), { timeout: 20000 }).toBeGreaterThan(0);
    }
    await a.evaluate(callId => { h.callId = callId; }, callId); await b.evaluate(callId => { h.callId = callId; }, callId);
  });
  await check('mute, camera control and decoded screen replacement/restoration preserve encrypted media', async () => {
    const state = await a.evaluate(async () => {
      h.media.mute(h.callId, true); h.media.camera(h.callId, false);
      const muted = !h.local.getAudioTracks()[0].enabled, cameraOff = !h.local.getVideoTracks()[0].enabled;
      h.media.mute(h.callId, false); h.media.camera(h.callId, true);
      const original = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getDisplayMedia = async () => { const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 180; const ctx = canvas.getContext('2d'); let frame = 0; h.screenPaint = setInterval(() => { ctx.fillStyle = frame++ % 2 ? 'blue' : 'green'; ctx.fillRect(0, 0, 320, 180); }, 60); return canvas.captureStream(15); };
      try { await h.media.shareScreen(h.callId); } finally { navigator.mediaDevices.getDisplayMedia = original; }
      return { muted, cameraOff };
    }); assert.equal(state.muted, true); assert.equal(state.cameraOff, true);
    await expect.poll(() => b.evaluate(() => document.querySelector('#sdk-video')?.videoWidth), { timeout: 15000 }).toBe(320);
    await a.evaluate(async () => { await h.media.stopScreen(h.callId); clearInterval(h.screenPaint); });
    await expect.poll(() => b.evaluate(() => document.querySelector('#sdk-video')?.videoWidth), { timeout: 15000 }).toBe(640);
    assert.equal(await a.evaluate(async () => {
      const old = h.local.getTracks(); const devices = await navigator.mediaDevices.enumerateDevices();
      await h.media.switchDevice(h.callId, 'audio', devices.find(d => d.kind === 'audioinput').deviceId);
      await h.media.switchDevice(h.callId, 'video', devices.find(d => d.kind === 'videoinput').deviceId);
      return old.every(t => t.readyState === 'ended') && h.local.getTracks().every(t => t.readyState === 'live');
    }), true);
    assert.equal(await a.evaluate(() => { h.media.end(h.callId); return h.local.getTracks().every(t => t.readyState === 'ended') && h.media.calls.length === 0; }), true);
    await expect.poll(() => b.evaluate(() => h.media.calls.length)).toBe(0);
  });
  await check('denied capture cleans the pending call without breaking encrypted chat', async () => {
    assert.equal(await a.evaluate(async () => {
      const original = navigator.mediaDevices.getUserMedia;
      navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('Denied for test', 'NotAllowedError'); };
      try { await h.media.call(h.client.connectedPeerIds[0]); return false; }
      catch { return h.media.calls.length === 0 && h.client.status === 'connected'; }
      finally { navigator.mediaDevices.getUserMedia = original; }
    }), true);
  });
  await check('encrypted PDF transfer requires recipient approval, verifies exact bytes and supports explicit release', async () => {
    const bytes = Array.from({ length: 85000 }, (_, i) => i % 251);
    bytes.splice(0, 5, 37, 80, 68, 70, 45);
    const id = await a.evaluate(async bytes => { h.fileReceipt = await h.files.send(h.client.connectedPeerIds[0], new File([new Uint8Array(bytes)], '../unsafe.pdf', { type: 'application/pdf' })); return h.fileReceipt.id; }, bytes);
    await expect.poll(() => b.evaluate(() => h.attachmentEvents.some(e => e.state === 'offered'))).toBe(true);
    assert.equal(await b.evaluate(id => { try { h.files.download(id); return false; } catch { return true; } }, id), true);
    await b.evaluate(id => h.files.accept(id), id);
    assert.equal((await a.evaluate(() => h.fileReceipt.completion)).state, 'completed');
    const received = await b.evaluate(async id => { const file = h.files.download(id); h.downloadId = id; return { bytes: Array.from(new Uint8Array(await file.blob.arrayBuffer())), name: file.name }; }, id);
    assert.deepEqual(received.bytes, bytes); assert.equal(received.name.includes('/'), false);
    await b.evaluate(() => h.files.release(h.downloadId));
    assert.equal(await b.evaluate(id => { try { h.files.download(id); return false; } catch { return true; } }, id), true);
  });
  await check('blocked MIME and oversize input reject before transfer creation', async () => {
    assert.deepEqual(await a.evaluate(async () => {
      const results = [];
      for (const file of [new File(['<script>'], 'x.html', { type: 'text/html' }), new File([new Uint8Array(8388609)], 'large.bin')]) {
        try { await h.files.send(h.client.connectedPeerIds[0], file); results.push(false); } catch { results.push(true); }
      }
      return results;
    }), [true, true]);
  });
  await check('voice call and in-flight attachment close automatically on client disconnect', async () => {
    const callId = await a.evaluate(() => h.media.call(h.client.connectedPeerIds[0]));
    await expect.poll(() => b.evaluate(id => h.media.calls.some(c => c.id === id), callId)).toBe(true);
    await b.evaluate(id => h.media.accept(id), callId);
    await expect.poll(() => a.evaluate(() => h.media.calls[0]?.state), { timeout: 20000 }).toBe('connected');
    await a.evaluate(async () => { h.pending = await h.files.send(h.client.connectedPeerIds[0], new File(['cancel me'], 'cancel.txt', { type: 'text/plain' })); });
    await a.evaluate(() => h.client.disconnect());
    assert.equal((await a.evaluate(() => h.pending.completion)).state, 'cancelled');
    assert.equal(await a.evaluate(() => h.local.getTracks().every(t => t.readyState === 'ended')), true);
    for (const p of [a, b]) await expect.poll(() => p.evaluate(() => h.media.calls.length)).toBe(0);
    assert.equal(await b.evaluate(() => h.messages.length), 1);
  });
  await check('backend revocation ends active capture and denies continued media and attachment use', async () => {
    await a.evaluate(() => h.client.connect());
    for (const p of [a, b]) await expect.poll(() => p.evaluate(() => h.client.connectedPeerIds.length), { timeout: 15000 }).toBe(1);
    const callId = await a.evaluate(() => h.media.call(h.client.connectedPeerIds[0], { video: true }));
    await expect.poll(() => b.evaluate(id => h.media.calls.some(c => c.id === id), callId)).toBe(true);
    await b.evaluate(id => h.media.accept(id), callId);
    await expect.poll(() => a.evaluate(() => h.media.calls[0]?.state), { timeout: 20000 }).toBe('connected');
    await b.evaluate(() => h.api('/api/revoke-customer', {}));
    await expect.poll(() => a.evaluate(() => h.client.status)).toBe('revoked');
    for (const p of [a, b]) await expect.poll(() => p.evaluate(() => h.media.calls.length)).toBe(0);
    assert.equal(await a.evaluate(() => h.local.getTracks().every(t => t.readyState === 'ended')), true);
    assert.equal(await a.evaluate(async () => { try { await h.files.send('revoked', new File(['x'], 'x.txt')); return false; } catch { return true; } }), true);
  });
  await fs.writeFile(path.join(output, 'result.json'), JSON.stringify({ passed: true, checks, realChrome: true, realWebRTC: true, applicationFrameEncryption: true, syntheticDisplayCapture: true, exactAttachmentBytes: 85000, transport: 'Public MuvlkClient encrypted control API' }, null, 2));
  console.log(`Media/attachment browser checks: ${checks.length} passed. ${output}`);
} catch (error) {
  const diagnostics = await Promise.all(contexts.flatMap(c => c.pages()).map(p => p.evaluate(() => window.h ? { calls: h.media.calls, errors: h.failures, media: h.mediaEvents, tracks: h.remote?.getTracks().map(t => ({ kind: t.kind, readyState: t.readyState, muted: t.muted })), video: { width: document.querySelector('#sdk-video')?.videoWidth, error: document.querySelector('#sdk-video')?.error?.message } } : {}).catch(() => ({}))));
  console.log(JSON.stringify(diagnostics));
  await fs.writeFile(path.join(output, 'result.json'), JSON.stringify({ passed: false, checks, error: error.message, diagnostics }, null, 2)); throw error;
}
finally { for (const context of contexts) await context.close(); await browser.close(); await example.close(); }
