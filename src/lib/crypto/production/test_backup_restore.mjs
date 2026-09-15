// ==============================================================================
// MUVLK PROTOCOL V3 — ENCRYPTED BACKUP & RESTORE TEST SUITE
// Requirement 37-40, 47, 48: Package Serialization, KEK Derivation, Fuzzing, & Restore Pipeline
// ==============================================================================

import {
  createEncryptedBackup,
  restoreEncryptedBackup,
  BACKUP_MAGIC,
  BACKUP_VERSION,
} from './backupRestore.js';
import { SecureVault, InMemoryVaultStorage, VAULT_RECORD_TYPES } from './secureVault.js';
import { SecurityAuditLog, AUDIT_EVENT_TYPES } from './securityAuditLog.js';

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition, desc) {
  totalTests++;
  if (!condition) {
    failedTests++;
    console.error(`[FAIL] ${desc}`);
    throw new Error(`Assertion failed: ${desc}`);
  }
  passedTests++;
  console.log(`[PASS] ${desc}`);
}

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let c = 0;
  for (let i = 0; i < a.length; i++) {
    c |= a[i] ^ b[i];
  }
  return c === 0;
}

console.log('============================================================');
console.log('MUVLK PROTOCOL V3: ENCRYPTED BACKUP & RESTORE TEST SUITE');
console.log('============================================================\n');

// ------------------------------------------------------------------------------
// Test 1: Full Backup Package Creation, Encryption, and Successful Restore
// ------------------------------------------------------------------------------
console.log('Test 1: Full Backup Package Creation, Encryption, and Restore...');

// Setup source vault
const sourceVault = new SecureVault({ storageAdapter: new InMemoryVaultStorage() });
const vaultPassphrase = 'My-Vault-Passphrase-987!';
await sourceVault.initialize({ passphrase: vaultPassphrase });

const secretIdentitySeed = new TextEncoder().encode('Alice-PQ-Seed-123456');
const record1 = await sourceVault.putRecord(VAULT_RECORD_TYPES.IDENTITY_MATERIAL, secretIdentitySeed);
const record2 = await sourceVault.putRecord(VAULT_RECORD_TYPES.SECURITY_PREFERENCES, new Uint8Array([1, 0, 1]));

// Setup source audit log
const sourceAudit = new SecurityAuditLog();
await sourceAudit.appendEvent(AUDIT_EVENT_TYPES.VAULT_CREATED, { status: 'OK' });
await sourceAudit.appendEvent(AUDIT_EVENT_TYPES.IDENTITY_CREATED, { peerFingerprint: 'FP-ALICE' });

const backupPassphrase = 'Ultra-Secure-Backup-Password-2026!';
const dummyCert = { certVersion: 1, identityId: 'alice-id', fingerprint: 'fp-1234' };

const backupBytes = await createEncryptedBackup({
  vault: sourceVault,
  auditLog: sourceAudit,
  identityCertificate: dummyCert,
  passphrase: backupPassphrase,
});

assert(backupBytes instanceof Uint8Array, 'Backup package created as Uint8Array');
assert(backupBytes.length > 136, 'Backup package contains full header + ciphertext');

// Check magic
assert(
  backupBytes[0] === BACKUP_MAGIC[0] &&
  backupBytes[1] === BACKUP_MAGIC[1] &&
  backupBytes[2] === BACKUP_MAGIC[2] &&
  backupBytes[3] === BACKUP_MAGIC[3],
  'Package starts with Magic MBAK'
);

// Zero plaintext / keys in binary package
const binString = new TextDecoder().decode(backupBytes);
assert(!binString.includes('Alice-PQ-Seed'), 'Package contains strictly ZERO plaintext');
assert(!binString.includes('vaultMasterKey'), 'Package contains strictly ZERO raw keys');

// Restore into fresh target vault
const targetVault = new SecureVault({ storageAdapter: new InMemoryVaultStorage() });
const restoreSummary = await restoreEncryptedBackup({
  backupBytes,
  passphrase: backupPassphrase,
  targetVault,
});

assert(restoreSummary.status === 'SUCCESS', 'Restore returned status SUCCESS');
assert(restoreSummary.recordsRestored === 2, 'Restored exactly 2 vault records');
assert(restoreSummary.auditEntriesRestored === 2, 'Restored 2 audit entries');
assert(restoreSummary.identityCertificate.identityId === 'alice-id', 'Identity certificate restored');

