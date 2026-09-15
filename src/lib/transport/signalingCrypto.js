// ============================================================
// MUVLK Phase 6 — Signaling Crypto
// Derives signaling-specific keys from high-entropy RoomAuthSecret.
// Encrypts/decrypts signaling payloads (SDP, ICE candidates).
//
// Corrections applied:
//   #1 — High-entropy RoomAuthSecret only; NEVER raw password
//   #2 — Per-room RoomInstanceID prevents stable RendezvousID
//   #3 — Explicit outer routing header + encrypted inner payload
//   #4 — SignalSessionID + nonce prefix for replay protection
// ============================================================

import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { randomBytes } from '@noble/hashes/utils.js';
import { SIGNALING_PROTOCOL_VERSION } from './transportTypes.js';

// ---- Minimum entropy assertion (Correction #1) ----
const MIN_ROOM_AUTH_SECRET_BYTES = 32;

/**
 * Assert that the provided RoomAuthSecret is a high-entropy cryptographic
 * secret, NOT a raw user-entered password.
 * 
 * @param {Uint8Array} roomAuthSecret
 * @throws {Error} if secret is too short or not a Uint8Array
 */
export function assertHighEntropySecret(roomAuthSecret) {
  if (!(roomAuthSecret instanceof Uint8Array)) {
    throw new Error(
      'RoomAuthSecret must be a Uint8Array. Raw password strings are NOT acceptable. ' +
      'The signaling layer consumes the cryptographic RoomAuthSecret, never raw user-entered password text.'
    );
  }
  if (roomAuthSecret.length < MIN_ROOM_AUTH_SECRET_BYTES) {
    throw new Error(
      `RoomAuthSecret must be at least ${MIN_ROOM_AUTH_SECRET_BYTES} bytes (got ${roomAuthSecret.length}). ` +
      'This prevents creating an offline password-verification oracle through RendezvousID.'
    );
  }
}

/**
 * Generate a per-room-instance ID (Correction #2).
 * Must be shared between authorized peers through the existing room/invite lifecycle.
 * 
 * @returns {Uint8Array} 16 bytes (128 bits) CSPRNG
 */
export function generateRoomInstanceId() {
  return randomBytes(16);
}

/**
 * Derive the opaque RendezvousID for signaling server room routing.
 * The server sees the RendezvousID but NOT the RoomAuthSecret.
 *
 * Correction #2: includes RoomInstanceID to prevent stable identifiers.
 *
 * @param {Uint8Array} roomAuthSecret - high-entropy cryptographic room secret (≥32 bytes)
 * @param {Uint8Array} roomInstanceId - per-session CSPRNG (16 bytes)
 * @returns {Uint8Array} 32-byte opaque RendezvousID
 */
export function deriveRendezvousId(roomAuthSecret, roomInstanceId) {
  assertHighEntropySecret(roomAuthSecret);
  if (!(roomInstanceId instanceof Uint8Array) || roomInstanceId.length < 16) {
    throw new Error('RoomInstanceID must be a Uint8Array of at least 16 bytes');
  }

  // Canonical input: label || roomInstanceId
  const label = new TextEncoder().encode('muvlk-v3/signaling/rendezvous-id/v1');
  const input = new Uint8Array(label.length + roomInstanceId.length);
  input.set(label, 0);
  input.set(roomInstanceId, label.length);

  return hmac(sha256, roomAuthSecret, input);
}

/**
 * Derive the master SignalingRoot from high-entropy RoomAuthSecret and RoomInstanceID (Point 3).
 *
 * @param {Uint8Array} roomAuthSecret - high-entropy cryptographic room secret (≥32 bytes)
 * @param {Uint8Array} roomInstanceId - per-room instance CSPRNG (16 bytes)
 * @returns {Uint8Array} 32-byte SignalingRoot
 */
