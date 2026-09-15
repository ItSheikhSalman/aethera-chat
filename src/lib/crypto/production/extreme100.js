// ============================================================
// MUVLK PROTOCOL V3 — EXTREME100 V2 ENGINE
//
// 100 authenticated encryption layers using distinct domain-separated
// per-layer keys.
//
// Cryptographic Architecture:
// - Triple Ratchet integrated Extreme100 mode (MUVLK payload extension).
// - Exactly 100 AEAD layers:
//     Odd layers (1, 3, 5, ..., 99)   : XChaCha20-Poly1305 (24-byte nonce, 16-byte tag)
//     Even layers (2, 4, 6, ..., 100) : AES-256-GCM (12-byte nonce, 16-byte tag)
// - Zero unauthenticated layers. Pure standard AEAD cascade.
// - All 100 LayerKeys and LayerNonces are derived from a single 64-byte ExtremeRoot
//   via domain-separated HKDF-SHA-512 expansions.
// - SECURITY CLARIFICATION:
//   All 100 LayerKeys are domain-separated, pairwise-distinct derived keys.
//   They are NOT 100 independently rooted secrets.
//   If ExtremeRoot is compromised, all 100 layer keys are derivable.
//   Extreme100 provides algorithm diversity and defense-in-depth against
//   single-primitive vulnerability, NOT 25,600-bit security.
// - Implicit Deterministic Layer Nonces:
//   Layer nonces are deterministically derived by both sender and receiver from:
//     (ExtremeRoot, ObjectID, LayerNumber, AlgorithmID)
//   Nonces are NOT transmitted inside layer frames, saving 1,800 bytes per envelope.
// ============================================================

import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { sha512 } from '@noble/hashes/sha2.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { zeroizeKey } from './ratchetState.js';

const TE = new TextEncoder();
const TD = new TextDecoder();

export const EXTREME100_CONSTANTS = Object.freeze({
  PROTOCOL_VERSION: 3,
  EXTREME_VERSION: 2,
  TOTAL_LAYERS: 100,
  EXTREME_ENVELOPE_MAGIC: 0x45585452, // 'EXTR'
  LAYER_MAGIC: 0x4C594552,            // 'LYER'
  PAYLOAD_MAGIC: 0x5041594C,          // 'PAYL'
  PAYLOAD_FRAME_VERSION: 1,

  MAX_PAYLOAD_BYTES: 256 * 1024,      // 256 KB hard limit for Phase 4
  MAX_ENVELOPE_BYTES: 512 * 1024,     // 512 KB hard ceiling
  
  OBJECT_ID_BYTES: 16,
  OBJECT_SALT_BYTES: 32,
  KEY_BYTES: 32,
  ROOT_BYTES: 64,
  XCHACHA_NONCE_BYTES: 24,
  AES_NONCE_BYTES: 12,
  AEAD_TAG_BYTES: 16,

  // Frame overheads:
  // Layer Frame: magic(4) + version(2) + layerNum(2) + totalLayers(2) + algoId(2) + ctLen(4) = 16 bytes
  LAYER_FRAME_HEADER_BYTES: 16,
  // Payload Frame: magic(4) + version(2) + payloadType(2) + ptLen(4) = 12 bytes
  PAYLOAD_FRAME_HEADER_BYTES: 12,
  // Outer Envelope fixed header portion:
  // magic(4) + protoVer(2) + suiteIdLen(2) + extVer(2) + sessIdLen(2) + sndIdLen(2) + rcvIdLen(2) +
  // objId(16) + objSalt(32) + payloadType(2) + ratchetGen(4) + pqGen(8) + counter(8) + totalLayers(2) + outerLen(4) = 92 bytes
  OUTER_HEADER_FIXED_BYTES: 92,
});

export const ALGORITHM_ID = Object.freeze({
  XCHACHA20_POLY1305: 1,
  AES_256_GCM: 2,
});

export const PAYLOAD_TYPE = Object.freeze({
  TEXT_MESSAGE: 1,
  SMALL_BINARY_OBJECT: 2,
  FILE_CHUNK: 3, // RESERVED / NOT_NEGOTIABLE in Phase 4
});

export const ACTIVE_PAYLOAD_TYPES = Object.freeze(new Set([
  PAYLOAD_TYPE.TEXT_MESSAGE,
  PAYLOAD_TYPE.SMALL_BINARY_OBJECT,
]));

export const RESERVED_PAYLOAD_TYPES = Object.freeze(new Set([
  PAYLOAD_TYPE.FILE_CHUNK,
]));

export const DOS_LIMITS = Object.freeze({
  MAX_EXTREME_PENDING_PER_PEER: 4,
  MAX_EXTREME_QUEUE_DEPTH: 8,
  EXTREME_JOB_TIMEOUT_MS: 15000,
  EXTREME_WORKER_COUNT: 2,
  MAX_EXTREME_PAYLOAD_BYTES: 256 * 1024,
  MAX_EXTREME_ENVELOPE_BYTES: 512 * 1024,
});

export const EXTREME100_V1 = Object.freeze({
  status: 'LEGACY_DECRYPT_ONLY',
  version: 1,
});

/**
 * Custom error types for unambiguous failure diagnostics.
 */
export class Extreme100StructuralError extends Error {
  constructor(message) {
    super(`[Extreme100 Structural Error] ${message}`);
    this.name = 'Extreme100StructuralError';
  }
}

export class Extreme100IntegrityError extends Error {
  constructor(message) {
    super(`[Extreme100 Integrity Error] ${message}`);
    this.name = 'Extreme100IntegrityError';
  }
}

export class Extreme100PolicyError extends Error {
  constructor(message) {
    super(`[Extreme100 Policy Error] ${message}`);
    this.name = 'Extreme100PolicyError';
  }
}

/**
 * Calculates the exact theoretical maximum envelope size for a given payload size.
 * Rejects any payload exceeding MAX_PAYLOAD_BYTES or envelope exceeding MAX_ENVELOPE_BYTES.
 */
