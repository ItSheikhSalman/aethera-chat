// ==============================================================================
// MUVLK PROTOCOL V3 — TRANSACTIONAL CRYPTOGRAPHIC MIGRATION ENGINE
//
// Governed by Phase 5 Crypto-Agility & Migration Policy:
//  - 10-Step Transactional Pipeline:
//      1. Parse old object
//      2. Verify old format/version
//      3. Authenticate old ciphertext
//      4. Decrypt old content
//      5. Validate semantic object structure
//      6. Encrypt into new ACTIVE format
//      7. Decrypt new object
//      8. Byte/semantic compare against decrypted payload
//      9. Commit new object
//     10. Only then retire old object
//  - Coexistence Guarantee: Old and new valid objects coexist until full verification
//  - Never delete old object first; failure leaves old object completely untouched
//  - Downgrade Protection: ACTIVE -> LEGACY / WEAKER is strictly rejected
//  - Migration Manifest: logs nonces, digests, timestamps (NEVER keys or plaintexts)
//  - Supports legacy Extreme100 v1 -> v2 migration
// ==============================================================================

import { sha3_256 } from '@noble/hashes/sha3.js';
import {
  validateObjectVersion,
  validateMigrationPath,
  OBJECT_TYPE,
  CRYPTO_STATUS,
  OBJECT_REGISTRY,
} from './cryptoRegistry.js';

function getRandomBytes(n) {
  const buf = new Uint8Array(n);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(buf);
  } else {
    throw new Error('[CryptoMigration] CSPRNG is unavailable');
  }
  return buf;
}

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let c = 0;
  for (let i = 0; i < a.length; i++) {
    c |= a[i] ^ b[i];
  }
  return c === 0;
}

/**
 * Migration Manifest container (Section 33).
 * Non-secret accountability log for object migrations.
 */
export class MigrationManifest {
  constructor() {
    this.entries = [];
  }

  record({
    migrationId,
    objectId,
    objectType,
    fromVersion,
    toVersion,
    startedAt,
    completedAt,
    result,
    oldObjectDigest,
    newObjectDigest,
  }) {
    const entry = {
      migrationId,
      objectId,
      objectType,
      fromVersion,
      toVersion,
      startedAt,
      completedAt,
      result, // 'SUCCESS' | 'FAILED'
      oldObjectDigest, // Hex SHA3-256
      newObjectDigest, // Hex SHA3-256
    };
    this.entries.push(entry);
    return entry;
  }
}

export const globalMigrationManifest = new MigrationManifest();

/**
 * 10-Step Transactional Migration Engine.
 *
 * @param {Object} params
 * @param {string} params.objectType - From OBJECT_TYPE
 * @param {number} params.fromVersion - Source version number
 * @param {number} params.toVersion - Target version number
 * @param {any} params.oldObject - Original serialized/unmigrated object
 * @param {Function} params.decryptFn - async (oldObj) => plaintextBytes
 * @param {Function} params.validateSemanticFn - (plaintextBytes) => boolean
 * @param {Function} params.encryptFn - async (plaintextBytes, toVersion) => newObj
 * @param {Function} params.decryptNewFn - async (newObj) => newPlaintextBytes
 * @param {Function} params.commitFn - async (newObj) => boolean
 * @param {Function} [params.retireFn] - async (oldObj) => void
 * @param {string} [params.objectId] - Optional identifier for manifest logging
 */
