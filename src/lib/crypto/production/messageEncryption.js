// ============================================================
// MUVLK V3 Message AEAD — XChaCha20-Poly1305
//
// XChaCha20-Poly1305 is the ONLY message AEAD for V3 (correction #16):
// messages are NOT additionally wrapped in AES-GCM. AES-256-GCM remains the
// independent AEAD for files and media where the suite selects it.
//
// 192-bit (24-byte) random nonces make per-message random nonce generation
// safe without counter-based nonce management. The AAD is the canonical
// envelope header, so sender/session/epoch/counter are all authenticated.
// ============================================================

import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import {
  createEnvelopeHeader,
  serializeEnvelopeAAD,
  serializeEnvelopeForWire,
  parseEnvelopeFromWire,
  MESSAGE_TYPE,
} from './messageEnvelope.js';

export const XCHACHA_KEY_BYTES = 32;
export const XCHACHA_NONCE_BYTES = 24;
export const POLY1305_TAG_BYTES = 16;

function assertKey(key) {
  if (!(key instanceof Uint8Array) || key.length !== XCHACHA_KEY_BYTES) {
    throw new Error(`XChaCha20-Poly1305: key must be ${XCHACHA_KEY_BYTES} bytes`);
  }
}

/**
 * Low-level AEAD seal.
 * @param {Uint8Array} plaintext
 * @param {Uint8Array} messageKey 32 bytes
 * @param {Uint8Array} nonce 24 bytes
 * @param {Uint8Array} aad
 * @returns {Uint8Array} ciphertext || tag
 */
export function encryptMessageV3(plaintext, messageKey, nonce, aad) {
  assertKey(messageKey);
  if (!(nonce instanceof Uint8Array) || nonce.length !== XCHACHA_NONCE_BYTES) {
    throw new Error(`XChaCha20-Poly1305: nonce must be ${XCHACHA_NONCE_BYTES} bytes`);
  }
  if (!(plaintext instanceof Uint8Array)) throw new Error('encryptMessageV3: plaintext must be Uint8Array');
  return xchacha20poly1305(messageKey, nonce, aad).encrypt(plaintext);
}

/**
 * Low-level AEAD open. Throws on tag mismatch (tampered ciphertext, wrong AAD,
 * or wrong key), which is how modified messages are rejected.
 */
export function decryptMessageV3(ciphertext, messageKey, nonce, aad) {
  assertKey(messageKey);
  if (!(nonce instanceof Uint8Array) || nonce.length !== XCHACHA_NONCE_BYTES) {
    throw new Error(`XChaCha20-Poly1305: nonce must be ${XCHACHA_NONCE_BYTES} bytes`);
  }
  if (!(ciphertext instanceof Uint8Array) || ciphertext.length < POLY1305_TAG_BYTES) {
    throw new Error('decryptMessageV3: ciphertext too short');
  }
  return xchacha20poly1305(messageKey, nonce, aad).decrypt(ciphertext);
}

/**
 * Seal a plaintext string into a complete wire envelope.
 *
 * @param {string} plaintextStr
 * @param {Uint8Array} messageKey 32-byte key derived from the session key tree
 * @param {object} ctx { suiteId, sessionId, senderId, keyEpoch, messageCounter, messageType? }
 * @returns {object} JSON-safe wire envelope
 */
export function sealMessage(plaintextStr, messageKey, ctx) {
  const header = createEnvelopeHeader({
    suiteId: ctx.suiteId,
    sessionId: ctx.sessionId,
    senderId: ctx.senderId,
    keyEpoch: ctx.keyEpoch,
    messageCounter: ctx.messageCounter,
    messageType: ctx.messageType ?? MESSAGE_TYPE.CHAT,
  });

  const aad = serializeEnvelopeAAD(header);
  const plaintext = new TextEncoder().encode(plaintextStr);
  const ciphertext = encryptMessageV3(plaintext, messageKey, header.Nonce, aad);

  return serializeEnvelopeForWire(header, ciphertext);
}

/**
 * Open a wire envelope.
 *
 * Enforces, in order:
 *  1. structural validation of the envelope,
 *  2. session/suite binding (the header must match the live session),
 *  3. replay/rollback rejection via the guard (BEFORE decryption),
 *  4. AEAD tag verification,
 *  5. counter commit only AFTER the tag verifies — so a forged ciphertext
 *     cannot poison replay state, and a genuine ciphertext cannot be
 *     accepted twice (correction #17).
 *
 * @param {object} wire
 * @param {Uint8Array} messageKey
 * @param {object} ctx { suiteId, sessionId, expectedSenderId?, replayGuard }
 * @returns {{ plaintext: string, header: object }}
 */
export function openMessage(wire, messageKey, ctx) {
  const { header, ciphertext } = parseEnvelopeFromWire(wire);

  if (header.SuiteID !== ctx.suiteId) {
    throw new Error(`Envelope suite mismatch: ${header.SuiteID} != ${ctx.suiteId}`);
  }
  if (header.SessionID !== ctx.sessionId) {
    throw new Error(`Envelope session mismatch: ${header.SessionID} != ${ctx.sessionId}`);
  }
  if (ctx.expectedSenderId && header.SenderID !== ctx.expectedSenderId) {
    throw new Error(`Envelope sender mismatch: ${header.SenderID} != ${ctx.expectedSenderId}`);
  }

  if (ctx.replayGuard) {
    const check = ctx.replayGuard.check(header.SessionID, header.KeyEpoch, header.MessageCounter);
    if (!check.ok) throw new Error(`Message rejected: ${check.reason}`);
  }

  const aad = serializeEnvelopeAAD(header);
  const plaintextBytes = decryptMessageV3(ciphertext, messageKey, header.Nonce, aad);

  // Only commit replay state once authentication has succeeded.
  if (ctx.replayGuard) {
    ctx.replayGuard.commit(header.SessionID, header.KeyEpoch, header.MessageCounter);
  }

  return { plaintext: new TextDecoder().decode(plaintextBytes), header };
}
