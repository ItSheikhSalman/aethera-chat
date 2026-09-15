// ==============================================================================
// MUVLK PROTOCOL V3 — TAMPER-EVIDENT LOCAL SECURITY AUDIT LOG
// Local security event accountability and hash-chained integrity tracking.
//
// Governed by Phase 5 Audit Security Model:
//  - Local accountability log; strictly NOT chat history
//  - Strictly privacy-preserving safe metadata (fingerprints/hashes only; zero plaintexts,
//    zero private keys, zero VMKs, zero RecoveryRoots, zero passwords, zero IPs)
//  - SHA3-512 hash chaining: EntryHash = SHA3-512(canonical(AuditVersion, Seq, Time, Type, MetaDigest, PrevHash))
//  - Dedicated ML-DSA audit signing keypair (isolated domain: muvlk-v3/audit-signing/v1)
//  - Periodic signed checkpoints
//  - Verification engine detects mutation, deletion, insertion, reordering, corrupted signatures
//  - Anti-Rollback transparency: honest documentation of client-side snapshot limitations
// ==============================================================================

import { sha3_256, sha3_512 } from '@noble/hashes/sha3.js';
import { generateMLDSAKeyPair, mldsaSign, mldsaVerify } from './signatures.js';
import { validateObjectVersion, OBJECT_TYPE } from './cryptoRegistry.js';

export const AUDIT_VERSION = 1;
export const CHECKPOINT_VERSION = 1;

export const AUDIT_EVENT_TYPES = Object.freeze({
  IDENTITY_CREATED: 'IDENTITY_CREATED',
  IDENTITY_ROTATED: 'IDENTITY_ROTATED',
  IDENTITY_PINNED: 'IDENTITY_PINNED',
  IDENTITY_MISMATCH: 'IDENTITY_MISMATCH',
  VAULT_CREATED: 'VAULT_CREATED',
  VAULT_UNLOCKED: 'VAULT_UNLOCKED',
  VAULT_LOCKED: 'VAULT_LOCKED',
  RECOVERY_ENABLED: 'RECOVERY_ENABLED',
  RECOVERY_SHARESET_ROTATED: 'RECOVERY_SHARESET_ROTATED',
  RECOVERY_COMPLETED: 'RECOVERY_COMPLETED',
  CRYPTO_MIGRATION_COMPLETED: 'CRYPTO_MIGRATION_COMPLETED',
  CRYPTO_MIGRATION_FAILED: 'CRYPTO_MIGRATION_FAILED',
  DOWNGRADE_REJECTED: 'DOWNGRADE_REJECTED',
  PROTOCOL_VERSION_REJECTED: 'PROTOCOL_VERSION_REJECTED',
  EXTREME100_ENABLED: 'EXTREME100_ENABLED',
  SECURITY_SETTING_CHANGED: 'SECURITY_SETTING_CHANGED',
});

function getRandomBytes(n) {
  const buf = new Uint8Array(n);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(buf);
  } else {
    throw new Error('[SecurityAuditLog] CSPRNG is unavailable');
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
 * Filter and hash safe metadata.
 * Strictly forbids sensitive fields: plaintexts, keys, passphrases, roots, shares, IPs.
 */
export function computeSafeMetadataDigest(safeMetadata = {}) {
  const forbiddenPatterns = [
    'message',
    'plaintext',
    'password',
    'passphrase',
    'recoveryroot',
    'vaultmasterkey',
    'privatekey',
    'secretkey',
    'sessionroot',
    'share',
    'ip',
    'candidate',
    'sdp',
  ];

  const keys = Object.keys(safeMetadata);
  for (const k of keys) {
    const lower = k.toLowerCase();
    for (const pattern of forbiddenPatterns) {
      if (lower.includes(pattern)) {
        throw new Error(`[SecurityAuditLog] Privacy violation: forbidden metadata key "${k}"`);
      }
    }
  }

  // Canonical JSON serialization
  const sortedKeys = keys.sort();
  const canonicalObj = {};
  for (const k of sortedKeys) {
    canonicalObj[k] = safeMetadata[k];
  }

  const rawBytes = new TextEncoder().encode(JSON.stringify(canonicalObj));
  return sha3_256(rawBytes); // 32-byte digest
}

/**
 * Build canonical binary serialization of an audit entry for hash chaining:
 * [AuditVersion(2) || SequenceNumber(8) || Timestamp(8) || EventTypeNum(2) || SafeMetadataDigest(32) || PreviousEntryHash(64)]
 * Total: 116 bytes fixed width.
 */
export function serializeEntryForHashing(
  auditVersion,
  sequenceNumber,
  timestamp,
  eventTypeNum,
  safeMetadataDigest,
  previousEntryHash
) {
  const buf = new Uint8Array(116);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);

  view.setUint16(0, auditVersion, false);
  view.setBigUint64(2, BigInt(sequenceNumber), false);
  view.setBigUint64(10, BigInt(timestamp), false);
  view.setUint16(18, eventTypeNum, false);
  buf.set(safeMetadataDigest, 20);
  buf.set(previousEntryHash, 52);

  return buf;
}

