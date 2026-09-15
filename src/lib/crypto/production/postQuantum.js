// ============================================================
// Muvlk Post-Quantum Cryptographic Engine (ML-KEM-768)
// Conforming to NIST FIPS 203 Module Lattice-Based Key Encapsulation
// Replaced custom implementation with @noble/post-quantum/ml-kem
// ============================================================

import { ml_kem768, ml_kem1024 } from '@noble/post-quantum/ml-kem.js';
import { hkdfExtract, hkdfExpand } from './keySchedule.js';

// ------------------------------------------------------------
// NOTE on the noble API (verified against @noble/post-quantum 0.7.1):
//   keygen(seed?)      -> { publicKey, secretKey }   (OBJECT, not array)
//   encapsulate(pk,s?) -> { cipherText, sharedSecret }
//   decapsulate(ct,sk) -> Uint8Array
// The legacy V2 helpers below destructure as arrays, which throws and is
// caught in peer.js — V2's PQ leg has therefore been inert (classical-only).
// The V3 suite-dispatch helpers further down use the correct object shape.
// Production keygen/encapsulate omit the seed so noble uses its secure
// CSPRNG (correction #9); deterministic seeds are for tests only.
// ------------------------------------------------------------

const KEM_BY_SUITE = {
  'ML-KEM-768': ml_kem768,
  'ML-KEM-1024': ml_kem1024,
};

function resolveKem(kemName) {
  const kem = KEM_BY_SUITE[kemName];
  if (!kem) throw new Error(`Unsupported KEM: ${kemName}`);
  return kem;
}

/**
 * Generate Post-Quantum ML-KEM-768 Keypair
 * Returns { publicKey: { bytes }, privateKey: { bytes } }
 */
export async function generateKyberKeyPair() {
  // ml_kem768.keygen() returns { publicKey, secretKey } — NOT an array.
  // (It was previously destructured as an array, which threw.)
  // No seed argument: noble uses its own secure CSPRNG.
  const { publicKey: pk, secretKey: sk } = ml_kem768.keygen();

  return {
    publicKey: {
      algorithm: 'ML-KEM-768 (NIST FIPS 203)',
      bytes: Array.from(pk), // Convert to array for serialization (e.g. over PeerJS)
    },
    privateKey: {
      algorithm: 'ML-KEM-768',
      bytes: sk, // Uint8Array
    },
  };
}

/**
 * Encapsulate: Generate shared secret & ciphertext under receiver's ML-KEM public key
 */
export async function kyberEncapsulate(publicKey) {
  // Accept either the wrapped { bytes } form or a raw Uint8Array.
  const pkBytes = publicKey instanceof Uint8Array ? publicKey : new Uint8Array(publicKey.bytes);

  // ml_kem768.encapsulate() returns { cipherText, sharedSecret } — NOT an array.
  // No seed argument: noble uses its own secure CSPRNG.
  const { cipherText: ciphertext, sharedSecret } = ml_kem768.encapsulate(pkBytes);

  return {
    ciphertext: {
      bytes: Array.from(ciphertext), // For serialization
    },
    sharedSecret, // Uint8Array
  };
}

/**
 * Decapsulate: Recover shared secret from ciphertext using ML-KEM private key
 */
export async function kyberDecapsulate(ciphertext, privateKey) {
  // Accept either the wrapped { bytes } form or a raw Uint8Array/array.
  const ctBytes = ciphertext instanceof Uint8Array ? ciphertext : new Uint8Array(ciphertext.bytes);
  const skBytes = privateKey instanceof Uint8Array ? privateKey : privateKey.bytes;

  // ml_kem768.decapsulate(ciphertext, secretKey) returns sharedSecret
  const sharedSecret = ml_kem768.decapsulate(ctBytes, skBytes);
  return sharedSecret; // Uint8Array
}

/**
 * Hybrid Cascade (V2 legacy): Fuses Classical ECDH (P-256) with Post-Quantum
 * (ML-KEM-768) per CNSA 2.0 dual-mode defense. Even against an adversary running
 * Shor's algorithm, ML-KEM lattice hardness remains unbroken.
 *
 * Returns RAW BYTES. This previously returned an AES-GCM CryptoKey, which the
 * caller then passed to hkdfExtract() as IKM — a type error that threw and was
 * swallowed by peer.js's try/catch, so no V2 session could actually complete.
 * Returning the raw 32-byte secret is what the handshake state machine expects.
 *
 * @returns {Promise<Uint8Array>} 32-byte hybrid secret (IKM)
 */
export async function deriveHybridPostQuantumSecret(classicalEcdhBytes, postQuantumKyberBytes, password = '') {
  const classical = new Uint8Array(classicalEcdhBytes);
  const pq = new Uint8Array(postQuantumKyberBytes);

  const combined = new Uint8Array(classical.length + pq.length);
  combined.set(classical, 0);
  combined.set(pq, classical.length);

  // Bind the room password (if any) into the HKDF salt to prevent MITM
  const saltStr = 'MUVLK_POST_QUANTUM_LATTICE_HYBRID_CNSA2' + password;

  // HKDF extraction using SHA-512 for quantum collision resistance
  const ikmKey = await crypto.subtle.importKey('raw', combined, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-512',
      salt: new TextEncoder().encode(saltStr),
      info: new TextEncoder().encode('FIPS_203_ML_KEM_768_CASCADED_SECRET'),
    },
    ikmKey,
    256
  );

  return new Uint8Array(bits);
}

// ============================================================
// Protocol V3 suite-dispatching KEM (correct noble object API)
// ML-KEM-768 (Standard) and ML-KEM-1024 (Maximum PQ).
// All randomness is CSPRNG-sourced (no seed argument).
// ============================================================

