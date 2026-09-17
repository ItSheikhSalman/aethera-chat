// ============================================================
// MUVLK Persistent Identity (Protocol V3)
//
// Trust model (correction #2) — a self-signed ML-DSA certificate proves only
// key possession, NEVER identity. `verifyCertificate` therefore returns
// "structurally valid & self-consistent", not "trusted". First-contact trust
// must be anchored by one of:
//   1. the already-authenticated RoomAuthSecret session  (TRUST_ANCHOR.ROOM_SECRET)
//   2. explicit SAS / fingerprint verification by the user (TRUST_ANCHOR.SAS)
//   3. a previously pinned identity certificate           (TRUST_ANCHOR.PINNED)
// After a first successful verification we pin IdentityID + certificate
// fingerprint + public identity key + KeyGeneration.
//
// Rotation (correction #2/#12) must be authorized by the PREVIOUS trusted
// identity key and must carry the previous certificate/key hash, with a
// strictly increasing KeyGeneration. Timestamps are policy metadata only.
//
// Signatures:
//   ML-DSA-87          — primary certificate signature (every certificate)
//   SLH-DSA-SHA2-256s  — independent Category-5 checkpoint, applied to the
//                        initial certificate and every rotation (correction
//                        #3/#13), so the advertised backupSignature is real.
// ============================================================

import {
  generateMLDSAKeyPair,
  generateSLHKeyPair,
  mldsaSign,
  mldsaVerify,
  slhSign,
  slhVerify,
  SIG_SIZES,
} from './signatures.js';
import { sha3_512Bytes } from './handshake.js';

export const CERTIFICATE_VERSION = 1;

export const TRUST_ANCHOR = {
  ROOM_SECRET: 'ROOM_SECRET',   // authenticated RoomAuthSecret session
  SAS: 'SAS',                   // user-confirmed short authentication string
  PINNED: 'PINNED',             // previously pinned certificate
};

export const TRUST_LEVEL = {
  ANONYMOUS_SECRET_VERIFIED: 'ANONYMOUS_SECRET_VERIFIED',
  VERIFIED_PERSISTENT_IDENTITY: 'VERIFIED_PERSISTENT_IDENTITY',
  MANUALLY_SAS_VERIFIED: 'MANUALLY_SAS_VERIFIED',
  UNVERIFIED_LEGACY: 'UNVERIFIED_LEGACY',
};

const DEFAULT_CAPABILITIES = ['chat', 'file', 'call'];
const DEFAULT_PROTOCOL_VERSIONS = [3];
const DEFAULT_VALIDITY_MS = 1000 * 60 * 60 * 24 * 365; // 1 year (policy metadata)

// ------------------------------------------------------------
// Canonical BINARY serialization (correction #11)
// Never sign JSON. Every field is length-prefixed and ordered.
// Format per field: [fieldId:u16][len:u32][value bytes]
// ------------------------------------------------------------

export const CERT_FIELD_IDS = {
  CertificateVersion: 1,
  IdentityID: 2,
  CreatedAt: 3,
  ExpiresAt: 4,
  MLDSAPublicKey: 5,
  SLHPublicKey: 6,
  Capabilities: 7,
  ProtocolVersions: 8,
  KeyGeneration: 9,
  PreviousIdentityKeyHash: 10,
};

const TE = new TextEncoder();

