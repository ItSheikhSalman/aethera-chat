import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { startExample } from '../examples/gharwork/server.mjs';
const output = await fs.mkdtemp(path.resolve('../../artifacts/sdk-phase3-vault-'));
const example = await startExample();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const checks = [];
try {
  const page = await browser.newPage(); await page.goto(example.origin);
  const results = await page.evaluate(async () => {
    const { DeviceVault } = await import('/sdk.js');
    const scope = { version: 1, appId: 'test-app', accountId: 'alice', participantId: 'ali', deviceId: 'phone', origin: location.origin };
    const password = 'test-only strong unlock phrase';
    const first = await DeviceVault.create(scope, password); const enrollment = { ...first.identity.enrollment };
    const db = await new Promise((resolve, reject) => { const r = indexedDB.open('muvlk-sdk-v1'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    const stored = await new Promise(resolve => { const r = db.transaction('vaults').objectStore('vaults').getAll(); r.onsuccess = () => resolve(r.result[0]); }); db.close();
    if (stored.wrapped.signingKey.extractable || typeof stored.wrapped.ciphertext !== 'string' || JSON.stringify(stored).includes(password) || 'encryptionKey' in stored.wrapped) throw new Error('Unsafe vault record');
    first.lock(); const restored = await DeviceVault.unlock(scope, password);
    if (JSON.stringify(restored.identity.enrollment) !== JSON.stringify(enrollment)) throw new Error('Identity changed');
    const failures = [];
    for (const fn of [() => DeviceVault.create(scope, password), () => DeviceVault.unlock(scope, 'incorrect password phrase'), () => DeviceVault.unlock({ ...scope, accountId: 'bob' }, password)]) {
      try { await fn(); failures.push(false); } catch { failures.push(true); }
    }
    restored.lock(); window.vaultTest = { scope, password, enrollment };
    return { failures, nonextractable: !stored.wrapped.signingKey.extractable, wrappedEncryption: true };
  });
  assert.deepEqual(results.failures, [true, true, true]); checks.push('real IndexedDB preserves nonextractable Ed25519 and password-wrapped encryption identity; wrong password/account and silent replacement denied');
  const state = await page.evaluate(() => window.vaultTest); await page.reload();
  assert.equal(await page.evaluate(async state => {
    const { DeviceVault } = await import('/sdk.js'); const vault = await DeviceVault.unlock(state.scope, state.password);
    const same = JSON.stringify(vault.identity.enrollment) === JSON.stringify(state.enrollment); vault.lock(); return same;
  }, state), true); checks.push('refresh restores the identical approved public identity');
  await page.evaluate(async state => {
    const { DeviceVault, DeviceIdentity } = await import('/sdk.js');
    const vault = await DeviceVault.unlock(state.scope, state.password);
    const approved = { ...vault.identity.enrollment, peerId: 'f'.repeat(32) };
    vault.pins.verify('test-app', approved); await vault.savePins(); vault.lock();
    const restored = await DeviceVault.unlock(state.scope, state.password), other = await DeviceIdentity.generate('ali', 'phone', location.origin);
    try { restored.pins.verify('test-app', { ...approved, encryptionPublicKey: other.enrollment.encryptionPublicKey }); throw new Error('Pin bypass'); }
    catch (error) { if (error.code !== 'key_changed') throw error; }
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) { if (this.name === 'vaults') throw new DOMException('Test quota', 'QuotaExceededError'); return original.apply(this, args); };
    try { await restored.savePins(); throw new Error('Quota bypass'); } catch (error) { if (error.code !== 'storage_quota') throw error; }
    finally { IDBObjectStore.prototype.put = original; }
    await restored.savePins(); restored.lock(); other.destroy();
    const db = await new Promise(resolve => { const req = indexedDB.open('muvlk-sdk-v1'); req.onsuccess = () => resolve(req.result); });
    await new Promise(resolve => { const tx = db.transaction('vaults', 'readwrite'), req = tx.objectStore('vaults').getAll(); req.onsuccess = () => {
      const row = req.result[0]; row.wrapped.ciphertext = (row.wrapped.ciphertext[0] === 'A' ? 'B' : 'A') + row.wrapped.ciphertext.slice(1); tx.objectStore('vaults').put(row);
    }; tx.oncomplete = resolve; }); db.close();
    try { await DeviceVault.unlock(state.scope, state.password); throw new Error('Corrupt vault bypass'); } catch (error) { if (error.code !== 'vault_unlock_failed') throw error; }
    try { await DeviceVault.create(state.scope, state.password); throw new Error('Silent replacement'); } catch (error) { if (error.code !== 'vault_exists') throw error; }
  }, state);
  checks.push('encrypted persistent pins reject substitution; vault quota recovery and corrupted-key rejection preserve established identity');
  await page.evaluate(async state => {
    const { DeviceVault } = await import('/sdk.js');
    try { await DeviceVault.reset(state.scope, 'too-short', 'backend-revoked-device-and-approved-reenrollment'); throw new Error('Invalid reset accepted'); }
    catch (error) { if (error.code !== 'vault_password') throw error; }
    try { await DeviceVault.create(state.scope, state.password); throw new Error('Failed reset lost enrollment marker'); }
    catch (error) { if (error.code !== 'vault_exists') throw error; }
    const fresh = await DeviceVault.reset(state.scope, state.password, 'backend-revoked-device-and-approved-reenrollment');
    const second = await DeviceVault.unlock(state.scope, state.password);
    await fresh.savePins();
    try { await second.savePins(); throw new Error('Stale vault writer accepted'); } catch (error) { if (error.code !== 'vault_conflict') throw error; }
    fresh.lock(); second.lock();
  }, state);
  checks.push('failed reset preserves the enrollment marker; explicit reset succeeds and stale concurrent vault writers fail closed');
  await fs.writeFile(path.join(output, 'result.json'), JSON.stringify({ passed: true, checks, realIndexedDB: true }, null, 2));
  console.log(`Vault browser checks: ${checks.length} passed. ${output}`);
} finally { await browser.close(); await example.close(); }