export function computeMaximumExtremeEnvelopeSize(payloadLength, suiteId = 'MUVLK_V3_EXTREME100', sessionId = '', senderId = '', recipientId = '') {
  if (typeof payloadLength !== 'number' || payloadLength < 0 || !Number.isFinite(payloadLength)) {
    throw new Extreme100StructuralError(`Invalid payload length: ${payloadLength}`);
  }
  if (payloadLength > EXTREME100_CONSTANTS.MAX_PAYLOAD_BYTES) {
    throw new Extreme100PolicyError(`Payload length ${payloadLength} exceeds maximum limit ${EXTREME100_CONSTANTS.MAX_PAYLOAD_BYTES} bytes`);
  }

  const suiteIdBytes = TE.encode(suiteId);
  const sessIdBytes = TE.encode(sessionId);
  const sndIdBytes = TE.encode(senderId);
  const rcvIdBytes = TE.encode(recipientId);

  const outerVariableBytes = suiteIdBytes.length + sessIdBytes.length + sndIdBytes.length + rcvIdBytes.length;
  const outerHeaderBytes = EXTREME100_CONSTANTS.OUTER_HEADER_FIXED_BYTES + outerVariableBytes;
  
  // Each of 100 layers adds exactly LAYER_FRAME_HEADER_BYTES (16) + AEAD_TAG_BYTES (16) = 32 bytes
  const totalLayersOverhead = EXTREME100_CONSTANTS.TOTAL_LAYERS * 
    (EXTREME100_CONSTANTS.LAYER_FRAME_HEADER_BYTES + EXTREME100_CONSTANTS.AEAD_TAG_BYTES);
  
  const payloadHeaderBytes = EXTREME100_CONSTANTS.PAYLOAD_FRAME_HEADER_BYTES;

  const maxEnvelope = payloadLength + payloadHeaderBytes + totalLayersOverhead + outerHeaderBytes;
  if (maxEnvelope > EXTREME100_CONSTANTS.MAX_ENVELOPE_BYTES) {
    throw new Extreme100PolicyError(`Computed envelope size ${maxEnvelope} exceeds global ceiling ${EXTREME100_CONSTANTS.MAX_ENVELOPE_BYTES} bytes`);
  }
  return maxEnvelope;
}

/**
 * Serializes canonical domain-separated binary context.
 */
export function serializeCanonicalContext({
  protocolVersion = EXTREME100_CONSTANTS.PROTOCOL_VERSION,
  suiteId = 'MUVLK_V3_EXTREME100',
  extremeVersion = EXTREME100_CONSTANTS.EXTREME_VERSION,
  sessionId = '',
  senderId = '',
  recipientId = '',
  objectId,
  objectSalt,
  payloadType = PAYLOAD_TYPE.TEXT_MESSAGE,
  ratchetGen = 0,
  pqGen = 0n,
  counter = 0n,
  totalLayers = EXTREME100_CONSTANTS.TOTAL_LAYERS,
}) {
  if (!objectId || objectId.length !== EXTREME100_CONSTANTS.OBJECT_ID_BYTES) {
    throw new Extreme100StructuralError(`objectId must be exactly ${EXTREME100_CONSTANTS.OBJECT_ID_BYTES} bytes`);
  }
  if (!objectSalt || objectSalt.length !== EXTREME100_CONSTANTS.OBJECT_SALT_BYTES) {
    throw new Extreme100StructuralError(`objectSalt must be exactly ${EXTREME100_CONSTANTS.OBJECT_SALT_BYTES} bytes`);
  }

  const suiteBytes = TE.encode(suiteId);
  const sessBytes = TE.encode(sessionId);
  const sndBytes = TE.encode(senderId);
  const rcvBytes = TE.encode(recipientId);

  const totalLen = 
    2 + // protocolVersion (u16)
    2 + suiteBytes.length +
    2 + // extremeVersion (u16)
    2 + sessBytes.length +
    2 + sndBytes.length +
    2 + rcvBytes.length +
    16 + // objectId
    32 + // objectSalt
    2 + // payloadType (u16)
    4 + // ratchetGen (u32)
    8 + // pqGen (u64)
    8 + // counter (u64)
    2;  // totalLayers (u16)

  const buf = new Uint8Array(totalLen);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let o = 0;

  view.setUint16(o, protocolVersion, false); o += 2;
  view.setUint16(o, suiteBytes.length, false); o += 2;
  buf.set(suiteBytes, o); o += suiteBytes.length;

  view.setUint16(o, extremeVersion, false); o += 2;
  view.setUint16(o, sessBytes.length, false); o += 2;
  buf.set(sessBytes, o); o += sessBytes.length;

  view.setUint16(o, sndBytes.length, false); o += 2;
  buf.set(sndBytes, o); o += sndBytes.length;

  view.setUint16(o, rcvBytes.length, false); o += 2;
  buf.set(rcvBytes, o); o += rcvBytes.length;

  buf.set(objectId, o); o += 16;
  buf.set(objectSalt, o); o += 32;

  view.setUint16(o, payloadType, false); o += 2;
  view.setUint32(o, ratchetGen, false); o += 4;
  view.setBigUint64(o, BigInt(pqGen), false); o += 8;
  view.setBigUint64(o, BigInt(counter), false); o += 8;
  view.setUint16(o, totalLayers, false); o += 2;

  return buf;
}

/**
 * Derives the 64-byte ExtremeRoot from BaseMessageKey and ObjectSalt.
 * Root = HKDF-SHA-512(IKM = BaseMessageKey, salt = ObjectSalt, info = "MUVLK-V3/EXTREME100/ROOT" || context, L = 64)
 */
export function deriveExtremeRoot(baseMessageKey, objectSalt, canonicalContext) {
  if (!baseMessageKey || baseMessageKey.length !== EXTREME100_CONSTANTS.KEY_BYTES) {
    throw new Extreme100StructuralError(`baseMessageKey must be ${EXTREME100_CONSTANTS.KEY_BYTES} bytes`);
  }
  const prefix = TE.encode('MUVLK-V3/EXTREME100/ROOT:');
  const info = new Uint8Array(prefix.length + canonicalContext.length);
  info.set(prefix, 0);
  info.set(canonicalContext, prefix.length);

  return hkdf(sha512, baseMessageKey, objectSalt, info, EXTREME100_CONSTANTS.ROOT_BYTES);
}

/**
 * Derives the 32-byte LayerKey for layer i in [1..100].
 */
export function deriveLayerKey(extremeRoot, canonicalContext, layerNumber, algoId) {
  const prefix = TE.encode('muvlk-v3/extreme100/layer-key:');
  const info = new Uint8Array(prefix.length + canonicalContext.length + 4);
  info.set(prefix, 0);
  info.set(canonicalContext, prefix.length);
  const view = new DataView(info.buffer, info.byteOffset, info.byteLength);
  view.setUint16(prefix.length + canonicalContext.length, layerNumber, false);
  view.setUint16(prefix.length + canonicalContext.length + 2, algoId, false);

  const zeroSalt = new Uint8Array(64);
  return hkdf(sha512, extremeRoot, zeroSalt, info, EXTREME100_CONSTANTS.KEY_BYTES);
}