function eventTypeToNum(eventType) {
  const types = Object.keys(AUDIT_EVENT_TYPES);
  const idx = types.indexOf(eventType);
  return idx >= 0 ? idx + 1 : 999;
}

/**
 * Build canonical binary checkpoint structure:
 * [CheckpointVersion(2) || AuditLogID(16) || SequenceNumber(8) || EntryHash(64) || Timestamp(8)] = 98 bytes
 */
export function serializeCheckpointForSigning(
  checkpointVersion,
  auditLogId,
  sequenceNumber,
  entryHash,
  timestamp
) {
  const domain = new TextEncoder().encode('muvlk-v3/audit-signing/v1');
  const buf = new Uint8Array(98 + domain.length);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);

  view.setUint16(0, checkpointVersion, false);
  buf.set(auditLogId, 2);
  view.setBigUint64(18, BigInt(sequenceNumber), false);
  buf.set(entryHash, 26);
  view.setBigUint64(90, BigInt(timestamp), false);
  buf.set(domain, 98);

  return buf;
}

// ------------------------------------------------------------------------------
// SecurityAuditLog Core Class
// ------------------------------------------------------------------------------

export class SecurityAuditLog {
  constructor({ auditLogId = null, auditVersion = AUDIT_VERSION } = {}) {
    this.auditLogId = auditLogId || getRandomBytes(16);
    this.auditVersion = auditVersion;
    this.entries = [];
    this.checkpoints = [];
    this.auditSigningKeypair = null; // Dedicated ML-DSA keypair
    this.checkpointInterval = 50; // Periodic checkpoint every 50 events
  }

  /**
   * Initialize a dedicated ML-DSA audit signing keypair.
   * Isolates audit signing from primary identity keys.
   */
  async initAuditSigningKey() {
    this.auditSigningKeypair = await generateMLDSAKeyPair();
    return this.auditSigningKeypair.publicKey;
  }

  setAuditSigningKey(keypair) {
    this.auditSigningKeypair = keypair;
  }

  getAuditSigningPublicKey() {
    return this.auditSigningKeypair ? this.auditSigningKeypair.publicKey : null;
  }

  /**
   * Append a new event to the tamper-evident hash chain.
   */
  async appendEvent(eventType, safeMetadata = {}) {
    validateObjectVersion(OBJECT_TYPE.AUDIT_ENTRY, this.auditVersion, 'WRITE');

    const sequenceNumber = this.entries.length + 1;
    const timestamp = Date.now();
    const eventTypeNum = eventTypeToNum(eventType);
    const safeMetadataDigest = computeSafeMetadataDigest(safeMetadata);

    let previousEntryHash;
    if (this.entries.length === 0) {
      // First entry previous hash is 64 zero bytes
      previousEntryHash = new Uint8Array(64).fill(0);
    } else {
      previousEntryHash = this.entries[this.entries.length - 1].currentEntryHash;
    }

    const canonicalBytes = serializeEntryForHashing(
      this.auditVersion,
      sequenceNumber,
      timestamp,
      eventTypeNum,
      safeMetadataDigest,
      previousEntryHash
    );

    const currentEntryHash = sha3_512(canonicalBytes);

    const entry = {
      auditVersion: this.auditVersion,
      sequenceNumber,
      timestamp,
      eventType,
      eventTypeNum,
      safeMetadata: JSON.parse(JSON.stringify(safeMetadata)),
      safeMetadataDigest,
      previousEntryHash,
      currentEntryHash,
    };

    this.entries.push(entry);

    // Create periodic checkpoint signature if configured
    if (
      this.auditSigningKeypair &&
      (sequenceNumber % this.checkpointInterval === 0 ||
        eventType === AUDIT_EVENT_TYPES.IDENTITY_CREATED ||
        eventType === AUDIT_EVENT_TYPES.IDENTITY_ROTATED)
    ) {
      await this.createCheckpoint();
    }

    return entry;
  }