/**
 * Generate an ML-KEM key pair for the given suite KEM name.
 * @returns {{ publicKey: Uint8Array, secretKey: Uint8Array, kem: string }}
 */
export function generateKemKeyPair(kemName) {
  const kem = resolveKem(kemName);
  const { publicKey, secretKey } = kem.keygen(); // CSPRNG randomness
  return { publicKey, secretKey, kem: kemName };
}

/**
 * Encapsulate under a peer public key.
 * @returns {{ cipherText: Uint8Array, sharedSecret: Uint8Array }}
 */
export function kemEncapsulate(kemName, publicKey) {
  const kem = resolveKem(kemName);
  if (!(publicKey instanceof Uint8Array)) {
    throw new Error('kemEncapsulate: publicKey must be Uint8Array');
  }
  const { cipherText, sharedSecret } = kem.encapsulate(publicKey); // CSPRNG randomness
  return { cipherText, sharedSecret };
}

/**
 * Decapsulate a ciphertext with our secret key.
 *
 * ML-KEM (FIPS 203) uses implicit rejection: a structurally valid but modified
 * ciphertext does NOT throw — it yields a DIFFERENT shared secret. Detection of
 * tampering is therefore the protocol's job: the mismatched secret makes the
 * authenticated transcript / key-confirmation fail so the session never reaches
 * ESTABLISHED (correction #8). Malformed LENGTHS are rejected here at the parser
 * boundary.
 *
 * @returns {Uint8Array} shared secret (32 bytes)
 */
export function kemDecapsulate(kemName, cipherText, secretKey) {
  const kem = resolveKem(kemName);
  if (!(cipherText instanceof Uint8Array)) {
    throw new Error('kemDecapsulate: cipherText must be Uint8Array');
  }
  if (!(secretKey instanceof Uint8Array)) {
    throw new Error('kemDecapsulate: secretKey must be Uint8Array');
  }
  return kem.decapsulate(cipherText, secretKey);
}

// Expected byte sizes per KEM, for parser-boundary length validation.
export const KEM_SIZES = {
  'ML-KEM-768': { publicKey: 1184, secretKey: 2400, cipherText: 1088, sharedSecret: 32 },
  'ML-KEM-1024': { publicKey: 1568, secretKey: 3168, cipherText: 1568, sharedSecret: 32 },
};

/**
 * Validate a ciphertext length at the wrapper boundary before decapsulation.
 * Rejects malformed (truncated/oversized) ciphertext (correction #8).
 */
export function assertCiphertextLength(kemName, cipherText) {
  const sizes = KEM_SIZES[kemName];
  if (!sizes) throw new Error(`Unknown KEM for length check: ${kemName}`);
  if (!(cipherText instanceof Uint8Array) || cipherText.length !== sizes.cipherText) {
    throw new Error(
      `Malformed ${kemName} ciphertext: expected ${sizes.cipherText} bytes, got ${cipherText?.length}.`
    );
  }
}

/**
 * V3 hybrid combiner: fuse the classical X25519 shared secret with the
 * post-quantum ML-KEM shared secret into a single canonical RAW IKM byte
 * string, ready for HKDF-Extract by the handshake state machine.
 *
 * Unlike the V2 helper, this takes and returns RAW BYTES only — no password
 * mixing, no string salt, and no premature key import. (The V2 helper returned
 * an AES-GCM CryptoKey, which the state machine then fed to HKDF-Extract; that
 * is a type error, which is why V2's hybrid leg never actually ran.) Suite and
 * room binding are enforced in the authenticated transcript instead, keeping
 * this a clean PQ/T combiner.
 *
 * Order is fixed and canonical: classical || postQuantum, each length-prefixed
 * so the concatenation is unambiguous.
 *
 * @param {Uint8Array} classicalSecret  X25519 shared secret (32B)
 * @param {Uint8Array} postQuantumSecret ML-KEM shared secret (32B)
 * @returns {Uint8Array} raw IKM for HKDF-Extract
 */
export function combineHybridIKM(classicalSecret, postQuantumSecret) {
  if (!(classicalSecret instanceof Uint8Array) || classicalSecret.length === 0) {
    throw new Error('combineHybridIKM: classicalSecret must be non-empty Uint8Array');
  }
  if (!(postQuantumSecret instanceof Uint8Array) || postQuantumSecret.length === 0) {
    throw new Error('combineHybridIKM: postQuantumSecret must be non-empty Uint8Array');
  }

  // Length-prefixed canonical concatenation: [len(4)][classical][len(4)][pq]
  const ikm = new Uint8Array(4 + classicalSecret.length + 4 + postQuantumSecret.length);
  const view = new DataView(ikm.buffer);
  let offset = 0;
  view.setUint32(offset, classicalSecret.length, false); offset += 4;
  ikm.set(classicalSecret, offset); offset += classicalSecret.length;
  view.setUint32(offset, postQuantumSecret.length, false); offset += 4;
  ikm.set(postQuantumSecret, offset);

  return ikm;
}

/**
 * Convenience: combine then HKDF-Extract with the fixed 64-zero-byte protocol
 * salt (HashLen for SHA-512, per RFC 5869). Returns a PRK CryptoKey.
 * The handshake state machine performs its own extract, so this is for callers
 * that want a PRK directly.
 */
export async function deriveHybridPrkV3(classicalSecret, postQuantumSecret) {
  return await hkdfExtract(new Uint8Array(64), combineHybridIKM(classicalSecret, postQuantumSecret));
}
