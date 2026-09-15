// ==============================================================================
// MUVLK PROTOCOL V3 — BACKUP RESTORE TRANSACTIONAL & AUDIT-ANCHOR REGRESSION SUITE
//
// Targeted regression coverage for two remediated findings:
//
//  MZ-P2-003 (Transactional restore): Step 9 must be a genuine
//    snapshot -> commit -> rollback transaction. A failure DURING the commit
//    (e.g. storage write fails after the in-memory vault has been overwritten)
//    must leave the target vault EXACTLY in its pre-restore state — never
//    half-overwritten with the backup's contents, never cleared.
//
//  MZ-P2-004 (Externally-anchored audit trust): backup-carried checkpoints are
//    not authoritative on their own. Trust is only elevated when the caller
//    supplies external material that the restored chain must satisfy:
//      - a pinned checkpoint anchor {sequenceNumber, entryHash}; and/or
//      - a trusted ML-DSA signing key that actually verifies >=1 checkpoint.
//    A signing key supplied against a backup with ZERO checkpoints proves
//    nothing and MUST NOT be reported as signature-verified.
//
// The existing test_backup_restore.mjs Test 3 only fails at Step 4 (AEAD),
// BEFORE Step 9, so it never exercised the commit/rollback path. This suite
// forces a failure INSIDE the commit.
// ==============================================================================

import { createEncryptedBackup, restoreEncryptedBackup } from './backupRestore.js';
import { SecureVault, InMemoryVaultStorage, VAULT_RECORD_TYPES } from './secureVault.js';
import { SecurityAuditLog, AUDIT_EVENT_TYPES } from './securityAuditLog.js';
import { generateMLDSAKeyPair } from './signatures.js';

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition, desc) {
  totalTests++;
  if (!condition) {
    failedTests++;
    console.error(`  [FAIL] ${desc}`);
    throw new Error(`Assertion failed: ${desc}`);
  }
  passedTests++;
  console.log(`  [PASS] ${desc}`);
}

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let c = 0;
  for (let i = 0; i < a.length; i++) c |= a[i] ^ b[i];
  return c === 0;
}

/**
 * Storage adapter that behaves exactly like InMemoryVaultStorage until armed.
 * Once `failWritesRemaining > 0`, the next writeVault() throws (and decrements),
 * simulating a persistent-storage failure at a precise point. Subsequent writes
 * (e.g. the rollback persist) succeed normally.
 */
class ArmableFailingStorage {
  constructor() {
    this.vaultData = null;
    this.failWritesRemaining = 0;
    this.writeCalls = 0;
  }
  async writeVault(data) {
    this.writeCalls++;
    if (this.failWritesRemaining > 0) {
      this.failWritesRemaining--;
      throw new Error('Simulated persistent-storage failure during commit');
    }
    this.vaultData = JSON.parse(JSON.stringify(data));
  }
  async readVault() {
    return this.vaultData ? JSON.parse(JSON.stringify(this.vaultData)) : null;
  }
}

console.log('============================================================');
console.log('MUVLK BACKUP RESTORE — TRANSACTIONAL & AUDIT-ANCHOR SUITE');
console.log('============================================================\n');

// ------------------------------------------------------------------------------
// Shared source backup (2 vault records, 2 audit entries, NO checkpoints)
// ------------------------------------------------------------------------------
const SRC_VAULT_PASS = 'Source-Vault-Passphrase-2026!';
const BACKUP_PASS = 'Ultra-Secure-Backup-Password-2026!';

const sourceVault = new SecureVault({ storageAdapter: new InMemoryVaultStorage() });
await sourceVault.initialize({ passphrase: SRC_VAULT_PASS });
const srcSeed = new TextEncoder().encode('Alice-PQ-Seed-transactional');
await sourceVault.putRecord(VAULT_RECORD_TYPES.IDENTITY_MATERIAL, srcSeed);
await sourceVault.putRecord(VAULT_RECORD_TYPES.SECURITY_PREFERENCES, new Uint8Array([1, 0, 1]));

const sourceAudit = new SecurityAuditLog(); // no signing key => zero checkpoints
await sourceAudit.appendEvent(AUDIT_EVENT_TYPES.VAULT_CREATED, { status: 'OK' });
await sourceAudit.appendEvent(AUDIT_EVENT_TYPES.SECURITY_SETTING_CHANGED, { setting: 'extreme100' });

const dummyCert = { certVersion: 1, identityId: 'alice-id', fingerprint: 'fp-1234' };

const backupBytes = await createEncryptedBackup({
  vault: sourceVault,
  auditLog: sourceAudit,
  identityCertificate: dummyCert,
  passphrase: BACKUP_PASS,
});

// ------------------------------------------------------------------------------
// Test A: MZ-P2-003 — commit failure rolls the target vault fully back
// ------------------------------------------------------------------------------
console.log('Test A: Transactional rollback when save() fails mid-commit (MZ-P2-003)...');