/**
 * Derives the deterministic LayerNonce for layer i.
 * Implicit nonces save 1,800 bytes per envelope.
 */
export function deriveLayerNonce(extremeRoot, canonicalContext, layerNumber, algoId) {
  const prefix = TE.encode('muvlk-v3/extreme100/layer-nonce:');
  const info = new Uint8Array(prefix.length + canonicalContext.length + 4);
  info.set(prefix, 0);
  info.set(canonicalContext, prefix.length);
  const view = new DataView(info.buffer, info.byteOffset, info.byteLength);
  view.setUint16(prefix.length + canonicalContext.length, layerNumber, false);
  view.setUint16(prefix.length + canonicalContext.length + 2, algoId, false);

  const nonceLen = (algoId === ALGORITHM_ID.XCHACHA20_POLY1305)
    ? EXTREME100_CONSTANTS.XCHACHA_NONCE_BYTES
    : EXTREME100_CONSTANTS.AES_NONCE_BYTES;

  const zeroSalt = new Uint8Array(64);
  return hkdf(sha512, extremeRoot, zeroSalt, info, nonceLen);
}

/**
 * Serializes the canonical AAD for layer i.
 * Binds canonicalContext, layerNumber, totalLayers, algoId, and expectedInnerLayer = i - 1.
 */
export function serializeLayerAAD(canonicalContext, layerNumber, totalLayers, algoId, expectedInnerLayer) {
  const aad = new Uint8Array(canonicalContext.length + 8);
  aad.set(canonicalContext, 0);
  const view = new DataView(aad.buffer, aad.byteOffset, aad.byteLength);
  let o = canonicalContext.length;
  view.setUint16(o, layerNumber, false); o += 2;
  view.setUint16(o, totalLayers, false); o += 2;
  view.setUint16(o, algoId, false); o += 2;
  view.setUint16(o, expectedInnerLayer, false);
  return aad;
}

/**
 * Low-level AEAD Encrypt (odd: XChaCha20-Poly1305, even: AES-256-GCM).
 */
async function aeadEncrypt(algoId, key, nonce, aad, plaintext) {
  if (algoId === ALGORITHM_ID.XCHACHA20_POLY1305) {
    return xchacha20poly1305(key, nonce, aad).encrypt(plaintext);
  } else if (algoId === ALGORITHM_ID.AES_256_GCM) {
    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      key,
      { name: 'AES-GCM' },
      false,
      ['encrypt']
    );
    const ctBuffer = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce, additionalData: aad, tagLength: 128 },
      cryptoKey,
      plaintext
    );
    return new Uint8Array(ctBuffer);
  }
  throw new Extreme100StructuralError(`Unknown algorithm ID: ${algoId}`);
}

/**
 * Low-level AEAD Decrypt (odd: XChaCha20-Poly1305, even: AES-256-GCM).
 */
async function aeadDecrypt(algoId, key, nonce, aad, ciphertext) {
  if (algoId === ALGORITHM_ID.XCHACHA20_POLY1305) {
    return xchacha20poly1305(key, nonce, aad).decrypt(ciphertext);
  } else if (algoId === ALGORITHM_ID.AES_256_GCM) {
    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      key,
      { name: 'AES-GCM' },
      false,
      ['decrypt']
    );
    const ptBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: nonce, additionalData: aad, tagLength: 128 },
      cryptoKey,
      ciphertext
    );
    return new Uint8Array(ptBuffer);
  }
  throw new Extreme100StructuralError(`Unknown algorithm ID: ${algoId}`);
}

/**
 * Packs Layer Frame header prepended to ciphertext.
 */
function packLayerFrame(layerNumber, totalLayers, algoId, ciphertext) {
  const header = new Uint8Array(EXTREME100_CONSTANTS.LAYER_FRAME_HEADER_BYTES);
  const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
  let o = 0;
  view.setUint32(o, EXTREME100_CONSTANTS.LAYER_MAGIC, false); o += 4;
  view.setUint16(o, EXTREME100_CONSTANTS.EXTREME_VERSION, false); o += 2;
  view.setUint16(o, layerNumber, false); o += 2;
  view.setUint16(o, totalLayers, false); o += 2;
  view.setUint16(o, algoId, false); o += 2;
  view.setUint32(o, ciphertext.length, false);

  const frame = new Uint8Array(header.length + ciphertext.length);
  frame.set(header, 0);
  frame.set(ciphertext, header.length);
  return frame;
}

/**
 * Unpacks and validates Layer Frame header.
 */
function unpackLayerFrame(frame, expectedLayerNumber, expectedTotalLayers, expectedAlgoId) {
  if (frame.length < EXTREME100_CONSTANTS.LAYER_FRAME_HEADER_BYTES + EXTREME100_CONSTANTS.AEAD_TAG_BYTES) {
    throw new Extreme100StructuralError(`Layer frame too small: ${frame.length} bytes`);
  }
  const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
  let o = 0;
  const magic = view.getUint32(o, false); o += 4;
  if (magic !== EXTREME100_CONSTANTS.LAYER_MAGIC) {
    throw new Extreme100StructuralError(`Invalid layer frame magic: 0x${magic.toString(16)}`);
  }
  const version = view.getUint16(o, false); o += 2;
  if (version !== EXTREME100_CONSTANTS.EXTREME_VERSION) {
    throw new Extreme100StructuralError(`Unsupported layer frame version: ${version}`);
  }
  const layerNum = view.getUint16(o, false); o += 2;
  if (layerNum !== expectedLayerNumber) {
    throw new Extreme100StructuralError(`Layer number mismatch: got ${layerNum}, expected ${expectedLayerNumber}`);
  }
  const totalLayers = view.getUint16(o, false); o += 2;
  if (totalLayers !== expectedTotalLayers) {
    throw new Extreme100StructuralError(`Total layers mismatch: got ${totalLayers}, expected ${expectedTotalLayers}`);
  }
  const algoId = view.getUint16(o, false); o += 2;
  if (algoId !== expectedAlgoId) {
    throw new Extreme100StructuralError(`Algorithm ID mismatch at layer ${layerNum}: got ${algoId}, expected ${expectedAlgoId}`);
  }
  const ctLen = view.getUint32(o, false); o += 4;
  if (frame.length - o !== ctLen) {
    throw new Extreme100StructuralError(`Ciphertext length mismatch: header declared ${ctLen}, frame has ${frame.length - o}`);
  }
  return frame.subarray(o);
}