export function deriveSignalingRoot(roomAuthSecret, roomInstanceId) {
  assertHighEntropySecret(roomAuthSecret);
  if (!(roomInstanceId instanceof Uint8Array) || roomInstanceId.length < 16) {
    throw new Error('RoomInstanceID must be a Uint8Array of at least 16 bytes');
  }
  const info = new TextEncoder().encode('muvlk-v3/signaling/root/v1');
  return hkdf(sha256, roomAuthSecret, roomInstanceId, info, 32);
}

/**
 * Derive a per-session SignalingSessionKey (Point 3).
 * Reconnect creates a new generation with fresh SignalSessionID, fresh nonce prefix, and fresh key.
 *
 * @param {Uint8Array} signalingRoot - master 32-byte root
 * @param {Uint8Array} signalSessionId - 16-byte fresh session ID
 * @param {Uint8Array|string} transportPeerId - 16-byte transport peer ID
 * @param {number} [protocolVersion=1]
 * @param {number} [signalingVersion=1]
 * @returns {Uint8Array} 32-byte session key
 */
export function deriveSignalingSessionKey(signalingRoot, signalSessionId, transportPeerId, protocolVersion = 1, signalingVersion = 1) {
  if (!(signalingRoot instanceof Uint8Array) || signalingRoot.length !== 32) {
    throw new Error('SignalingRoot must be a 32-byte Uint8Array');
  }
  const peerIdBytes = typeof transportPeerId === 'string' ? _hexToBytes(transportPeerId) : transportPeerId;
  const sessionIdBytes = typeof signalSessionId === 'string' ? _hexToBytes(signalSessionId) : signalSessionId;

  const encoder = new TextEncoder();
  const label = encoder.encode('muvlk-v3/signaling/session-key/v1');

  // Canonical info binding: ProtocolVersion(2) || SignalingVersion(2) || TransportPeerID(16) || label
  const info = new Uint8Array(2 + 2 + 16 + label.length);
  const view = new DataView(info.buffer);
  view.setUint16(0, protocolVersion, false);
  view.setUint16(2, signalingVersion, false);
  info.set(peerIdBytes.slice(0, 16), 4);
  info.set(label, 20);

  return hkdf(sha256, signalingRoot, sessionIdBytes.slice(0, 16), info, 32);
}

/**
 * Derive the SignalingKey for backward-compatible envelope protection.
 *
 * @param {Uint8Array} roomAuthSecret - high-entropy cryptographic room secret
 * @param {Uint8Array} rendezvousId - derived RendezvousID
 * @returns {Uint8Array} 32-byte signaling encryption key
 */
export function deriveSignalingKey(roomAuthSecret, rendezvousId) {
  assertHighEntropySecret(roomAuthSecret);

  const encoder = new TextEncoder();
  const versionBytes = encoder.encode(String(SIGNALING_PROTOCOL_VERSION));
  const labelBytes = encoder.encode('muvlk-v3/signaling/envelope-key/v1');

  const info = new Uint8Array(versionBytes.length + rendezvousId.length + labelBytes.length);
  info.set(versionBytes, 0);
  info.set(rendezvousId, versionBytes.length);
  info.set(labelBytes, versionBytes.length + rendezvousId.length);

  return hkdf(sha256, roomAuthSecret, roomAuthSecret, info, 32);
}

// ---- Signal Session State (Correction #4 & Point 3) ----

/**
 * Create a new signaling session with fresh session ID and nonce prefix.
 * On reconnect, a new session MUST be established.
 *
 * @returns {{ signalSessionId: Uint8Array, signalNoncePrefix: Uint8Array, sequence: { value: bigint } }}
 */
export function createSignalSession() {
  return {
    signalSessionId: randomBytes(16),     // 128-bit session ID
    signalNoncePrefix: randomBytes(16),   // 128-bit nonce prefix
    sequence: { value: 0n },              // uint64 monotonic counter
  };
}

/**
 * Get the next deterministic nonce for this signaling session (Point 4).
 * Nonce = SignalNoncePrefix (16 bytes) || SignalSequence (8 bytes uint64 BE) = 24 bytes for XChaCha20-Poly1305.
 *
 * @param {{ signalNoncePrefix: Uint8Array, sequence: { value: bigint } }} session
 * @returns {Uint8Array} 24-byte nonce
 */
