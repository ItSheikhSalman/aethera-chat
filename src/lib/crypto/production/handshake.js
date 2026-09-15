/**
 * Handshake serialization and authentication (Phase 1.5B)
 * Contains canonical transcript builder and strict state machine.
 */
import { generateMac, hkdfExtract, hkdfExpand } from './keySchedule.js';
import { sha3_512 } from '@noble/hashes/sha3.js';

// V2 transcript (Phase 1.5B) — unchanged for backward compatibility.
export const FIELD_ORDER = [
  'ProtocolVersion',
  'SuiteID',
  'RoomID',
  'SessionID',
  'InitiatorPeerID',
  'ResponderPeerID',
  'InitiatorNonce',
  'ResponderNonce',
  'InitiatorClassicalKey',
  'ResponderClassicalKey',
  'InitiatorPQKey',
  'ResponderPQCiphertext'
];

// V3 transcript. Adds authenticated suite-negotiation binding (correction #6):
// the security floor, the canonical offered-suite list, and the finally
// selected suite are all covered by the transcript hash, so a downgrade or a
// tampered offer changes the hash and breaks authentication / key confirmation.
export const FIELD_ORDER_V3 = [
  'ProtocolVersion',
  'SelectedSuiteID',
  'SecurityFloor',
  'OfferedSuites',
  'RoomID',
  'SessionID',
  'InitiatorPeerID',
  'ResponderPeerID',
  'InitiatorNonce',
  'ResponderNonce',
  'InitiatorClassicalKey',   // X25519 public (32B)
  'ResponderClassicalKey',   // X25519 public (32B)
  'InitiatorPQKey',          // ML-KEM public
  'ResponderPQCiphertext',   // ML-KEM ciphertext
  'InitiatorIdentityKeyHash',// SHA3-512 of pinned identity pubkey, or empty
  'ResponderIdentityKeyHash' // SHA3-512 of pinned identity pubkey, or empty
];

/**
 * Serialize transcript precisely with Field ID and Big-Endian Length16.
 * @param {object} fields
 * @param {string[]} [order] field ordering (defaults to V2 FIELD_ORDER)
 */
export function serializeTranscript(fields, order = FIELD_ORDER) {
  const encoder = new TextEncoder();
  let totalLength = 0;
  const buffers = [];

  for (let i = 0; i < order.length; i++) {
    const key = order[i];
    let val = fields[key];
    
    if (val === undefined || val === null) {
      throw new Error(`Missing mandatory transcript field: ${key}`);
    }
    
    if (typeof val === 'string') {
      val = encoder.encode(val);
    }
    
    if (!(val instanceof Uint8Array)) {
      throw new Error(`Invalid type for field ${key}`);
    }

    if (val.length > 65535) {
      throw new Error(`Field ${key} exceeds maximum length of 65535`);
    }

    const fieldIdBuffer = new Uint8Array(2);
    new DataView(fieldIdBuffer.buffer).setUint16(0, i + 1, false);

    const lenBuffer = new Uint8Array(2);
    new DataView(lenBuffer.buffer).setUint16(0, val.length, false);

    buffers.push(fieldIdBuffer, lenBuffer, val);
    totalLength += 4 + val.length;
  }

  const result = new Uint8Array(totalLength);
  let offset = 0;
  for (const b of buffers) {
    result.set(b, offset);
    offset += b.length;
  }

  return result;
}

/**
 * Compute SHA-512 over the canonical transcript bytes (V2).
 */
export async function computeTranscriptHash(transcriptBytes) {
  const hash = await crypto.subtle.digest('SHA-512', transcriptBytes);
  return new Uint8Array(hash);
}

/**
 * Compute SHA3-512 over the canonical transcript bytes (V3).
 * Uses @noble/hashes (Keccak) — distinct from the SHA-2 family used elsewhere.
 */
export function computeTranscriptHashV3(transcriptBytes) {
  return sha3_512(transcriptBytes); // Uint8Array(64)
}