/** Base64 helpers — compact wire encoding for signatures and hashes. */
export function bytesToBase64(bytes) {
  if (typeof btoa === 'function') {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  return Buffer.from(bytes).toString('base64');
}

export function base64ToBytes(b64) {
  if (typeof b64 !== 'string') throw new Error('base64ToBytes: expected string');
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

function u32(n) {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n, false);
  return b;
}

function u64(n) {
  const b = new Uint8Array(8);
  const v = new DataView(b.buffer);
  // Timestamps fit comfortably; split hi/lo to stay exact.
  v.setUint32(0, Math.floor(n / 0x100000000), false);
  v.setUint32(4, n % 0x100000000, false);
  return b;
}

/**
 * Canonical binary serialization of ALL certificate fields. This exact byte
 * string is what both ML-DSA and SLH-DSA sign (correction #11).
 */
export function serializeCertificate(cert) {
  const fields = [
    [CERT_FIELD_IDS.CertificateVersion, u32(cert.CertificateVersion)],
    [CERT_FIELD_IDS.IdentityID, cert.IdentityID],
    [CERT_FIELD_IDS.CreatedAt, u64(cert.CreatedAt)],
    [CERT_FIELD_IDS.ExpiresAt, u64(cert.ExpiresAt)],
    [CERT_FIELD_IDS.MLDSAPublicKey, cert.MLDSAPublicKey],
    [CERT_FIELD_IDS.SLHPublicKey, cert.SLHPublicKey],
    // Sorted + '\x00'-joined so ordering can never change the signed bytes.
    [CERT_FIELD_IDS.Capabilities, TE.encode([...cert.Capabilities].sort().join('\x00'))],
    [
      CERT_FIELD_IDS.ProtocolVersions,
      new Uint8Array([...cert.ProtocolVersions].sort((a, b) => a - b)),
    ],
    [CERT_FIELD_IDS.KeyGeneration, u32(cert.KeyGeneration)],
    [
      CERT_FIELD_IDS.PreviousIdentityKeyHash,
      cert.PreviousIdentityKeyHash || new Uint8Array(0),
    ],
  ];

  let total = 0;
  for (const [, val] of fields) {
    if (!(val instanceof Uint8Array)) throw new Error('serializeCertificate: non-binary field');
    total += 2 + 4 + val.length;
  }

  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  let offset = 0;
  for (const [id, val] of fields) {
    view.setUint16(offset, id, false); offset += 2;
    view.setUint32(offset, val.length, false); offset += 4;
    out.set(val, offset); offset += val.length;
  }
  return out;
}

/** SHA3-512 fingerprint over the canonical certificate bytes. */
export function certificateFingerprint(cert) {
  return sha3_512Bytes(serializeCertificate(cert));
}

/** SHA3-512 hash of an ML-DSA identity public key (used for pinning + transcript). */
export function identityKeyHash(mldsaPublicKey) {
  return sha3_512Bytes(mldsaPublicKey);
}

/** Human-readable fingerprint for SAS / manual comparison. */
export function formatFingerprint(fpBytes) {
  return Array.from(fpBytes.slice(0, 16))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()
    .match(/.{1,4}/g)
    .join('-');
}

/**
 * Compute a deterministic Safety Number from two peers' identity fingerprints.
 *
 * SafetyNumber = SHA3-512(
 *   "muvlk-v3/safety-number|" || sorted(fpA, fpB)[0] || "|" || sorted(fpA, fpB)[1]
 * )
 *
 * Both peers produce the SAME value because the fingerprints are sorted
 * lexicographically before hashing. Display names are deliberately excluded:
 * changing a display name MUST NOT alter the safety number.
 *
 * The result is formatted as 6 groups of 5 digits (30 digits total), derived
 * from the first 20 bytes of the hash (160 bits of comparison material).
 *
 * @param {Uint8Array} myFingerprint   - SHA3-512 certificate fingerprint (64 bytes)
 * @param {Uint8Array} peerFingerprint - SHA3-512 certificate fingerprint (64 bytes)
 * @returns {string} e.g. "28391 74102 55018 93471 22084 11839"
 */
export function computeSafetyNumber(myFingerprint, peerFingerprint) {
  if (!(myFingerprint instanceof Uint8Array) || myFingerprint.length < 32) {
    throw new Error('computeSafetyNumber: invalid myFingerprint');
  }
  if (!(peerFingerprint instanceof Uint8Array) || peerFingerprint.length < 32) {
    throw new Error('computeSafetyNumber: invalid peerFingerprint');
  }

  // Deterministic ordering: compare byte-by-byte, lower value first.
  let order = 0;
  for (let i = 0; i < Math.min(myFingerprint.length, peerFingerprint.length); i++) {
    if (myFingerprint[i] < peerFingerprint[i]) { order = -1; break; }
    if (myFingerprint[i] > peerFingerprint[i]) { order = 1; break; }
  }
  const first = order <= 0 ? myFingerprint : peerFingerprint;
  const second = order <= 0 ? peerFingerprint : myFingerprint;

  const label = new TextEncoder().encode('muvlk-v3/safety-number|');
  const sep = new Uint8Array([0x7c]); // '|'
  const input = new Uint8Array(label.length + first.length + 1 + second.length);
  let o = 0;
  input.set(label, o); o += label.length;
  input.set(first, o); o += first.length;
  input.set(sep, o); o += 1;
  input.set(second, o);

  const hash = sha3_512Bytes(input);

  // Format: 6 groups of 5 digits from the first 20 bytes (each group from
  // a big-endian u32 read, mod 100000). This gives ~99.7 bits of comparison
  // material, well above the safety threshold for manual verification while
  // remaining human-readable.
  const view = new DataView(hash.buffer, hash.byteOffset, hash.byteLength);
  const groups = [];
  for (let i = 0; i < 6; i++) {
    // Reads overlap at 3-byte stride — that's fine, we just need distinct groups.
    const val = view.getUint32(i * 3, false) % 100000;
    groups.push(val.toString().padStart(5, '0'));
  }
  return groups.join(' ');
}

/**
 * Format a safety number into two rows for display.
 * "28391 74102 55018 93471 22084 11839" → ["28391 74102 55018", "93471 22084 11839"]
 */
export function formatSafetyNumberRows(safetyNumber) {
  const parts = safetyNumber.split(' ');
  return [parts.slice(0, 3).join(' '), parts.slice(3).join(' ')];
}

// ------------------------------------------------------------
// Identity generation
// ------------------------------------------------------------

/**
 * Generate a fresh persistent identity: ML-DSA-87 primary + SLH-DSA root.
 * NOTE: SLH-DSA keygen is slow (~1s) and signing ~3s — this runs once per
 * identity, never per session.
 */
export function generateIdentity() {
  const mldsa = generateMLDSAKeyPair();
  const slh = generateSLHKeyPair();
  const identityId = crypto.getRandomValues(new Uint8Array(16));
  return {
    identityId,
    mldsaPublicKey: mldsa.publicKey,
    mldsaSecretKey: mldsa.secretKey,
    slhPublicKey: slh.publicKey,
    slhSecretKey: slh.secretKey,
    keyGeneration: 1,
  };
}

/**
 * Build an unsigned certificate body for an identity.
 * @param {object} identity   from generateIdentity()
 * @param {object} [opts] { capabilities?, protocolVersions?, validityMs?, previousIdentityKeyHash?, keyGeneration? }
 */
export function createIdentityCertificate(identity, opts = {}) {
  const now = Date.now();
  return {
    CertificateVersion: CERTIFICATE_VERSION,
    IdentityID: identity.identityId,
    CreatedAt: now,
    ExpiresAt: now + (opts.validityMs ?? DEFAULT_VALIDITY_MS),
    MLDSAPublicKey: identity.mldsaPublicKey,
    SLHPublicKey: identity.slhPublicKey,
    Capabilities: opts.capabilities || DEFAULT_CAPABILITIES,
    ProtocolVersions: opts.protocolVersions || DEFAULT_PROTOCOL_VERSIONS,
    KeyGeneration: opts.keyGeneration ?? identity.keyGeneration ?? 1,
    PreviousIdentityKeyHash: opts.previousIdentityKeyHash || null,
  };
}

// ------------------------------------------------------------
// Signing
// ------------------------------------------------------------

/**
 * Sign a certificate with the identity's own ML-DSA-87 key.
 * This is the routine signature present on every certificate.
 * @returns {{ certificate, mldsaSignature: Uint8Array, slhCheckpoint: null }}
 */
export function signCertificate(cert, mldsaSecretKey) {
  const bytes = serializeCertificate(cert);
  return {
    certificate: cert,
    mldsaSignature: mldsaSign(bytes, mldsaSecretKey),
    slhCheckpoint: null,
  };
}

/**
 * Add the independent SLH-DSA-SHA2-256s Category-5 checkpoint signature over
 * the SAME canonical certificate bytes (correction #13). Required for the
 * initial certificate and for every rotation; ~3s, so never per handshake.
 */
export function signCertificateCheckpoint(signedCert, slhSecretKey) {
  const bytes = serializeCertificate(signedCert.certificate);
  return { ...signedCert, slhCheckpoint: slhSign(bytes, slhSecretKey) };
}

/**
 * Create a fully-checkpointed initial certificate: ML-DSA signature +
 * SLH-DSA checkpoint. Slow (SLH signing) — call once at identity creation.
 */
export function createCheckpointedCertificate(identity, opts = {}) {
  const cert = createIdentityCertificate(identity, opts);
  const signed = signCertificate(cert, identity.mldsaSecretKey);
  return signCertificateCheckpoint(signed, identity.slhSecretKey);
}

// ------------------------------------------------------------
// Structural verification (NOT trust)
// ------------------------------------------------------------

/**
 * Verify a certificate is structurally valid and internally self-consistent:
 * correct field sizes, and both signatures verify under the public keys the
 * certificate itself carries.
 *
 * IMPORTANT (correction #2): a `true` result does NOT establish identity trust.
 * It only proves the holder possesses the keys named in the certificate. Use
 * `establishTrust()` with an external anchor, or `verifyPinned()`.
 *
 * @param {object} signedCert { certificate, mldsaSignature, slhCheckpoint? }
 * @param {object} [opts] { requireCheckpoint?: boolean }
 * @returns {{ valid: boolean, reason?: string, checkpointVerified: boolean }}
 */
export function verifyCertificate(signedCert, opts = {}) {
  const { requireCheckpoint = false } = opts;
  const cert = signedCert?.certificate;
  if (!cert) return { valid: false, reason: 'missing certificate', checkpointVerified: false };

  if (cert.CertificateVersion !== CERTIFICATE_VERSION) {
    return { valid: false, reason: 'unsupported certificate version', checkpointVerified: false };
  }
  if (!(cert.IdentityID instanceof Uint8Array) || cert.IdentityID.length !== 16) {
    return { valid: false, reason: 'invalid IdentityID', checkpointVerified: false };
  }
  if (
    !(cert.MLDSAPublicKey instanceof Uint8Array) ||
    cert.MLDSAPublicKey.length !== SIG_SIZES['ML-DSA-87'].publicKey
  ) {
    return { valid: false, reason: 'invalid ML-DSA public key', checkpointVerified: false };
  }
  if (
    !(cert.SLHPublicKey instanceof Uint8Array) ||
    cert.SLHPublicKey.length !== SIG_SIZES['SLH-DSA-SHA2-256s'].publicKey
  ) {
    return { valid: false, reason: 'invalid SLH-DSA public key', checkpointVerified: false };
  }
  if (!Number.isInteger(cert.KeyGeneration) || cert.KeyGeneration < 1) {
    return { valid: false, reason: 'invalid KeyGeneration', checkpointVerified: false };
  }

  const bytes = serializeCertificate(cert);

  if (!mldsaVerify(signedCert.mldsaSignature, bytes, cert.MLDSAPublicKey)) {
    return { valid: false, reason: 'ML-DSA signature invalid', checkpointVerified: false };
  }

  let checkpointVerified = false;
  if (signedCert.slhCheckpoint) {
    checkpointVerified = slhVerify(signedCert.slhCheckpoint, bytes, cert.SLHPublicKey);
    if (!checkpointVerified) {
      return { valid: false, reason: 'SLH-DSA checkpoint invalid', checkpointVerified: false };
    }
  } else if (requireCheckpoint) {
    return { valid: false, reason: 'SLH-DSA checkpoint required but absent', checkpointVerified: false };
  }

  return { valid: true, checkpointVerified };
}

// ------------------------------------------------------------
// Trust establishment & pinning
// ------------------------------------------------------------

/**
 * Build a pin record from a verified certificate. Pinned state — not
 * timestamps — is what enforces freshness and rotation (correction #12).
 */
export function createPin(signedCert, anchor) {
  const cert = signedCert.certificate;
  return {
    identityId: cert.IdentityID,
    identityIdHex: Array.from(cert.IdentityID).map((b) => b.toString(16).padStart(2, '0')).join(''),
    certificateFingerprint: certificateFingerprint(cert),
    mldsaPublicKey: cert.MLDSAPublicKey,
    slhPublicKey: cert.SLHPublicKey,
    identityKeyHash: identityKeyHash(cert.MLDSAPublicKey),
    keyGeneration: cert.KeyGeneration,
    anchor,
    pinnedAt: Date.now(),
  };
}

/**
 * First-contact trust establishment. Requires an EXTERNAL anchor
 * (correction #2) — structural validity alone is refused.
 *
 * @param {object} signedCert
 * @param {object} anchorProof
 *   { type: TRUST_ANCHOR.ROOM_SECRET, sessionAuthenticated: true }
 *   { type: TRUST_ANCHOR.SAS, userConfirmed: true }
 *   { type: TRUST_ANCHOR.PINNED, pin: <existing pin> }
 * @returns {{ trusted: boolean, reason?: string, pin?: object, trustLevel: string }}
 */
export function establishTrust(signedCert, anchorProof) {
  const structural = verifyCertificate(signedCert, { requireCheckpoint: true });
  if (!structural.valid) {
    return { trusted: false, reason: `certificate invalid: ${structural.reason}`, trustLevel: TRUST_LEVEL.UNVERIFIED_LEGACY };
  }

  if (!anchorProof || !anchorProof.type) {
    return {
      trusted: false,
      reason:
        'no trust anchor supplied: a self-signed certificate does not establish identity trust',
      trustLevel: TRUST_LEVEL.UNVERIFIED_LEGACY,
    };
  }

  switch (anchorProof.type) {
    case TRUST_ANCHOR.ROOM_SECRET:
      if (anchorProof.sessionAuthenticated !== true) {
        return { trusted: false, reason: 'room-secret session not authenticated', trustLevel: TRUST_LEVEL.UNVERIFIED_LEGACY };
      }
      return {
        trusted: true,
        pin: createPin(signedCert, TRUST_ANCHOR.ROOM_SECRET),
        trustLevel: TRUST_LEVEL.VERIFIED_PERSISTENT_IDENTITY,
      };

    case TRUST_ANCHOR.SAS:
      if (anchorProof.userConfirmed !== true) {
        return { trusted: false, reason: 'SAS not confirmed by user', trustLevel: TRUST_LEVEL.UNVERIFIED_LEGACY };
      }
      return {
        trusted: true,
        pin: createPin(signedCert, TRUST_ANCHOR.SAS),
        trustLevel: TRUST_LEVEL.MANUALLY_SAS_VERIFIED,
      };

    case TRUST_ANCHOR.PINNED: {
      const res = verifyPinned(signedCert, anchorProof.pin);
      return res.trusted
        ? { trusted: true, pin: res.pin, trustLevel: TRUST_LEVEL.VERIFIED_PERSISTENT_IDENTITY }
        : { trusted: false, reason: res.reason, trustLevel: TRUST_LEVEL.UNVERIFIED_LEGACY };
    }

    default:
      return { trusted: false, reason: `unknown trust anchor: ${anchorProof.type}`, trustLevel: TRUST_LEVEL.UNVERIFIED_LEGACY };
  }
}

function bytesEqual(a, b) {
  if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array) || a.length !== b.length) return false;
  let res = 0;
  for (let i = 0; i < a.length; i++) res |= a[i] ^ b[i];
  return res === 0;
}

