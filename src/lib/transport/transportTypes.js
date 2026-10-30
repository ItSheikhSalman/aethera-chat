// ============================================================
// MUVLK Phase 6 — Transport Type Definitions & Constants
// Enums, frame format, signaling message types, size limits.
// ============================================================

// ---- Transport Connection States (Correction #10) ----
export const TransportState = Object.freeze({
  IDLE:            'IDLE',
  SIGNALING:       'SIGNALING',
  NEGOTIATING:     'NEGOTIATING',
  ICE_CONNECTING:  'ICE_CONNECTING',
  CONNECTED:       'CONNECTED',
  RECONNECTING:    'RECONNECTING',
  FAILED:          'FAILED',
  CLOSED:          'CLOSED',
});

// ---- Crypto/Auth States — Separate from Transport (Correction #10) ----
export const CryptoState = Object.freeze({
  NONE:                     'NONE',
  TRANSPORT_CONNECTED:      'TRANSPORT_CONNECTED',
  CRYPTO_HANDSHAKE_PENDING: 'CRYPTO_HANDSHAKE_PENDING',
  CRYPTO_HANDSHAKE_COMPLETE:'CRYPTO_HANDSHAKE_COMPLETE',
  PEER_IDENTITY_VERIFIED:   'PEER_IDENTITY_VERIFIED',
  TRIPLE_RATCHET_ACTIVE:    'TRIPLE_RATCHET_ACTIVE',
});

// ---- Connection Modes ----
export const ConnectionMode = Object.freeze({
  DIRECT:     'DIRECT',       // iceTransportPolicy: 'all'
  RELAY_ONLY: 'RELAY_ONLY',   // iceTransportPolicy: 'relay'
  MANUAL:     'MANUAL',       // QR/copy-paste signaling
  LAN_ONLY:   'LAN_ONLY',     // No ICE servers, direct LAN only
});

// ---- Signaling Message Types (Strict Enum — Correction #12) ----
export const SignalingMessageType = Object.freeze({
  ROOM_JOIN:       'ROOM_JOIN',
  ROOM_LEAVE:      'ROOM_LEAVE',
  PEER_LIST:       'PEER_LIST',
  OFFER:           'OFFER',
  ANSWER:          'ANSWER',
  ICE_CANDIDATE:   'ICE_CANDIDATE',
  ICE_COMPLETE:    'ICE_COMPLETE',
  RENEGOTIATE:     'RENEGOTIATE',
  ICE_RESTART:     'ICE_RESTART',
  PING:            'PING',
  PONG:            'PONG',
  ERROR:           'ERROR',
  TURN_CREDENTIALS:'TURN_CREDENTIALS',
});

// Application message types that MUST be rejected by signaling server (Correction #12)
export const REJECTED_APP_MESSAGE_TYPES = Object.freeze([
  'CHAT_MESSAGE',
  'encrypted-message',
  'encrypted-message-v3',
  'FILE_CHUNK',
  'file-start',
  'file-chunk',
  'file-end',
  'TRIPLE_RATCHET_MESSAGE',
  'EXTREME100_MESSAGE',
  'pq-rekey-offer',
  'pq-rekey-ciphertext',
  'pq-rekey-confirm',
  'pq-rekey-ack',
]);

// Set for O(1) lookup
export const REJECTED_APP_MESSAGE_SET = new Set(REJECTED_APP_MESSAGE_TYPES);

// Valid signaling types set for O(1) validation
export const VALID_SIGNALING_TYPES = new Set(Object.values(SignalingMessageType));