export function nextSignalNonce(session) {
  const nonce = new Uint8Array(24);
  nonce.set(session.signalNoncePrefix, 0);

  // Write sequence as big-endian uint64
  const seqBuf = new DataView(new ArrayBuffer(8));
  seqBuf.setBigUint64(0, session.sequence.value, false);
  nonce.set(new Uint8Array(seqBuf.buffer), 16);

  session.sequence.value += 1n;
  return nonce;
}

// ---- Canonical Binary Signaling AAD (Point 2) ----
// Fixed-width binary fields binding (122 bytes total):
// ProtocolVersion(2) + SignalingVersion(2) + RendezvousID(32) +
// SenderTransportPeerID(16) + RecipientTransportPeerID(16) + MessageType(2) +
// SignalSessionID(16) + SignalNoncePrefix(16) + SequenceNumber(8) +
// Expiry(8) + CiphertextLength(4)
export const CANONICAL_AAD_LENGTH = 122;
export const SIGNALING_AAD_SIZE = CANONICAL_AAD_LENGTH;

/**
 * Build the canonical binary outer routing header and AEAD AAD (Point 2).
 * Strictly fixed-width fields — zero variable-length ambiguity or concatenation delimiters.
 *
 * @param {object} fields
 * @param {number} [fields.protocolVersion=1]
 * @param {number} [fields.signalingVersion=1]
 * @param {Uint8Array} fields.rendezvousId - 32 bytes
 * @param {Uint8Array} fields.senderTransportPeerId - 16 bytes
 * @param {Uint8Array} fields.recipientTransportPeerId - 16 bytes
 * @param {string|number} fields.messageType - string enum or uint16 code
 * @param {Uint8Array} fields.signalSessionId - 16 bytes
 * @param {Uint8Array} fields.sessionNoncePrefix - 16 bytes
 * @param {bigint} fields.sequenceNumber - uint64
 * @param {number|bigint} fields.expiry - Unix timestamp seconds (uint64)
 * @param {number} fields.ciphertextLength - uint32
 * @returns {Uint8Array} exactly 122-byte binary header
 */
export function buildOuterHeader(fields) {
  const header = new Uint8Array(CANONICAL_AAD_LENGTH);
  const view = new DataView(header.buffer);

  let msgTypeCode = 0;
  if (typeof fields.messageType === 'number') {
    msgTypeCode = fields.messageType;
  } else {
    // Import or resolve enum code
    const typeMap = {
      'ROOM_JOIN': 1, 'ROOM_LEAVE': 2, 'PEER_LIST': 3,
      'OFFER': 4, 'ANSWER': 5, 'ICE_CANDIDATE': 6,
      'ICE_COMPLETE': 7, 'RENEGOTIATE': 8, 'ICE_RESTART': 9,
      'PING': 10, 'PONG': 11, 'ERROR': 12, 'TURN_CREDENTIALS': 13
    };
    msgTypeCode = typeMap[fields.messageType] || 0xFFFF;
  }

  let offset = 0;
  view.setUint16(offset, fields.protocolVersion ?? 1, false); offset += 2;
  view.setUint16(offset, fields.signalingVersion ?? 1, false); offset += 2;

  // RendezvousID (32 bytes)
  const rId = fields.rendezvousId.length === 32 ? fields.rendezvousId : new Uint8Array(32);
  if (fields.rendezvousId.length !== 32) rId.set(fields.rendezvousId.slice(0, 32), 0);
  header.set(rId, offset); offset += 32;

  // Sender & Recipient Peer IDs (16 bytes each)
  header.set(fields.senderTransportPeerId.slice(0, 16), offset); offset += 16;
  header.set(fields.recipientTransportPeerId.slice(0, 16), offset); offset += 16;

  // MessageType (uint16)
  view.setUint16(offset, msgTypeCode, false); offset += 2;

  // SignalSessionID (16 bytes)
  header.set(fields.signalSessionId.slice(0, 16), offset); offset += 16;

  // SignalNoncePrefix (16 bytes)
  header.set(fields.sessionNoncePrefix.slice(0, 16), offset); offset += 16;

  // SequenceNumber (uint64)
  view.setBigUint64(offset, BigInt(fields.sequenceNumber), false); offset += 8;

  // Expiry (uint64)
  view.setBigUint64(offset, BigInt(fields.expiry), false); offset += 8;

  // CiphertextLength (uint32)
  view.setUint32(offset, fields.ciphertextLength, false); offset += 4;

  return header;
}

