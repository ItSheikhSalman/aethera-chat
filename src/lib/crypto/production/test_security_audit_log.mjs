// ==============================================================================
// MUVLK PROTOCOL V3 — TAMPER-EVIDENT SECURITY AUDIT LOG TEST SUITE
// Requirement 45 & 35: Comprehensive Tamper Matrix for Local Accountability
// ==============================================================================

import {
  SecurityAuditLog,
  verifyAuditLog,
  computeSafeMetadataDigest,
  AUDIT_EVENT_TYPES,
} from './securityAuditLog.js';
import { generateMLDSAKeyPair } from './signatures.js';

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
console.log('MUVLK PROTOCOL V3: TAMPER-EVIDENT AUDIT LOG TEST SUITE');
console.log('============================================================\n');

// ------------------------------------------------------------------------------
// Test 1: Generate 100 Sequential Events & Verify Hash Chain & Checkpoints
// ------------------------------------------------------------------------------
console.log('Test 1: Appending 100 events and verifying hash chain + checkpoints...');

const auditLog = new SecurityAuditLog();
await auditLog.initAuditSigningKey();
const auditSigningPubKey = auditLog.getAuditSigningPublicKey();

const eventTypes = Object.values(AUDIT_EVENT_TYPES);

for (let i = 0; i < 100; i++) {
  const evType = eventTypes[i % eventTypes.length];
  await auditLog.appendEvent(evType, {
    eventSeq: i + 1,
    peerFingerprint: `FP-MUVLK-PEER-${(i % 5) + 1}`,
    roomHash: `ROOM-HASH-${(i % 3) + 1}`,
  });
}

assert(auditLog.entries.length === 100, 'Appended exactly 100 sequential events');
assert(auditLog.checkpoints.length >= 2, 'Generated periodic ML-DSA checkpoints (at 50, 100, etc.)');

// Verify untampered log
const initialVerify = await auditLog.verify();
assert(initialVerify.status === 'VALID', '100-event audit log status is VALID');
assert(initialVerify.count === 100, 'Verified 100 entries');
assert(initialVerify.checkpointsVerified >= 2, 'Verified all checkpoint ML-DSA signatures');

// ------------------------------------------------------------------------------
// Test 2: Scaling Test — 1,000 Sequential Events
// ------------------------------------------------------------------------------
console.log('\nTest 2: Scaling test with 1,000 sequential events...');

const largeLog = new SecurityAuditLog();
for (let i = 0; i < 1000; i++) {
  await largeLog.appendEvent(AUDIT_EVENT_TYPES.VAULT_UNLOCKED, {
    attemptCount: 1,
    peerFingerprint: 'FP-TEST-BENCHMARK',
  });
}

assert(largeLog.entries.length === 1000, 'Appended 1,000 events to audit log');
const largeVerify = await largeLog.verify();
assert(largeVerify.status === 'VALID', '1,000-event audit log status is VALID');
assert(largeVerify.count === 1000, 'All 1,000 entries verified successfully');

// ------------------------------------------------------------------------------
// Test 3: Tamper Detection Matrix (Mutation, Removal, Insertion, Reordering)
// ------------------------------------------------------------------------------
console.log('\nTest 3: Tamper Detection Matrix...');

// 1. Entry Mutation: alter safe metadata in entry #42
const mutatedLog = JSON.parse(JSON.stringify(auditLog.exportLog()));
mutatedLog.entries[41].safeMetadata.eventSeq = 9999;
const mutRes = await verifyAuditLog(
  mutatedLog.entries,
  mutatedLog.checkpoints,
  auditSigningPubKey,
  auditLog.auditLogId
);
assert(
  mutRes.status === 'BROKEN_AT_SEQUENCE_N' && mutRes.sequenceNumber === 42,
  'Entry metadata mutation detected at sequence 42'
);

// 2. Entry Removal / Deletion: remove entry #50
const deletedLog = JSON.parse(JSON.stringify(auditLog.exportLog()));
deletedLog.entries.splice(49, 1); // remove sequence 50
const delRes = await verifyAuditLog(
  deletedLog.entries,
  deletedLog.checkpoints,
  auditSigningPubKey,
  auditLog.auditLogId
);
assert(
  delRes.status === 'BROKEN_AT_SEQUENCE_N' && delRes.sequenceNumber === 51,
  'Entry deletion detected as sequence gap at sequence 51'
);

// 3. Entry Insertion: insert duplicate or spurious entry at position 30
const insertedLog = JSON.parse(JSON.stringify(auditLog.exportLog()));
const clonedEntry = JSON.parse(JSON.stringify(insertedLog.entries[29]));
clonedEntry.sequenceNumber = 30; // duplicate sequence
insertedLog.entries.splice(30, 0, clonedEntry);
const insRes = await verifyAuditLog(
  insertedLog.entries,
  insertedLog.checkpoints,
  auditSigningPubKey,
  auditLog.auditLogId
);
assert(
  insRes.status === 'BROKEN_AT_SEQUENCE_N',
  'Spurious entry insertion detected immediately'
);

