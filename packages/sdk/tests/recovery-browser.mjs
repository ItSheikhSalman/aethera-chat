import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const folder = await fs.mkdtemp(path.resolve(root, '../../artifacts/sdk-phase4-recovery-'));
const bundle = path.resolve(root, process.env.SDK_RECOVERY_BROWSER_BUNDLE ?? 'dist/browser.js');
const server = http.createServer(async (req, res) => {
  if (req.url === '/sdk.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); res.end(await fs.readFile(bundle)); }
  else { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<!doctype html><title>Local vault recovery test</title>'); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext(), checks = [];
try {
  const a = await context.newPage(), b = await context.newPage(); await a.goto(origin); await b.goto(origin);
  const state = await a.evaluate(async () => {
    const sdk = await import('/sdk.js');
    const scope = { version: 1, appId: 'test-app', accountId: 'ali-account', participantId: 'ali', deviceId: 'phone', origin: location.origin };
    const vault = await sdk.DeviceVault.create(scope, 'original test-only vault password');
    const nonce = crypto.getRandomValues(new Uint8Array(24));
    const ciphertext = vault.identity.box(new TextEncoder().encode('Original history decrypted after recovery'), nonce, vault.identity.enrollment.encryptionPublicKey);
    const backup = await vault.exportBackup('test-only separate encrypted backup password');
    window.h = { sdk, scope, vault, backup, nonce, ciphertext, original: { ...vault.identity.enrollment } };
    return { scope, original: vault.identity.enrollment, backup };
  });
  assert.equal(JSON.stringify(state.backup).includes('original test-only vault password'), false);
  assert.equal(Object.hasOwn(state.backup, 'signingKey'), false); assert.equal(Object.hasOwn(state.backup, 'encryptionKey'), false);
  await b.evaluate(async scope => {
    const sdk = await import('/sdk.js'), vault = await sdk.DeviceVault.unlock(scope, 'original test-only vault password');
    window.h = { sdk, vault, locks: 0 }; vault.onLock(() => { h.locks++; });
  }, state.scope);
  await a.evaluate(() => h.vault.lock());
  await expect.poll(() => b.evaluate(() => h.vault.unlocked)).toBe(false);
  assert.equal(await b.evaluate(() => h.locks), 1);
  assert.equal(await b.evaluate(async () => { try { await h.vault.identity.signProof(new Uint8Array(32)); return false; } catch (e) { return e.code === 'identity_destroyed'; } }), true);
  checks.push('cross-tab BroadcastChannel logout locks both restored key handles and invokes cleanup listeners');
  const result = await a.evaluate(async () => {
    const failures = [];
    try { await h.sdk.DeviceVault.importBackup(h.scope, h.backup, 'wrong backup password phrase', 'new vault password phrase', 'backend-revoked-device-and-approved-reenrollment'); failures.push(false); }
    catch (e) { failures.push(e.code === 'backup_unlock_failed'); }
    try { await h.sdk.DeviceVault.importBackup({ ...h.scope, accountId: 'other-account' }, h.backup, 'test-only separate encrypted backup password', 'new vault password phrase', 'backend-revoked-device-and-approved-reenrollment'); failures.push(false); }
    catch (e) { failures.push(e.code === 'backup_scope'); }
    try { await h.sdk.DeviceVault.importBackup(h.scope, h.backup, 'test-only separate encrypted backup password', 'new vault password phrase', 'backend-revoked-device-and-approved-reenrollment'); failures.push(false); }
    catch (e) { failures.push(e.code === 'vault_exists'); }
    await h.sdk.DeviceVault.remove(h.scope, 'delete-local-device-and-history');
    h.vault = await h.sdk.DeviceVault.importBackup(h.scope, h.backup, 'test-only separate encrypted backup password', 'new vault password phrase', 'backend-revoked-device-and-approved-reenrollment');
    const recovered = { ...h.vault.identity.enrollment }, plaintext = h.vault.identity.open(h.ciphertext, h.nonce, h.original.encryptionPublicKey);
    const matches = h.vault.identity.matchesHistoryRecipient(h.original);
    const db = await new Promise(resolve => { const request = indexedDB.open('muvlk-sdk-v1'); request.onsuccess = () => resolve(request.result); });
    const record = await new Promise(resolve => { const r = db.transaction('vaults').objectStore('vaults').getAll(); r.onsuccess = () => resolve(r.result[0]); }); db.close();
    h.vault.lock(); return { failures, recovered, text: new TextDecoder().decode(plaintext), matches, nonextractable: !record.wrapped.signingKey.extractable };
  });
  assert.deepEqual(result.failures, [true, true, true]); assert.equal(result.recovered.encryptionPublicKey, state.original.encryptionPublicKey);
  assert.notEqual(result.recovered.authenticationPublicKey, state.original.authenticationPublicKey);
  assert.equal(result.text, 'Original history decrypted after recovery'); assert.equal(result.matches, true); assert.equal(result.nonextractable, true);
  checks.push('explicit encrypted backup import restores old encryption key, replaces signing key nonextractably and rejects wrong secret/account/occupied slot');
  await a.reload();
  const restored = await a.evaluate(async state => {
    const sdk = await import('/sdk.js'), vault = await sdk.DeviceVault.unlock(state.scope, 'new vault password phrase');
    const result = { enrollment: { ...vault.identity.enrollment }, matches: vault.identity.matchesHistoryRecipient(state.original) }; vault.lock(); return result;
  }, state);
  assert.deepEqual(restored.enrollment, result.recovered); assert.equal(restored.matches, true);
  checks.push('browser refresh restores the imported encryption key and immutable historical recipient approvals');
  await fs.writeFile(path.join(folder, 'result.json'), JSON.stringify({ passed: true, checks, realIndexedDB: true, realCrossTabBroadcastChannel: true, signingNonextractable: true }, null, 2));
  console.log(`Phase 4 recovery browser checks: ${checks.length} passed. ${folder}`);
} catch (error) { await fs.writeFile(path.join(folder, 'result.json'), JSON.stringify({ passed: false, checks, error: error.message }, null, 2)); throw error; }
finally { await context.close(); await browser.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