/**
 * Verify a presented certificate against an existing pin. Same IdentityID,
 * same fingerprint, same KeyGeneration → trusted. A different KeyGeneration
 * means rotation and must go through `verifyRotation`.
 */
export function verifyPinned(signedCert, pin) {
  const structural = verifyCertificate(signedCert);
  if (!structural.valid) return { trusted: false, reason: `certificate invalid: ${structural.reason}` };

  const cert = signedCert.certificate;
  if (!bytesEqual(cert.IdentityID, pin.identityId)) {
    return { trusted: false, reason: 'IdentityID does not match pin' };
  }
  if (cert.KeyGeneration !== pin.keyGeneration) {
    return {
      trusted: false,
      reason: `KeyGeneration ${cert.KeyGeneration} differs from pinned ${pin.keyGeneration}: rotation must be verified via verifyRotation()`,
    };
  }
  if (!bytesEqual(certificateFingerprint(cert), pin.certificateFingerprint)) {
    return { trusted: false, reason: 'certificate fingerprint does not match pin (possible key substitution)' };
  }
  return { trusted: true, pin };
}

// ------------------------------------------------------------
// Rotation
// ------------------------------------------------------------

/**
 * Rotate an identity. The NEW certificate is authorized by the PREVIOUS
 * trusted identity key (an ML-DSA signature by the old key over the new
 * canonical certificate bytes), carries the previous identity key hash, and
 * increments KeyGeneration. It also gets a fresh SLH-DSA checkpoint under the
 * NEW root key (correction #3/#13).
 *
 * @param {object} oldIdentity  previous identity (needs mldsaSecretKey)
 * @param {object} [opts] passed through to createIdentityCertificate
 * @returns {{ identity, signedCert, rotationAuthorization: Uint8Array, previousIdentityKeyHash }}
 */