/**
 * Packs the inner payload frame.
 */
function packPayloadFrame(payloadType, plaintextBytes) {
  const header = new Uint8Array(EXTREME100_CONSTANTS.PAYLOAD_FRAME_HEADER_BYTES);
  const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
  let o = 0;
  view.setUint32(o, EXTREME100_CONSTANTS.PAYLOAD_MAGIC, false); o += 4;
  view.setUint16(o, EXTREME100_CONSTANTS.PAYLOAD_FRAME_VERSION, false); o += 2;
  view.setUint16(o, payloadType, false); o += 2;
  view.setUint32(o, plaintextBytes.length, false);

  const frame = new Uint8Array(header.length + plaintextBytes.length);
  frame.set(header, 0);
  frame.set(plaintextBytes, header.length);
  return frame;
}

/**
 * Unpacks the inner payload frame.
 */
function unpackPayloadFrame(frame, expectedPayloadType) {
  if (frame.length < EXTREME100_CONSTANTS.PAYLOAD_FRAME_HEADER_BYTES) {
    throw new Extreme100StructuralError(`Payload frame too small: ${frame.length} bytes`);
  }
  const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
  let o = 0;
  const magic = view.getUint32(o, false); o += 4;
  if (magic !== EXTREME100_CONSTANTS.PAYLOAD_MAGIC) {
    throw new Extreme100StructuralError(`Invalid payload frame magic: 0x${magic.toString(16)}`);
  }
  const version = view.getUint16(o, false); o += 2;
  if (version !== EXTREME100_CONSTANTS.PAYLOAD_FRAME_VERSION) {
    throw new Extreme100StructuralError(`Unsupported payload frame version: ${version}`);
  }
  const payloadType = view.getUint16(o, false); o += 2;
  if (payloadType !== expectedPayloadType) {
    throw new Extreme100StructuralError(`Payload type mismatch: got ${payloadType}, expected ${expectedPayloadType}`);
  }
  const ptLen = view.getUint32(o, false); o += 4;
  if (frame.length - o !== ptLen) {
    throw new Extreme100StructuralError(`Plaintext length mismatch: declared ${ptLen}, got ${frame.length - o}`);
  }
  return frame.subarray(o);
}

/**
 * Packs the outermost Extreme Envelope.
 */
function packOuterEnvelope({
  protocolVersion = EXTREME100_CONSTANTS.PROTOCOL_VERSION,
  suiteId = 'MUVLK_V3_EXTREME100',
  extremeVersion = EXTREME100_CONSTANTS.EXTREME_VERSION,
  sessionId = '',
  senderId = '',
  recipientId = '',
  objectId,
  objectSalt,
  payloadType,
  ratchetGen = 0,
  pqGen = 0n,
  counter = 0n,
  totalLayers = EXTREME100_CONSTANTS.TOTAL_LAYERS,
  layer100Frame,
}) {
  const suiteBytes = TE.encode(suiteId);
  const sessBytes = TE.encode(sessionId);
  const sndBytes = TE.encode(senderId);
  const rcvBytes = TE.encode(recipientId);

  const headerLen =
    4 + // EXTREME_ENVELOPE_MAGIC (u32)
    2 + // protocolVersion (u16)
    2 + suiteBytes.length +
    2 + // extremeVersion (u16)
    2 + sessBytes.length +
    2 + sndBytes.length +
    2 + rcvBytes.length +
    16 + // objectId
    32 + // objectSalt
    2 + // payloadType (u16)
    4 + // ratchetGen (u32)
    8 + // pqGen (u64)
    8 + // counter (u64)
    2 + // totalLayers (u16)
    4;  // outerPayloadLength (u32)

  const envelope = new Uint8Array(headerLen + layer100Frame.length);
  const view = new DataView(envelope.buffer, envelope.byteOffset, envelope.byteLength);
  let o = 0;

  view.setUint32(o, EXTREME100_CONSTANTS.EXTREME_ENVELOPE_MAGIC, false); o += 4;
  view.setUint16(o, protocolVersion, false); o += 2;
  view.setUint16(o, suiteBytes.length, false); o += 2;
  envelope.set(suiteBytes, o); o += suiteBytes.length;

  view.setUint16(o, extremeVersion, false); o += 2;
  view.setUint16(o, sessBytes.length, false); o += 2;
  envelope.set(sessBytes, o); o += sessBytes.length;

  view.setUint16(o, sndBytes.length, false); o += 2;
  envelope.set(sndBytes, o); o += sndBytes.length;

  view.setUint16(o, rcvBytes.length, false); o += 2;
  envelope.set(rcvBytes, o); o += rcvBytes.length;

  envelope.set(objectId, o); o += 16;
  envelope.set(objectSalt, o); o += 32;

  view.setUint16(o, payloadType, false); o += 2;
  view.setUint32(o, ratchetGen, false); o += 4;
  view.setBigUint64(o, BigInt(pqGen), false); o += 8;
  view.setBigUint64(o, BigInt(counter), false); o += 8;
  view.setUint16(o, totalLayers, false); o += 2;
  view.setUint32(o, layer100Frame.length, false); o += 4;

  envelope.set(layer100Frame, o);
  return envelope;
}

/**
 * CHEAP PRE-CRYPTO STRUCTURAL VALIDATION (Correction #8)
 * Performs cheap structural checks before performing 100 expensive AEAD decryptions.
 * Fields remain untrusted until AEAD completes.
 */