// Fixed-width integer codes for Canonical Binary AAD
export const SignalingMessageTypeCode = Object.freeze({
  [SignalingMessageType.ROOM_JOIN]: 0x0001,
  [SignalingMessageType.ROOM_LEAVE]: 0x0002,
  [SignalingMessageType.PEER_LIST]: 0x0003,
  [SignalingMessageType.OFFER]: 0x0004,
  [SignalingMessageType.ANSWER]: 0x0005,
  [SignalingMessageType.ICE_CANDIDATE]: 0x0006,
  [SignalingMessageType.ICE_COMPLETE]: 0x0007,
  [SignalingMessageType.RENEGOTIATE]: 0x0008,
  [SignalingMessageType.ICE_RESTART]: 0x0009,
  [SignalingMessageType.PING]: 0x000A,
  [SignalingMessageType.PONG]: 0x000B,
  [SignalingMessageType.ERROR]: 0x000C,
  [SignalingMessageType.TURN_CREDENTIALS]: 0x000D,
});

// Reverse lookup
export const CodeToSignalingMessageType = Object.freeze(
  Object.fromEntries(Object.entries(SignalingMessageTypeCode).map(([k, v]) => [v, k]))
);

// ---- Transport Frame Format (Binary) ----
// V1 Header (14 bytes): | Version(1) | FrameType(1) | FrameID(4) | ChunkIndex(2) | TotalChunks(2) | PayloadLength(4) |
// V2 Header (34 bytes): | Version(1) | FrameType(1) | TransportSessionID(16) | FrameID(8) | ChunkIndex(2) | TotalChunks(2) | PayloadLength(4) |
export const TRANSPORT_FRAME_HEADER_SIZE_V1 = 14;
export const TRANSPORT_FRAME_HEADER_SIZE_V2 = 34;
export const TRANSPORT_FRAME_HEADER_SIZE = TRANSPORT_FRAME_HEADER_SIZE_V2;
export const TRANSPORT_VERSION = 2;

export const TransportFrameType = Object.freeze({
  CONTROL:       0x01,  // Crypto handshake, ratchet control, identity
  CHAT_ENVELOPE: 0x02,  // Encrypted chat message envelope
  FILE_CHUNK:    0x03,  // File transfer chunk
  MEDIA_SIGNAL:  0x04,  // Media call signaling (offer/answer/ice for media)
  ACK:           0x05,  // Transport-level acknowledgment
  KEEPALIVE:     0x06,  // DataChannel keepalive
});

// ---- Reassembly DoS Controls (Point 16 & Correction #5) ----
export const MAX_LOGICAL_FRAME_BYTES = 16777216; // 16 MiB
export const MAX_CHUNK_BYTES = 65536;            // 64 KiB
export const MAX_TOTAL_CHUNKS = 4096;
export const MAX_CONCURRENT_REASSEMBLIES_PER_PEER = 16;
export const MAX_REASSEMBLY_BYTES_PER_PEER = 33554432; // 32 MiB
export const MAX_REASSEMBLY_BYTES_GLOBAL = 134217728;  // 128 MiB global across all active peers
export const REASSEMBLY_TIMEOUT_MS = 30000;      // 30 seconds

// ---- Signaling Size Limits (Correction #5) ----
// Per-type bounds — reject BEFORE allocation/decryption
export const SignalingSizeLimits = Object.freeze({
  // Control frames (PING, PONG, ERROR, ROOM_JOIN, ROOM_LEAVE, PEER_LIST)
  CONTROL_MAX_BYTES:        4096,
  // ICE candidate (single candidate string is typically < 256 bytes)
  ICE_CANDIDATE_MAX_BYTES:  2048,
  // SDP offer/answer (can be large with many codecs/candidates)
  SDP_MAX_BYTES:            65536,
  // Absolute WebSocket hard ceiling (no message exceeds this)
  ABSOLUTE_MAX_BYTES:       131072,
  // Maximum ICE candidates per peer per session
  MAX_ICE_CANDIDATES:       100,
  // Maximum pending messages per room per peer
  MAX_PENDING_MESSAGES:     200,
});

// ---- Transport Chunk Limits (Correction #6) ----
// Conservative fallback when browser SCTP info is unavailable
export const TRANSPORT_CHUNK_FALLBACK_SIZE = 16384; // 16 KiB safe default
export const TRANSPORT_SEND_QUEUE_HIGH_WATERMARK = 1048576;  // 1 MiB
export const TRANSPORT_SEND_QUEUE_LOW_WATERMARK  = 262144;   // 256 KiB
export const TRANSPORT_SEND_QUEUE_MAX_BYTES = 4 * 1024 * 1024;