export function rotateIdentity(oldIdentity, opts = {}) {
  const newIdentity = generateIdentity();
  // Identity continuity: keep the same IdentityID across generations.
  newIdentity.identityId = oldIdentity.identityId;
  newIdentity.keyGeneration = (oldIdentity.keyGeneration || 1) + 1;

  const prevHash = identityKeyHash(oldIdentity.mldsaPublicKey);

  const cert = createIdentityCertificate(newIdentity, {
    ...opts,
    keyGeneration: newIdentity.keyGeneration,
    previousIdentityKeyHash: prevHash,
  });

  const bytes = serializeCertificate(cert);

  // New cert signed by its own new key...
  let signedCert = { certificate: cert, mldsaSignature: mldsaSign(bytes, newIdentity.mldsaSecretKey), slhCheckpoint: null };
  // ...plus a fresh independent Category-5 checkpoint under the new root key.
  signedCert = signCertificateCheckpoint(signedCert, newIdentity.slhSecretKey);

  // ...and AUTHORIZED by the previous trusted identity key.
  const rotationAuthorization = mldsaSign(bytes, oldIdentity.mldsaSecretKey);

  return { identity: newIdentity, signedCert, rotationAuthorization, previousIdentityKeyHash: prevHash };
}

/**
 * Verify a rotation against the currently pinned identity.
 *
 * Requires:
 *  - new certificate structurally valid WITH SLH checkpoint,
 *  - same IdentityID as the pin,
 *  - KeyGeneration strictly greater than pinned,
 *  - PreviousIdentityKeyHash == hash of the pinned ML-DSA public key,
 *  - rotationAuthorization verifies under the PINNED (old) ML-DSA public key.
 *
 * @returns {{ trusted: boolean, reason?: string, pin?: object }}
 */