export function validateExtremeEnvelopeHeader(envelopeBytes, options = {}) {
  if (!(envelopeBytes instanceof Uint8Array)) {
    throw new Extreme100StructuralError('Envelope must be a Uint8Array');
  }
  if (envelopeBytes.length > EXTREME100_CONSTANTS.MAX_ENVELOPE_BYTES) {
    throw new Extreme100PolicyError(`Envelope size ${envelopeBytes.length} exceeds maximum allowed ceiling ${EXTREME100_CONSTANTS.MAX_ENVELOPE_BYTES}`);
  }
  if (envelopeBytes.length < EXTREME100_CONSTANTS.OUTER_HEADER_FIXED_BYTES) {
    throw new Extreme100StructuralError(`Envelope size ${envelopeBytes.length} is below minimum header size`);
  }

  const view = new DataView(envelopeBytes.buffer, envelopeBytes.byteOffset, envelopeBytes.byteLength);
  let o = 0;

  const magic = view.getUint32(o, false); o += 4;
  if (magic !== EXTREME100_CONSTANTS.EXTREME_ENVELOPE_MAGIC) {
    throw new Extreme100StructuralError(`Invalid envelope magic: 0x${magic.toString(16)}`);
  }

  const protocolVersion = view.getUint16(o, false); o += 2;
  if (protocolVersion !== EXTREME100_CONSTANTS.PROTOCOL_VERSION) {
    throw new Extreme100StructuralError(`Unsupported protocol version: ${protocolVersion}`);
  }

  const suiteIdLen = view.getUint16(o, false); o += 2;
  if (o + suiteIdLen > envelopeBytes.length) throw new Extreme100StructuralError('Truncated suiteId');
  const suiteId = TD.decode(envelopeBytes.subarray(o, o + suiteIdLen)); o += suiteIdLen;
  if (suiteId !== 'MUVLK_V3_EXTREME100') {
    throw new Extreme100StructuralError(`Suite ID mismatch: ${suiteId}`);
  }

  const extremeVersion = view.getUint16(o, false); o += 2;
  if (extremeVersion !== EXTREME100_CONSTANTS.EXTREME_VERSION) {
    throw new Extreme100StructuralError(`Unsupported Extreme version: ${extremeVersion}`);
  }

  const sessIdLen = view.getUint16(o, false); o += 2;
  if (o + sessIdLen > envelopeBytes.length) throw new Extreme100StructuralError('Truncated sessionId');
  const sessionId = TD.decode(envelopeBytes.subarray(o, o + sessIdLen)); o += sessIdLen;

  const sndIdLen = view.getUint16(o, false); o += 2;
  if (o + sndIdLen > envelopeBytes.length) throw new Extreme100StructuralError('Truncated senderId');
  const senderId = TD.decode(envelopeBytes.subarray(o, o + sndIdLen)); o += sndIdLen;

  const rcvIdLen = view.getUint16(o, false); o += 2;
  if (o + rcvIdLen > envelopeBytes.length) throw new Extreme100StructuralError('Truncated recipientId');
  const recipientId = TD.decode(envelopeBytes.subarray(o, o + rcvIdLen)); o += rcvIdLen;

  if (o + 16 + 32 + 2 + 4 + 8 + 8 + 2 + 4 > envelopeBytes.length) {
    throw new Extreme100StructuralError('Truncated envelope header fields');
  }

  const objectId = envelopeBytes.subarray(o, o + 16); o += 16;
  const objectSalt = envelopeBytes.subarray(o, o + 32); o += 32;

  const payloadType = view.getUint16(o, false); o += 2;
  if (payloadType === PAYLOAD_TYPE.FILE_CHUNK) {
    throw new Extreme100PolicyError('FILE_CHUNK payload type is RESERVED and NOT_NEGOTIABLE in Phase 4');
  }
  if (!ACTIVE_PAYLOAD_TYPES.has(payloadType)) {
    throw new Extreme100PolicyError(`Unsupported active payload type: ${payloadType}`);
  }

  const ratchetGen = view.getUint32(o, false); o += 4;
  const pqGen = view.getBigUint64(o, false); o += 8;
  const counter = view.getBigUint64(o, false); o += 8;
  const totalLayers = view.getUint16(o, false); o += 2;
  if (totalLayers !== EXTREME100_CONSTANTS.TOTAL_LAYERS) {
    throw new Extreme100StructuralError(`Total layers must be exactly 100, got ${totalLayers}`);
  }

  const outerPayloadLength = view.getUint32(o, false); o += 4;
  if (envelopeBytes.length - o !== outerPayloadLength) {
    throw new Extreme100StructuralError(`Outer payload length mismatch: declared ${outerPayloadLength}, got ${envelopeBytes.length - o}`);
  }

  // Check against legal computed envelope bound
  const theoreticalMax = computeMaximumExtremeEnvelopeSize(
    EXTREME100_CONSTANTS.MAX_PAYLOAD_BYTES,
    suiteId,
    sessionId,
    senderId,
    recipientId
  );
  if (envelopeBytes.length > theoreticalMax) {
    throw new Extreme100PolicyError(`Envelope size ${envelopeBytes.length} exceeds computed legal maximum ${theoreticalMax}`);
  }

  // Check expected parameters if specified in options
  if (options.expectedSessionId && sessionId !== options.expectedSessionId) {
    throw new Extreme100StructuralError(`Session ID mismatch: got ${sessionId}, expected ${options.expectedSessionId}`);
  }
  if (options.expectedSenderId && senderId !== options.expectedSenderId) {
    throw new Extreme100StructuralError(`Sender ID mismatch: got ${senderId}, expected ${options.expectedSenderId}`);
  }
  if (options.expectedRecipientId && recipientId !== options.expectedRecipientId) {
    throw new Extreme100StructuralError(`Recipient ID mismatch: got ${recipientId}, expected ${options.expectedRecipientId}`);
  }

  return {
    protocolVersion,
    suiteId,
    extremeVersion,
    sessionId,
    senderId,
    recipientId,
    objectId,
    objectSalt,
    payloadType,
    ratchetGen,
    pqGen,
    counter,
    totalLayers,
    outerPayloadLength,
    headerBytesLength: o,
    layer100Frame: envelopeBytes.subarray(o),
  };
}

/**
 * ENCRYPT EXTREME100 V2
 * Executes exactly 100 AEAD layers (1 -> 100) using domain-separated per-layer keys.
 */
