// ==============================================================================
// MUVLK PROTOCOL V3 — CRYPTO-AGILITY & TRANSACTIONAL MIGRATION TEST SUITE
// Requirement 44 & 74: Transactional Migration Engine, Coexistence, & Downgrade Prevention
// ==============================================================================

import {
  migrateCryptoObject,
  globalMigrationManifest,
} from './cryptoMigration.js';
import {
  validateObjectVersion,
  validateMigrationPath,
  OBJECT_TYPE,
  CRYPTO_STATUS,
  OBJECT_REGISTRY,
} from './cryptoRegistry.js';
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { gcm } from '@noble/ciphers/aes.js';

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
console.log('MUVLK PROTOCOL V3: CRYPTO-AGILITY & MIGRATION TEST SUITE');
console.log('============================================================\n');

// ------------------------------------------------------------------------------
// Test 1: Crypto Registry Version Validation & Downgrade Prevention
// ------------------------------------------------------------------------------
console.log('Test 1: Registry Version Validation & Downgrade Rejection...');

// Active object valid
assert(
  validateObjectVersion(OBJECT_TYPE.VAULT_RECORD, 1, 'READ'),
  'Active VAULT_RECORD v1 valid for read'
);
assert(
  validateObjectVersion(OBJECT_TYPE.VAULT_RECORD, 1, 'WRITE'),
  'Active VAULT_RECORD v1 valid for write'
);

// Extreme100 v1 valid for READ (LEGACY_DECRYPT_ONLY), invalid for WRITE
assert(
  validateObjectVersion(OBJECT_TYPE.EXTREME100_ENVELOPE, 1, 'READ'),
  'Extreme100 v1 valid for read'
);
let extremeWriteV1Rejected = false;
try {
  validateObjectVersion(OBJECT_TYPE.EXTREME100_ENVELOPE, 1, 'WRITE');
} catch (e) {
  extremeWriteV1Rejected = e.message.includes('minimum write version is 2');
}
assert(extremeWriteV1Rejected, 'Cannot write legacy Extreme100 v1 envelopes');

// Future unknown version strictly rejected
let futureRejected = false;
try {
  validateObjectVersion(OBJECT_TYPE.VAULT_CONTAINER, 999, 'READ');
} catch (e) {
  futureRejected = e.message.includes('Unsupported cryptographic object version: 999');
}
assert(futureRejected, 'Unsupported future version 999 fail-closed rejected');

// Downgrade path strictly rejected: v2 -> v1
let downgradeRejected = false;
try {
  validateMigrationPath(OBJECT_TYPE.EXTREME100_ENVELOPE, 2, 1);
} catch (e) {
  downgradeRejected = e.message.includes('Cryptographic downgrade rejected');
}
assert(downgradeRejected, 'Downgrade migration (v2 -> v1) strictly rejected by policy');

// ------------------------------------------------------------------------------
// Test 2: Active -> Active No-Op Migration
// ------------------------------------------------------------------------------
console.log('\nTest 2: Active-to-Active No-Op Migration...');

const testData = new Uint8Array([1, 2, 3, 4, 5]);
const noOpResult = await migrateCryptoObject({
  objectType: OBJECT_TYPE.VAULT_RECORD,
  fromVersion: 1,
  toVersion: 1,
  oldObject: testData,
  decryptFn: async () => testData,
  encryptFn: async () => testData,
  decryptNewFn: async () => testData,
  commitFn: async () => true,
});

assert(noOpResult.status === 'NO_OP', 'Migration from v1 to v1 returns NO_OP');
assert(noOpResult.object === testData, 'Original object returned untouched');

// ------------------------------------------------------------------------------
// Test 3: Real 10-Step Transactional Migration: Extreme100 v1 (AES-GCM) -> v2 (Cascade)
// ------------------------------------------------------------------------------
console.log('\nTest 3: Real Migration: Legacy Extreme100 v1 -> v2 Cascade...');

// Simulate a legacy Extreme100 v1 envelope (AES-GCM single layer)
const legacyKey = new Uint8Array(32).fill(0x42);
const legacyNonce = new Uint8Array(12).fill(0x01);
const secretText = new TextEncoder().encode('Mission-Critical-Post-Quantum-Payload-2026');

// v1 single-layer AES-GCM ciphertext
const v1Cipher = gcm(legacyKey, legacyNonce);
const v1Ciphertext = v1Cipher.encrypt(secretText);
const v1Envelope = {
  version: 1,
  nonce: legacyNonce,
  ciphertext: v1Ciphertext,
};

let oldObjectStillExists = true;
let newObjectCommitted = false;
let store = { activeVersion: 1, object: v1Envelope };

const v2Key = new Uint8Array(32).fill(0x84);
const v2Nonce = new Uint8Array(24).fill(0x02);