// 4. Entry Reordering: swap entry #20 and #21
const reorderedLog = JSON.parse(JSON.stringify(auditLog.exportLog()));
const temp = reorderedLog.entries[19];
reorderedLog.entries[19] = reorderedLog.entries[20];
reorderedLog.entries[20] = temp;
const reorderRes = await verifyAuditLog(
  reorderedLog.entries,
  reorderedLog.checkpoints,
  auditSigningPubKey,
  auditLog.auditLogId
);
assert(
  reorderRes.status === 'BROKEN_AT_SEQUENCE_N' && reorderRes.sequenceNumber === 21,
  'Entry reordering detected at sequence 21'
);

// 5. Broken Hash Link: corrupt previousEntryHash in entry #15
const brokenLinkLog = JSON.parse(JSON.stringify(auditLog.exportLog()));
brokenLinkLog.entries[14].previousEntryHash[0] ^= 0xaa;
const linkRes = await verifyAuditLog(
  brokenLinkLog.entries,
  brokenLinkLog.checkpoints,
  auditSigningPubKey,
  auditLog.auditLogId
);
assert(
  linkRes.status === 'BROKEN_AT_SEQUENCE_N' && linkRes.sequenceNumber === 15,
  'Broken PreviousEntryHash linkage detected at sequence 15'
);

// ------------------------------------------------------------------------------
// Test 4: Checkpoint Tampering & Key Separation Matrix
// ------------------------------------------------------------------------------
console.log('\nTest 4: Checkpoint Tampering & Key Separation Matrix...');

// 1. Wrong checkpoint signature: flip byte in ML-DSA signature
const badSigLog = JSON.parse(JSON.stringify(auditLog.exportLog()));
badSigLog.checkpoints[0].signature[10] ^= 0xff;
const badSigRes = await verifyAuditLog(
  badSigLog.entries,
  badSigLog.checkpoints,
  auditSigningPubKey,
  auditLog.auditLogId
);
assert(
  badSigRes.status === 'BROKEN_AT_SEQUENCE_N',
  'Corrupted checkpoint signature detected'
);

// 2. Wrong checkpoint verification key: verify with foreign ML-DSA key
const foreignKeyPair = await generateMLDSAKeyPair();
const wrongKeyRes = await verifyAuditLog(
  auditLog.entries,
  auditLog.checkpoints,
  foreignKeyPair.publicKey,
  auditLog.auditLogId
);
assert(
  wrongKeyRes.status === 'BROKEN_AT_SEQUENCE_N',
  'Foreign ML-DSA verification key strictly rejected'
);

// 3. Checkpoint entry hash mutation: alter entry hash in checkpoint
const badCpHashLog = JSON.parse(JSON.stringify(auditLog.exportLog()));
badCpHashLog.checkpoints[0].entryHash[5] ^= 0x55;
const badCpHashRes = await verifyAuditLog(
  badCpHashLog.entries,
  badCpHashLog.checkpoints,
  auditSigningPubKey,
  auditLog.auditLogId
);
assert(
  badCpHashRes.status === 'BROKEN_AT_SEQUENCE_N',
  'Checkpoint entry hash mutation detected'
);

// ------------------------------------------------------------------------------
// Test 5: Metadata Privacy Filter Enforcement
// ------------------------------------------------------------------------------
console.log('\nTest 5: Metadata Privacy Filter Enforcement...');

// Forbidden metadata keys must throw privacy violations
const forbiddenKeys = [
  'messageText',
  'plaintextPayload',
  'roomPassword',
  'userPassphrase',
  'RecoveryRoot',
  'vaultMasterKey',
  'privateKey',
  'secretKey',
  'sessionRoot',
  'recoveryShare',
  'remoteIp',
  'iceCandidate',
];

let privacyRejections = 0;
for (const badKey of forbiddenKeys) {
  try {
    computeSafeMetadataDigest({ [badKey]: 'sensitive-data-123' });
  } catch (e) {
    if (e.message.includes('Privacy violation')) {
      privacyRejections++;
    }
  }
}

assert(
  privacyRejections === forbiddenKeys.length,
  `All ${forbiddenKeys.length} sensitive metadata attempts rejected by privacy filter`
);

// ------------------------------------------------------------------------------
// Test 6: Unsupported Version Handling
// ------------------------------------------------------------------------------
console.log('\nTest 6: Unsupported Version Handling...');

const unsupportedVerLog = JSON.parse(JSON.stringify(auditLog.exportLog()));
unsupportedVerLog.entries[0].auditVersion = 999;
const verRes = await verifyAuditLog(
  unsupportedVerLog.entries,
  unsupportedVerLog.checkpoints,
  auditSigningPubKey,
  auditLog.auditLogId
);
assert(
  verRes.status === 'UNSUPPORTED_VERSION' && verRes.version === 999,
  'Unsupported audit entry version 999 rejected fail-closed'
);

console.log('\n============================================================');
console.log(`SECURITY AUDIT LOG TEST SUITE: ${passedTests}/${totalTests} TESTS PASSED`);
console.log('100/1,000 events, full tamper matrix, checkpoints, and privacy filter verified.');
console.log('============================================================\n');