export async function encryptExtreme100(plaintext, baseMessageKey, options = {}) {
  const {
    sessionId = '',
    senderId = '',
    recipientId = '',
    objectId = crypto.getRandomValues(new Uint8Array(EXTREME100_CONSTANTS.OBJECT_ID_BYTES)),
    objectSalt = crypto.getRandomValues(new Uint8Array(EXTREME100_CONSTANTS.OBJECT_SALT_BYTES)),
    payloadType = PAYLOAD_TYPE.TEXT_MESSAGE,
    ratchetGen = 0,
    pqGen = 0n,
    counter = 0n,
    instrumentation = null,
  } = options;

  if (payloadType === PAYLOAD_TYPE.FILE_CHUNK) {
    throw new Extreme100PolicyError('FILE_CHUNK payload type is RESERVED and NOT_NEGOTIABLE in Phase 4');
  }
  if (!ACTIVE_PAYLOAD_TYPES.has(payloadType)) {
    throw new Extreme100PolicyError(`Unsupported active payload type: ${payloadType}`);
  }

  const plaintextBytes = typeof plaintext === 'string' ? TE.encode(plaintext) : plaintext;
  if (!(plaintextBytes instanceof Uint8Array)) {
    throw new Extreme100StructuralError('Plaintext must be a string or Uint8Array');
  }
  if (plaintextBytes.length > EXTREME100_CONSTANTS.MAX_PAYLOAD_BYTES) {
    throw new Extreme100PolicyError(`Plaintext length ${plaintextBytes.length} exceeds limit ${EXTREME100_CONSTANTS.MAX_PAYLOAD_BYTES}`);
  }

  // 1. Build canonical domain context
  const canonicalContext = serializeCanonicalContext({
    protocolVersion: EXTREME100_CONSTANTS.PROTOCOL_VERSION,
    suiteId: 'MUVLK_V3_EXTREME100',
    extremeVersion: EXTREME100_CONSTANTS.EXTREME_VERSION,
    sessionId,
    senderId,
    recipientId,
    objectId,
    objectSalt,
    payloadType,
    ratchetGen,
    pqGen,
    counter,
    totalLayers: EXTREME100_CONSTANTS.TOTAL_LAYERS,
  });

  // 2. Derive 64-byte ExtremeRoot
  const extremeRoot = deriveExtremeRoot(baseMessageKey, objectSalt, canonicalContext);

  // 3. Construct inner payload frame
  let current = packPayloadFrame(payloadType, plaintextBytes);

  try {
    // 4. Cascade 100 AEAD layers (1 -> 100)
    for (let layer = 1; layer <= EXTREME100_CONSTANTS.TOTAL_LAYERS; layer++) {
      const algoId = (layer % 2 === 1)
        ? ALGORITHM_ID.XCHACHA20_POLY1305
        : ALGORITHM_ID.AES_256_GCM;

      const layerKey = deriveLayerKey(extremeRoot, canonicalContext, layer, algoId);
      const layerNonce = deriveLayerNonce(extremeRoot, canonicalContext, layer, algoId);
      const layerAAD = serializeLayerAAD(
        canonicalContext,
        layer,
        EXTREME100_CONSTANTS.TOTAL_LAYERS,
        algoId,
        layer - 1
      );

      if (instrumentation && typeof instrumentation.onLayerEncrypt === 'function') {
        const keyFp = Array.from(layerKey.slice(0, 4)).map(b => b.toString(16).padStart(2, '0')).join('');
        const nonceFp = Array.from(layerNonce.slice(0, 4)).map(b => b.toString(16).padStart(2, '0')).join('');
        instrumentation.onLayerEncrypt(layer, algoId, keyFp, nonceFp);
      }

      let layerCiphertext;
      try {
        layerCiphertext = await aeadEncrypt(algoId, layerKey, layerNonce, layerAAD, current);
      } finally {
        zeroizeKey(layerKey);
        zeroizeKey(layerNonce);
      }

      current = packLayerFrame(layer, EXTREME100_CONSTANTS.TOTAL_LAYERS, algoId, layerCiphertext);
    }

    // 5. Wrap in outer Extreme Envelope
    const envelope = packOuterEnvelope({
      protocolVersion: EXTREME100_CONSTANTS.PROTOCOL_VERSION,
      suiteId: 'MUVLK_V3_EXTREME100',
      extremeVersion: EXTREME100_CONSTANTS.EXTREME_VERSION,
      sessionId,
      senderId,
      recipientId,
      objectId,
      objectSalt,
      payloadType,
      ratchetGen,
      pqGen,
      counter,
      totalLayers: EXTREME100_CONSTANTS.TOTAL_LAYERS,
      layer100Frame: current,
    });

    return envelope;
  } finally {
    zeroizeKey(extremeRoot);
  }
}

/**
 * DECRYPT EXTREME100 V2
 * Executes exactly 100 AEAD layers in reverse order (100 -> 1).
 */
export async function decryptExtreme100(envelopeBytes, baseMessageKey, options = {}) {
  // 1. Cheap pre-crypto structural validation
  const parsed = validateExtremeEnvelopeHeader(envelopeBytes, options);

  // 2. Derive canonical context & ExtremeRoot
  const canonicalContext = serializeCanonicalContext({
    protocolVersion: parsed.protocolVersion,
    suiteId: parsed.suiteId,
    extremeVersion: parsed.extremeVersion,
    sessionId: parsed.sessionId,
    senderId: parsed.senderId,
    recipientId: parsed.recipientId,
    objectId: parsed.objectId,
    objectSalt: parsed.objectSalt,
    payloadType: parsed.payloadType,
    ratchetGen: parsed.ratchetGen,
    pqGen: parsed.pqGen,
    counter: parsed.counter,
    totalLayers: parsed.totalLayers,
  });

  const extremeRoot = deriveExtremeRoot(baseMessageKey, parsed.objectSalt, canonicalContext);
  let currentFrame = parsed.layer100Frame;

  try {
    // 3. Cascade 100 AEAD unwrap operations (100 -> 1)
    for (let layer = EXTREME100_CONSTANTS.TOTAL_LAYERS; layer >= 1; layer--) {
      const algoId = (layer % 2 === 1)
        ? ALGORITHM_ID.XCHACHA20_POLY1305
        : ALGORITHM_ID.AES_256_GCM;

      const ct = unpackLayerFrame(
        currentFrame,
        layer,
        EXTREME100_CONSTANTS.TOTAL_LAYERS,
        algoId
      );

      const layerKey = deriveLayerKey(extremeRoot, canonicalContext, layer, algoId);
      const layerNonce = deriveLayerNonce(extremeRoot, canonicalContext, layer, algoId);
      const layerAAD = serializeLayerAAD(
        canonicalContext,
        layer,
        EXTREME100_CONSTANTS.TOTAL_LAYERS,
        algoId,
        layer - 1
      );

      if (options.instrumentation && typeof options.instrumentation.onLayerDecrypt === 'function') {
        const keyFp = Array.from(layerKey.slice(0, 4)).map(b => b.toString(16).padStart(2, '0')).join('');
        const nonceFp = Array.from(layerNonce.slice(0, 4)).map(b => b.toString(16).padStart(2, '0')).join('');
        options.instrumentation.onLayerDecrypt(layer, algoId, keyFp, nonceFp);
      }

      let pt;
      try {
        pt = await aeadDecrypt(algoId, layerKey, layerNonce, layerAAD, ct);
      } catch (err) {
        throw new Extreme100IntegrityError(`Layer ${layer} AEAD verification failed: ${err.message}`);
      } finally {
        zeroizeKey(layerKey);
        zeroizeKey(layerNonce);
      }

      currentFrame = pt;
    }

    // 4. Unpack payload frame
    const plaintextBytes = unpackPayloadFrame(currentFrame, parsed.payloadType);

    return {
      plaintextBytes,
      text: parsed.payloadType === PAYLOAD_TYPE.TEXT_MESSAGE ? TD.decode(plaintextBytes) : null,
      payloadType: parsed.payloadType,
      objectId: parsed.objectId,
      counter: parsed.counter,
      ratchetGen: parsed.ratchetGen,
      pqGen: parsed.pqGen,
      sessionId: parsed.sessionId,
      senderId: parsed.senderId,
      recipientId: parsed.recipientId,
    };
  } finally {
    zeroizeKey(extremeRoot);
  }
}

