// ==============================================================================
// MUVLK PROTOCOL V3 - ROOM AUTH SECRET RESOLUTION
//
// Finding MZ-P1-001 (P1, release-blocking) remediation.
//
// Previously the peer path used:  this.password || 'default-room-secret'
// A password-less room therefore authenticated its handshake with a GLOBALLY
// KNOWN CONSTANT, allowing a first-contact man-in-the-middle to complete the
// handshake as either party.
//
// This module is the single, canonical source of the room auth secret. It:
//   * Treats the CSPRNG invite secret (the 32-byte value carried in the
//     `#s=` invite fragment) as the CANONICAL high-entropy auth source.
//   * Allows a human password to MIX IN (strengthen) but never to be the
//     silent public default.
//   * FAILS CLOSED (throws) when no secret material of any kind is available.
//   * NEVER emits or accepts the public 'default-room-secret' constant.
//
// The derived value is a 64-byte Uint8Array bound to the roomId so that the
// same secret used in two different rooms yields different auth material.
// ==============================================================================

import { sha3_512 } from '@noble/hashes/sha3.js';

/** Explicit, testable marker: the public default is forbidden. */
export const DEFAULT_ROOM_SECRET_FORBIDDEN = true;

/** Domain-separated derivation label. */
const AUTH_DERIVATION_LABEL = 'muvlk-v3/room-auth-secret';

/** Field separator: NUL byte is unambiguous and not present in the inputs. */
const SEP = '\x00';

/**
 * Thrown when a room has no usable secret material. Callers must fail closed:
 * a room that cannot be authenticated must NOT proceed with a public constant.
 */
export class MissingRoomSecretError extends Error {
  constructor(message) {
    super(message);
    this.name = 'MissingRoomSecretError';
    this.code = 'MISSING_ROOM_SECRET';
  }
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.length > 0;
}

/**
 * Resolve the canonical room auth secret.
 *
 * @param {object} params
 * @param {string} params.roomId       Room identifier (binds the derivation).
 * @param {string} [params.inviteSecret] CSPRNG invite secret (hex/base64 string
 *                                      from the `#s=` fragment). CANONICAL source.
 * @param {string} [params.password]   Optional human password (mix-in only).
 * @returns {Uint8Array} 64-byte SHA3-512 auth secret.
 * @throws {MissingRoomSecretError} when neither invite secret nor password given.
 */
export function resolveRoomAuthSecret({ roomId, inviteSecret, password } = {}) {
  const hasInvite = isNonEmptyString(inviteSecret);
  const hasPassword = isNonEmptyString(password);

  if (!hasInvite && !hasPassword) {
    // FAIL CLOSED. No silent public default. A room with no secret material
    // cannot be authenticated and must not proceed.
    throw new MissingRoomSecretError(
      'Room has no auth secret: a CSPRNG invite secret or a password is required. ' +
        'The public default room secret has been removed (MZ-P1-001).'
    );
  }

  // Domain-separated, roomId-bound composition. The invite secret is the
  // canonical high-entropy source; the password mixes in when present.
  const encoder = new TextEncoder();
  const parts = [
    AUTH_DERIVATION_LABEL,
    String(roomId == null ? '' : roomId),
    hasInvite ? `invite:${inviteSecret}` : 'invite:',
    hasPassword ? `pwd:${password}` : 'pwd:',
  ].join(SEP);

  // SHA3-512 expands to 64 bytes of high-entropy auth material. A short human
  // password is still expanded; it is never used raw and never the constant.
  return sha3_512(encoder.encode(parts));
}
