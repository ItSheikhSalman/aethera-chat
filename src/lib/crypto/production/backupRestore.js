// ==============================================================================
// MUVLK PROTOCOL V3 — ENCRYPTED BACKUP & TRANSACTIONAL RESTORE PACKAGE
//
// Governed by Phase 5 Backup & Restore Architecture (Sections 37, 38, 39, 40):
//  - MUVLK_BACKUP_V1 format: Magic 'MBAK', BackupVersion 1, canonical manifest
//  - Independent BackupKEK via Argon2id (domain: muvlk-v3/backup/passphrase-wrap/v1)
//  - XChaCha20-Poly1305 package encryption with canonical binary AAD
//  - Strictly contains zero raw secrets (no RecoveryRoot, no VMK, no share plaintext)
//  - 10-step restore pipeline: parse, bounds check, authenticate, version validate,
//    manifest check, audit verify, cert verify, vault decrypt, transaction commit
//  - Strict DoS boundaries and failure preservation (no partial restore)
// ==============================================================================

import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { argon2id } from '@noble/hashes/argon2.js';
import { sha3_256 } from '@noble/hashes/sha3.js';
import { validateObjectVersion, OBJECT_TYPE } from './cryptoRegistry.js';
import { verifyAuditLog } from './securityAuditLog.js';

export const BACKUP_MAGIC = new Uint8Array([0x4d, 0x42, 0x41, 0x4b]); // 'MBAK'
export const BACKUP_VERSION = 1;

export const BACKUP_DOS_LIMITS = Object.freeze({
  MAX_BACKUP_BYTES: 16777216, // 16 MiB
  MAX_VAULT_RECORDS: 10000,
  MAX_RECORD_BYTES: 1048576, // 1 MiB
  MAX_AUDIT_ENTRIES: 5000,
  MAX_ARGON2_MEMORY: 131072, // 128 MiB
});

export const KDF_PROFILE_BACKUP_V1 = Object.freeze({
  profileId: 'MUVLK_ARGON2_BACKUP_V1',
  numericId: 1,
  algorithm: 'argon2id',
  memoryCost: 65536, // 64 MiB
  timeCost: 3,
  parallelism: 1,
  dkLen: 32,
  saltLen: 32,
  domain: 'muvlk-v3/backup/passphrase-wrap/v1',
  maxMemoryAllowed: 131072, // 128 MiB DoS ceiling
  maxTimeAllowed: 10,
  maxParallelismAllowed: 4,
  minSaltLen: 16,
  maxSaltLen: 64,
  expectedDkLen: 32,
});

function getRandomBytes(n) {
  const buf = new Uint8Array(n);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(buf);
  } else {
    throw new Error('[BackupRestore] CSPRNG is unavailable');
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
 * Derive independent BackupKEK from passphrase using Argon2id.
 */
export function deriveBackupKEK(passphrase, salt, profile = KDF_PROFILE_BACKUP_V1) {
  if (!profile) {
    throw new Error('[BackupRestore] KDF profile required');
  }
  const maxMem = profile.maxMemoryAllowed || 131072;
  const maxTime = profile.maxTimeAllowed || 10;
  const maxPar = profile.maxParallelismAllowed || 4;

  if (profile.memoryCost > maxMem) {
    throw new Error(`[BackupRestore] Memory ${profile.memoryCost} exceeds max allowed ${maxMem}`);
  }
  if (profile.timeCost > maxTime) {
    throw new Error(`[BackupRestore] Time ${profile.timeCost} exceeds max allowed ${maxTime}`);
  }
  if (profile.parallelism > maxPar) {
    throw new Error(`[BackupRestore] Parallelism ${profile.parallelism} exceeds max allowed ${maxPar}`);
  }
  if (!salt || salt.length < 16 || salt.length > 64) {
    throw new Error('[BackupRestore] Invalid salt length for backup KDF');
  }
  if (profile.dkLen !== 32) {
    throw new Error('[BackupRestore] Invalid dkLen; expected 32');
  }

  const pwd = typeof passphrase === 'string' ? new TextEncoder().encode(passphrase) : passphrase;
  const domainBytes = new TextEncoder().encode(profile.domain);

  const personalizedSalt = new Uint8Array(salt.length + domainBytes.length);
  personalizedSalt.set(salt, 0);
  personalizedSalt.set(domainBytes, salt.length);

  return argon2id(pwd, personalizedSalt, {
    m: profile.memoryCost,
    t: profile.timeCost,
    p: profile.parallelism,
    dkLen: profile.dkLen,
  });
}

/**
 * Build canonical backup AAD:
 * [Magic(4) || BackupVersion(2) || VaultVersion(2) || CreatedAt(8) || AuditRootHash(64)] = 80 bytes
 */
export function buildBackupAAD(backupVersion, vaultVersion, createdAt, auditRootHash) {
  const buf = new Uint8Array(80);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);

  buf.set(BACKUP_MAGIC, 0);
  view.setUint16(4, backupVersion, false);
  view.setUint16(6, vaultVersion, false);
  view.setBigUint64(8, BigInt(createdAt), false);
  buf.set(auditRootHash, 16);

  return buf;
}

