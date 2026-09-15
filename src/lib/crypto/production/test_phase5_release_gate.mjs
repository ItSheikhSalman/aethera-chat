// ==============================================================================
// MUVLK PROTOCOL V3 — PHASE 5 FINAL RELEASE GATE TEST SUITE
// Requirements 1, 2, 3, 14, 15, 17, 19, 20:
// Validates production feature gating, active subsystems, and fail-closed protections.
// ==============================================================================

import {
  OBJECT_REGISTRY,
  OBJECT_TYPE,
  CRYPTO_STATUS,
  RECOVERY_SHARE_FORMAT,
  RECOVERY_SHAMIR_FEATURE,
} from './cryptoRegistry.js';
import {
  generateRecoveryRoot,
  splitRecoveryRoot,
  combineRecoveryShares,
  rotateRecoveryShares,
  rotateRecoveryRoot,
  reconstructRecoveryRoot,
  parseShareEnvelope,
  RECOVERY_SHAMIR_STATUS,
  RecoveryDependencyUnavailableError,
  assertRecoveryShamirAvailable,
  defaultThresholdEngine,
  SHARE_PROTECTION_MODE,
  __MUVLK_SHAMIR_COMBINE_CALLS__,
  resetShamirCallCounter,
} from './recovery.js';
import { SecureVault, InMemoryVaultStorage, VAULT_RECORD_TYPES } from './secureVault.js';
import { SecurityAuditLog, AUDIT_EVENT_TYPES } from './securityAuditLog.js';
import { createEncryptedBackup, restoreEncryptedBackup } from './backupRestore.js';
import { migrateCryptoObject } from './cryptoMigration.js';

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

console.log('============================================================');
console.log('MUVLK PROTOCOL V3: PHASE 5 RELEASE GATE TEST SUITE');
console.log('============================================================\n');

// Ensure clean production environment without test flags
delete process.env.MUVLK_ALLOW_TEST_SHAMIR;

// ------------------------------------------------------------------------------
// Test 1: Verify Active Subsystem Status Matrix
// ------------------------------------------------------------------------------
console.log('Test 1: Verifying Active Subsystem Status Matrix in Registry...');

assert(OBJECT_REGISTRY[OBJECT_TYPE.VAULT_CONTAINER].status === CRYPTO_STATUS.ACTIVE, 'Secure Vault is ACTIVE');
assert(OBJECT_REGISTRY[OBJECT_TYPE.VAULT_RECORD].status === CRYPTO_STATUS.ACTIVE, 'Vault Record format is ACTIVE');
assert(OBJECT_REGISTRY[OBJECT_TYPE.BACKUP_PACKAGE].status === CRYPTO_STATUS.ACTIVE, 'Encrypted Backup is ACTIVE');
assert(OBJECT_REGISTRY[OBJECT_TYPE.MIGRATION_MANIFEST].status === CRYPTO_STATUS.ACTIVE, 'Migration Engine is ACTIVE');
assert(OBJECT_REGISTRY[OBJECT_TYPE.AUDIT_ENTRY].status === CRYPTO_STATUS.ACTIVE, 'Tamper-Evident Audit is ACTIVE');

// Format vs Feature Distinction (Requirement 1 & 5)
assert(RECOVERY_SHARE_FORMAT === CRYPTO_STATUS.ACTIVE, 'RECOVERY_SHARE_FORMAT is ACTIVE');
assert(
  RECOVERY_SHAMIR_STATUS === 'BLOCKED_PENDING_DEPENDENCY_VERIFICATION',
  'RECOVERY_SHAMIR_STATUS is BLOCKED_PENDING_DEPENDENCY_VERIFICATION'
);
assert(
  RECOVERY_SHAMIR_STATUS !== CRYPTO_STATUS.ACTIVE,
  'Shamir Recovery Feature is strictly NOT ACTIVE in production'
);

// ------------------------------------------------------------------------------
// Test 2: Production Feature Gating (Requirement 2 & 20)
// User / production path attempting recovery MUST fail-closed
// ------------------------------------------------------------------------------
console.log('\nTest 2: Negative Production Recovery Invocations (Fail-Closed)...');

resetShamirCallCounter();
const sampleRoot = generateRecoveryRoot();

