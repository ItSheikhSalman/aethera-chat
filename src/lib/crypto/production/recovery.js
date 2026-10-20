// ==============================================================================
// MUVLK PROTOCOL V3 — HIGH-ASSURANCE RECOVERY ROOT ARCHITECTURE & SHAMIR 3-OF-5
//
// Governed by Phase 5 Security Model & Hard Release Gates:
//  - Independent 32-byte RecoveryRoot from verified CSPRNG
//  - Strictly isolated from messaging keys, DH keys, Braid SCKA, ExtremeRoots
//  - Account / device recovery MUST NOT defeat forward secrecy
//  - Canonical binary RecoveryShare format (MREC, 41-byte header, SHA3-256 checksum)
//  - Argon2id (m=64MiB, t=3, p=1) + XChaCha20-Poly1305 passphrase share encryption
//  - Complete immutable header bound in AEAD AAD
//  - MUVLK wrapper strictly enforces 3-of-5 before any underlying combine() invocation
//  - Constant-time HMAC-SHA256 RecoveryVerifier authentication
//  - Transactional share rotation and root rotation engines
// ==============================================================================

import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { argon2id } from '@noble/hashes/argon2.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { sha3_256, sha3_512 } from '@noble/hashes/sha3.js';
import { VerifiedShamirEngine } from './shamirEngine.js';
// PVY-01-002 RESOLVED. The known-defective external `shamir-secret-sharing@0.0.4`
// package (leading-coefficient-may-be-zero → threshold collapse) has been
// REMOVED from the execution path entirely. Threshold splitting/combining is now
// performed by the self-contained, constant-time in-house VerifiedShamirEngine
// (see shamirEngine.js), whose per-byte polynomials are guaranteed degree t-1,
// making PVY-01-002 structurally impossible. The legacy BlockedShamirEngine is
// retained below only as a historical marker and no longer imports any external
// dependency.

// ------------------------------------------------------------------------------
// Status, Custom Errors, and Lifecycle Constants
// ------------------------------------------------------------------------------

export class RecoveryDependencyUnavailableError extends Error {
  constructor(message = 'Threshold recovery is temporarily unavailable pending cryptographic dependency verification.') {
    super(message);
    this.name = 'RecoveryDependencyUnavailableError';
    this.code = 'RECOVERY_DEPENDENCY_UNAVAILABLE';
  }
}

export const SHAMIR_LIFECYCLE_STATUS = Object.freeze({
  EXPERIMENTAL: 'EXPERIMENTAL',
  BLOCKED_PENDING_DEPENDENCY_VERIFICATION: 'BLOCKED_PENDING_DEPENDENCY_VERIFICATION',
  ACTIVE: 'ACTIVE',
});

/**
 * Governed by Phase 5 Requirement 1, 2, 4, 42, 55:
 * Format is ACTIVE (MREC parser and serializer are fully supported).
 * Feature/Engine is now ACTIVE: the PVY-01-002 defect was resolved by replacing
 * the defective external dependency with the in-house VerifiedShamirEngine.
 */
export const RECOVERY_SHARE_FORMAT = 'ACTIVE';
export const RECOVERY_SHAMIR_FEATURE = SHAMIR_LIFECYCLE_STATUS.ACTIVE;
export const RECOVERY_SHAMIR_STATUS = RECOVERY_SHAMIR_FEATURE;

/**
 * Central production feature gate.
 *
 * The threshold engine is ACTIVE: MUVLK now ships its own verified,
 * constant-time GF(256) Shamir implementation (VerifiedShamirEngine) instead of
 * the defective external package, so this gate returns cleanly for the ACTIVE
 * status. The historical test-only escape hatches (`allowTestDependency` option
 * and `MUVLK_ALLOW_TEST_SHAMIR` env var) remain fenced behind a hard
 * `NODE_ENV !== 'production'` check purely for backward compatibility; they are
 * inert in production and no longer gate any real dependency.
 */