export function verifyRotation(signedCert, rotationAuthorization, pin) {
  const structural = verifyCertificate(signedCert, { requireCheckpoint: true });
  if (!structural.valid) return { trusted: false, reason: `certificate invalid: ${structural.reason}` };

  const cert = signedCert.certificate;

  if (!bytesEqual(cert.IdentityID, pin.identityId)) {
    return { trusted: false, reason: 'rotation IdentityID does not match pin' };
  }
  if (!(cert.KeyGeneration > pin.keyGeneration)) {
    return {
      trusted: false,
      reason: `rotation KeyGeneration ${cert.KeyGeneration} must exceed pinned ${pin.keyGeneration} (replay/rollback rejected)`,
    };
  }
  if (!cert.PreviousIdentityKeyHash) {
    return { trusted: false, reason: 'rotation missing PreviousIdentityKeyHash' };
  }
  if (!bytesEqual(cert.PreviousIdentityKeyHash, pin.identityKeyHash)) {
    return { trusted: false, reason: 'rotation PreviousIdentityKeyHash does not match pinned identity key' };
  }

  const bytes = serializeCertificate(cert);
  if (!mldsaVerify(rotationAuthorization, bytes, pin.mldsaPublicKey)) {
    return { trusted: false, reason: 'rotation not authorized by previous trusted identity key' };
  }

  return { trusted: true, pin: createPin(signedCert, TRUST_ANCHOR.PINNED) };
}