/**
 * Helper: SHA3-512 of arbitrary bytes (used for identity key-hash pinning).
 */
export function sha3_512Bytes(bytes) {
  return sha3_512(bytes);
}

/**
 * Generate authentication tag over the transcript.
 */
export async function generateHandshakeAuthTag(authKeyBuffer, transcriptHash, role) {
  const encoder = new TextEncoder();
  const roleBytes = encoder.encode(role);
  
  const payload = new Uint8Array(roleBytes.length + transcriptHash.length);
  payload.set(roleBytes, 0);
  payload.set(transcriptHash, roleBytes.length);
  
  return await generateMac(authKeyBuffer, payload);
}

/**
 * Generate explicit key confirmation tag.
 */
export async function generateKeyConfirmTag(confirmKeyBuffer, transcriptHash, sessionIDStr, role) {
  const encoder = new TextEncoder();
  const sessionIDBytes = encoder.encode(sessionIDStr);
  const roleBytes = encoder.encode(role);
  
  const payload = new Uint8Array(transcriptHash.length + sessionIDBytes.length + roleBytes.length);
  let offset = 0;
  payload.set(transcriptHash, offset); offset += transcriptHash.length;
  payload.set(sessionIDBytes, offset); offset += sessionIDBytes.length;
  payload.set(roleBytes, offset);
  
  return await generateMac(confirmKeyBuffer, payload);
}

/**
 * Constant time comparison for Uint8Arrays (prevents timing attacks).
 */
export function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let res = 0;
  for (let i = 0; i < a.length; i++) {
    res |= a[i] ^ b[i];
  }
  return res === 0;
}

/**
 * Derives HandshakeAuthKey from RoomAuthSecret.
 * @param {string} roomAuthSecretStr
 * @param {number} [version=2] protocol version — versions the domain label.
 */
export async function deriveHandshakeAuthKey(roomAuthSecretStr, version = 2) {
  const encoder = new TextEncoder();
  // If the secret is shorter than 32 bytes, we hash it to fit (though it should be 32 bytes from CSPRNG)
  const ikm = await crypto.subtle.digest('SHA-256', encoder.encode(roomAuthSecretStr));
  const prk = await hkdfExtract(new Uint8Array(64), new Uint8Array(ikm));
  const label = version >= 3 ? 'muvlk-v3/handshake-auth' : 'muvlk-v2/handshake-auth';
  return await hkdfExpand(prk, label, 64); // 512-bit key for HMAC-SHA512
}

/**
 * Derives SessionRoot from PRK, TranscriptHash, and SessionID.
 *
 * For V3, the SelectedSuiteID is folded into the info string so the derived
 * root is cryptographically bound to the negotiated suite (correction #6).
 *
 * @param {CryptoKey|Uint8Array} prkKey
 * @param {Uint8Array} transcriptHash
 * @param {string} sessionId
 * @param {object} [opts] { version?: number, suiteId?: string }
 */
export async function deriveSessionRoot(prkKey, transcriptHash, sessionId, opts = {}) {
  const { version = 2, suiteId = null } = opts;
  const encoder = new TextEncoder();
  const prefixStr = version >= 3 ? 'muvlk-v3/session-root|' : 'muvlk-v2/session-root|';
  const infoPrefix = encoder.encode(prefixStr);
  const sessionBytes = encoder.encode(sessionId);
  const suiteBytes = version >= 3 && suiteId ? encoder.encode('|' + suiteId) : new Uint8Array(0);

  const info = new Uint8Array(
    infoPrefix.length + transcriptHash.length + 1 + sessionBytes.length + suiteBytes.length
  );
  let offset = 0;
  info.set(infoPrefix, offset); offset += infoPrefix.length;
  info.set(transcriptHash, offset); offset += transcriptHash.length;
  info.set([124], offset); offset += 1; // '|'
  info.set(sessionBytes, offset); offset += sessionBytes.length;
  if (suiteBytes.length) { info.set(suiteBytes, offset); offset += suiteBytes.length; }

  return await hkdfExpand(prkKey, info, 32);
}