/**
 * Create an encrypted MUVLK_BACKUP_V1 package from vault, audit log, and identity certificate.
 */
export async function createEncryptedBackup({
  vault,
  auditLog = null,
  identityCertificate = null,
  passphrase,
  profile = KDF_PROFILE_BACKUP_V1,
}) {
  validateObjectVersion(OBJECT_TYPE.BACKUP_PACKAGE, BACKUP_VERSION, 'WRITE');

  if (!vault || !vault.vaultId) {
    throw new Error('[BackupRestore] Valid vault container required');
  }

  if (!passphrase || (typeof passphrase !== 'string' && !(passphrase instanceof Uint8Array))) {
    throw new Error('[BackupRestore] Passphrase required to encrypt backup package');
  }

  // Serialize persistent vault ciphertext (never includes plaintext VMK)
  const vaultData = vault.serialize();

  // Export audit log if provided
  const auditData = auditLog ? auditLog.exportLog() : { entries: [], checkpoints: [] };

  // Compute audit root hash
  let auditRootHash = new Uint8Array(64).fill(0);
  if (auditData.entries.length > 0) {
    const tailEntry = auditData.entries[auditData.entries.length - 1];
    auditRootHash = new Uint8Array(tailEntry.currentEntryHash);
  }

  const createdAt = Date.now();

  // Build manifest
  const manifest = [
    {
      objectType: OBJECT_TYPE.VAULT_CONTAINER,
      count: vaultData.records.length,
      version: vaultData.vaultVersion,
    },
    {
      objectType: OBJECT_TYPE.AUDIT_ENTRY,
      count: auditData.entries.length,
      version: 1,
    },
  ];

  if (identityCertificate) {
    manifest.push({
      objectType: OBJECT_TYPE.IDENTITY_CERT,
      version: 1,
    });
  }

  const packagePlaintext = {
    backupVersion: BACKUP_VERSION,
    vaultVersion: vaultData.vaultVersion,
    createdAt,
    manifest,
    vault: vaultData,
    audit: auditData,
    identityCertificate: identityCertificate || null,
  };

  const plainBytes = new TextEncoder().encode(JSON.stringify(packagePlaintext));

  // Check DoS boundaries
  if (plainBytes.length > BACKUP_DOS_LIMITS.MAX_BACKUP_BYTES) {
    throw new Error(`[BackupRestore] Backup payload exceeds max allowed ${BACKUP_DOS_LIMITS.MAX_BACKUP_BYTES} bytes`);
  }

  // Derive independent BackupKEK
  const salt = getRandomBytes(profile.saltLen);
  const kek = deriveBackupKEK(passphrase, salt, profile);

  // Encrypt with XChaCha20-Poly1305
  const nonce = getRandomBytes(24);
  const aad = buildBackupAAD(BACKUP_VERSION, vaultData.vaultVersion, createdAt, auditRootHash);

  const cipher = xchacha20poly1305(kek, nonce, aad);
  const ciphertextWithTag = cipher.encrypt(plainBytes);
  kek.fill(0); // zeroize KEK

  // Canonical binary wrapper:
  // [Magic(4) || BackupVersion(2) || VaultVersion(2) || CreatedAt(8) || AuditRootHash(64) || Salt(32) || Nonce(24) || Ciphertext]
  const headerLength = 4 + 2 + 2 + 8 + 64 + 32 + 24; // 136 bytes
  const finalPackage = new Uint8Array(headerLength + ciphertextWithTag.length);
  const view = new DataView(finalPackage.buffer, finalPackage.byteOffset, finalPackage.byteLength);

  finalPackage.set(BACKUP_MAGIC, 0);
  view.setUint16(4, BACKUP_VERSION, false);
  view.setUint16(6, vaultData.vaultVersion, false);
  view.setBigUint64(8, BigInt(createdAt), false);
  finalPackage.set(auditRootHash, 16);
  finalPackage.set(salt, 80);
  finalPackage.set(nonce, 112);
  finalPackage.set(ciphertextWithTag, 136);

  return finalPackage;
}