/**
 * Parse a canonical binary outer routing header.
 *
 * @param {Uint8Array} headerBytes
 * @returns {object} parsed typed header fields
 */
export function parseOuterHeader(headerBytes) {
  if (headerBytes.length !== CANONICAL_AAD_LENGTH) {
    throw new Error(`Invalid canonical AAD length: expected ${CANONICAL_AAD_LENGTH} bytes, got ${headerBytes.length}`);
  }
  const view = new DataView(headerBytes.buffer, headerBytes.byteOffset, headerBytes.byteLength);
  let offset = 0;

  const protocolVersion = view.getUint16(offset, false); offset += 2;
  const signalingVersion = view.getUint16(offset, false); offset += 2;
  const rendezvousId = headerBytes.slice(offset, offset + 32); offset += 32;
  const senderTransportPeerId = headerBytes.slice(offset, offset + 16); offset += 16;
  const recipientTransportPeerId = headerBytes.slice(offset, offset + 16); offset += 16;
  const messageTypeCode = view.getUint16(offset, false); offset += 2;
  const signalSessionId = headerBytes.slice(offset, offset + 16); offset += 16;
  const sessionNoncePrefix = headerBytes.slice(offset, offset + 16); offset += 16;
  const sequenceNumber = view.getBigUint64(offset, false); offset += 8;
  const expiry = Number(view.getBigUint64(offset, false)); offset += 8;
  const ciphertextLength = view.getUint32(offset, false); offset += 4;

  const codeMap = {
    1: 'ROOM_JOIN', 2: 'ROOM_LEAVE', 3: 'PEER_LIST',
    4: 'OFFER', 5: 'ANSWER', 6: 'ICE_CANDIDATE',
    7: 'ICE_COMPLETE', 8: 'RENEGOTIATE', 9: 'ICE_RESTART',
    10: 'PING', 11: 'PONG', 12: 'ERROR', 13: 'TURN_CREDENTIALS'
  };
  const messageType = codeMap[messageTypeCode] || 'UNKNOWN';

  return {
    protocolVersion,
    signalingVersion,
    rendezvousId,
    senderTransportPeerId,
    recipientTransportPeerId,
    messageTypeCode,
    messageType,
    signalSessionId,
    sessionNoncePrefix,
    sequenceNumber,
    expiry,
    ciphertextLength,
  };
}

/**
 * Encrypt a sensitive signaling payload (SDP, ICE candidate).
 *
 * @param {Uint8Array} plaintext - sensitive payload
 * @param {Uint8Array} signalingKey - 32-byte derived key
 * @param {object} headerFields - fields for outer header (becomes AAD)
 * @param {{ signalNoncePrefix: Uint8Array, sequence: { value: bigint } }} session
 * @returns {{ outerHeader: Uint8Array, nonce: Uint8Array, ciphertext: Uint8Array }}
 */
export function encryptSignalingPayload(plaintext, signalingKey, headerFields, session) {
  const nonce = nextSignalNonce(session);

  // Build canonical binary header with ciphertext length (plaintext.length + 16 for Poly1305 tag)
  const ciphertextLength = plaintext.length + 16;
  const outerHeader = buildOuterHeader({
    ...headerFields,
    sequenceNumber: session.sequence.value - 1n, // sequence was already incremented in nextSignalNonce
    sessionNoncePrefix: session.signalNoncePrefix,
    ciphertextLength,
  });

  // Encrypt with canonical outer header as AAD
  const cipher = xchacha20poly1305(signalingKey, nonce, outerHeader);
  const ciphertext = cipher.encrypt(plaintext);

  return { outerHeader, nonce, ciphertext };
}