/**
 * Explicit Migration Path for Legacy Extreme100 v1 objects (Correction #10).
 * Never overwrites the old object before complete round-trip v2 verification.
 */
export async function migrateLegacyV1ToV2(v1Ciphertext, legacyDecryptFn, encryptV2Fn, decryptV2Fn) {
  if (EXTREME100_V1.status !== 'LEGACY_DECRYPT_ONLY') {
    throw new Extreme100PolicyError('Legacy v1 migration is only permitted under LEGACY_DECRYPT_ONLY status');
  }

  // 1. Decrypt v1 ciphertext using legacy decrypt function
  const plaintext = await legacyDecryptFn(v1Ciphertext);
  if (typeof plaintext !== 'string' || plaintext.length === 0) {
    throw new Extreme100IntegrityError('Legacy v1 decryption produced invalid plaintext');
  }

  // 2. Encrypt under Extreme100 v2
  const v2Envelope = await encryptV2Fn(plaintext);

  // 3. Verify v2 envelope decrypts successfully to identical plaintext
  const verifiedResult = await decryptV2Fn(v2Envelope);
  const verifiedText = typeof verifiedResult === 'string' ? verifiedResult : verifiedResult.text;

  if (verifiedText !== plaintext) {
    throw new Extreme100IntegrityError('Extreme100 v2 migration verification failed: plaintext mismatch');
  }

  // 4. Only upon successful verification may caller retire legacy object
  return {
    migrated: true,
    v2Envelope,
    verifiedPlaintext: verifiedText,
  };
}

/**
 * BOUNDED WORKER MANAGER (Corrections #5, #6, #9)
 * Enforces bounded worker concurrency, queue depth, per-peer limits,
 * job timeout (15s), transferable buffer detachment, and job cancellation.
 */
export class Extreme100WorkerManager {
  constructor(options = {}) {
    this.workerUrl = options.workerUrl || null;
    this.maxWorkers = options.maxWorkers || DOS_LIMITS.EXTREME_WORKER_COUNT;
    this.maxQueueDepth = options.maxQueueDepth || DOS_LIMITS.MAX_EXTREME_QUEUE_DEPTH;
    this.maxPendingPerPeer = options.maxPendingPerPeer || DOS_LIMITS.MAX_EXTREME_PENDING_PER_PEER;
    this.jobTimeoutMs = options.jobTimeoutMs || DOS_LIMITS.EXTREME_JOB_TIMEOUT_MS;

    this.workers = [];
    this.availableWorkerIndices = [];
    this.activeJobs = new Map(); // jobId -> jobState
    this.peerPendingCount = new Map(); // peerId -> count
    this.queue = [];
    this.jobCounter = 0;
    this.isTerminated = false;
  }

  _initWorker(index) {
    if (typeof Worker === 'undefined') return null;
    try {
      const url = this.workerUrl || new URL('./extreme100Worker.js', import.meta.url);
      const worker = new Worker(url, { type: 'module' });
      worker.onmessage = (e) => this._handleWorkerMessage(index, e.data);
      worker.onerror = (err) => this._handleWorkerError(index, err);
      return worker;
    } catch (e) {
      return null;
    }
  }

  _getWorker(index) {
    if (!this.workers[index]) {
      this.workers[index] = this._initWorker(index);
    }
    return this.workers[index];
  }

  _restartWorker(index) {
    if (this.workers[index]) {
      try {
        this.workers[index].terminate();
      } catch (_) {}
      this.workers[index] = null;
    }
    this.workers[index] = this._initWorker(index);
  }

  _handleWorkerMessage(workerIndex, data) {
    const { type, jobId, layer, total, algoId, envelopeBuffer, plaintextBuffer, text, metadata, error, name } = data;
    const job = this.activeJobs.get(jobId);
    if (!job) return;

    if (type === 'PROGRESS') {
      if (typeof job.options.onProgress === 'function') {
        job.options.onProgress(layer, total, algoId);
      }
      return;
    }

    // Job completed (SUCCESS or ERROR)
    clearTimeout(job.timeoutTimer);
    this.activeJobs.delete(jobId);
    this._decrementPeerPending(job.peerId);
    this.availableWorkerIndices.push(workerIndex);

    if (type === 'SUCCESS') {
      if (job.action === 'ENCRYPT') {
        job.resolve(new Uint8Array(envelopeBuffer));
      } else {
        job.resolve({
          plaintextBytes: new Uint8Array(plaintextBuffer),
          text,
          ...metadata,
        });
      }
    } else {
      const err = new (name === 'Extreme100IntegrityError' ? Extreme100IntegrityError : Extreme100StructuralError)(error);
      job.reject(err);
    }

    this._processNext();
  }

  _handleWorkerError(workerIndex, err) {
    // Find active job running on this worker
    for (const [jobId, job] of this.activeJobs.entries()) {
      if (job.workerIndex === workerIndex) {
        clearTimeout(job.timeoutTimer);
        this.activeJobs.delete(jobId);
        this._decrementPeerPending(job.peerId);
        job.reject(new Error(`Worker execution failed: ${err.message || err}`));
      }
    }
    this._restartWorker(workerIndex);
    this.availableWorkerIndices.push(workerIndex);
    this._processNext();
  }

