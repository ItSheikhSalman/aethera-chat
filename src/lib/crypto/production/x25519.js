// ============================================================
// MUVLK X25519 Classical Key Exchange (Protocol V3)
//
// Wraps @noble/curves X25519. Protocol V3 REQUIRES X25519 and fails
// closed if it cannot initialize or if key material is invalid
// (correction #1). There is NO silent fallback to P-256 here; P-256
// lives only inside the explicitly negotiated legacy V2 suite.
// ============================================================

import { x25519 } from '@noble/curves/ed25519.js';

export const X25519_KEY_LENGTH = 32;
export const X25519_SHARED_LENGTH = 32;

/**
 * Fail-closed availability probe. Throws if the primitive cannot be used.
 * Called at the start of any V3 handshake so we never proceed with a
 * half-initialized curve implementation.
 */
export function assertX25519Available() {
  if (
    !x25519 ||
    typeof x25519.getPublicKey !== 'function' ||
    typeof x25519.getSharedSecret !== 'function' ||
    !x25519.utils ||
    typeof x25519.utils.randomSecretKey !== 'function'
  ) {
    throw new Error('X25519 unavailable: Protocol V3 fails closed (no P-256 fallback).');
  }
}

/**
 * Generate an ephemeral X25519 key pair.
 * @returns {{ publicKey: Uint8Array(32), privateKey: Uint8Array(32) }}
 */
export function generateX25519KeyPair() {
  assertX25519Available();
  const privateKey = x25519.utils.randomSecretKey();
  const publicKey = x25519.getPublicKey(privateKey);
  return { publicKey, privateKey };
}

/**
 * Compute the raw X25519 shared secret.
 *
 * Fails closed on:
 *  - invalid public-key length / malformed key material,
 *  - low-order / all-zero public keys (noble throws
 *    "invalid private or public key received"),
 *  - an all-zero resulting shared secret (defensive contributory check).
 *
 * @param {Uint8Array} myPrivate  32-byte private key
 * @param {Uint8Array} theirPublic 32-byte peer public key
 * @returns {Uint8Array(32)} shared secret
 */
export function x25519SharedSecret(myPrivate, theirPublic) {
  assertX25519Available();

  if (!(myPrivate instanceof Uint8Array) || myPrivate.length !== X25519_KEY_LENGTH) {
    throw new Error(`X25519: invalid private key length (expected ${X25519_KEY_LENGTH}).`);
  }
  if (!(theirPublic instanceof Uint8Array) || theirPublic.length !== X25519_KEY_LENGTH) {
    throw new Error(`X25519: invalid public key length (expected ${X25519_KEY_LENGTH}).`);
  }

  // noble throws on low-order / all-zero public keys.
  const shared = x25519.getSharedSecret(myPrivate, theirPublic);

  if (!(shared instanceof Uint8Array) || shared.length !== X25519_SHARED_LENGTH) {
    throw new Error('X25519: unexpected shared secret length.');
  }

  // Defensive: reject an all-zero shared secret (small-subgroup / invalid contribution).
  let acc = 0;
  for (let i = 0; i < shared.length; i++) acc |= shared[i];
  if (acc === 0) {
    throw new Error('X25519: all-zero shared secret rejected (fail closed).');
  }

  return shared;
}