/**
 * Decrypt a signaling payload with deterministic nonce validation (Point 4).
 *
 * @param {Uint8Array} ciphertext
 * @param {Uint8Array} signalingKey - 32-byte derived session key
 * @param {Uint8Array} outerHeader - the canonical binary outer header (AAD)
 * @param {Uint8Array} [nonce] - transmitted nonce (must match expected deterministic nonce)
 * @returns {Uint8Array} decrypted plaintext
 * @throws {Error} on authentication failure (header tampered, wrong key, replay, nonce mismatch)
 */
export function decryptSignalingPayload(ciphertext, signalingKey, outerHeader, nonce) {
  const parsed = parseOuterHeader(outerHeader);

  // Point 4: Recompute exact deterministic expected nonce
  const expectedNonce = new Uint8Array(24);
  expectedNonce.set(parsed.sessionNoncePrefix, 0);
  const seqBuf = new DataView(new ArrayBuffer(8));
  seqBuf.setBigUint64(0, parsed.sequenceNumber, false);
  expectedNonce.set(new Uint8Array(seqBuf.buffer), 16);

  // If nonce was transmitted, verify exact equality
  if (nonce) {
    if (nonce.length !== 24) {
      throw new Error('Deterministic signaling nonce validation failed: invalid nonce length');
    }
    for (let i = 0; i < 24; i++) {
      if (nonce[i] !== expectedNonce[i]) {
        throw new Error('Deterministic signaling nonce validation failed: nonce mismatch / transplant detected');
      }
    }
  }

  const cipher = xchacha20poly1305(signalingKey, expectedNonce, outerHeader);
  return cipher.decrypt(ciphertext);
}

// ---- Replay Protection (Correction #4) ----

/**
 * Signaling replay guard.
 * Keyed by: SenderTransportPeerID + SignalSessionID + SignalNoncePrefix.
 * Once a newer generation is accepted, old superseded generations are invalidated.
 */
export class SignalingReplayGuard {
  constructor(windowSize = 256) {
    this.windowSize = windowSize;
    // Map of canonical key -> { highestSeq: bigint, seen: Set<bigint>, generation: number }
    this.windows = new Map();
    // Track active generation per sender
    this.activeGenerations = new Map();
    // Invalidate superseded session keys
    this.invalidatedKeys = new Set();
  }

  /**
   * Build canonical key for replay tracking.
   * @param {Uint8Array} senderPeerId
   * @param {Uint8Array} signalSessionId
   * @param {Uint8Array} noncePrefix
   * @returns {string}
   */
  _key(senderPeerId, signalSessionId, noncePrefix) {
    return _bytesToHex(senderPeerId) + ':' + _bytesToHex(signalSessionId) + ':' + _bytesToHex(noncePrefix);
  }

  _senderKey(senderPeerId) {
    return _bytesToHex(senderPeerId);
  }