// ---- ICE / Connection Constants ----
export const MAX_ICE_RESTARTS = 3;
export const ICE_RESTART_BACKOFF_BASE_MS = 1000;
export const DISCONNECTED_RECOVERY_WINDOW_MS = 5000;

// ---- Room Limits (Correction #9) ----
// Configurable server-side; hard ceiling here for client-side validation
export const DEFAULT_MAX_ROOM_PEERS = 10;  // Actual MUVLK product limit
export const ABSOLUTE_MAX_ROOM_PEERS = 25; // Hard ceiling

// ---- Signaling Heartbeat ----
export const SIGNALING_PING_INTERVAL_MS = 15000;
export const SIGNALING_PONG_TIMEOUT_MS  = 10000;
export const SIGNALING_RECONNECT_BASE_MS = 1000;
export const SIGNALING_RECONNECT_MAX_MS  = 30000;

// ---- Room TTL ----
export const ROOM_INACTIVE_TTL_MS = 1800000; // 30 minutes
export const ROOM_CLEANUP_INTERVAL_MS = 60000; // Check every 60 seconds

// ---- TURN Credential Config ----
export const TURN_CREDENTIAL_TTL_SECONDS = 1800; // 30 minutes
export const TURN_CREDENTIAL_REFRESH_BUFFER_MS = 300000; // Refresh 5 min before expiry

// ---- Signaling Protocol Version & Close Codes ----
export const SIGNALING_PROTOCOL_VERSION = 1;

export const SignalingCloseCode = Object.freeze({
  NORMAL: 1000,
  PROTOCOL_ERROR: 1002,
  POLICY_VIOLATION: 1008,
  MESSAGE_TOO_BIG: 1009,
  SERVER_ERROR: 1011,
});

// ---- Manual Signal Bundle ----
export const MANUAL_SIGNAL_VERSION = 1;
export const MANUAL_SIGNAL_MAGIC = 'MUVLK_MANUAL_SIGNAL_V1';
export const MANUAL_BUNDLE_EXPIRY_MS = 300000; // 5 minutes

// ---- Transport Frame Encoding/Decoding (Point 15) ----

/**
 * Encode a transport frame (V2 with uint64 FrameID bound to TransportSessionID).
 * Header: Version(1) | FrameType(1) | TransportSessionID(16) | FrameID(8) | ChunkIndex(2) | TotalChunks(2) | PayloadLength(4)
 * Total header: 34 bytes
 *
 * @param {number} frameType - TransportFrameType value
 * @param {bigint|number} frameId - monotonic uint64 frame ID per transport session
 * @param {number} chunkIndex - 0-based chunk index (uint16)
 * @param {number} totalChunks - total chunks (uint16)
 * @param {Uint8Array} payload - opaque payload bytes
 * @param {Uint8Array|string} [transportSessionId] - 16-byte session ID
 * @returns {Uint8Array}
 */
export function encodeTransportFrame(frameType, frameId, chunkIndex, totalChunks, payload, transportSessionId) {
  const sessId = transportSessionId
    ? (typeof transportSessionId === 'string' ? _hexToBytes(transportSessionId) : transportSessionId)
    : new Uint8Array(16);

  const headerSize = TRANSPORT_FRAME_HEADER_SIZE_V2;
  const frame = new Uint8Array(headerSize + payload.length);
  const view = new DataView(frame.buffer);

  view.setUint8(0, TRANSPORT_VERSION); // 2
  view.setUint8(1, frameType);
  frame.set(sessId.slice(0, 16), 2);
  view.setBigUint64(18, BigInt(frameId), false); // uint64 BE
  view.setUint16(26, chunkIndex, false);
  view.setUint16(28, totalChunks, false);
  view.setUint32(30, payload.length, false);
  frame.set(payload, headerSize);

  return frame;
}

/**
 * Backward-compatible V1 frame encoder (14-byte header, uint32 frameId).
 */