  /**
   * Sign a checkpoint over the current tail entry using dedicated ML-DSA key.
   */
  async createCheckpoint() {
    if (!this.auditSigningKeypair) {
      throw new Error('[SecurityAuditLog] Audit signing keypair not initialized');
    }

    if (this.entries.length === 0) {
      throw new Error('[SecurityAuditLog] Cannot create checkpoint on empty log');
    }

    const tail = this.entries[this.entries.length - 1];
    const timestamp = Date.now();

    const checkpointBytes = serializeCheckpointForSigning(
      CHECKPOINT_VERSION,
      this.auditLogId,
      tail.sequenceNumber,
      tail.currentEntryHash,
      timestamp
    );

    const signature = await mldsaSign(checkpointBytes, this.auditSigningKeypair.secretKey);

    const checkpoint = {
      checkpointVersion: CHECKPOINT_VERSION,
      auditLogId: this.auditLogId,
      sequenceNumber: tail.sequenceNumber,
      entryHash: tail.currentEntryHash,
      timestamp,
      signature,
    };

    this.checkpoints.push(checkpoint);
    return checkpoint;
  }

  /**
   * Verify the complete integrity of the audit log and all checkpoints.
   * Returns: { status: 'VALID' | 'BROKEN_AT_SEQUENCE_N' | 'UNSUPPORTED_VERSION', ... }
   */
  async verify() {
    const pubKey = this.getAuditSigningPublicKey();
    return verifyAuditLog(this.entries, this.checkpoints, pubKey, this.auditLogId);
  }

  /**
   * Export audit log records for local analysis.
   */
  exportLog() {
    return {
      auditLogId: Array.from(this.auditLogId),
      auditVersion: this.auditVersion,
      entries: this.entries.map((e) => ({
        auditVersion: e.auditVersion,
        sequenceNumber: e.sequenceNumber,
        timestamp: e.timestamp,
        eventType: e.eventType,
        eventTypeNum: e.eventTypeNum,
        safeMetadata: e.safeMetadata,
        safeMetadataDigest: Array.from(e.safeMetadataDigest),
        previousEntryHash: Array.from(e.previousEntryHash),
        currentEntryHash: Array.from(e.currentEntryHash),
      })),
      checkpoints: this.checkpoints.map((c) => ({
        checkpointVersion: c.checkpointVersion,
        auditLogId: Array.from(c.auditLogId),
        sequenceNumber: c.sequenceNumber,
        entryHash: Array.from(c.entryHash),
        timestamp: c.timestamp,
        signature: Array.from(c.signature),
      })),
    };
  }
}

// ------------------------------------------------------------------------------
// Independent Audit Verification Function (Requirement 35, 43)
// ------------------------------------------------------------------------------

/**
 * Verify audit log integrity.
 * Strictly detects: mutation, deletion, insertion, reordering, duplicate sequence,
 * broken hash linkage, invalid checkpoint signatures, and unsupported versions.
 */