const armable = new ArmableFailingStorage();
const targetVault = new SecureVault({ storageAdapter: armable });
const TARGET_VAULT_PASS = 'Target-Preexisting-Vault-999!';
await targetVault.initialize({ passphrase: TARGET_VAULT_PASS });
const preExistingMarker = new Uint8Array([0xee, 0xee, 0xee]);
const preRecordId = await targetVault.putRecord(VAULT_RECORD_TYPES.SECURITY_PREFERENCES, preExistingMarker);

// Snapshot the pre-restore state (record identities + count).
const preIds = new Set(targetVault.records.keys());
const preSize = targetVault.records.size;
assert(preSize === 1, 'Target vault begins with exactly its 1 pre-existing record');

// Arm the storage so ONLY the commit write fails; the rollback write succeeds.
armable.failWritesRemaining = 1;

let rollbackThrew = false;
let rollbackMsg = '';
try {
  await restoreEncryptedBackup({
    backupBytes,
    passphrase: BACKUP_PASS,
    targetVault,
  });
} catch (e) {
  rollbackThrew = true;
  rollbackMsg = e.message;
}

assert(rollbackThrew, 'Restore threw when the commit write failed');
assert(
  rollbackMsg.includes('Transactional restore aborted and rolled back'),
  'Error message identifies transactional abort + rollback'
);
assert(
  rollbackMsg.includes('Simulated persistent-storage failure during commit'),
  'Original commit failure is preserved (not masked by a secondary rollback error)'
);

// In-memory state must be the ORIGINAL pre-restore state — not the backup's 2
// records, and not an empty/cleared vault.
assert(targetVault.records.size === preSize, 'Target vault in-memory record count rolled back to pre-restore (1, not 2, not 0)');
let idsMatch = targetVault.records.size === preIds.size;
for (const k of targetVault.records.keys()) {
  if (!preIds.has(k)) idsMatch = false;
}
assert(idsMatch, 'Surviving record identities are exactly the pre-restore set (no backup records leaked in)');
assert(targetVault.records.has(preRecordId), 'The original pre-existing record is still present after rollback');

// Persisted storage must also reflect the rolled-back (1-record) state.
assert(armable.vaultData && Array.isArray(armable.vaultData.records), 'Rollback persisted a valid vault snapshot');
assert(armable.vaultData.records.length === 1, 'Persisted storage rolled back to 1 record');

// End-to-end: the vault must still be usable with its ORIGINAL passphrase, and
// the original record must decrypt byte-for-byte (proves wrappers survived too).
await targetVault.unlockWithPassphrase(TARGET_VAULT_PASS);
const recoveredMarker = await targetVault.getRecord(preRecordId);
assert(
  recoveredMarker && constantTimeEqual(recoveredMarker, preExistingMarker),
  'Original record still decrypts correctly after a rolled-back restore'
);

// ------------------------------------------------------------------------------
// Test B: Control — same pipeline, no failure => clean SUCCESS
// ------------------------------------------------------------------------------
console.log('\nTest B: Control — successful restore reports INTERNALLY_CONSISTENT_ONLY...');

const cleanTarget = new SecureVault({ storageAdapter: new InMemoryVaultStorage() });
const cleanSummary = await restoreEncryptedBackup({
  backupBytes,
  passphrase: BACKUP_PASS,
  targetVault: cleanTarget,
});
assert(cleanSummary.status === 'SUCCESS', 'Clean restore returns SUCCESS');
assert(cleanSummary.recordsRestored === 2, 'Clean restore restored 2 records');
assert(
  cleanSummary.auditTrustLevel === 'INTERNALLY_CONSISTENT_ONLY',
  'No external trust material => auditTrustLevel is honestly INTERNALLY_CONSISTENT_ONLY'
);

// ------------------------------------------------------------------------------
// Test C: MZ-P2-004 — external checkpoint anchor enforcement
// ------------------------------------------------------------------------------
console.log('\nTest C: External audit anchor enforcement (MZ-P2-004)...');

const srcTail = sourceAudit.entries[sourceAudit.entries.length - 1];
const goodAnchor = {
  sequenceNumber: srcTail.sequenceNumber,
  entryHash: new Uint8Array(srcTail.currentEntryHash), // 64-byte tail hash, pinned out-of-band
};

// C1: matching anchor => SUCCESS + EXTERNALLY_ANCHORED
const anchorTarget = new SecureVault({ storageAdapter: new InMemoryVaultStorage() });
const anchorSummary = await restoreEncryptedBackup({
  backupBytes,
  passphrase: BACKUP_PASS,
  targetVault: anchorTarget,
  trustedCheckpointAnchor: goodAnchor,
});
assert(anchorSummary.status === 'SUCCESS', 'Restore with a matching anchor succeeds');
assert(
  anchorSummary.auditTrustLevel === 'EXTERNALLY_ANCHORED',
  'Matching anchor (no signing key) => auditTrustLevel EXTERNALLY_ANCHORED'
);

