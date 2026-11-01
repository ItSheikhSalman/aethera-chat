import assert from 'node:assert/strict';
import { test } from 'node:test';
import sodium from 'libsodium-wrappers';
const { DeviceIdentity, IdentityPins } = await import(process.env.SDK_RECOVERY_TEST_MODULE ?? '../dist/index.js');
await sodium.ready;
const scope = { version: 1, appId: 'test-app', accountId: 'ali-account', participantId: 'ali', deviceId: 'phone', origin: 'https://app.example' };
const password = 'test-only strong encrypted backup passphrase';

test('encrypted backup restores encryption identity while generating a new nonextractable signing key', async () => {
  const alice = await DeviceIdentity.generate('ali', 'phone', scope.origin), bob = await DeviceIdentity.generate('bob', 'phone', scope.origin), pins = new IdentityPins();
  pins.verify(scope.appId, { ...bob.enrollment, peerId: 'a'.repeat(32) });
  const nonce = sodium.randombytes_buf(24), ciphertext = alice.box(new TextEncoder().encode('Historical encrypted data'), nonce, bob.enrollment.encryptionPublicKey);
  const backup = await alice.exportEncryptedBackup(scope, pins, password);
  assert.equal(JSON.stringify(backup).includes(password), false);
  assert.equal(Object.hasOwn(backup, 'encryptionKey'), false); assert.equal(Object.hasOwn(backup, 'signingKey'), false);
  const restored = await DeviceIdentity.importEncryptedBackup(backup, password, scope);
  assert.equal(restored.identity.enrollment.encryptionPublicKey, alice.enrollment.encryptionPublicKey);
  assert.notEqual(restored.identity.enrollment.authenticationPublicKey, alice.enrollment.authenticationPublicKey);
  assert.match(await alice.fingerprint(scope.appId), /^(?:[a-f0-9]{8} ){7}[a-f0-9]{8}$/);
  assert.notEqual(await restored.identity.fingerprint(scope.appId), await alice.fingerprint(scope.appId));
  assert.notEqual(await alice.fingerprint('other-app'), await alice.fingerprint(scope.appId));
  assert.equal(restored.identity.matchesHistoryRecipient(alice.enrollment), true);
  assert.equal(restored.identity.matchesHistoryRecipient({ ...alice.enrollment, participantId: 'other' }), false);
  assert.equal(new TextDecoder().decode(bob.open(ciphertext, nonce, restored.identity.enrollment.encryptionPublicKey)), 'Historical encrypted data');
  const selfNonce = sodium.randombytes_buf(24), selfCiphertext = alice.box(new TextEncoder().encode('Original sender copy'), selfNonce, alice.enrollment.encryptionPublicKey);
  assert.equal(new TextDecoder().decode(restored.identity.open(selfCiphertext, selfNonce, alice.enrollment.encryptionPublicKey)), 'Original sender copy');
  assert.deepEqual(restored.pins.snapshot(), pins.snapshot());
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const wrapped = await restored.identity.wrapForVault(key, scope, restored.pins);
  assert.equal(wrapped.signingKey.extractable, false);
  await assert.rejects(crypto.subtle.exportKey('pkcs8', wrapped.signingKey));
  const reunlocked = await DeviceIdentity.restoreVault(wrapped, key, scope);
  assert.equal(reunlocked.identity.matchesHistoryRecipient(alice.enrollment), true);
  reunlocked.identity.destroy(); restored.identity.destroy(); alice.destroy(); bob.destroy();
});
test('backup password, ciphertext, routing, KDF downgrade and oversized data fail without replacing identity', async () => {
  const identity = await DeviceIdentity.generate(scope.participantId, scope.deviceId, scope.origin), pins = new IdentityPins(), backup = await identity.exportEncryptedBackup(scope, pins, password);
  await assert.rejects(DeviceIdentity.importEncryptedBackup(backup, 'incorrect encrypted backup password', scope), { code: 'backup_unlock_failed' });
  for (const changed of [
    { ...backup, iterations: 1 }, { ...backup, version: 2 }, { ...backup, text: 'plaintext' },
    { ...backup, scope: { ...backup.scope, accountId: 'other-account' } },
    { ...backup, ciphertext: (backup.ciphertext[0] === 'A' ? 'B' : 'A') + backup.ciphertext.slice(1) },
    { ...backup, ciphertext: 'A'.repeat(1048577) }, { ...backup, enrollment: { ...backup.enrollment, origin: 'https://other.example' } },
  ]) await assert.rejects(DeviceIdentity.importEncryptedBackup(changed, password, scope));
  await assert.rejects(DeviceIdentity.importEncryptedBackup(backup, password, { ...scope, deviceId: 'different' }), { code: 'backup_scope' });
  assert.equal(typeof await identity.signProof(new Uint8Array(32)), 'string'); identity.destroy();
});