export async function migrateCryptoObject({
  objectType,
  fromVersion,
  toVersion,
  oldObject,
  decryptFn,
  validateSemanticFn,
  encryptFn,
  decryptNewFn,
  commitFn,
  retireFn = null,
  objectId = null,
}) {
  const migrationId = Array.from(getRandomBytes(16))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const startedAt = Date.now();
  const objId = objectId || 'obj-' + migrationId.slice(0, 8);

  // Compute digest of old object for manifest
  let oldBytes;
  if (oldObject instanceof Uint8Array) {
    oldBytes = oldObject;
  } else {
    oldBytes = new TextEncoder().encode(JSON.stringify(oldObject));
  }
  const oldObjectDigest = Array.from(sha3_256(oldBytes))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  let newObjectDigest = null;

  try {
    // Step 1: Parse old object (guaranteed passed in oldObject)
    if (!oldObject) {
      throw new Error('[CryptoMigration] Missing oldObject');
    }

    // Step 2: Verify old format/version against registry and enforce no-downgrade policy
    validateMigrationPath(objectType, fromVersion, toVersion);

    // If source version equals target version: no-op migration
    if (fromVersion === toVersion) {
      const completedAt = Date.now();
      globalMigrationManifest.record({
        migrationId,
        objectId: objId,
        objectType,
        fromVersion,
        toVersion,
        startedAt,
        completedAt,
        result: 'NO_OP',
        oldObjectDigest,
        newObjectDigest: oldObjectDigest,
      });
      return { status: 'NO_OP', object: oldObject };
    }

    // Step 3 & 4: Authenticate old object and decrypt old content
    let plaintextBytes;
    try {
      plaintextBytes = await decryptFn(oldObject);
    } catch (err) {
      throw new Error(`[CryptoMigration] Old object decryption/authentication failed: ${err.message}`);
    }

    if (!plaintextBytes || !(plaintextBytes instanceof Uint8Array)) {
      throw new Error('[CryptoMigration] Decryption did not produce valid Uint8Array plaintext');
    }

    // Step 5: Validate semantic object structure
    if (typeof validateSemanticFn === 'function') {
      const isValid = validateSemanticFn(plaintextBytes);
      if (!isValid) {
        throw new Error('[CryptoMigration] Decrypted payload failed semantic validation');
      }
    }

    // Step 6: Encrypt into new ACTIVE format
    const newObject = await encryptFn(plaintextBytes, toVersion);
    if (!newObject) {
      throw new Error('[CryptoMigration] Encryption into target format returned empty object');
    }

    // Step 7: Decrypt new object for verification
    const verifiedPlaintext = await decryptNewFn(newObject);
    if (!verifiedPlaintext || !(verifiedPlaintext instanceof Uint8Array)) {
      throw new Error('[CryptoMigration] Verification decryption of new object failed');
    }

    // Step 8: Byte/semantic compare against decrypted payload
    if (!constantTimeEqual(verifiedPlaintext, plaintextBytes)) {
      throw new Error('[CryptoMigration] Semantic verification mismatch: new object payload does not match original');
    }

    // Compute digest of new verified object
    let newBytes;
    if (newObject instanceof Uint8Array) {
      newBytes = newObject;
    } else {
      newBytes = new TextEncoder().encode(JSON.stringify(newObject));
    }
    newObjectDigest = Array.from(sha3_256(newBytes))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    // Step 9: Commit new object transactionally (old object still exists)
    if (typeof commitFn === 'function') {
      await commitFn(newObject);
    }

    // Step 10: Only after successful commit, retire old object
    if (typeof retireFn === 'function') {
      await retireFn(oldObject);
    }

    const completedAt = Date.now();
    globalMigrationManifest.record({
      migrationId,
      objectId: objId,
      objectType,
      fromVersion,
      toVersion,
      startedAt,
      completedAt,
      result: 'SUCCESS',
      oldObjectDigest,
      newObjectDigest,
    });

    return {
      status: 'SUCCESS',
      migrationId,
      newObject,
      oldObjectDigest,
      newObjectDigest,
    };
  } catch (err) {
    // FAILURE PRESERVATION: Old object remains completely untouched
    const completedAt = Date.now();
    globalMigrationManifest.record({
      migrationId,
      objectId: objId,
      objectType,
      fromVersion,
      toVersion,
      startedAt,
      completedAt,
      result: 'FAILED',
      oldObjectDigest,
      newObjectDigest: null,
    });
    throw err;
  }
}