export function assertRecoveryShamirAvailable(options = {}) {
  // Genuinely activated feature — the in-house engine is verified and default.
  if (RECOVERY_SHAMIR_STATUS === SHAMIR_LIFECYCLE_STATUS.ACTIVE) {
    return true;
  }

  const isProduction =
    typeof process !== 'undefined' && process.env?.NODE_ENV === 'production';

  // Test/dev opt-in ONLY. These routes are removed from the production path:
  // when NODE_ENV === 'production' neither the option nor the env var is
  // consulted, so the blocked dependency stays blocked.
  if (!isProduction) {
    if (options && options.allowTestDependency === true) {
      return true;
    }
    if (typeof process !== 'undefined' && process.env?.MUVLK_ALLOW_TEST_SHAMIR === '1') {
      return true;
    }
  }

  throw new RecoveryDependencyUnavailableError(
    'Threshold recovery is temporarily unavailable pending cryptographic dependency verification.'
  );
}

// ------------------------------------------------------------------------------
// Shamir Future Activation Interface & Blocked Adapter (Requirement 17)
// ------------------------------------------------------------------------------

export class RecoveryThresholdEngine {
  async split(secret, totalShares, threshold, options = {}) {
    throw new Error('[RecoveryThresholdEngine] split not implemented');
  }
  async combine(shares, options = {}) {
    throw new Error('[RecoveryThresholdEngine] combine not implemented');
  }
  validateDependency() {
    throw new Error('[RecoveryThresholdEngine] validateDependency not implemented');
  }
  getSecurityStatus() {
    throw new Error('[RecoveryThresholdEngine] getSecurityStatus not implemented');
  }
}

/**
 * Legacy marker for the defective-dependency era. Retained only so historical
 * tooling and audit references keep resolving; it no longer imports any external
 * package and its split/combine always fail closed. Production uses
 * VerifiedShamirEngine (see defaultThresholdEngine below).
 */
export class BlockedShamirEngine extends RecoveryThresholdEngine {
  constructor() {
    super();
    this.status = SHAMIR_LIFECYCLE_STATUS.BLOCKED_PENDING_DEPENDENCY_VERIFICATION;
    this.dependencyName = 'shamir-secret-sharing';
    this.dependencyVersion = '0.0.4';
    this.auditFinding = 'PVY-01-002';
  }

  getSecurityStatus() {
    return {
      status: this.status,
      featureAvailable: false,
      dependency: `${this.dependencyName}@${this.dependencyVersion}`,
      reason: 'PVY-01-002 highest polynomial coefficient defect (threshold collapse) — dependency retired',
    };
  }

  validateDependency() {
    return false;
  }

  async split() {
    throw new RecoveryDependencyUnavailableError(
      'BlockedShamirEngine is retired; use the default VerifiedShamirEngine.'
    );
  }

  async combine() {
    throw new RecoveryDependencyUnavailableError(
      'BlockedShamirEngine is retired; use the default VerifiedShamirEngine.'
    );
  }
}

// Production threshold engine: the verified, constant-time in-house GF(256)
// implementation. PVY-01-002 is structurally impossible here.
export const defaultThresholdEngine = new VerifiedShamirEngine();

export const RECOVERY_MAGIC = new Uint8Array([0x4d, 0x52, 0x45, 0x43]); // 'MREC'
export const RECOVERY_VERSION = 1;
export const PROTOCOL_VERSION = 3;
export const DEFAULT_THRESHOLD = 3;
export const DEFAULT_TOTAL_SHARES = 5;

export const SHARE_PROTECTION_MODE = Object.freeze({
  RAW_EXPORT: 0,
  PASSPHRASE_ENCRYPTED: 1,
  DEVICE_WRAPPED: 2,
});

export const KDF_PROFILE_RECOVERY_SHARE_V1 = Object.freeze({
  profileId: 'MUVLK_ARGON2_RECOVERY_SHARE_V1',
  numericId: 1,
  algorithm: 'argon2id',
  memoryCost: 65536, // 64 MiB
  timeCost: 3,
  parallelism: 1,
  dkLen: 32,
  saltLen: 32,
  domain: 'muvlk-v3/recovery/share-wrap/v1',
  maxMemoryAllowed: 131072, // 128 MiB DoS ceiling
  maxTimeAllowed: 10,
  maxParallelismAllowed: 4,
  minSaltLen: 16,
  maxSaltLen: 64,
  expectedDkLen: 32,
});

// Instrumentation for test verification: ensures combine() is never called with <3 shares
export let __MUVLK_SHAMIR_COMBINE_CALLS__ = 0;