  /**
   * Check and record a sequence number. Returns true if this is a valid new message.
   *
   * @param {Uint8Array} senderPeerId
   * @param {Uint8Array} signalSessionId
   * @param {Uint8Array} noncePrefix
   * @param {bigint} seq
   * @param {number} expiry - Unix timestamp. Reject if expired.
   * @returns {boolean} true if valid (not replayed, not expired, not superseded)
   */
  check(senderPeerId, signalSessionId, noncePrefix, seq, expiry) {
    // Reject expired
    if (expiry > 0 && Date.now() / 1000 > expiry) {
      return false;
    }

    const key = this._key(senderPeerId, signalSessionId, noncePrefix);
    const senderKey = this._senderKey(senderPeerId);

    // Reject explicitly superseded/invalidated sessions
    if (this.invalidatedKeys.has(key)) {
      return false;
    }

    // Check if this session is superseded by a newer generation
    const activeGen = this.activeGenerations.get(senderKey);
    let window = this.windows.get(key);

    if (!window) {
      // New session — establish generation
      const gen = (activeGen || 0) + 1;
      this.activeGenerations.set(senderKey, gen);

      // Invalidate older generations for this sender
      for (const [k, w] of this.windows) {
        if (k.startsWith(_bytesToHex(senderPeerId) + ':') && w.generation < gen) {
          this.invalidatedKeys.add(k);
          this.windows.delete(k);
        }
      }

      window = { highestSeq: -1n, seen: new Set(), generation: gen };
      this.windows.set(key, window);
    }

    // Check if this generation is superseded
    if (activeGen && window.generation < activeGen) {
      return false; // Old superseded generation
    }

    // Standard sliding window replay check
    if (seq <= window.highestSeq - BigInt(this.windowSize)) {
      return false; // Too old
    }

    if (window.seen.has(seq)) {
      return false; // Duplicate
    }

    window.seen.add(seq);
    if (seq > window.highestSeq) {
      window.highestSeq = seq;
    }

    // Prune old entries
    if (window.seen.size > this.windowSize * 2) {
      const threshold = window.highestSeq - BigInt(this.windowSize);
      for (const s of window.seen) {
        if (s < threshold) window.seen.delete(s);
      }
    }

    return true;
  }

  /**
   * Clear all state (e.g., on room leave).
   */
  clear() {
    this.windows.clear();
    this.activeGenerations.clear();
  }
}

// ---- Ephemeral Transport Peer ID ----

/**
 * Generate an ephemeral Transport Peer ID.
 * CSPRNG 128 bits. Not derived from persistent identity.
 *
 * @returns {Uint8Array} 16 bytes
 */
export function generateTransportPeerId() {
  return randomBytes(16);
}

/**
 * Encode a Transport Peer ID as hex string for display/routing.
 * @param {Uint8Array} peerId
 * @returns {string}
 */
export function transportPeerIdToHex(peerId) {
  return _bytesToHex(peerId);
}

/**
 * Decode hex string to Transport Peer ID bytes.
 * @param {string} hex
 * @returns {Uint8Array}
 */
export function hexToTransportPeerId(hex) {
  return _hexToBytes(hex);
}

// ---- Internal hex helpers ----

function _bytesToHex(bytes) {
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

function _hexToBytes(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substr(i, 2), 16);
  }
  return bytes;
}

// ---- Serialize/Deserialize Signaling Envelope ----

/**
 * Package an encrypted signaling message for wire transport.
 * Format: outerHeaderLen(2) || outerHeader || nonce(24) || ciphertext
 *
 * @param {Uint8Array} outerHeader
 * @param {Uint8Array} nonce
 * @param {Uint8Array} ciphertext
 * @returns {Uint8Array}
 */
export function serializeSignalingEnvelope(outerHeader, nonce, ciphertext) {
  const headerLen = outerHeader.length;
  const total = 2 + headerLen + 24 + ciphertext.length;
  const envelope = new Uint8Array(total);
  const view = new DataView(envelope.buffer);
  view.setUint16(0, headerLen, false);
  envelope.set(outerHeader, 2);
  envelope.set(nonce, 2 + headerLen);
  envelope.set(ciphertext, 2 + headerLen + 24);
  return envelope;
}

/**
 * Parse a wire-format signaling envelope.
 *
 * @param {Uint8Array} envelope
 * @returns {{ outerHeader: Uint8Array, nonce: Uint8Array, ciphertext: Uint8Array }}
 */
export function deserializeSignalingEnvelope(envelope) {
  if (envelope.length < 2 + 24) {
    throw new Error('Signaling envelope too short');
  }
  const view = new DataView(envelope.buffer, envelope.byteOffset, envelope.byteLength);
  const headerLen = view.getUint16(0, false);
  if (envelope.length < 2 + headerLen + 24) {
    throw new Error('Signaling envelope header/nonce overflow');
  }
  const outerHeader = envelope.slice(2, 2 + headerLen);
  const nonce = envelope.slice(2 + headerLen, 2 + headerLen + 24);
  const ciphertext = envelope.slice(2 + headerLen + 24);
  return { outerHeader, nonce, ciphertext };
}
