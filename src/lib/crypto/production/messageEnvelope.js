// ============================================================
// MUVLK Message Envelope V3
//
// Canonical versioned message header. Every header field EXCEPT the ciphertext
// is serialized deterministically and used as the AEAD AAD, so the sender,
// session, key epoch, message counter and message id are all authenticated
// (correction #17: MessageCounter stays in the AAD and is enforced by replay
// state, so a valid ciphertext cannot be accepted twice).
// ============================================================

export const MESSAGE_PROTOCOL_VERSION = 3;

export const MESSAGE_TYPE = {
  CHAT: 1,
  CONTROL: 2,
  FILE_META: 3,
  RECEIPT: 4,
};

// Header field ids for the canonical AAD serialization.
export const AAD_FIELD_IDS = {
  ProtocolVersion: 1,
  SuiteID: 2,
  SessionID: 3,
  SenderID: 4,
  KeyEpoch: 5,
  MessageCounter: 6,
  MessageID: 7,
  MessageType: 8,
  Nonce: 9,
  RecipientID: 10,
  RatchetGeneration: 11,
  PreviousChainLength: 12,
  SenderRatchetPublicKey: 13,
  PQGeneration: 14,
};

const TE = new TextEncoder();

function u32(n) {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n, false);
  return b;
}

/** 64-bit big-endian encoding of a JS-safe integer counter. */
function u64(n) {
  const b = new Uint8Array(8);
  const v = new DataView(b.buffer);
  v.setUint32(0, Math.floor(n / 0x100000000), false);
  v.setUint32(4, n % 0x100000000, false);
  return b;
}

/**
 * Build an envelope header. The nonce is a fresh 24-byte CSPRNG value
 * (XChaCha20-Poly1305 requires a 192-bit nonce).
 */
export function createEnvelopeHeader({
  suiteId,
  sessionId,
  senderId,
  recipientId,
  keyEpoch,
  messageCounter,
  messageType = MESSAGE_TYPE.CHAT,
  ratchetGeneration,
  previousChainLength,
  senderRatchetPublicKey,
  pqGeneration,
}) {
  if (!suiteId) throw new Error('createEnvelopeHeader: suiteId required');
  if (!sessionId) throw new Error('createEnvelopeHeader: sessionId required');
  if (!senderId) throw new Error('createEnvelopeHeader: senderId required');
  if (!Number.isInteger(keyEpoch) || keyEpoch < 0) throw new Error('createEnvelopeHeader: invalid keyEpoch');
  if (!Number.isInteger(messageCounter) || messageCounter < 0) {
    throw new Error('createEnvelopeHeader: invalid messageCounter');
  }

  const header = {
    ProtocolVersion: MESSAGE_PROTOCOL_VERSION,
    SuiteID: suiteId,
    SessionID: sessionId,
    SenderID: senderId,
    KeyEpoch: keyEpoch,
    MessageCounter: messageCounter,
    MessageID: crypto.getRandomValues(new Uint8Array(16)),
    MessageType: messageType,
    Nonce: crypto.getRandomValues(new Uint8Array(24)),
  };

  if (recipientId !== undefined) header.RecipientID = recipientId;
  if (ratchetGeneration !== undefined) header.RatchetGeneration = ratchetGeneration;
  if (previousChainLength !== undefined) header.PreviousChainLength = previousChainLength;
  if (senderRatchetPublicKey !== undefined && senderRatchetPublicKey !== null) {
    header.SenderRatchetPublicKey = senderRatchetPublicKey;
  }
  if (pqGeneration !== undefined) header.PQGeneration = pqGeneration;

  return header;
}

/**
 * Canonical AAD: every header field except Ciphertext, length-prefixed.
 * Layout per field: [fieldId:u16][len:u32][value].
 */
export function serializeEnvelopeAAD(header) {
  const fields = [
    [AAD_FIELD_IDS.ProtocolVersion, u32(header.ProtocolVersion)],
    [AAD_FIELD_IDS.SuiteID, TE.encode(header.SuiteID)],
    [AAD_FIELD_IDS.SessionID, TE.encode(header.SessionID)],
    [AAD_FIELD_IDS.SenderID, TE.encode(header.SenderID)],
    [AAD_FIELD_IDS.KeyEpoch, u32(header.KeyEpoch)],
    [AAD_FIELD_IDS.MessageCounter, u64(header.MessageCounter)],
    [AAD_FIELD_IDS.MessageID, header.MessageID],
    [AAD_FIELD_IDS.MessageType, new Uint8Array([header.MessageType])],
    [AAD_FIELD_IDS.Nonce, header.Nonce],
  ];

  if (header.RecipientID !== undefined) {
    fields.push([AAD_FIELD_IDS.RecipientID, TE.encode(header.RecipientID)]);
  }
  if (header.RatchetGeneration !== undefined) {
    fields.push([AAD_FIELD_IDS.RatchetGeneration, u32(header.RatchetGeneration)]);
  }
  if (header.PreviousChainLength !== undefined) {
    fields.push([AAD_FIELD_IDS.PreviousChainLength, u32(header.PreviousChainLength)]);
  }
  if (header.SenderRatchetPublicKey) {
    fields.push([AAD_FIELD_IDS.SenderRatchetPublicKey, header.SenderRatchetPublicKey]);
  }
  if (header.PQGeneration !== undefined) {
    fields.push([AAD_FIELD_IDS.PQGeneration, u32(header.PQGeneration)]);
  }

  let total = 0;
  for (const [, val] of fields) {
    if (!(val instanceof Uint8Array)) throw new Error('serializeEnvelopeAAD: non-binary field');
    total += 2 + 4 + val.length;
  }

  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  let o = 0;
  for (const [id, val] of fields) {
    view.setUint16(o, id, false); o += 2;
    view.setUint32(o, val.length, false); o += 4;
    out.set(val, o); o += val.length;
  }
  return out;
}