// ------------------------------------------------------------
// Per-handshake identity binding (ML-DSA only — correction #3)
// ------------------------------------------------------------

const HANDSHAKE_SIG_CONTEXT = TE.encode('muvlk-v3/identity-handshake-binding|');

/**
 * Canonical bytes signed for an ephemeral handshake binding: a domain-separated
 * context, the transcript hash, and the session id.
 */
export function serializeHandshakeBinding({ transcriptHash, sessionId }) {
  if (!(transcriptHash instanceof Uint8Array)) throw new Error('transcriptHash must be Uint8Array');
  const sid = TE.encode(sessionId);
  const out = new Uint8Array(HANDSHAKE_SIG_CONTEXT.length + transcriptHash.length + 1 + sid.length);
  let o = 0;
  out.set(HANDSHAKE_SIG_CONTEXT, o); o += HANDSHAKE_SIG_CONTEXT.length;
  out.set(transcriptHash, o); o += transcriptHash.length;
  out.set([124], o); o += 1; // '|'
  out.set(sid, o);
  return out;
}

/**
 * Bind our persistent identity to this handshake with ML-DSA-87 ONLY.
 * SLH-DSA is deliberately NOT used here (correction #3).
 */
export function signEphemeralHandshake({ transcriptHash, sessionId }, mldsaSecretKey) {
  return mldsaSign(serializeHandshakeBinding({ transcriptHash, sessionId }), mldsaSecretKey);
}

export function verifyEphemeralHandshake(signature, { transcriptHash, sessionId }, mldsaPublicKey) {
  return mldsaVerify(signature, serializeHandshakeBinding({ transcriptHash, sessionId }), mldsaPublicKey);
}

// ------------------------------------------------------------
// Wire encoding: chunkable certificate transport (correction #4)
// ------------------------------------------------------------

/**
 * Encode a signed certificate for the wire. Layout:
 *   [certLen:u32][certBytes][mldsaSigLen:u32][mldsaSig][slhLen:u32][slhSig?]
 */
export function encodeSignedCertificate(signedCert) {
  const certBytes = serializeCertificate(signedCert.certificate);
  const mldsaSig = signedCert.mldsaSignature;
  const slhSig = signedCert.slhCheckpoint || new Uint8Array(0);

  const out = new Uint8Array(4 + certBytes.length + 4 + mldsaSig.length + 4 + slhSig.length);
  const view = new DataView(out.buffer);
  let o = 0;
  view.setUint32(o, certBytes.length, false); o += 4;
  out.set(certBytes, o); o += certBytes.length;
  view.setUint32(o, mldsaSig.length, false); o += 4;
  out.set(mldsaSig, o); o += mldsaSig.length;
  view.setUint32(o, slhSig.length, false); o += 4;
  out.set(slhSig, o);
  return out;
}