const migrationRes = await migrateCryptoObject({
  objectType: OBJECT_TYPE.EXTREME100_ENVELOPE,
  fromVersion: 1,
  toVersion: 2,
  oldObject: v1Envelope,
  // Step 3 & 4: Decrypt old format
  decryptFn: async (oldObj) => {
    const decCipher = gcm(legacyKey, oldObj.nonce);
    return decCipher.decrypt(oldObj.ciphertext);
  },
  // Step 5: Validate semantic structure
  validateSemanticFn: (plain) => {
    return plain.length === secretText.length && plain[0] === secretText[0];
  },
  // Step 6: Encrypt into target format v2 (XChaCha20-Poly1305 cascade format)
  encryptFn: async (plain, targetVer) => {
    const cipher2 = xchacha20poly1305(v2Key, v2Nonce);
    const ct = cipher2.encrypt(plain);
    return {
      version: targetVer,
      nonce: v2Nonce,
      ciphertext: ct,
    };
  },
  // Step 7: Decrypt new object for self-verification
  decryptNewFn: async (newObj) => {
    const dec2 = xchacha20poly1305(v2Key, newObj.nonce);
    return dec2.decrypt(newObj.ciphertext);
  },
  // Step 9: Transactional commit (old object must still exist until commit succeeds)
  commitFn: async (newObj) => {
    assert(oldObjectStillExists, 'Coexistence verified: Old object still exists during commit');
    store.activeVersion = 2;
    store.object = newObj;
    newObjectCommitted = true;
  },
  // Step 10: Retire old object
  retireFn: async (oldObj) => {
    assert(newObjectCommitted, 'Retire only called after new object is committed');
    oldObjectStillExists = false;
  },
});

assert(migrationRes.status === 'SUCCESS', 'Migration status is SUCCESS');
assert(store.activeVersion === 2, 'Store activeVersion successfully updated to 2');
assert(newObjectCommitted, 'New object committed');
assert(!oldObjectStillExists, 'Old object retired only after full verification');

// ------------------------------------------------------------------------------
// Test 4: Failure Preservation Guarantee (Old object untouched on error)
// ------------------------------------------------------------------------------
console.log('\nTest 4: Failure Preservation Guarantee...');

const untouchedOldObject = { version: 1, data: 'keep-me-safe' };
let failCaught = false;

try {
  await migrateCryptoObject({
    objectType: OBJECT_TYPE.EXTREME100_ENVELOPE,
    fromVersion: 1,
    toVersion: 2,
    oldObject: untouchedOldObject,
    decryptFn: async () => {
      // Simulate decryption failure / corrupted ciphertext
      throw new Error('MAC check failed on corrupted legacy object');
    },
    encryptFn: async () => {},
    decryptNewFn: async () => {},
    commitFn: async () => {
      throw new Error('Should never reach commit on failure');
    },
  });
} catch (e) {
  failCaught = e.message.includes('MAC check failed');
}

assert(failCaught, 'Failure during migration caught cleanly');
assert(untouchedOldObject.data === 'keep-me-safe', 'Old object remained completely untouched');

// ------------------------------------------------------------------------------
// Test 5: Semantic Verification Failure Rollback
// ------------------------------------------------------------------------------
console.log('\nTest 5: Semantic Verification Mismatch Rollback...');

let mismatchCaught = false;
let badCommitReached = false;

try {
  await migrateCryptoObject({
    objectType: OBJECT_TYPE.EXTREME100_ENVELOPE,
    fromVersion: 1,
    toVersion: 2,
    oldObject: { id: 'test-obj' },
    decryptFn: async () => new Uint8Array([10, 20, 30]),
    validateSemanticFn: () => true,
    encryptFn: async () => ({ id: 'new-encrypted' }),
    // Decrypting new object produces corrupted/mismatched bytes
    decryptNewFn: async () => new Uint8Array([10, 20, 99]), // byte mismatch!
    commitFn: async () => {
      badCommitReached = true;
    },
  });
} catch (e) {
  mismatchCaught = e.message.includes('Semantic verification mismatch');
}

assert(mismatchCaught, 'Semantic comparison mismatch detected and aborted');
assert(!badCommitReached, 'Commit function NEVER called when verification comparison fails');

// ------------------------------------------------------------------------------
// Test 6: Migration Manifest Accountability Log
// ------------------------------------------------------------------------------
console.log('\nTest 6: Verifying Migration Manifest...');

const manifestEntries = globalMigrationManifest.entries;
assert(manifestEntries.length >= 3, 'Manifest logged all migration attempts');

for (const entry of manifestEntries) {
  assert(typeof entry.migrationId === 'string', 'Manifest entry has migrationId');
  assert(entry.oldObjectDigest !== undefined, 'Manifest entry has oldObjectDigest');
  // Check zero plaintext / secrets in manifest
  const serialized = JSON.stringify(entry);
  assert(!serialized.includes('Mission-Critical'), 'Manifest strictly contains zero plaintext');
  assert(!serialized.includes('key'), 'Manifest strictly contains zero key material');
}

console.log('\n============================================================');
console.log(`CRYPTO-AGILITY & MIGRATION TEST SUITE: ${passedTests}/${totalTests} TESTS PASSED`);
console.log('Transactional migration, coexistence, downgrade rejection, and manifest verified.');
console.log('============================================================\n');