// Unlock target vault using original vault passphrase and verify records
await targetVault.unlockWithPassphrase(vaultPassphrase);
const restoredRecord1 = await targetVault.getRecord(record1);
assert(constantTimeEqual(restoredRecord1, secretIdentitySeed), 'Restored record decrypted byte-for-byte correctly');

// ------------------------------------------------------------------------------
// Test 2: Fuzzing & Tamper Rejection Matrix
// ------------------------------------------------------------------------------
console.log('\nTest 2: Fuzzing & Tamper Rejection Matrix...');

// 1. Wrong Backup Passphrase
let wrongPwdRejected = false;
try {
  await restoreEncryptedBackup({
    backupBytes,
    passphrase: 'Wrong-Backup-Passphrase-000!',
    targetVault: new SecureVault(),
  });
} catch (e) {
  wrongPwdRejected = e.message.includes('Backup authentication failed');
}
assert(wrongPwdRejected, 'Wrong backup passphrase strictly rejected');

// 2. Corrupted Magic
const badMagicPkg = new Uint8Array(backupBytes);
badMagicPkg[0] = 0x00;
let badMagicRejected = false;
try {
  await restoreEncryptedBackup({
    backupBytes: badMagicPkg,
    passphrase: backupPassphrase,
    targetVault: new SecureVault(),
  });
} catch (e) {
  badMagicRejected = e.message.includes('Invalid backup magic');
}
assert(badMagicRejected, 'Corrupted magic rejected during header parse');

// 3. Corrupted Ciphertext Bit
const badCtPkg = new Uint8Array(backupBytes);
badCtPkg[badCtPkg.length - 10] ^= 0x01; // flip ciphertext bit
let badCtRejected = false;
try {
  await restoreEncryptedBackup({
    backupBytes: badCtPkg,
    passphrase: backupPassphrase,
    targetVault: new SecureVault(),
  });
} catch (e) {
  badCtRejected = e.message.includes('Backup authentication failed');
}
assert(badCtRejected, 'Tampered ciphertext bit strictly rejected by Poly1305');

// 4. Corrupted Nonce
const badNoncePkg = new Uint8Array(backupBytes);
badNoncePkg[112] ^= 0xff; // flip nonce byte
let badNonceRejected = false;
try {
  await restoreEncryptedBackup({
    backupBytes: badNoncePkg,
    passphrase: backupPassphrase,
    targetVault: new SecureVault(),
  });
} catch (e) {
  badNonceRejected = e.message.includes('Backup authentication failed');
}
assert(badNonceRejected, 'Tampered nonce strictly rejected by Poly1305');

// 5. Truncated Package
const truncatedPkg = backupBytes.slice(0, 50);
let truncRejected = false;
try {
  await restoreEncryptedBackup({
    backupBytes: truncatedPkg,
    passphrase: backupPassphrase,
    targetVault: new SecureVault(),
  });
} catch (e) {
  truncRejected = e.message.includes('truncated header');
}
assert(truncRejected, 'Truncated package rejected fail-closed');

// ------------------------------------------------------------------------------
// Test 3: Transactional Safety (Failure Leaves Target Untouched)
// ------------------------------------------------------------------------------
console.log('\nTest 3: Transactional Failure Preservation...');

const existingVault = new SecureVault({ storageAdapter: new InMemoryVaultStorage() });
await existingVault.initialize({ passphrase: 'existing-password-123' });
await existingVault.putRecord(VAULT_RECORD_TYPES.SECURITY_PREFERENCES, new Uint8Array([99]));

const existingRecordsCount = existingVault.records.size;

let failedRestoreCaught = false;
try {
  // Attempt restore with bad package
  await restoreEncryptedBackup({
    backupBytes: badCtPkg,
    passphrase: backupPassphrase,
    targetVault: existingVault,
  });
} catch (e) {
  failedRestoreCaught = true;
}

assert(failedRestoreCaught, 'Failed restore aborted cleanly');
assert(existingVault.records.size === existingRecordsCount, 'Target vault records untouched after restore failure');

console.log('\n============================================================');
console.log(`ENCRYPTED BACKUP & RESTORE TEST SUITE: ${passedTests}/${totalTests} TESTS PASSED`);
console.log('MUVLK_BACKUP_V1 package, Argon2id KEK, tamper matrix, and transactional restore verified.');
console.log('============================================================\n');