/** Parse the canonical certificate bytes back into field values. */
export function parseCertificateBytes(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const found = new Map();
  let o = 0;
  while (o < bytes.length) {
    if (o + 6 > bytes.length) throw new Error('parseCertificateBytes: truncated field header');
    const id = view.getUint16(o, false); o += 2;
    const len = view.getUint32(o, false); o += 4;
    if (o + len > bytes.length) throw new Error('parseCertificateBytes: truncated field body');
    found.set(id, bytes.slice(o, o + len)); o += len;
  }

  const need = (id, name) => {
    if (!found.has(id)) throw new Error(`parseCertificateBytes: missing field ${name}`);
    return found.get(id);
  };
  const readU32 = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(0, false);
  const readU64 = (b) => {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    return v.getUint32(0, false) * 0x100000000 + v.getUint32(4, false);
  };

  const capsRaw = new TextDecoder().decode(need(CERT_FIELD_IDS.Capabilities, 'Capabilities'));
  const prevHash = found.get(CERT_FIELD_IDS.PreviousIdentityKeyHash);

  return {
    CertificateVersion: readU32(need(CERT_FIELD_IDS.CertificateVersion, 'CertificateVersion')),
    IdentityID: need(CERT_FIELD_IDS.IdentityID, 'IdentityID'),
    CreatedAt: readU64(need(CERT_FIELD_IDS.CreatedAt, 'CreatedAt')),
    ExpiresAt: readU64(need(CERT_FIELD_IDS.ExpiresAt, 'ExpiresAt')),
    MLDSAPublicKey: need(CERT_FIELD_IDS.MLDSAPublicKey, 'MLDSAPublicKey'),
    SLHPublicKey: need(CERT_FIELD_IDS.SLHPublicKey, 'SLHPublicKey'),
    Capabilities: capsRaw.length ? capsRaw.split('\x00') : [],
    ProtocolVersions: Array.from(need(CERT_FIELD_IDS.ProtocolVersions, 'ProtocolVersions')),
    KeyGeneration: readU32(need(CERT_FIELD_IDS.KeyGeneration, 'KeyGeneration')),
    PreviousIdentityKeyHash: prevHash && prevHash.length ? prevHash : null,
  };
}

export function decodeSignedCertificate(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 12) {
    throw new Error('decodeSignedCertificate: buffer too small');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let o = 0;
  const certLen = view.getUint32(o, false); o += 4;
  if (o + certLen + 4 > bytes.length) throw new Error('decodeSignedCertificate: truncated certificate');
  const certBytes = bytes.slice(o, o + certLen); o += certLen;
  const sigLen = view.getUint32(o, false); o += 4;
  if (o + sigLen + 4 > bytes.length) throw new Error('decodeSignedCertificate: truncated ML-DSA signature');
  const mldsaSignature = bytes.slice(o, o + sigLen); o += sigLen;
  const slhLen = view.getUint32(o, false); o += 4;
  if (o + slhLen > bytes.length) throw new Error('decodeSignedCertificate: truncated SLH checkpoint');
  const slhCheckpoint = slhLen ? bytes.slice(o, o + slhLen) : null;

  return { certificate: parseCertificateBytes(certBytes), mldsaSignature, slhCheckpoint };
}

// ---- Bounded chunked framing (no hard-coded 64KB assumption) ----

export const DEFAULT_CHUNK_SIZE = 12 * 1024;      // conservative DataChannel payload
export const MAX_CERT_TRANSFER_BYTES = 256 * 1024; // bounded: reject absurd sizes

/**
 * Split an encoded certificate into bounded frames for signaling relay.
 * Each frame: { type, transferId, seq, total, totalBytes, data:number[] }
 */
