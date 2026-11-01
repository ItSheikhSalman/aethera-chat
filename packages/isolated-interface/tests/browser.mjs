import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { startDemo } from '../examples/server.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
const output = await fs.mkdtemp(path.resolve('../../artifacts/isolation-browser-'));
const demo = await startDemo(); demo.acceptBooking();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const contexts = [], checks = [], failures = [];
const check = async (name, task) => { await task(); checks.push(name); console.log('PASS: ' + name); };
async function participant(role, mode = 'ephemeral', { login = true, context } = {}) {
  context ||= await browser.newContext(); if (!contexts.includes(context)) contexts.push(context);
  if (login) {
    const auth = await context.newPage(); await auth.goto(demo.isolatedOrigin + '/demo-auth');
    await auth.locator('#role').selectOption(role); await auth.locator('#login').click();
    await expect(auth.locator('#status')).toContainText('Authenticated'); await auth.close();
  }
  const page = await context.newPage();
  page.on('pageerror', error => failures.push(error.message));
  await page.addInitScript(() => {
    window.bridgeEvents = [];
    window.addEventListener('message', event => {
      if (event.data?.protocol === 'muvlk-isolated-v1') window.bridgeEvents.push(structuredClone(event.data));
    });
  });
  await page.goto(demo.parentOrigin);
  await page.evaluate(async ({ role, mode, isolatedOrigin }) => {
    const post = async (url, body) => { const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); if (!response.ok) throw new Error('parent_authorization'); return response.json(); };
    await post('/demo/login', { role }); const launch = await post('/demo/launch', { mode });
    const { mountIsolated } = await import('/parent.js');
    const h = { launch, states: [], handle: undefined, post };
    h.handle = mountIsolated({ container: document.querySelector('#mount'), isolatedOrigin, launch, onStatus: state => h.states.push(state) });
    h.handle.frame.width = '800'; h.handle.frame.height = '800'; window.h = h;
  }, { role, mode, isolatedOrigin: demo.isolatedOrigin });
  if (!login) return { page, context };
  await expect.poll(() => page.evaluate(() => h.states.at(-1)), { timeout: 15000 }).toBe('ready');
  const frame = page.frames().find(frame => frame.url().startsWith(demo.isolatedOrigin + '/frame/'));
  assert.ok(frame); return { page, frame, context };
}
const command = (page, changes = {}) => page.evaluate(changes => {
  const ready = window.bridgeEvents.find(e => e.type === 'ready');
  h.handle.frame.contentWindow.postMessage({ protocol: 'muvlk-isolated-v1', type: 'command', binding: h.launch.binding,
    sessionId: h.launch.sessionId, challenge: ready.challenge, sequence: 1, action: 'status', ...changes }, new URL(h.launch.frameUrl).origin);
}, changes);
const close = async value => { await value.page.close(); };
try {
  const alice = await participant('customer', 'local'), bob = await participant('provider');
  await check('separate hostnames, independent controlled-origin login and sandboxed explicit session consent', async () => {
    assert.notEqual(new URL(demo.parentOrigin).hostname, new URL(demo.isolatedOrigin).hostname);
    assert.equal(await alice.page.locator('iframe').getAttribute('sandbox'), 'allow-scripts allow-same-origin');
    const hostCookie = (await alice.context.cookies(demo.parentOrigin)).find(c => c.name === 'demo_muvlk'); assert.equal(hostCookie, undefined);
    const frameCookie = (await alice.context.cookies()).find(c => c.name === 'demo_muvlk' && c.domain === new URL(demo.isolatedOrigin).hostname); assert.equal(frameCookie.httpOnly, true); assert.equal(frameCookie.secure, true);
    assert.equal(await bob.frame.locator('#compose').isVisible(), false);
    const snapshot = await demo.control('/sessions/' + demo.session.sessionId); assert.equal(snapshot.devices.length, 0);
    await alice.frame.locator('#vault-password').fill('private isolated vault phrase for testing');
    await alice.frame.locator('#create').click(); await expect(alice.frame.locator('#connect')).toBeEnabled({ timeout: 10000 });
  });
  await check('real device proof, two RTCDataChannels and encrypted text rendered only inside controlled frames', async () => {
    await alice.frame.locator('#connect').click(); await bob.frame.locator('#connect').click();
    for (const value of [alice, bob]) await expect(value.frame.locator('#status')).toHaveText('connected', { timeout: 20000 });
    await alice.frame.locator('#text').fill('Isolated private text: <img src=x onerror=alert(1)>'); await alice.frame.locator('#send').click();
    await expect(bob.frame.locator('#messages')).toContainText('Isolated private text:');
    await bob.frame.locator('#text').fill('Reply retained only in the Muvlk vault'); await bob.frame.locator('#send').click();
    await expect(alice.frame.locator('#messages')).toContainText('Reply retained only');
    assert.equal(await bob.frame.locator('#messages img').count(), 0);
    assert.equal(await alice.page.locator('body').innerText().then(text => text.includes('Isolated private text:')), false);
    const protocol = await alice.page.evaluate(() => JSON.stringify(window.bridgeEvents));
    for (const sensitive of ['Isolated private text:', 'private isolated vault phrase', 'Reply retained only', 'privateKey', 'ciphertext', 'access']) assert.equal(protocol.includes(sensitive), false);
    await alice.page.screenshot({ path: path.join(output, 'isolated-chat.png'), fullPage: true });
  });
  await check('parent JavaScript cannot read frame DOM, keys, storage or controlled-origin HTTP responses', async () => {
    const result = await alice.page.evaluate(async () => {
      const frame = h.handle.frame, blocked = [];
      for (const read of [() => frame.contentWindow.document.body.textContent, () => frame.contentWindow.indexedDB,
        () => frame.contentWindow.localStorage, () => frame.contentWindow.crypto, () => frame.contentWindow.h, () => frame.contentWindow.eval('1')]) {
        try { read(); blocked.push(false); } catch (error) { blocked.push(error.name === 'SecurityError'); }
      }
      const stores = await new Promise(resolve => {
        const request = indexedDB.open('muvlk-sdk-v1'); request.onsuccess = () => { const db = request.result; const names = [...db.objectStoreNames]; db.close(); resolve(names); };
        request.onerror = () => resolve(['unexpected_error']);
      });
      let httpBlocked = false; try { await fetch(new URL(h.launch.frameUrl).origin + '/config/' + h.launch.binding, { credentials: 'include' }); } catch { httpBlocked = true; }
      return { blocked, stores, httpBlocked, contentDocument: frame.contentDocument };
    });
    assert.deepEqual(result.blocked, Array(6).fill(true)); assert.deepEqual(result.stores, []); assert.equal(result.httpBlocked, true); assert.equal(result.contentDocument, null);
    const owned = await alice.frame.evaluate(async () => new Promise((resolve, reject) => {
      const request = indexedDB.open('muvlk-sdk-v1'); request.onerror = () => reject(request.error); request.onsuccess = () => {
        const db = request.result, tx = db.transaction(['vaults', 'messages'], 'readonly');
        const v = tx.objectStore('vaults').getAll(), m = tx.objectStore('messages').getAll();
        tx.oncomplete = () => { const key = v.result[0]?.wrapped.signingKey; resolve({ vaults: v.result.length, records: m.result.length,
          extractable: key?.extractable, privateKey: key?.type, plaintextStored: JSON.stringify(m.result).includes('Reply retained only') }); db.close(); };
      };
    }));
    assert.equal(owned.vaults, 1); assert.ok(owned.records >= 2); assert.equal(owned.extractable, false); assert.equal(owned.privateKey, 'private'); assert.equal(owned.plaintextStored, false);
  });
  await check('strict CSP and Trusted Types reject HTML injection and arbitrary script policies', async () => {
    const result = await alice.frame.evaluate(() => {
      let htmlBlocked = false, policyBlocked = false;
      try { document.querySelector('#messages').innerHTML = '<img src=x onerror="window.injected=true">'; } catch (error) { htmlBlocked = error instanceof TypeError; }
      try { trustedTypes.createPolicy('attacker', { createHTML: value => value }); } catch (error) { policyBlocked = error instanceof TypeError; }
      return { htmlBlocked, policyBlocked, injected: Boolean(window.injected) };
    });
    assert.deepEqual(result, { htmlBlocked: true, policyBlocked: true, injected: false });
  });
  await check('wrong WindowProxy source and wrong-origin sibling messages cannot operate the bridge', async () => {
    const payload = await alice.page.evaluate(() => ({ protocol: 'muvlk-isolated-v1', type: 'command', binding: h.launch.binding,
      sessionId: h.launch.sessionId, challenge: bridgeEvents.find(e => e.type === 'ready').challenge, sequence: 1, action: 'close' }));
    for (const url of [demo.parentOrigin, demo.parentOrigin.replace('localhost', '127.0.0.1')]) {
      const popupEvent = alice.page.waitForEvent('popup'); await alice.page.evaluate(url => window.open(url), url); const popup = await popupEvent; await popup.waitForLoadState();
      await popup.evaluate(({ payload, target }) => opener.frames[0].postMessage(payload, target), { payload, target: demo.isolatedOrigin });
      await popup.close();
    }
    await expect(alice.frame.locator('#status')).toHaveText('connected');
    await alice.page.evaluate(() => h.handle.status()); await expect.poll(() => alice.page.evaluate(() => h.states.at(-1))).toBe('connected');
  });
  await check('parent-visible launch token cannot be used as independent authentication, including forged HTTP origins', async () => {
    const launch = await alice.page.evaluate(() => h.launch);
    const response = await fetch(demo.isolatedOrigin + '/api/frame', { method: 'POST', headers: { Origin: demo.isolatedOrigin, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' },
      body: JSON.stringify({ binding: launch.binding, sequence: 0, action: 'redeem', payload: { token: launch.token, sessionId: launch.sessionId, challenge: 'a'.repeat(43) } }) });
    assert.equal(response.status, 403);
    const missing = await participant('customer', 'ephemeral', { login: false });
    await expect.poll(() => missing.page.evaluate(() => h.states.at(-1)), { timeout: 15000 }).toBe('blocked'); await close(missing);
  });
  await check('vault remount requires explicit unlock inside the isolated origin and retains authorized ciphertext history', async () => {
    await alice.page.evaluate(() => h.handle.close());
    const renewed = await participant('customer', 'local', { context: alice.context });
    await renewed.frame.locator('#vault-password').fill('private isolated vault phrase for testing');
    await renewed.frame.locator('#unlock').click(); await expect(renewed.frame.locator('#connect')).toBeEnabled({ timeout: 10000 });
    await renewed.frame.locator('#connect').click(); await expect(renewed.frame.locator('#status')).toHaveText('connected', { timeout: 20000 });
    await renewed.frame.locator('#history').click(); await expect(renewed.frame.locator('#messages')).toContainText('Reply retained only');
    await close(renewed);
  });
  await check('unknown commands and payload injection fail closed without compose or cryptographic access', async () => {
    for (const change of [{ action: 'sendText', text: 'parent-injected' }, { action: 'exportPrivateKey' }, { action: 'decrypt' }, { action: 'connect' }]) {
      const value = await participant('customer'); await command(value.page, change);
      await expect.poll(() => value.page.evaluate(() => h.states.at(-1))).toBe('blocked'); assert.equal(await value.page.locator('iframe').count(), 0); await close(value);
    }
  });
  await check('replayed sequence, incorrect session/challenge and oversized input terminate only the affected view', async () => {
    const replay = await participant('customer'); await command(replay.page); await expect.poll(() => replay.page.evaluate(() => h.states.length)).toBeGreaterThanOrEqual(2);
    await command(replay.page); await expect.poll(() => replay.page.evaluate(() => h.states.at(-1))).toBe('blocked'); await close(replay);
    for (const change of [{ sessionId: 'a'.repeat(43) }, { challenge: 'a'.repeat(43) }, { extra: 'x'.repeat(2048) }]) {
      const value = await participant('customer'); await command(value.page, change);
      await expect.poll(() => value.page.evaluate(() => h.states.at(-1))).toBe('blocked'); await close(value);
    }
    await expect(bob.frame.locator('#status')).toHaveText('joined');
  });
  await check('excessive bridge requests hit the bounded frame budget and clean up', async () => {
    const value = await participant('customer');
    await value.page.evaluate(() => {
      const challenge = bridgeEvents.find(e => e.type === 'ready').challenge;
      for (let sequence = 1; sequence <= 40; sequence++) h.handle.frame.contentWindow.postMessage({ protocol: 'muvlk-isolated-v1', type: 'command', binding: h.launch.binding,
        sessionId: h.launch.sessionId, challenge, sequence, action: 'status' }, new URL(h.launch.frameUrl).origin);
    });
    await expect.poll(() => value.page.evaluate(() => h.states.at(-1))).toBe('blocked'); await close(value);
  });
  await check('unauthorized framing and top-level navigation cannot initialize a communication view', async () => {
    const value = await participant('customer'); const unused = await value.page.evaluate(() => h.post('/demo/launch', { mode: 'ephemeral' }));
    const frameUrl = unused.frameUrl;
    const forbidden = await value.context.newPage(); await forbidden.goto(demo.parentOrigin.replace('localhost', '127.0.0.1'));
    const violations = []; forbidden.on('console', message => violations.push(message.text()));
    const response = forbidden.waitForResponse(frameUrl);
    await forbidden.evaluate(url => { const frame = document.createElement('iframe'); frame.src = url; document.body.append(frame); }, frameUrl);
    assert.equal((await response).status(), 200);
    await expect.poll(() => violations.some(message => message.includes('frame-ancestors'))).toBe(true);
    await expect.poll(() => forbidden.frames().filter(f => f.url().startsWith(frameUrl)).length).toBe(0);
    const fresh = await value.page.evaluate(() => h.post('/demo/launch', { mode: 'ephemeral' }));
    const top = await value.context.newPage(); await top.goto(fresh.frameUrl); await expect(top.locator('#status')).toHaveText('blocked');
    await top.close(); await forbidden.close(); await close(value);
  });
  await check('frame removal/navigation cancels authorization and prevents reuse of an old launch', async () => {
    const value = await participant('customer'); const launch = await value.page.evaluate(() => h.launch);
    await value.page.evaluate(() => { h.handle.frame.src = 'about:blank'; });
    await expect.poll(() => value.page.evaluate(() => h.states.at(-1))).toBe('closed'); assert.equal(await value.page.locator('iframe').count(), 0);
    const response = await fetch(launch.frameUrl); assert.equal(response.status, 410); await close(value);
    const removed = await participant('customer'); await removed.page.evaluate(() => h.handle.frame.remove());
    await expect.poll(() => removed.page.evaluate(() => h.states.at(-1))).toBe('closed'); await close(removed);
  });
  await check('standalone reference UI mounts its real bridge and remains usable in a mobile-sized Chrome viewport', async () => {
    const context = await browser.newContext(); contexts.push(context);
    const auth = await context.newPage(); await auth.goto(demo.isolatedOrigin + '/demo-auth');
    await auth.locator('#login').click(); await expect(auth.locator('#status')).toContainText('Authenticated'); await auth.close();
    const page = await context.newPage(); await page.goto(demo.parentOrigin); await page.locator('#login').click();
    await expect(page.locator('#status')).toContainText('Application login ready'); await page.locator('#open').click();
    await expect(page.locator('#status')).toHaveText('ready', { timeout: 15000 });
    const frame = page.frames().find(f => f.url().startsWith(demo.isolatedOrigin + '/frame/'));
    await frame.locator('#connect').click(); await expect(frame.locator('#status')).toHaveText('connected', { timeout: 15000 });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await frame.evaluate(() => document.body.scrollWidth <= window.innerWidth), true);
    await page.screenshot({ path: path.join(output, 'isolated-mobile-viewport.png'), fullPage: true }); await page.close();
  });
  await check('revocation closes the connected isolated peer and clears its plaintext display', async () => {
    await demo.revoke('ahmed'); await expect.poll(() => bob.page.evaluate(() => h.states.at(-1))).toBe('revoked');
    assert.equal(await bob.page.locator('iframe').count(), 0);
  });
  await check('controlled-origin authentication loss fails closed even with an already bound launch', async () => {
    const value = await participant('customer');
    await value.context.clearCookies({ name: 'demo_muvlk' }); await value.page.evaluate(() => h.handle.status());
    await expect.poll(() => value.page.evaluate(() => h.states.at(-1))).toBe('blocked');
    assert.equal(await value.page.locator('iframe').count(), 0); await close(value);
  });
  await check('real browser network interruption ends the frame and reconnection cannot resurrect its old binding', async () => {
    const value = await participant('customer'); await value.frame.locator('#connect').click();
    await expect(value.frame.locator('#status')).toHaveText('joined', { timeout: 15000 });
    await value.context.setOffline(true); await value.page.evaluate(() => h.handle.status());
    await expect.poll(() => value.page.evaluate(() => h.states.at(-1)), { timeout: 15000 }).toBe('blocked');
    await value.context.setOffline(false); assert.equal(await value.page.locator('iframe').count(), 0); await close(value);
  });
  await check('parent helper pins the configured controlled origin and rejects a different launch host', async () => {
    const value = await participant('customer');
    assert.equal(await value.page.evaluate(async () => {
      const { mountIsolated } = await import('/parent.js');
      try { mountIsolated({ container: document.querySelector('#mount'), isolatedOrigin: 'https://unconfigured.example', launch: h.launch }); return false; }
      catch { return true; }
    }), true); await close(value);
  });
  await fs.writeFile(path.join(output, 'result.json'), JSON.stringify({ passed: true, browser: await browser.version(), platform: process.platform,
    checks, source: 'actual desktop Chrome; two distinct loopback hostnames; real SDK WebRTC and IndexedDB', mobile: false,
    production: false, pageErrors: failures, sdkManifest: JSON.parse(await fs.readFile('dist/manifest.json', 'utf8')) }, null, 2));
  console.log(`Isolation browser checks: ${checks.length} passed. ${output}`);
} catch (error) {
  await fs.writeFile(path.join(output, 'result.json'), JSON.stringify({ passed: false, checks, error: error.message, stack: error.stack, pageErrors: failures }, null, 2));
  throw error;
} finally { for (const context of contexts) await context.close(); await browser.close(); await demo.close(); }