export async function verifyAuditLog(
  entries,
  checkpoints = [],
  auditSigningPublicKey = null,
  expectedAuditLogId = null
) {
  if (!Array.isArray(entries)) {
    return { status: 'BROKEN_AT_SEQUENCE_N', sequenceNumber: 0, reason: 'Entries must be an array' };
  }

  if (entries.length === 0) {
    return { status: 'VALID', count: 0, checkpointsVerified: 0 };
  }

  let expectedSeq = 1;
  let expectedPrevHash = new Uint8Array(64).fill(0);

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];

    // Check version support
    try {
      validateObjectVersion(OBJECT_TYPE.AUDIT_ENTRY, entry.auditVersion, 'READ');
    } catch (err) {
      return {
        status: 'UNSUPPORTED_VERSION',
        version: entry.auditVersion,
        sequenceNumber: entry.sequenceNumber,
        reason: err.message,
      };
    }

    // Check sequence continuity
    if (entry.sequenceNumber !== expectedSeq) {
      return {
        status: 'BROKEN_AT_SEQUENCE_N',
        sequenceNumber: entry.sequenceNumber,
        reason: `Sequence gap or duplication detected; expected ${expectedSeq}, found ${entry.sequenceNumber}`,
      };
    }

    // Check previous hash linkage
    const prevHashBytes =
      entry.previousEntryHash instanceof Uint8Array
        ? entry.previousEntryHash
        : new Uint8Array(entry.previousEntryHash);

    if (!constantTimeEqual(prevHashBytes, expectedPrevHash)) {
      return {
        status: 'BROKEN_AT_SEQUENCE_N',
        sequenceNumber: entry.sequenceNumber,
        reason: `PreviousEntryHash linkage broken at sequence ${entry.sequenceNumber}`,
      };
    }

    // Recompute safe metadata digest
    const computedMetaDigest = computeSafeMetadataDigest(entry.safeMetadata);
    const recordedMetaDigest =
      entry.safeMetadataDigest instanceof Uint8Array
        ? entry.safeMetadataDigest
        : new Uint8Array(entry.safeMetadataDigest);

    if (!constantTimeEqual(computedMetaDigest, recordedMetaDigest)) {
      return {
        status: 'BROKEN_AT_SEQUENCE_N',
        sequenceNumber: entry.sequenceNumber,
        reason: `Safe metadata digest mismatch at sequence ${entry.sequenceNumber}`,
      };
    }

    // Recompute current entry hash
    const canonicalBytes = serializeEntryForHashing(
      entry.auditVersion,
      entry.sequenceNumber,
      entry.timestamp,
      entry.eventTypeNum,
      computedMetaDigest,
      prevHashBytes
    );
    const expectedCurrentHash = sha3_512(canonicalBytes);
    const recordedCurrentHash =
      entry.currentEntryHash instanceof Uint8Array
        ? entry.currentEntryHash
        : new Uint8Array(entry.currentEntryHash);

    if (!constantTimeEqual(expectedCurrentHash, recordedCurrentHash)) {
      return {
        status: 'BROKEN_AT_SEQUENCE_N',
        sequenceNumber: entry.sequenceNumber,
        reason: `CurrentEntryHash computation mismatch at sequence ${entry.sequenceNumber}`,
      };
    }

    expectedPrevHash = recordedCurrentHash;
    expectedSeq++;
  }

  // Verify checkpoints if present
  let checkpointsVerified = 0;
  if (Array.isArray(checkpoints) && checkpoints.length > 0) {
    for (const cp of checkpoints) {
      const cpLogId = cp.auditLogId instanceof Uint8Array ? cp.auditLogId : new Uint8Array(cp.auditLogId);
      if (expectedAuditLogId && !constantTimeEqual(cpLogId, expectedAuditLogId)) {
        return {
          status: 'BROKEN_AT_SEQUENCE_N',
          sequenceNumber: cp.sequenceNumber,
          reason: 'Checkpoint AuditLogID mismatch',
        };
      }

      // Checkpoint sequence must exist in entries
      if (cp.sequenceNumber < 1 || cp.sequenceNumber > entries.length) {
        return {
          status: 'BROKEN_AT_SEQUENCE_N',
          sequenceNumber: cp.sequenceNumber,
          reason: `Checkpoint references out-of-range sequence ${cp.sequenceNumber}`,
        };
      }

      const matchingEntry = entries[cp.sequenceNumber - 1];
      const cpEntryHash = cp.entryHash instanceof Uint8Array ? cp.entryHash : new Uint8Array(cp.entryHash);
      const entryHash =
        matchingEntry.currentEntryHash instanceof Uint8Array
          ? matchingEntry.currentEntryHash
          : new Uint8Array(matchingEntry.currentEntryHash);

      if (!constantTimeEqual(cpEntryHash, entryHash)) {
        return {
          status: 'BROKEN_AT_SEQUENCE_N',
          sequenceNumber: cp.sequenceNumber,
          reason: `Checkpoint entry hash mismatch at sequence ${cp.sequenceNumber}`,
        };
      }

      // Verify ML-DSA-87 signature if public key provided
      if (auditSigningPublicKey) {
        const checkpointBytes = serializeCheckpointForSigning(
          cp.checkpointVersion,
          cpLogId,
          cp.sequenceNumber,
          cpEntryHash,
          cp.timestamp
        );
        const sigBytes = cp.signature instanceof Uint8Array ? cp.signature : new Uint8Array(cp.signature);
        const validSig = await mldsaVerify(sigBytes, checkpointBytes, auditSigningPublicKey);

        if (!validSig) {
          return {
            status: 'BROKEN_AT_SEQUENCE_N',
            sequenceNumber: cp.sequenceNumber,
            reason: `Checkpoint ML-DSA signature verification failed at sequence ${cp.sequenceNumber}`,
          };
        }
        checkpointsVerified++;
      }
    }
  }

  return {
    status: 'VALID',
    count: entries.length,
    checkpointsVerified,
  };
}