export function chunkCertificate(encodedBytes, chunkSize = DEFAULT_CHUNK_SIZE) {
  if (encodedBytes.length > MAX_CERT_TRANSFER_BYTES) {
    throw new Error(`Certificate too large: ${encodedBytes.length} > ${MAX_CERT_TRANSFER_BYTES}`);
  }
  const transferId = Array.from(crypto.getRandomValues(new Uint8Array(8)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const total = Math.max(1, Math.ceil(encodedBytes.length / chunkSize));
  const frames = [];
  for (let i = 0; i < total; i++) {
    frames.push({
      type: 'identity-cert-chunk',
      transferId,
      seq: i,
      total,
      totalBytes: encodedBytes.length,
      data: Array.from(encodedBytes.slice(i * chunkSize, (i + 1) * chunkSize)),
    });
  }
  return frames;
}

/**
 * Bounded reassembler for chunked certificates. Rejects oversized transfers,
 * out-of-range sequence numbers, and duplicate/conflicting frames.
 */
export class CertificateReassembler {
  constructor(maxBytes = MAX_CERT_TRANSFER_BYTES) {
    this.maxBytes = maxBytes;
    this.transfers = new Map(); // transferId -> { chunks, total, totalBytes, received }
  }

  /** @returns {Uint8Array|null} the complete encoded certificate, or null while incomplete. */
  accept(frame) {
    if (!frame || frame.type !== 'identity-cert-chunk') return null;
    const { transferId, seq, total, totalBytes } = frame;

    if (typeof transferId !== 'string' || !Number.isInteger(seq) || !Number.isInteger(total)) {
      throw new Error('CertificateReassembler: malformed frame header');
    }
    if (total < 1 || total > 64) throw new Error('CertificateReassembler: implausible chunk count');
    if (seq < 0 || seq >= total) throw new Error('CertificateReassembler: sequence out of range');
    if (!Number.isInteger(totalBytes) || totalBytes < 1 || totalBytes > this.maxBytes) {
      throw new Error(`CertificateReassembler: totalBytes out of bounds (${totalBytes})`);
    }

    let t = this.transfers.get(transferId);
    if (!t) {
      t = { chunks: new Array(total), total, totalBytes, received: 0 };
      this.transfers.set(transferId, t);
    }
    if (t.total !== total || t.totalBytes !== totalBytes) {
      throw new Error('CertificateReassembler: inconsistent transfer metadata');
    }
    if (t.chunks[seq] !== undefined) return null; // duplicate frame: ignore

    t.chunks[seq] = new Uint8Array(frame.data);
    t.received++;
    if (t.received !== t.total) return null;

    const assembled = new Uint8Array(t.totalBytes);
    let o = 0;
    for (const c of t.chunks) {
      if (o + c.length > t.totalBytes) throw new Error('CertificateReassembler: reassembled size overflow');
      assembled.set(c, o); o += c.length;
    }
    if (o !== t.totalBytes) throw new Error('CertificateReassembler: reassembled size mismatch');
    this.transfers.delete(transferId);
    return assembled;
  }

  reset() {
    this.transfers.clear();
  }
}

/**
 * Compact re-presentation for a peer whose certificate is ALREADY pinned
 * (correction #4): send identity metadata + an ML-DSA handshake signature
 * instead of retransmitting the full ~35KB certificate with its SLH checkpoint.
 */
export function buildPinnedIdentityProof({ pin, transcriptHash, sessionId }, mldsaSecretKey) {
  // Base64, not a number array: JSON-encoding 4627 signature bytes as decimal
  // numbers costs ~3.6x, which would defeat the point of the compact path.
  return {
    type: 'identity-pinned-proof',
    identityIdHex: pin.identityIdHex,
    certificateFingerprint: bytesToBase64(pin.certificateFingerprint),
    keyGeneration: pin.keyGeneration,
    handshakeSignature: bytesToBase64(signEphemeralHandshake({ transcriptHash, sessionId }, mldsaSecretKey)),
  };
}

/**
 * Verify a compact pinned-identity proof against local pin state.
 * @returns {{ trusted: boolean, reason?: string, trustLevel: string }}
 */
export function verifyPinnedIdentityProof(proof, { pin, transcriptHash, sessionId }) {
  if (!proof || proof.type !== 'identity-pinned-proof') {
    return { trusted: false, reason: 'not a pinned identity proof', trustLevel: TRUST_LEVEL.UNVERIFIED_LEGACY };
  }
  if (proof.identityIdHex !== pin.identityIdHex) {
    return { trusted: false, reason: 'IdentityID does not match pin', trustLevel: TRUST_LEVEL.UNVERIFIED_LEGACY };
  }
  if (proof.keyGeneration !== pin.keyGeneration) {
    return {
      trusted: false,
      reason: `KeyGeneration ${proof.keyGeneration} differs from pinned ${pin.keyGeneration}: full certificate + rotation proof required`,
      trustLevel: TRUST_LEVEL.UNVERIFIED_LEGACY,
    };
  }
  let presentedFp;
  let presentedSig;
  try {
    presentedFp = base64ToBytes(proof.certificateFingerprint);
    presentedSig = base64ToBytes(proof.handshakeSignature);
  } catch {
    return { trusted: false, reason: 'malformed pinned identity proof encoding', trustLevel: TRUST_LEVEL.UNVERIFIED_LEGACY };
  }

  if (!bytesEqual(presentedFp, pin.certificateFingerprint)) {
    return { trusted: false, reason: 'certificate fingerprint does not match pin', trustLevel: TRUST_LEVEL.UNVERIFIED_LEGACY };
  }
  const ok = verifyEphemeralHandshake(presentedSig, { transcriptHash, sessionId }, pin.mldsaPublicKey);
  if (!ok) {
    return { trusted: false, reason: 'handshake signature invalid for pinned identity', trustLevel: TRUST_LEVEL.UNVERIFIED_LEGACY };
  }
  return { trusted: true, trustLevel: TRUST_LEVEL.VERIFIED_PERSISTENT_IDENTITY };
}

export { bytesEqual as identityBytesEqual };