// 2a. splitRecoveryRoot in production
let splitBlocked = false;
try {
  await splitRecoveryRoot(sampleRoot, SHARE_PROTECTION_MODE.PASSPHRASE_ENCRYPTED, 'ProdPass123!');
} catch (e) {
  if (e instanceof RecoveryDependencyUnavailableError) {
    splitBlocked = true;
    assert(
      e.message === 'Threshold recovery is temporarily unavailable pending cryptographic dependency verification.',
      'Error message is safe and user-informative'
    );
  }
}
assert(splitBlocked, 'splitRecoveryRoot in production strictly throws RecoveryDependencyUnavailableError');

// 2b. combineRecoveryShares in production
let combineBlocked = false;
try {
  await combineRecoveryShares([new Uint8Array(100), new Uint8Array(100), new Uint8Array(100)]);
} catch (e) {
  if (e instanceof RecoveryDependencyUnavailableError) {
    combineBlocked = true;
  }
}
assert(combineBlocked, 'combineRecoveryShares in production strictly throws RecoveryDependencyUnavailableError');

// 2c. reconstructRecoveryRoot in production
let reconstructBlocked = false;
try {
  await reconstructRecoveryRoot([new Uint8Array(100), new Uint8Array(100), new Uint8Array(100)]);
} catch (e) {
  if (e instanceof RecoveryDependencyUnavailableError) {
    reconstructBlocked = true;
  }
}
assert(reconstructBlocked, 'reconstructRecoveryRoot in production strictly throws RecoveryDependencyUnavailableError');

// 2d. rotateRecoveryShares in production
let rotateSharesBlocked = false;
try {
  await rotateRecoveryShares(sampleRoot, new Uint8Array(32), new Uint8Array(32));
} catch (e) {
  if (e instanceof RecoveryDependencyUnavailableError) {
    rotateSharesBlocked = true;
  }
}
assert(rotateSharesBlocked, 'rotateRecoveryShares in production strictly throws RecoveryDependencyUnavailableError');

// 2e. rotateRecoveryRoot in production
let rotateRootBlocked = false;
try {
  await rotateRecoveryRoot(sampleRoot, new Uint8Array(32), new Uint8Array(32));
} catch (e) {
  if (e instanceof RecoveryDependencyUnavailableError) {
    rotateRootBlocked = true;
  }
}
assert(rotateRootBlocked, 'rotateRecoveryRoot in production strictly throws RecoveryDependencyUnavailableError');

// Verify zero unsafe library combine calls occurred
assert(__MUVLK_SHAMIR_COMBINE_CALLS__ === 0, 'Zero unsafe underlying library calls occurred during production attempts');

// ------------------------------------------------------------------------------
// Test 3: Shamir Future Activation Interface & Adapter Isolation (Requirement 17)
// ------------------------------------------------------------------------------
console.log('\nTest 3: Threshold Engine Interface & Adapter Verification...');

const engineStatus = defaultThresholdEngine.getSecurityStatus();
assert(engineStatus.status === 'BLOCKED_PENDING_DEPENDENCY_VERIFICATION', 'Engine reports BLOCKED status');
assert(engineStatus.featureAvailable === false, 'Engine reports featureAvailable === false');
assert(defaultThresholdEngine.validateDependency() === false, 'validateDependency returns false for defective dependency');

// Direct engine invocation without test option strictly fails
let directEngineBlocked = false;
try {
  await defaultThresholdEngine.split(sampleRoot, 5, 3);
} catch (e) {
  if (e instanceof RecoveryDependencyUnavailableError) {
    directEngineBlocked = true;
  }
}
assert(directEngineBlocked, 'Direct defaultThresholdEngine.split() fails closed without test authorization');

// ------------------------------------------------------------------------------
// Test 4: MREC Canonical Format Parsing Remains Valid Independent of Feature Gating
// ------------------------------------------------------------------------------
console.log('\nTest 4: MREC Binary Format Independence...');