  _decrementPeerPending(peerId) {
    if (!peerId) return;
    const count = this.peerPendingCount.get(peerId) || 1;
    if (count <= 1) {
      this.peerPendingCount.delete(peerId);
    } else {
      this.peerPendingCount.set(peerId, count - 1);
    }
  }

  /**
   * Dispatches a job with transferable ArrayBuffers.
   * If in an environment without Worker support, runs directly in-process with the same invariants.
   */
  async executeJob(action, buffer, baseMessageKey, options = {}) {
    if (this.isTerminated) {
      throw new Extreme100PolicyError('Worker manager has been terminated');
    }

    const peerId = options.peerId || options.sessionId || 'default';

    // CHEAP PRE-CRYPTO DOS VALIDATION
    const currentPeerCount = this.peerPendingCount.get(peerId) || 0;
    if (currentPeerCount >= this.maxPendingPerPeer) {
      throw new Extreme100PolicyError(`Peer ${peerId} exceeded max pending jobs limit (${this.maxPendingPerPeer})`);
    }

    if (this.queue.length >= this.maxQueueDepth) {
      throw new Extreme100PolicyError(`Extreme100 worker queue depth exceeded limit (${this.maxQueueDepth})`);
    }

    // Ensure transferable buffer detachment:
    // If caller provided baseMessageKey as Uint8Array, copy into dedicated ArrayBuffer if not already isolated
    let keyBuffer;
    if (baseMessageKey instanceof Uint8Array) {
      if (baseMessageKey.byteOffset === 0 && baseMessageKey.byteLength === baseMessageKey.buffer.byteLength) {
        keyBuffer = baseMessageKey.buffer;
      } else {
        const copy = new Uint8Array(baseMessageKey.length);
        copy.set(baseMessageKey);
        keyBuffer = copy.buffer;
      }
    } else if (baseMessageKey instanceof ArrayBuffer) {
      keyBuffer = baseMessageKey;
    } else {
      throw new Extreme100StructuralError('Invalid baseMessageKey type');
    }

    const payloadBuffer = (buffer instanceof Uint8Array) ? buffer.buffer : buffer;

    this.peerPendingCount.set(peerId, currentPeerCount + 1);
    const jobId = `ext100_job_${++this.jobCounter}_${Date.now()}`;

    // If Workers are not supported (e.g. pure Node without worker setup), execute directly
    if (typeof Worker === 'undefined') {
      try {
        const keyUint8 = new Uint8Array(keyBuffer);
        const inputUint8 = new Uint8Array(payloadBuffer);
        if (action === 'ENCRYPT') {
          return await encryptExtreme100(inputUint8, keyUint8, options);
        } else {
          return await decryptExtreme100(inputUint8, keyUint8, options);
        }
      } finally {
        this._decrementPeerPending(peerId);
        zeroizeKey(new Uint8Array(keyBuffer));
      }
    }

    return new Promise((resolve, reject) => {
      const job = {
        jobId,
        action,
        buffer: payloadBuffer,
        baseMessageKeyBuffer: keyBuffer,
        options,
        peerId,
        resolve,
        reject,
        timeoutTimer: null,
      };

      this.queue.push(job);
      this._processNext();
    });
  }

  _processNext() {
    if (this.queue.length === 0) return;

    // Find available worker
    let workerIndex = -1;
    if (this.availableWorkerIndices.length > 0) {
      workerIndex = this.availableWorkerIndices.pop();
    } else if (this.workers.length < this.maxWorkers) {
      workerIndex = this.workers.length;
      this._getWorker(workerIndex);
    }

    if (workerIndex === -1) {
      return; // All workers busy, remains queued
    }

    const job = this.queue.shift();
    job.workerIndex = workerIndex;

    // Arm timeout timer
    job.timeoutTimer = setTimeout(() => {
      this._handleJobTimeout(job.jobId);
    }, this.jobTimeoutMs);

    this.activeJobs.set(job.jobId, job);

    const worker = this._getWorker(workerIndex);
    // Transfer BaseMessageKey buffer (sender copy detached!)
    const transferList = [job.baseMessageKeyBuffer];
    if (job.buffer && job.buffer instanceof ArrayBuffer) {
      transferList.push(job.buffer);
    }

    worker.postMessage({
      action: job.action,
      jobId: job.jobId,
      baseMessageKeyBuffer: job.baseMessageKeyBuffer,
      buffer: job.buffer,
      options: job.options,
    }, transferList);
  }

  _handleJobTimeout(jobId) {
    const job = this.activeJobs.get(jobId);
    if (!job) return;

    this.activeJobs.delete(jobId);
    this._decrementPeerPending(job.peerId);

    // Terminate worker to guarantee aborted execution and avoid lingering state
    this._restartWorker(job.workerIndex);
    this.availableWorkerIndices.push(job.workerIndex);

    job.reject(new Extreme100PolicyError(`Extreme100 job timed out after ${this.jobTimeoutMs}ms`));
    this._processNext();
  }

  /**
   * Cancel an active or queued job.
   */
  cancelJob(jobId) {
    // Check queue
    const qIdx = this.queue.findIndex(j => j.jobId === jobId);
    if (qIdx !== -1) {
      const [job] = this.queue.splice(qIdx, 1);
      this._decrementPeerPending(job.peerId);
      zeroizeKey(new Uint8Array(job.baseMessageKeyBuffer));
      job.reject(new Error('Extreme100 job cancelled'));
      return true;
    }

    // Check active
    const job = this.activeJobs.get(jobId);
    if (job) {
      clearTimeout(job.timeoutTimer);
      this.activeJobs.delete(jobId);
      this._decrementPeerPending(job.peerId);
      this._restartWorker(job.workerIndex);
      this.availableWorkerIndices.push(job.workerIndex);
      job.reject(new Error('Extreme100 job cancelled'));
      this._processNext();
      return true;
    }
    return false;
  }

  terminate() {
    this.isTerminated = true;
    for (const job of this.queue) {
      if (typeof job.reject === 'function') {
        job.reject(new Error('Worker manager terminated'));
      }
    }
    this.queue = [];
    for (const job of this.activeJobs.values()) {
      clearTimeout(job.timeoutTimer);
      if (typeof job.reject === 'function') {
        job.reject(new Error('Worker manager terminated'));
      }
    }
    this.activeJobs.clear();
    for (const w of this.workers) {
      if (w) {
        try { w.terminate(); } catch (_) {}
      }
    }
    this.workers = [];
  }
}