export function encodeTransportFrameV1(frameType, frameId, chunkIndex, totalChunks, payload) {
  const frame = new Uint8Array(TRANSPORT_FRAME_HEADER_SIZE_V1 + payload.length);
  const view = new DataView(frame.buffer);
  view.setUint8(0, 1);
  view.setUint8(1, frameType);
  view.setUint32(2, Number(frameId), false);
  view.setUint16(6, chunkIndex, false);
  view.setUint16(8, totalChunks, false);
  view.setUint32(10, payload.length, false);
  frame.set(payload, TRANSPORT_FRAME_HEADER_SIZE_V1);
  return frame;
}

/**
 * Decode a transport frame header + payload (supports V1 and V2).
 * @param {Uint8Array|ArrayBuffer} data
 * @returns {{ version: number, frameType: number, transportSessionId: Uint8Array, frameId: bigint|number, chunkIndex: number, totalChunks: number, payload: Uint8Array }}
 */
export function decodeTransportFrame(data) {
  const buf = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (buf.length < TRANSPORT_FRAME_HEADER_SIZE_V1) {
    throw new Error(`Transport frame too small: ${buf.length} < ${TRANSPORT_FRAME_HEADER_SIZE_V1}`);
  }
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const version = view.getUint8(0);

  if (version === 2) {
    if (buf.length < TRANSPORT_FRAME_HEADER_SIZE_V2) {
      throw new Error(`V2 transport frame too small: ${buf.length} < ${TRANSPORT_FRAME_HEADER_SIZE_V2}`);
    }
    const frameType = view.getUint8(1);
    const transportSessionId = buf.slice(2, 18);
    const frameId = view.getBigUint64(18, false);
    const chunkIndex = view.getUint16(26, false);
    const totalChunks = view.getUint16(28, false);
    const payloadLen = view.getUint32(30, false);

    if (payloadLen !== buf.length - TRANSPORT_FRAME_HEADER_SIZE_V2) {
      throw new Error(`Payload length mismatch: declared ${payloadLen}, actual ${buf.length - TRANSPORT_FRAME_HEADER_SIZE_V2}`);
    }

    return {
      version,
      frameType,
      transportSessionId,
      frameId,
      chunkIndex,
      totalChunks,
      payload: buf.slice(TRANSPORT_FRAME_HEADER_SIZE_V2),
    };
  } else if (version === 1) {
    const frameType = view.getUint8(1);
    const frameId = view.getUint32(2, false);
    const chunkIndex = view.getUint16(6, false);
    const totalChunks = view.getUint16(8, false);
    const payloadLen = view.getUint32(10, false);

    if (payloadLen !== buf.length - TRANSPORT_FRAME_HEADER_SIZE_V1) {
      throw new Error(`Payload length mismatch: declared ${payloadLen}, actual ${buf.length - TRANSPORT_FRAME_HEADER_SIZE_V1}`);
    }

    return {
      version,
      frameType,
      transportSessionId: new Uint8Array(16),
      frameId,
      chunkIndex,
      totalChunks,
      payload: buf.slice(TRANSPORT_FRAME_HEADER_SIZE_V1),
    };
  } else {
    throw new Error(`Unknown transport version: ${version}`);
  }
}

function _hexToBytes(hex) {
  if (typeof hex !== 'string') return new Uint8Array(hex);
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substr(i, 2), 16);
  }
  return bytes;
}

/**
 * Get the signaling size limit for a given message type.
 * @param {string} messageType - SignalingMessageType value
 * @returns {number} maximum bytes
 */
export function getSignalingSizeLimit(messageType) {
  switch (messageType) {
    case SignalingMessageType.OFFER:
    case SignalingMessageType.ANSWER:
      return SignalingSizeLimits.SDP_MAX_BYTES;
    case SignalingMessageType.ICE_CANDIDATE:
      return SignalingSizeLimits.ICE_CANDIDATE_MAX_BYTES;
    default:
      return SignalingSizeLimits.CONTROL_MAX_BYTES;
  }
}