// C2: tampered anchor hash => hard reject
const badAnchor = {
  sequenceNumber: srcTail.sequenceNumber,
  entryHash: new Uint8Array(srcTail.currentEntryHash),
};
badAnchor.entryHash[0] ^= 0x01; // flip one byte
let anchorMismatchThrew = false;
let anchorMismatchMsg = '';
try {
  await restoreEncryptedBackup({
    backupBytes,
    passphrase: BACKUP_PASS,
    targetVault: new SecureVault(),
    trustedCheckpointAnchor: badAnchor,
  });
} catch (e) {
  anchorMismatchThrew = true;
  anchorMismatchMsg = e.message;
}
assert(anchorMismatchThrew, 'Restore with a tampered anchor hash is rejected');
assert(anchorMismatchMsg.includes('Audit anchor mismatch'), 'Tampered anchor reports "Audit anchor mismatch"');

// C3: out-of-range anchor sequence => hard reject
let anchorRangeThrew = false;
let anchorRangeMsg = '';
try {
  await restoreEncryptedBackup({
    backupBytes,
    passphrase: BACKUP_PASS,
    targetVault: new SecureVault(),
    trustedCheckpointAnchor: { sequenceNumber: 999, entryHash: new Uint8Array(64) },
  });
} catch (e) {
  anchorRangeThrew = true;
  anchorRangeMsg = e.message;
}
assert(anchorRangeThrew, 'Restore with an out-of-range anchor sequence is rejected');
assert(
  anchorRangeMsg.includes('does not contain the externally-pinned audit anchor'),
  'Out-of-range anchor reports the missing-anchor error'
);

// ------------------------------------------------------------------------------
// Test D: MZ-P2-004 — signed checkpoints + signature-honesty gate
// ------------------------------------------------------------------------------
console.log('\nTest D: Signed checkpoint verification + signature-honesty gate (MZ-P2-004)...');

// Build a source audit WITH a dedicated signing key so it emits a real signed
// checkpoint (IDENTITY_CREATED triggers createCheckpoint()).
const signedAudit = new SecurityAuditLog();
const auditPubKey = await signedAudit.initAuditSigningKey();
await signedAudit.appendEvent(AUDIT_EVENT_TYPES.VAULT_CREATED, { status: 'OK' });
await signedAudit.appendEvent(AUDIT_EVENT_TYPES.IDENTITY_CREATED, { peerFingerprint: 'FP-ALICE' });
assert(signedAudit.checkpoints.length >= 1, 'Signed source audit produced at least one signed checkpoint');

const signedBackup = await createEncryptedBackup({
  vault: sourceVault,
  auditLog: signedAudit,
  identityCertificate: dummyCert,
  passphrase: BACKUP_PASS,
});

// D1: correct trusted key => SIGNATURE_VERIFIED_NO_ANCHOR
const d1Target = new SecureVault({ storageAdapter: new InMemoryVaultStorage() });
const d1Summary = await restoreEncryptedBackup({
  backupBytes: signedBackup,
  passphrase: BACKUP_PASS,
  targetVault: d1Target,
  trustedAuditSigningPublicKey: auditPubKey,
  expectedAuditLogId: signedAudit.auditLogId,
});
assert(d1Summary.status === 'SUCCESS', 'Restore with the correct audit signing key succeeds');
assert(
  d1Summary.auditTrustLevel === 'SIGNATURE_VERIFIED_NO_ANCHOR',
  'Correct key that verifies >=1 checkpoint => SIGNATURE_VERIFIED_NO_ANCHOR'
);

// D2: wrong trusted key => checkpoint signature verification fails => hard reject
const wrongKeypair = await generateMLDSAKeyPair();
let wrongKeyThrew = false;
let wrongKeyMsg = '';
try {
  await restoreEncryptedBackup({
    backupBytes: signedBackup,
    passphrase: BACKUP_PASS,
    targetVault: new SecureVault(),
    trustedAuditSigningPublicKey: wrongKeypair.publicKey,
  });
} catch (e) {
  wrongKeyThrew = true;
  wrongKeyMsg = e.message;
}
assert(wrongKeyThrew, 'Restore with a WRONG audit signing key is rejected');
assert(
  wrongKeyMsg.includes('Audit chain verification failed'),
  'Wrong key => checkpoint signature verification failure surfaces'
);

// D3 (honesty gate): a signing key supplied against a backup with ZERO
// checkpoints must NOT be reported as signature-verified.
const d3Target = new SecureVault({ storageAdapter: new InMemoryVaultStorage() });
const d3Summary = await restoreEncryptedBackup({
  backupBytes, // the ORIGINAL backup — zero checkpoints
  passphrase: BACKUP_PASS,
  targetVault: d3Target,
  trustedAuditSigningPublicKey: auditPubKey,
});
assert(d3Summary.status === 'SUCCESS', 'Restore of a checkpoint-less backup with a key still succeeds');
assert(
  d3Summary.auditTrustLevel === 'INTERNALLY_CONSISTENT_ONLY',
  'Key verifying ZERO checkpoints does NOT overstate trust (stays INTERNALLY_CONSISTENT_ONLY)'
);

console.log('\n============================================================');
console.log(`BACKUP TRANSACTIONAL & AUDIT-ANCHOR SUITE: ${passedTests}/${totalTests} TESTS PASSED`);
console.log('MZ-P2-003 rollback + MZ-P2-004 external audit anchoring verified.');
console.log('============================================================\n');