export function resetShamirCallCounter() {
  __MUVLK_SHAMIR_COMBINE_CALLS__ = 0;
}

// ------------------------------------------------------------------------------
// Utilities & Crypto Primitives
// ------------------------------------------------------------------------------

function getRandomBytes(n) {
  const buf = new Uint8Array(n);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(buf);
  } else {
    throw new Error('[Recovery] Verified CSPRNG is unavailable');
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

// ------------------------------------------------------------------------------
// 1. Recovery Root Generation & Lifecycle
// ------------------------------------------------------------------------------

/**
 * Generate an independent 32-byte RecoveryRoot from verified CSPRNG.
 * Strictly independent of identity keys, DH keys, session keys, and passwords.
 */
export function generateRecoveryRoot() {
  return getRandomBytes(32);
}

// ------------------------------------------------------------------------------
// 2. Canonical Recovery Share Envelope Formatting
// ------------------------------------------------------------------------------

/**
 * Build immutable 41-byte canonical binary share header.
 */
function buildShareHeader({
  shareSetId,
  shareNumber,
  shamirX,
  threshold,
  totalShares,
  createdAt,
  protectionMode,
  payloadLength,
}) {
  const header = new Uint8Array(41);
  const view = new DataView(header.buffer, header.byteOffset, header.byteLength);

  // 0..3: Magic 'MREC'
  header.set(RECOVERY_MAGIC, 0);
  // 4..5: RecoveryVersion (uint16)
  view.setUint16(4, RECOVERY_VERSION, false);
  // 6..21: ShareSetID (16 bytes)
  header.set(shareSetId, 6);
  // 22: ShareNumber (uint8, 1..5)
  header[22] = shareNumber;
  // 23: ShamirX (uint8, 1..255)
  header[23] = shamirX;
  // 24: Threshold (uint8, 3)
  header[24] = threshold;
  // 25: TotalShares (uint8, 5)
  header[25] = totalShares;
  // 26..33: CreatedAt (uint64 BE)
  view.setBigUint64(26, BigInt(createdAt), false);
  // 34..35: ProtocolVersion (uint16)
  view.setUint16(34, PROTOCOL_VERSION, false);
  // 36: ProtectionMode (uint8)
  header[36] = protectionMode;
  // 37..40: PayloadLength (uint32 BE)
  view.setUint32(37, payloadLength, false);

  return header;
}

/**
 * Parse and validate canonical share envelope header and checksum.
 */
export function parseShareEnvelope(shareBytes) {
  if (!(shareBytes instanceof Uint8Array)) {
    throw new Error('[Recovery] Share must be a Uint8Array');
  }

  // Min envelope size: 41 (header) + 1 (min payload) + 32 (checksum) = 74 bytes
  if (shareBytes.length < 74) {
    throw new Error(`[Recovery] Share envelope too small (${shareBytes.length} bytes; min 74)`);
  }

  // Bound DoS limit: max recovery share bytes is 64 KiB
  if (shareBytes.length > 65536) {
    throw new Error(`[Recovery] Share envelope exceeds DoS limit (${shareBytes.length} bytes; max 65536)`);
  }

  // Verify Magic
  for (let i = 0; i < 4; i++) {
    if (shareBytes[i] !== RECOVERY_MAGIC[i]) {
      throw new Error('[Recovery] Malformed share magic; expected MREC');
    }
  }

  const view = new DataView(shareBytes.buffer, shareBytes.byteOffset, shareBytes.byteLength);
  const recoveryVersion = view.getUint16(4, false);
  if (recoveryVersion !== RECOVERY_VERSION) {
    throw new Error(`[Recovery] Unsupported recovery version: ${recoveryVersion}`);
  }

  const shareSetId = shareBytes.slice(6, 22);
  const shareNumber = shareBytes[22];
  const shamirX = shareBytes[23];
  const threshold = shareBytes[24];
  const totalShares = shareBytes[25];
  const createdAt = Number(view.getBigUint64(26, false));
  const protocolVersion = view.getUint16(34, false);
  const protectionMode = shareBytes[36];
  const payloadLength = view.getUint32(37, false);

  if (shareNumber < 1 || shareNumber > totalShares) {
    throw new Error(`[Recovery] Invalid ShareNumber: ${shareNumber} (expected 1..${totalShares})`);
  }

  if (shamirX === 0) {
    throw new Error('[Recovery] ShamirX coordinate cannot be 0');
  }

  if (threshold !== DEFAULT_THRESHOLD) {
    throw new Error(`[Recovery] Invalid threshold: ${threshold} (expected ${DEFAULT_THRESHOLD})`);
  }

  if (totalShares !== DEFAULT_TOTAL_SHARES) {
    throw new Error(`[Recovery] Invalid totalShares: ${totalShares} (expected ${DEFAULT_TOTAL_SHARES})`);
  }

  if (protocolVersion !== PROTOCOL_VERSION) {
    throw new Error(`[Recovery] Unsupported protocol version: ${protocolVersion}`);
  }

  const expectedLength = 41 + payloadLength + 32;
  if (shareBytes.length !== expectedLength) {
    throw new Error(
      `[Recovery] Envelope length mismatch: header specifies ${expectedLength}, received ${shareBytes.length}`
    );
  }

  const header = shareBytes.slice(0, 41);
  const payload = shareBytes.slice(41, 41 + payloadLength);
  const receivedChecksum = shareBytes.slice(41 + payloadLength, 41 + payloadLength + 32);

  // Accidental corruption checksum: SHA3-256(header || payload)
  const expectedChecksum = sha3_256(shareBytes.slice(0, 41 + payloadLength));
  if (!constantTimeEqual(receivedChecksum, expectedChecksum)) {
    throw new Error('[Recovery] Share checksum verification failed; corruption detected');
  }

  return {
    header,
    recoveryVersion,
    shareSetId,
    shareNumber,
    shamirX,
    threshold,
    totalShares,
    createdAt,
    protocolVersion,
    protectionMode,
    payloadLength,
    payload,
  };
}

// ------------------------------------------------------------------------------
// 3. Share Protection & Encryption (Argon2id + XChaCha20-Poly1305)
// ------------------------------------------------------------------------------

/**
 * Derive ShareWrapKey from passphrase using Argon2id with bounded parameters.
 */
export function deriveShareWrapKey(passphrase, salt, profile = KDF_PROFILE_RECOVERY_SHARE_V1) {
  if (typeof passphrase !== 'string' && !(passphrase instanceof Uint8Array)) {
    throw new Error('[Recovery] Passphrase must be string or Uint8Array');
  }

  // Enforce DoS parameter ceilings & validation (Requirement 10, 11)
  const maxMem = profile.maxMemoryAllowed || 131072;
  const maxTime = profile.maxTimeAllowed || 10;
  const maxPar = profile.maxParallelismAllowed || 4;

  if (profile.memoryCost > maxMem) {
    throw new Error(`[Recovery] Argon2 memory ${profile.memoryCost} exceeds max allowed ${maxMem}`);
  }
  if (profile.timeCost > maxTime) {
    throw new Error(`[Recovery] Argon2 time ${profile.timeCost} exceeds max allowed ${maxTime}`);
  }
  if (profile.parallelism > maxPar) {
    throw new Error(`[Recovery] Argon2 parallelism ${profile.parallelism} exceeds max allowed ${maxPar}`);
  }
  if (!salt || salt.length < 16 || salt.length > 64) {
    throw new Error('[Recovery] Invalid salt length for recovery share KDF');
  }
  if (profile.dkLen !== 32) {
    throw new Error('[Recovery] Invalid dkLen for recovery share KDF; expected 32');
  }

  const pwd = typeof passphrase === 'string' ? new TextEncoder().encode(passphrase) : passphrase;
  const domainBytes = new TextEncoder().encode(profile.domain);

  // Personalized salt binds explicit domain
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
 * Encrypt raw Shamir share bytes with Argon2id-derived key and XChaCha20-Poly1305.
 * AAD strictly binds the complete 41-byte immutable share header.
 */
export function protectSharePayload(rawShare, header, passphrase, profile = KDF_PROFILE_RECOVERY_SHARE_V1) {
  const salt = getRandomBytes(32);
  const nonce = getRandomBytes(24);
  const key = deriveShareWrapKey(passphrase, salt, profile);

  const cipher = xchacha20poly1305(key, nonce, header);
  const ciphertextWithTag = cipher.encrypt(rawShare);

  // Clean key from memory
  key.fill(0);

  // Envelope payload: [salt (32) || nonce (24) || ciphertextWithTag]
  const protectedPayload = new Uint8Array(32 + 24 + ciphertextWithTag.length);
  protectedPayload.set(salt, 0);
  protectedPayload.set(nonce, 32);
  protectedPayload.set(ciphertextWithTag, 56);

  return protectedPayload;
}

/**
 * Decrypt protected share payload. AAD binds the complete 41-byte immutable share header.
 */
export function unprotectSharePayload(protectedPayload, header, passphrase, profile = KDF_PROFILE_RECOVERY_SHARE_V1) {
  if (protectedPayload.length < 32 + 24 + 16) {
    throw new Error('[Recovery] Protected payload truncated');
  }

  const salt = protectedPayload.slice(0, 32);
  const nonce = protectedPayload.slice(32, 56);
  const ciphertextWithTag = protectedPayload.slice(56);

  const key = deriveShareWrapKey(passphrase, salt, profile);
  try {
    const cipher = xchacha20poly1305(key, nonce, header);
    const rawShare = cipher.decrypt(ciphertextWithTag);
    return rawShare;
  } catch (err) {
    throw new Error('[Recovery] Passphrase decryption failed or envelope tampered');
  } finally {
    key.fill(0);
  }
}

// ------------------------------------------------------------------------------
// 4. Split Recovery Root into 5 Shares
// ------------------------------------------------------------------------------

/**
 * Split a 32-byte RecoveryRoot into 5 canonical recovery shares.
 * Returns an array of 5 canonical binary Uint8Array share envelopes.
 */
export async function splitRecoveryRoot(
  recoveryRoot,
  protectionMode = SHARE_PROTECTION_MODE.PASSPHRASE_ENCRYPTED,
  passphrase = null,
  profile = KDF_PROFILE_RECOVERY_SHARE_V1,
  options = {}
) {
  let effectiveProfile = profile;
  let effectiveOptions = options;
  if (profile && (profile.allowTestDependency !== undefined || profile.engine !== undefined)) {
    effectiveOptions = profile;
    effectiveProfile = profile.profile || KDF_PROFILE_RECOVERY_SHARE_V1;
  }

  // Enforce central feature gate: must throw RecoveryDependencyUnavailableError in production
  assertRecoveryShamirAvailable(effectiveOptions);

  if (!(recoveryRoot instanceof Uint8Array) || recoveryRoot.length !== 32) {
    throw new Error('[Recovery] RecoveryRoot must be exactly 32 bytes');
  }

  if (protectionMode === SHARE_PROTECTION_MODE.PASSPHRASE_ENCRYPTED && !passphrase) {
    throw new Error('[Recovery] Passphrase required for PASSPHRASE_ENCRYPTED mode');
  }

  const engine = effectiveOptions?.engine || defaultThresholdEngine;
  // Split into 5 shares with threshold 3 using Shamir Secret Sharing
  const rawShares = await engine.split(recoveryRoot, DEFAULT_TOTAL_SHARES, DEFAULT_THRESHOLD, effectiveOptions);
  const shareSetId = getRandomBytes(16);
  const createdAt = Date.now();

  const envelopes = [];

  for (let i = 0; i < DEFAULT_TOTAL_SHARES; i++) {
    const rawShare = rawShares[i];
    const shareNumber = i + 1;
    // The last byte of the raw share in shamir-secret-sharing is ShamirX
    const shamirX = rawShare[rawShare.length - 1];

    let expectedPayloadLength;
    if (protectionMode === SHARE_PROTECTION_MODE.PASSPHRASE_ENCRYPTED) {
      expectedPayloadLength = 32 + 24 + rawShare.length + 16;
    } else if (protectionMode === SHARE_PROTECTION_MODE.RAW_EXPORT) {
      expectedPayloadLength = rawShare.length;
    } else {
      throw new Error(`[Recovery] Unsupported protection mode: ${protectionMode}`);
    }

    // Final header with exact payload length bound into AAD
    const finalHeader = buildShareHeader({
      shareSetId,
      shareNumber,
      shamirX,
      threshold: DEFAULT_THRESHOLD,
      totalShares: DEFAULT_TOTAL_SHARES,
      createdAt,
      protectionMode,
      payloadLength: expectedPayloadLength,
    });

    let payload;
    if (protectionMode === SHARE_PROTECTION_MODE.PASSPHRASE_ENCRYPTED) {
      payload = protectSharePayload(rawShare, finalHeader, passphrase, effectiveProfile);
    } else {
      payload = rawShare;
    }

    // Envelope = header || payload || SHA3-256(header || payload)
    const envelope = new Uint8Array(finalHeader.length + payload.length + 32);
    envelope.set(finalHeader, 0);
    envelope.set(payload, finalHeader.length);

    const checksum = sha3_256(envelope.slice(0, finalHeader.length + payload.length));
    envelope.set(checksum, finalHeader.length + payload.length);

    envelopes.push(envelope);
  }

  return envelopes;
}

// ------------------------------------------------------------------------------
// 5. Recovery Verifier Key & Context Authentication
// ------------------------------------------------------------------------------

/**
 * Derive non-secret verifier for RecoveryRoot.
 * Binds stable context (RecoveryVersion, RecoveryID, VaultID, IdentityFingerprint).
 * Does NOT bind ShareSetID so share rotation does not invalidate root verifier.
 */
export function deriveRecoveryVerifier(recoveryRoot, canonicalContext) {
  if (!(recoveryRoot instanceof Uint8Array) || recoveryRoot.length !== 32) {
    throw new Error('[Recovery] RecoveryRoot must be 32 bytes');
  }

  const verifierKey = hkdf(
    sha3_512,
    recoveryRoot,
    undefined,
    new TextEncoder().encode('muvlk-v3/recovery/verifier/v1'),
    32
  );

  const verifierTag = hmac(sha256, verifierKey, canonicalContext);
  return verifierTag;
}

/**
 * Verify candidate reconstructed RecoveryRoot against expected verifier tag.
 */
export function authenticateRecoveryRoot(candidateRoot, canonicalContext, expectedVerifierTag) {
  try {
    const computedTag = deriveRecoveryVerifier(candidateRoot, canonicalContext);
    return constantTimeEqual(computedTag, expectedVerifierTag);
  } catch (_) {
    return false;
  }
}

// ------------------------------------------------------------------------------
// 6. Combine Recovery Shares & Enforce 3-of-5
// ------------------------------------------------------------------------------

/**
 * Reconstruct RecoveryRoot from provided shares.
 * MUVLK wrapper strictly enforces 3-of-5 invariants before calling underlying combine().
 */
export async function combineRecoveryShares(
  shares,
  passphrases = null,
  verifierContext = null,
  expectedVerifierTag = null,
  profile = KDF_PROFILE_RECOVERY_SHARE_V1,
  options = {}
) {
  let effectiveProfile = profile;
  let effectiveOptions = options;
  if (profile && (profile.allowTestDependency !== undefined || profile.engine !== undefined)) {
    effectiveOptions = profile;
    effectiveProfile = profile.profile || KDF_PROFILE_RECOVERY_SHARE_V1;
  }

  // Pre-combine feature gate (Requirement 2): must reject in production unless opted in for test
  assertRecoveryShamirAvailable(effectiveOptions);

  if (!Array.isArray(shares)) {
    throw new Error('[Recovery] Shares must be provided as an array');
  }

  // Pre-combine validation gate: 0, 1, 2 shares MUST be rejected
  if (shares.length < DEFAULT_THRESHOLD) {
    throw new Error(
      `[Recovery] Insufficient shares provided (${shares.length}; minimum ${DEFAULT_THRESHOLD} required)`
    );
  }

  if (shares.length > DEFAULT_TOTAL_SHARES) {
    throw new Error(
      `[Recovery] Too many shares provided (${shares.length}; maximum ${DEFAULT_TOTAL_SHARES})`
    );
  }

  // Parse all envelopes
  const parsedShares = [];
  for (let i = 0; i < shares.length; i++) {
    const parsed = parseShareEnvelope(shares[i]);
    parsedShares.push(parsed);
  }

  // Validate ShareSetID homogeneity
  const baseSetId = parsedShares[0].shareSetId;
  for (let i = 1; i < parsedShares.length; i++) {
    if (!constantTimeEqual(parsedShares[i].shareSetId, baseSetId)) {
      throw new Error('[Recovery] Cross-ShareSet mix rejected; all shares must have identical ShareSetID');
    }
  }

  // Validate unique ShareNumbers and unique ShamirX coordinates
  const seenNumbers = new Set();
  const seenX = new Set();

  for (const parsed of parsedShares) {
    if (seenNumbers.has(parsed.shareNumber)) {
      throw new Error(`[Recovery] Duplicate ShareNumber rejected: ${parsed.shareNumber}`);
    }
    seenNumbers.add(parsed.shareNumber);

    if (seenX.has(parsed.shamirX)) {
      throw new Error(`[Recovery] Duplicate ShamirX rejected: ${parsed.shamirX}`);
    }
    seenX.add(parsed.shamirX);
  }

  // Unprotect raw shares
  const rawShares = [];
  for (let i = 0; i < parsedShares.length; i++) {
    const parsed = parsedShares[i];
    if (parsed.protectionMode === SHARE_PROTECTION_MODE.RAW_EXPORT) {
      rawShares.push(parsed.payload);
    } else if (parsed.protectionMode === SHARE_PROTECTION_MODE.PASSPHRASE_ENCRYPTED) {
      const pwd = Array.isArray(passphrases) ? passphrases[i] || passphrases[0] : passphrases;
      if (!pwd) {
        throw new Error(`[Recovery] Passphrase required to decrypt share #${parsed.shareNumber}`);
      }
      const raw = unprotectSharePayload(parsed.payload, parsed.header, pwd, effectiveProfile);
      // Verify ShamirX matches coordinate encoded in raw share
      if (raw[raw.length - 1] !== parsed.shamirX) {
        throw new Error('[Recovery] ShamirX header does not match coordinate encoded in share payload');
      }
      rawShares.push(raw);
    } else {
      throw new Error(`[Recovery] Unsupported protection mode: ${parsed.protectionMode}`);
    }
  }

  // Perform finite-field Lagrange interpolation via threshold engine.
  // Counter is incremented ONLY here — after the >=3 share gate above — so it
  // proves the underlying combine is never reached for a below-threshold set.
  const engine = effectiveOptions?.engine || defaultThresholdEngine;
  __MUVLK_SHAMIR_COMBINE_CALLS__++;
  const candidateRoot = await engine.combine(rawShares, effectiveOptions);

  if (!candidateRoot || candidateRoot.length !== 32) {
    throw new Error('[Recovery] Reconstruction failed to produce valid 32-byte candidate root');
  }

  // If verifier is provided, authenticate candidate root
  if (verifierContext && expectedVerifierTag) {
    const valid = authenticateRecoveryRoot(candidateRoot, verifierContext, expectedVerifierTag);
    if (!valid) {
      // Clean candidate root from memory before throwing
      candidateRoot.fill(0);
      throw new Error('Recovery material could not be authenticated.');
    }
  }

  return candidateRoot;
}

export async function reconstructRecoveryRoot(
  shares,
  passphrases = null,
  verifierContext = null,
  expectedVerifierTag = null,
  profile = KDF_PROFILE_RECOVERY_SHARE_V1,
  options = {}
) {
  return combineRecoveryShares(shares, passphrases, verifierContext, expectedVerifierTag, profile, options);
}

// ------------------------------------------------------------------------------
// 7. Share & Root Rotation Engines
// ------------------------------------------------------------------------------

/**
 * Rotate recovery shares: Generates new ShareSetID and 5 new shares under existing RecoveryRoot.
 * Verifies all 10 possible 3-share combinations before returning.
 */
export async function rotateRecoveryShares(
  recoveryRoot,
  verifierContext,
  expectedVerifierTag,
  protectionMode = SHARE_PROTECTION_MODE.PASSPHRASE_ENCRYPTED,
  passphrase = null,
  profile = KDF_PROFILE_RECOVERY_SHARE_V1,
  options = {}
) {
  let effectiveProfile = profile;
  let effectiveOptions = options;
  if (profile && (profile.allowTestDependency !== undefined || profile.engine !== undefined)) {
    effectiveOptions = profile;
    effectiveProfile = profile.profile || KDF_PROFILE_RECOVERY_SHARE_V1;
  }
  assertRecoveryShamirAvailable(effectiveOptions);

  // First authenticate current root against verifier
  const valid = authenticateRecoveryRoot(recoveryRoot, verifierContext, expectedVerifierTag);
  if (!valid) {
    throw new Error('Recovery material could not be authenticated.');
  }

  // Generate fresh shares
  const newShares = await splitRecoveryRoot(recoveryRoot, protectionMode, passphrase, effectiveProfile, effectiveOptions);

  // Self-verification: verify all 10 possible 3-share combinations
  const combinations = [];
  for (let i = 0; i < 5; i++) {
    for (let j = i + 1; j < 5; j++) {
      for (let k = j + 1; k < 5; k++) {
        combinations.push([newShares[i], newShares[j], newShares[k]]);
      }
    }
  }

  if (combinations.length !== 10) {
    throw new Error('[Recovery] Combination generation invariant broken');
  }

  for (const combo of combinations) {
    const candidate = await combineRecoveryShares(
      combo,
      passphrase,
      verifierContext,
      expectedVerifierTag,
      effectiveProfile,
      effectiveOptions
    );
    if (!constantTimeEqual(candidate, recoveryRoot)) {
      throw new Error('[Recovery] Share rotation verification failed: reconstructed root mismatch');
    }
  }

  return {
    newShares,
    newShareSetId: parseShareEnvelope(newShares[0]).shareSetId,
  };
}

/**
 * Rotate RecoveryRoot: Generates fresh 32-byte root, re-wraps vault KEKs,
 * generates new shares, and produces updated verifier tag.
 */
export async function rotateRecoveryRoot(
  oldRecoveryRoot,
  verifierContext,
  oldVerifierTag,
  rewrapCallback,
  protectionMode = SHARE_PROTECTION_MODE.PASSPHRASE_ENCRYPTED,
  passphrase = null,
  profile = KDF_PROFILE_RECOVERY_SHARE_V1,
  options = {}
) {
  let effectiveProfile = profile;
  let effectiveOptions = options;
  if (profile && (profile.allowTestDependency !== undefined || profile.engine !== undefined)) {
    effectiveOptions = profile;
    effectiveProfile = profile.profile || KDF_PROFILE_RECOVERY_SHARE_V1;
  }
  assertRecoveryShamirAvailable(effectiveOptions);

  // 1. Authenticate old root
  const valid = authenticateRecoveryRoot(oldRecoveryRoot, verifierContext, oldVerifierTag);
  if (!valid) {
    throw new Error('Recovery material could not be authenticated.');
  }

  // 2. Generate fresh 32-byte root
  const freshRoot = generateRecoveryRoot();

  // 3. Rewrap vault objects using caller callback
  if (typeof rewrapCallback === 'function') {
    await rewrapCallback(oldRecoveryRoot, freshRoot);
  }

  // 4. Compute updated verifier tag
  const newVerifierTag = deriveRecoveryVerifier(freshRoot, verifierContext);

  // 5. Generate fresh 3-of-5 shares
  const newShares = await splitRecoveryRoot(freshRoot, protectionMode, passphrase, effectiveProfile, effectiveOptions);

  // 6. Verify 3-of-5 reconstruction under new verifier
  const testReconstructed = await combineRecoveryShares(
    [newShares[0], newShares[1], newShares[2]],
    passphrase,
    verifierContext,
    newVerifierTag,
    effectiveProfile,
    effectiveOptions
  );

  if (!constantTimeEqual(testReconstructed, freshRoot)) {
    throw new Error('[Recovery] Root rotation failed self-verification check');
  }

  return {
    freshRecoveryRoot: freshRoot,
    newShares,
    newVerifierTag,
  };
}

// ------------------------------------------------------------------------------
// 8. Base64URL Export / Transport Helper
// ------------------------------------------------------------------------------

export function exportShareBase64(canonicalBytes) {
  let binStr = '';
  for (let i = 0; i < canonicalBytes.length; i++) {
    binStr += String.fromCharCode(canonicalBytes[i]);
  }
  const b64 = btoa(binStr).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `MREC3-${b64}`;
}

export function importShareBase64(transportStr) {
  if (typeof transportStr !== 'string' || !transportStr.startsWith('MREC3-')) {
    throw new Error('[Recovery] Invalid transport string format; must begin with MREC3-');
  }
  const b64 = transportStr.slice(6).replace(/-/g, '+').replace(/_/g, '/');
  const binStr = atob(b64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return bytes;
}
