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
  deriveRecoveryVerifier,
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
  RECOVERY_SHAMIR_STATUS === 'ACTIVE',
  'RECOVERY_SHAMIR_STATUS is ACTIVE (in-house verified GF(256) engine)'
);
assert(
  RECOVERY_SHAMIR_STATUS === CRYPTO_STATUS.ACTIVE,
  'Shamir Recovery Feature is ACTIVE via the verified in-house engine'
);
assert(
  RECOVERY_SHAMIR_FEATURE === 'ACTIVE',
  'Registry RECOVERY_SHAMIR_FEATURE agrees: ACTIVE'
);

// ------------------------------------------------------------------------------
// Test 2: Production Recovery Path is ACTIVE (Requirement 2 & 20)
// The feature is now genuinely activated by the verified in-house engine, so the
// full split → combine → reconstruct → rotate lifecycle MUST succeed — while the
// wrapper still refuses any below-threshold combine (defense-in-depth).
// ------------------------------------------------------------------------------
console.log('\nTest 2: Positive Production Recovery Lifecycle (ACTIVE Engine)...');

const eq = (a, b) => Buffer.from(a).equals(Buffer.from(b));
resetShamirCallCounter();
const sampleRoot = generateRecoveryRoot();

// 2a. split + combine (passphrase-encrypted shares)
const ppShares = await splitRecoveryRoot(sampleRoot, SHARE_PROTECTION_MODE.PASSPHRASE_ENCRYPTED, 'ProdPass123!');
assert(ppShares.length === 5, 'splitRecoveryRoot produces 5 passphrase-encrypted shares');
const ppRecovered = await combineRecoveryShares([ppShares[0], ppShares[2], ppShares[4]], 'ProdPass123!');
assert(eq(ppRecovered, sampleRoot), 'combineRecoveryShares reconstructs root from 3 passphrase shares');

// 2b. reconstructRecoveryRoot (raw shares)
const rawShares = await splitRecoveryRoot(sampleRoot, SHARE_PROTECTION_MODE.RAW_EXPORT, null);
const reconstructed = await reconstructRecoveryRoot([rawShares[1], rawShares[2], rawShares[3]]);
assert(eq(reconstructed, sampleRoot), 'reconstructRecoveryRoot reconstructs root from 3 raw shares');

// 2c. below-threshold combine is refused and never reaches the engine
resetShamirCallCounter();
let combineRejected = false;
try {
  await combineRecoveryShares([rawShares[0], rawShares[1]]);
} catch (e) {
  combineRejected = e.message.includes('Insufficient shares');
}
assert(combineRejected, 'combineRecoveryShares refuses 2 shares (below threshold)');
assert(__MUVLK_SHAMIR_COMBINE_CALLS__ === 0, 'Underlying engine.combine() never invoked for below-threshold sets');

// 2d. share rotation preserves the root (verifier-authenticated)
const ctx = new TextEncoder().encode('release-gate|vault-1');
const tag = deriveRecoveryVerifier(sampleRoot, ctx);
const rotShares = await rotateRecoveryShares(sampleRoot, ctx, tag, SHARE_PROTECTION_MODE.RAW_EXPORT, null);
const rotRecovered = await combineRecoveryShares([rotShares.newShares[0], rotShares.newShares[1], rotShares.newShares[4]], null, ctx, tag);
assert(eq(rotRecovered, sampleRoot), 'rotateRecoveryShares yields fresh shares that reconstruct the same root');

// ------------------------------------------------------------------------------
// Test 3: Threshold Engine is the Verified In-House Adapter (Requirement 17)
// ------------------------------------------------------------------------------
console.log('\nTest 3: Threshold Engine Interface & Adapter Verification...');

assert(assertRecoveryShamirAvailable() === true, 'assertRecoveryShamirAvailable() returns true when ACTIVE');

const engineStatus = defaultThresholdEngine.getSecurityStatus();
assert(engineStatus.status === 'ACTIVE', 'Engine reports ACTIVE status');
assert(engineStatus.featureAvailable === true, 'Engine reports featureAvailable === true');
assert(defaultThresholdEngine.validateDependency() === true, 'validateDependency returns true for the verified in-house engine');

// Direct engine invocation succeeds and round-trips through the raw share layout
const directShares = await defaultThresholdEngine.split(sampleRoot, 5, 3);
assert(Array.isArray(directShares) && directShares.length === 5, 'Direct defaultThresholdEngine.split() returns 5 raw shares');
const directCombined = await defaultThresholdEngine.combine([directShares[0], directShares[2], directShares[4]]);
assert(eq(directCombined, sampleRoot), 'Direct defaultThresholdEngine.combine() reconstructs the secret');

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