function toB64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return typeof btoa === 'function' ? btoa(bin) : Buffer.from(bytes).toString('base64');
}

function fromB64(b64) {
  if (typeof b64 !== 'string' || b64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(b64)) throw new Error('parseEnvelopeFromWire: invalid base64');
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    if (toB64(out) !== b64) throw new Error('parseEnvelopeFromWire: noncanonical base64');
    return out;
  }
  const out = new Uint8Array(Buffer.from(b64, 'base64'));
  if (toB64(out) !== b64) throw new Error('parseEnvelopeFromWire: noncanonical base64');
  return out;
}

/** JSON-safe wire form of a sealed envelope (header fields + ciphertext). */
export function serializeEnvelopeForWire(header, ciphertext) {
  const wire = {
    v: header.ProtocolVersion,
    suite: header.SuiteID,
    sid: header.SessionID,
    from: header.SenderID,
    epoch: header.KeyEpoch,
    ctr: header.MessageCounter,
    mid: toB64(header.MessageID),
    mtype: header.MessageType,
    nonce: toB64(header.Nonce),
    ct: toB64(ciphertext),
  };
  if (header.RecipientID !== undefined) wire.to = header.RecipientID;
  if (header.RatchetGeneration !== undefined) wire.rg = header.RatchetGeneration;
  if (header.PreviousChainLength !== undefined) wire.pcl = header.PreviousChainLength;
  if (header.SenderRatchetPublicKey) wire.rpk = toB64(header.SenderRatchetPublicKey);
  if (header.PQGeneration !== undefined) wire.pqg = header.PQGeneration;
  if (header.sckaMsg) {
    wire.scka = {
      ep: header.sckaMsg.epoch,
      t: header.sckaMsg.type,
      d: header.sckaMsg.data ? toB64(header.sckaMsg.data) : null,
    };
  }
  return wire;
}

/** Parse and validate a wire envelope back into { header, ciphertext }. */
export function parseEnvelopeFromWire(wire) {
  if (!wire || typeof wire !== 'object' || Array.isArray(wire)) throw new Error('parseEnvelopeFromWire: not an object');
  if (wire.v !== MESSAGE_PROTOCOL_VERSION) {
    throw new Error(`parseEnvelopeFromWire: unsupported protocol version ${wire.v}`);
  }
  if (typeof wire.suite !== 'string' || typeof wire.sid !== 'string' || typeof wire.from !== 'string') {
    throw new Error('parseEnvelopeFromWire: malformed identifiers');
  }
  if ([wire.suite, wire.sid, wire.from, ...(wire.to === undefined ? [] : [wire.to])].some(value => typeof value !== 'string' || value.length < 1 || value.length > 256 || /[\x00-\x1f\x7f]/.test(value))) throw new Error('parseEnvelopeFromWire: malformed identifiers');
  for (const field of ['epoch', 'rg', 'pcl', 'pqg']) {
    if (wire[field] !== undefined && (!Number.isSafeInteger(wire[field]) || wire[field] < 0 || wire[field] > 0xffffffff)) throw new Error('parseEnvelopeFromWire: invalid ' + field);
  }
  if (!Number.isSafeInteger(wire.epoch) || wire.epoch < 0) throw new Error('parseEnvelopeFromWire: invalid epoch');
  if (!Number.isSafeInteger(wire.ctr) || wire.ctr < 0) throw new Error('parseEnvelopeFromWire: invalid counter');
  if (!Object.values(MESSAGE_TYPE).includes(wire.mtype)) throw new Error('parseEnvelopeFromWire: invalid message type');
  if (typeof wire.ct !== 'string' || wire.ct.length < 24 || wire.ct.length > 699052) throw new Error('parseEnvelopeFromWire: ciphertext size out of bounds');
  if (typeof wire.nonce !== 'string' || wire.nonce.length !== 32) throw new Error('parseEnvelopeFromWire: nonce must be 24 bytes');
  if (typeof wire.mid !== 'string' || wire.mid.length !== 24) throw new Error('parseEnvelopeFromWire: messageId must be 16 bytes');
  if (wire.rpk !== undefined && (typeof wire.rpk !== 'string' || wire.rpk.length !== 44)) throw new Error('parseEnvelopeFromWire: invalid ratchet public key length');
  if (wire.scka && (typeof wire.scka !== 'object' || !Number.isSafeInteger(wire.scka.ep) || wire.scka.ep < 0 || !Number.isInteger(wire.scka.t) || wire.scka.t < 0 || wire.scka.t > 6 || (wire.scka.d != null && (typeof wire.scka.d !== 'string' || wire.scka.d.length > 87384)))) throw new Error('parseEnvelopeFromWire: invalid SCKA header');

  const nonce = fromB64(wire.nonce);
  if (nonce.length !== 24) throw new Error('parseEnvelopeFromWire: nonce must be 24 bytes');
  const messageId = fromB64(wire.mid);
  if (messageId.length !== 16) throw new Error('parseEnvelopeFromWire: messageId must be 16 bytes');

  const header = {
    ProtocolVersion: wire.v,
    SuiteID: wire.suite,
    SessionID: wire.sid,
    SenderID: wire.from,
    KeyEpoch: wire.epoch,
    MessageCounter: wire.ctr,
    MessageID: messageId,
    MessageType: wire.mtype,
    Nonce: nonce,
  };

  if (wire.to !== undefined) header.RecipientID = wire.to;
  if (wire.rg !== undefined) header.RatchetGeneration = wire.rg;
  if (wire.pcl !== undefined) header.PreviousChainLength = wire.pcl;
  if (wire.rpk !== undefined) header.SenderRatchetPublicKey = fromB64(wire.rpk);
  if (wire.pqg !== undefined) header.PQGeneration = wire.pqg;
  if (wire.scka) {
    header.sckaMsg = {
      epoch: wire.scka.ep,
      type: wire.scka.t,
      data: wire.scka.d ? fromB64(wire.scka.d) : null,
    };
  }

  const ciphertext = fromB64(wire.ct);
  if (ciphertext.length < 16 || ciphertext.length > 524288) throw new Error('parseEnvelopeFromWire: ciphertext size out of bounds');
  return { header, ciphertext };
}