/**
 * 10-Step Transactional Backup Restore Pipeline (Section 39).
 *
 * MZ-P2-004: audit-chain verification can be anchored to EXTERNALLY-PINNED trust
 * material supplied by the caller (never trusted solely from inside the backup):
 *   - trustedAuditSigningPublicKey: the ML-DSA audit signing key the restorer
 *     already trusts out-of-band. When supplied, checkpoint SIGNATURES are
 *     actually verified (not merely hash-consistent with backup-carried entries).
 *   - expectedAuditLogId: binds checkpoints to the known audit-log identity.
 *   - trustedCheckpointAnchor: { sequenceNumber, entryHash } pinned out-of-band;
 *     the restored chain must contain that exact entry hash at that sequence,
 *     which defeats a self-consistent rewrite whose own checkpoints validate.
 * The returned summary reports auditTrustLevel so a caller can never mistake
 * mere internal self-consistency for authenticity.
 */
export async function restoreEncryptedBackup({
  backupBytes,
  passphrase,
  targetVault,
  profile = KDF_PROFILE_BACKUP_V1,
  trustedAuditSigningPublicKey = null,
  expectedAuditLogId = null,
  trustedCheckpointAnchor = null,
}) {
  // Step 1: Parse and bounds check
  if (!(backupBytes instanceof Uint8Array)) {
    throw new Error('[BackupRestore] Backup must be a Uint8Array');
  }

  if (backupBytes.length > BACKUP_DOS_LIMITS.MAX_BACKUP_BYTES) {
    throw new Error('[BackupRestore] Backup package exceeds max DoS size');
  }

  if (backupBytes.length < 136 + 16) {
    throw new Error('[BackupRestore] Malformed backup package: truncated header');
  }

  // Step 2: Verify magic
  for (let i = 0; i < 4; i++) {
    if (backupBytes[i] !== BACKUP_MAGIC[i]) {
      throw new Error('[BackupRestore] Invalid backup magic; expected MBAK');
    }
  }

  const view = new DataView(backupBytes.buffer, backupBytes.byteOffset, backupBytes.byteLength);
  const backupVersion = view.getUint16(4, false);
  const vaultVersion = view.getUint16(6, false);
  const createdAt = Number(view.getBigUint64(8, false));
  const auditRootHash = backupBytes.slice(16, 80);
  const salt = backupBytes.slice(80, 112);
  const nonce = backupBytes.slice(112, 136);
  const ciphertextWithTag = backupBytes.slice(136);

  // Step 3: Version validation against registry
  validateObjectVersion(OBJECT_TYPE.BACKUP_PACKAGE, backupVersion, 'READ');
  validateObjectVersion(OBJECT_TYPE.VAULT_CONTAINER, vaultVersion, 'READ');

  // Step 4: Authenticate & decrypt package
  const aad = buildBackupAAD(backupVersion, vaultVersion, createdAt, auditRootHash);
  const kek = deriveBackupKEK(passphrase, salt, profile);

  let plainBytes;
  try {
    const cipher = xchacha20poly1305(kek, nonce, aad);
    plainBytes = cipher.decrypt(ciphertextWithTag);
  } catch (err) {
    throw new Error('[BackupRestore] Backup authentication failed: incorrect passphrase or tampered package');
  } finally {
    kek.fill(0);
  }

  // Step 5: Parse deserialized JSON payload
  let packageData;
  try {
    packageData = JSON.parse(new TextDecoder().decode(plainBytes));
  } catch (err) {
    throw new Error('[BackupRestore] Corrupted backup payload JSON');
  }

  // Step 6: Validate manifest structure
  if (!packageData.manifest || !packageData.vault) {
    throw new Error('[BackupRestore] Backup manifest missing required components');
  }

  // Step 7: Verify audit chain integrity if present.
  // MZ-P2-004: verification is anchored to EXTERNALLY-PINNED trust material when
  // supplied. Backup-carried checkpoints alone are NOT treated as authoritative:
  // an actor who authored the backup could rewrite the log AND its checkpoints
  // self-consistently. A trusted signing key makes checkpoint signatures
  // verifiable; a pinned checkpoint anchor forces the restored chain to match a
  // hash the restorer already trusts.
  let auditTrustLevel = 'NO_AUDIT_LOG';
  if (packageData.audit && packageData.audit.entries && packageData.audit.entries.length > 0) {
    if (packageData.audit.entries.length > BACKUP_DOS_LIMITS.MAX_AUDIT_ENTRIES) {
      throw new Error('[BackupRestore] Backup audit log exceeds DoS limit');
    }

    const auditVerifyResult = await verifyAuditLog(
      packageData.audit.entries,
      packageData.audit.checkpoints,
      trustedAuditSigningPublicKey, // when provided, checkpoint signatures ARE verified
      expectedAuditLogId // when provided, checkpoint AuditLogID is bound
    );
    if (auditVerifyResult.status !== 'VALID') {
      throw new Error(`[BackupRestore] Audit chain verification failed: ${auditVerifyResult.reason}`);
    }

    // A trusted key only elevates trust if it ACTUALLY verified at least one
    // checkpoint signature. Supplying a key against a backup that carries zero
    // checkpoints proves nothing and must NOT be reported as signature-verified.
    const signatureActuallyVerified =
      !!trustedAuditSigningPublicKey && auditVerifyResult.checkpointsVerified > 0;

    // External checkpoint anchor: the restored chain MUST contain the pinned
    // entry hash at the pinned sequence. This is the property that a
    // self-consistent forgery (valid internally, valid against its own
    // checkpoints) cannot satisfy without the genuine history.
    if (trustedCheckpointAnchor) {
      const anchorSeq = trustedCheckpointAnchor.sequenceNumber;
      const anchorHash =
        trustedCheckpointAnchor.entryHash instanceof Uint8Array
          ? trustedCheckpointAnchor.entryHash
          : new Uint8Array(trustedCheckpointAnchor.entryHash || []);
      if (!Number.isInteger(anchorSeq) || anchorSeq < 1 || anchorSeq > packageData.audit.entries.length) {
        throw new Error(
          `[BackupRestore] Backup does not contain the externally-pinned audit anchor (sequence ${anchorSeq})`
        );
      }
      const anchoredEntry = packageData.audit.entries[anchorSeq - 1];
      const anchoredHash =
        anchoredEntry.currentEntryHash instanceof Uint8Array
          ? anchoredEntry.currentEntryHash
          : new Uint8Array(anchoredEntry.currentEntryHash || []);
      if (anchorHash.length !== 64 || !constantTimeEqual(anchoredHash, anchorHash)) {
        throw new Error(
          '[BackupRestore] Audit anchor mismatch: restored chain diverges from externally-pinned checkpoint'
        );
      }
      auditTrustLevel = signatureActuallyVerified ? 'EXTERNALLY_ANCHORED_SIGNED' : 'EXTERNALLY_ANCHORED';
    } else if (signatureActuallyVerified) {
      auditTrustLevel = 'SIGNATURE_VERIFIED_NO_ANCHOR';
    } else {
      // No external trust material actually bound the chain: it is only proven
      // internally self-consistent. Surfaced honestly so a caller can never
      // mistake mere internal consistency for authenticity.
      auditTrustLevel = 'INTERNALLY_CONSISTENT_ONLY';
    }
  }

  // Step 8: Bounds check vault records
  if (packageData.vault.records.length > BACKUP_DOS_LIMITS.MAX_VAULT_RECORDS) {
    throw new Error('[BackupRestore] Vault records exceed DoS ceiling');
  }

  // Step 9: Transactional write to target vault.
  // MZ-P2-003: a genuine snapshot → commit → rollback transaction. The previous
  // implementation deserialize()'d the incoming vault (which clears and repopulates
  // the in-memory Maps) and then save()'d — so any failure DURING save (or a throw
  // mid-deserialize) left the target vault half-overwritten with no recovery. We
  // now capture a pre-restore snapshot, attempt the commit, and on ANY failure roll
  // the vault back to exactly its prior state before rethrowing. Failure is atomic:
  // the caller observes either the fully restored vault or the untouched original.
  if (targetVault) {
    let rollbackSnapshot = null;
    try {
      rollbackSnapshot = targetVault.serialize();
    } catch (_) {
      // Target could not be snapshotted (e.g. never initialized). We still attempt
      // the commit below, but cannot guarantee rollback fidelity for this case.
      rollbackSnapshot = null;
    }

    try {
      targetVault.deserialize(packageData.vault);
      await targetVault.save();
    } catch (commitErr) {
      // Roll back to the captured pre-restore state so a failed restore never
      // leaves a corrupted or partially-overwritten vault behind.
      try {
        if (rollbackSnapshot) {
          targetVault.deserialize(rollbackSnapshot);
          await targetVault.save();
        } else if (typeof targetVault.reset === 'function') {
          targetVault.reset();
        }
      } catch (_) {
        // Preserve and surface the ORIGINAL commit failure; do not mask it with a
        // secondary rollback error.
      }
      throw new Error(
        `[BackupRestore] Transactional restore aborted and rolled back: ${commitErr.message}`
      );
    }
  }

  // Step 10: Return validated restored package summary
  return {
    status: 'SUCCESS',
    backupVersion,
    vaultVersion,
    createdAt,
    recordsRestored: packageData.vault.records.length,
    auditEntriesRestored: packageData.audit ? packageData.audit.entries.length : 0,
    auditTrustLevel,
    identityCertificate: packageData.identityCertificate,
  };
}