// Construct a synthetic valid MREC envelope
const syntheticHeader = new Uint8Array(41);
const view = new DataView(syntheticHeader.buffer, syntheticHeader.byteOffset, syntheticHeader.byteLength);
syntheticHeader.set([0x4d, 0x52, 0x45, 0x43], 0); // 'MREC'
view.setUint16(4, 1, false); // RecoveryVersion
syntheticHeader.set(new Uint8Array(16).fill(0xee), 6); // ShareSetID
syntheticHeader[22] = 2; // ShareNumber
syntheticHeader[23] = 42; // ShamirX
syntheticHeader[24] = 3; // Threshold
syntheticHeader[25] = 5; // TotalShares
view.setBigUint64(26, BigInt(1725660000000), false); // CreatedAt
view.setUint16(34, 3, false); // ProtocolVersion
syntheticHeader[36] = 0; // RawExport
view.setUint32(37, 32, false); // PayloadLength: 32 bytes

const syntheticPayload = new Uint8Array(32).fill(0x33);
const rawEnvelope = new Uint8Array(41 + 32 + 32);
rawEnvelope.set(syntheticHeader, 0);
rawEnvelope.set(syntheticPayload, 41);

const sha3 = (await import('@noble/hashes/sha3.js')).sha3_256;
const checksum = sha3(rawEnvelope.slice(0, 41 + 32));
rawEnvelope.set(checksum, 41 + 32);

const parsed = parseShareEnvelope(rawEnvelope);
assert(parsed.shareNumber === 2, 'Parsed synthetic share envelope ShareNumber');
assert(parsed.shamirX === 42, 'Parsed synthetic share envelope ShamirX coordinate');
assert(parsed.threshold === 3, 'Parsed threshold');
assert(parsed.totalShares === 5, 'Parsed totalShares');

// ------------------------------------------------------------------------------
// Test 5: Secure Vault Operates Flawlessly Without Recovery (Requirement 14)
// ------------------------------------------------------------------------------
console.log('\nTest 5: Secure Vault Active & Operational Without Shamir Recovery...');

const vault = new SecureVault({ storageAdapter: new InMemoryVaultStorage() });
await vault.initialize({ passphrase: 'My-Strong-Vault-Passphrase-2026!' });
assert(!vault.isLocked, 'Vault initialized successfully with passphrase only');

const secretData = new TextEncoder().encode('Confidential-Vault-Record-Data');
const recId = await vault.putRecord(VAULT_RECORD_TYPES.IDENTITY_MATERIAL, secretData);
assert(typeof recId === 'string' && recId.length === 32, 'Record stored under domain-separated key');

vault.lockVault();
assert(vault.isLocked, 'Vault locked safely');

await vault.unlockWithPassphrase('My-Strong-Vault-Passphrase-2026!');
assert(!vault.isLocked, 'Vault unlocked with passphrase');

const retrieved = await vault.getRecord(recId);
assert(
  new TextDecoder().decode(retrieved) === 'Confidential-Vault-Record-Data',
  'Record retrieved and decrypted perfectly without Shamir recovery'
);

// ------------------------------------------------------------------------------
// Test 6: Encrypted Backup Operates Flawlessly Without Recovery (Requirement 15)
// ------------------------------------------------------------------------------
console.log('\nTest 6: Encrypted Backup Operational Without Shamir Recovery...');

const auditLog = new SecurityAuditLog();
await auditLog.appendEvent(AUDIT_EVENT_TYPES.VAULT_CREATED, { status: 'OK' });

const backupBytes = await createEncryptedBackup({
  vault,
  auditLog,
  passphrase: 'Independent-Backup-Pass-2026!',
});
assert(backupBytes instanceof Uint8Array && backupBytes.length > 136, 'Backup package created without Shamir dependency');

const targetVault = new SecureVault({ storageAdapter: new InMemoryVaultStorage() });
const restoreRes = await restoreEncryptedBackup({
  backupBytes,
  passphrase: 'Independent-Backup-Pass-2026!',
  targetVault,
});
assert(restoreRes.status === 'SUCCESS', 'Backup restored successfully without Shamir dependency');
assert(restoreRes.recordsRestored === 1, 'Restored vault record');

console.log('\n============================================================');
console.log(`PHASE 5 RELEASE GATE TEST SUITE: ${passedTests}/${totalTests} TESTS PASSED`);
console.log('Production gating, fail-closed security, and active subsystem isolation verified.');
console.log('============================================================\n');