/**
 * Monotonic send counter per (session, epoch). Guarantees a sender never reuses
 * a counter value, which — combined with the receiver's replay state — makes
 * ciphertext replay detectable.
 */
export class MessageCounterState {
  constructor() {
    this.counters = new Map(); // `${sessionId}|${epoch}` -> next counter
  }

  next(sessionId, keyEpoch) {
    const key = `${sessionId}|${keyEpoch}`;
    const current = this.counters.get(key) ?? 0;
    this.counters.set(key, current + 1);
    return current;
  }

  reset(sessionId, keyEpoch) {
    this.counters.delete(`${sessionId}|${keyEpoch}`);
  }
}

/**
 * Receiver-side replay/ordering enforcement (correction #17).
 *
 * Rejects:
 *  - a counter already seen in this (session, epoch)  → ciphertext replay,
 *  - a counter far below the highest seen (outside the window) → rollback,
 *  - an epoch below the highest accepted epoch.
 *
 * A sliding window tolerates ordinary out-of-order delivery without allowing
 * a duplicate to be accepted twice.
 */
export class MessageReplayGuard {
  constructor(windowSize = 512) {
    this.windowSize = windowSize;
    this.sessions = new Map(); // sessionId -> { epoch, maxCounter, seen:Set }
  }

  /**
   * @returns {{ ok: boolean, reason?: string }}
   */
  check(sessionId, keyEpoch, messageCounter) {
    let s = this.sessions.get(sessionId);
    if (!s) {
      s = { epoch: keyEpoch, maxCounter: -1, seen: new Set() };
      this.sessions.set(sessionId, s);
    }

    if (keyEpoch < s.epoch) {
      return { ok: false, reason: `stale key epoch ${keyEpoch} < ${s.epoch}` };
    }
    if (keyEpoch > s.epoch) {
      // New epoch: counters restart.
      s.epoch = keyEpoch;
      s.maxCounter = -1;
      s.seen.clear();
    }

    if (s.seen.has(messageCounter)) {
      return { ok: false, reason: `replayed message counter ${messageCounter}` };
    }
    if (s.maxCounter >= 0 && messageCounter <= s.maxCounter - this.windowSize) {
      return { ok: false, reason: `message counter ${messageCounter} outside replay window` };
    }
    return { ok: true };
  }

  /** Record a counter only AFTER the AEAD tag has verified. */
  commit(sessionId, keyEpoch, messageCounter) {
    const s = this.sessions.get(sessionId);
    if (!s || s.epoch !== keyEpoch) return;
    s.seen.add(messageCounter);
    if (messageCounter > s.maxCounter) s.maxCounter = messageCounter;
    if (s.seen.size > this.windowSize * 2) {
      const min = s.maxCounter - this.windowSize;
      for (const c of s.seen) if (c < min) s.seen.delete(c);
    }
  }

  reset(sessionId) {
    this.sessions.delete(sessionId);
  }
}
