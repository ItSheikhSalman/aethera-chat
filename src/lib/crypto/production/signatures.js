// ============================================================
// MUVLK Digital Signature Module (Protocol V3)
//
// ML-DSA-87   (FIPS 204) — primary identity signature, used per authenticated
//                          handshake once an identity is trusted/pinned.
// SLH-DSA-SHA2-256s (FIPS 205) — rare, independent Category-5 checkpoint/root
//                          signature. Applied ONLY to identity certificate
//                          checkpoints and identity/root-key rotation
//                          (correction #3 / #13). Signing is slow (~3s), so it
//                          is never used per-message or per-handshake.
//
// LIBRARY LIMITATION (correction #15): these use the ML-DSA / SLH-DSA
// algorithms standardized by NIST through a pinned JavaScript implementation
// (@noble/post-quantum). This is NOT an independently audited build and its
// pure-JS operations are not formally guaranteed constant-time.
// ============================================================

import { ml_dsa87 } from '@noble/post-quantum/ml-dsa.js';
import { slh_dsa_sha2_256s } from '@noble/post-quantum/slh-dsa.js';

// Versioned tags let us evolve/rotate signature algorithms without ambiguity.
export const SIG_ALG = {
  ML_DSA_87: 'ML-DSA-87',
  SLH_DSA_SHA2_256S: 'SLH-DSA-SHA2-256s',
};

export const SIG_SIZES = {
  'ML-DSA-87': { publicKey: 2592, secretKey: 4896, signature: 4627 },
  'SLH-DSA-SHA2-256s': { publicKey: 64, secretKey: 128, signature: 29792 },
};

// ---------------- ML-DSA-87 (primary) ----------------

/**
 * @returns {{ publicKey: Uint8Array(2592), secretKey: Uint8Array(4896), alg }}
 */
export function generateMLDSAKeyPair() {
  const { publicKey, secretKey } = ml_dsa87.keygen(); // CSPRNG randomness
  return { publicKey, secretKey, alg: SIG_ALG.ML_DSA_87 };
}

export function mldsaSign(message, secretKey) {
  if (!(message instanceof Uint8Array)) throw new Error('mldsaSign: message must be Uint8Array');
  if (!(secretKey instanceof Uint8Array)) throw new Error('mldsaSign: secretKey must be Uint8Array');
  return ml_dsa87.sign(message, secretKey);
}

export function mldsaVerify(signature, message, publicKey) {
  if (!(signature instanceof Uint8Array) || !(message instanceof Uint8Array) || !(publicKey instanceof Uint8Array)) {
    return false;
  }
  // Reject malformed lengths at the boundary before verifying.
  if (publicKey.length !== SIG_SIZES['ML-DSA-87'].publicKey) return false;
  if (signature.length !== SIG_SIZES['ML-DSA-87'].signature) return false;
  try {
    return ml_dsa87.verify(signature, message, publicKey);
  } catch {
    return false;
  }
}

// ---------------- SLH-DSA-SHA2-256s (checkpoint/root) ----------------

/**
 * Generate an SLH-DSA key pair. Slow; used only for the rare identity root /
 * checkpoint key, never for per-handshake keys.
 * @returns {{ publicKey: Uint8Array(64), secretKey: Uint8Array(128), alg }}
 */
export function generateSLHKeyPair() {
  const { publicKey, secretKey } = slh_dsa_sha2_256s.keygen(); // CSPRNG randomness
  return { publicKey, secretKey, alg: SIG_ALG.SLH_DSA_SHA2_256S };
}

/**
 * Sign an identity checkpoint. WARNING: ~3s in JS — call only for certificate
 * checkpoints and key rotation.
 */
export function slhSign(message, secretKey) {
  if (!(message instanceof Uint8Array)) throw new Error('slhSign: message must be Uint8Array');
  if (!(secretKey instanceof Uint8Array)) throw new Error('slhSign: secretKey must be Uint8Array');
  return slh_dsa_sha2_256s.sign(message, secretKey);
}

export function slhVerify(signature, message, publicKey) {
  if (!(signature instanceof Uint8Array) || !(message instanceof Uint8Array) || !(publicKey instanceof Uint8Array)) {
    return false;
  }
  if (publicKey.length !== SIG_SIZES['SLH-DSA-SHA2-256s'].publicKey) return false;
  if (signature.length !== SIG_SIZES['SLH-DSA-SHA2-256s'].signature) return false;
  try {
    return slh_dsa_sha2_256s.verify(signature, message, publicKey);
  } catch {
    return false;
  }
}

// ---------------- Versioned signature envelope ----------------

/**
 * Serialize a signature with a 1-byte algorithm tag so verifiers know which
 * primitive to use. Format: [tag(1)][sig...].
 */
export function serializeSignature(alg, signature) {
  const tag = alg === SIG_ALG.ML_DSA_87 ? 1 : alg === SIG_ALG.SLH_DSA_SHA2_256S ? 2 : 0;
  if (tag === 0) throw new Error(`serializeSignature: unknown alg ${alg}`);
  const out = new Uint8Array(1 + signature.length);
  out[0] = tag;
  out.set(signature, 1);
  return out;
}

export function deserializeSignature(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 2) {
    throw new Error('deserializeSignature: invalid buffer');
  }
  const tag = bytes[0];
  const alg = tag === 1 ? SIG_ALG.ML_DSA_87 : tag === 2 ? SIG_ALG.SLH_DSA_SHA2_256S : null;
  if (!alg) throw new Error(`deserializeSignature: unknown tag ${tag}`);
  return { alg, signature: bytes.slice(1) };
}
