// ============================================================
// MUVLK Encrypted Message Archive — Sealed-Box Envelope
//
// OPT-IN developer feature. MUVLK itself remains zero-storage and blind:
// this module lets a developer archive chat messages to THEIR OWN database
// in a form only THEY can read. It is layered ON TOP of the live E2EE
// transport and never replaces it.
//
// Scheme: anonymous sealed box.
//   - The developer holds a static X25519 keypair (generated in the Console).
//     The PUBLIC key is embedded in the widget; the SECRET key never leaves
//     the developer's own backend/secret store — MUVLK never sees it.
//   - Each message is sealed with a FRESH ephemeral X25519 keypair, so the
//     archive has forward secrecy: compromising one message key reveals
//     nothing about the others, and the recipient only needs their static key.
//
//   shared = X25519(ephemeralSecret, recipientPublic)
//   key    = SHA-256( shared || ephemeralPublic || recipientPublic )
//   ct     = XChaCha20-Poly1305(key, nonce=random24).encrypt(plaintext)
//   envelope = { v:1, alg, epk, nonce, ct }   (epk/nonce/ct are base64)
//
// The mirror decryptor (openFromSecretKey) is shipped to developers as
// public/muvlk-decrypt.mjs — keep the two in exact agreement.
// ============================================================

import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { x25519 } from '@noble/curves/ed25519.js';
import {
  generateX25519KeyPair,
  x25519SharedSecret,
  X25519_KEY_LENGTH,
} from './x25519.js';

export const ARCHIVE_ALG = 'x25519-xchacha20poly1305';
const NONCE_BYTES = 24;

// --- base64 helpers (browser + node) --------------------------------------
function toB64(bytes) {
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}
function fromB64(str) {
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(str, 'base64'));
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function deriveKey(shared, epk, recipientPub) {
  const buf = new Uint8Array(shared.length + epk.length + recipientPub.length);
  buf.set(shared, 0);
  buf.set(epk, shared.length);
  buf.set(recipientPub, shared.length + epk.length);
  return sha256(buf); // 32 bytes
}

/**
 * Generate a developer archive keypair. Run this client-side in the Console;
 * store the secret key in your own secrets — MUVLK cannot recover it.
 * @returns {{ publicKeyB64: string, secretKeyB64: string }}
 */
export function generateArchiveKeypair() {
  const { publicKey, privateKey } = generateX25519KeyPair();
  return { publicKeyB64: toB64(publicKey), secretKeyB64: toB64(privateKey) };
}

/**
 * Seal a plaintext string to the developer's public key.
 * @param {string} plaintextStr
 * @param {string} recipientPubB64 developer archive public key (base64)
 * @returns {{ v:number, alg:string, epk:string, nonce:string, ct:string }}
 */
export function sealToPublicKey(plaintextStr, recipientPubB64) {
  const recipientPub = fromB64(recipientPubB64);
  if (recipientPub.length !== X25519_KEY_LENGTH) {
    throw new Error('Archive: recipient public key must be 32 bytes.');
  }
  const eph = generateX25519KeyPair();
  const shared = x25519SharedSecret(eph.privateKey, recipientPub);
  const key = deriveKey(shared, eph.publicKey, recipientPub);
  const nonce = new Uint8Array(NONCE_BYTES);
  (globalThis.crypto || crypto).getRandomValues(nonce);
  const pt = new TextEncoder().encode(plaintextStr);
  const ct = xchacha20poly1305(key, nonce).encrypt(pt);
  return {
    v: 1,
    alg: ARCHIVE_ALG,
    epk: toB64(eph.publicKey),
    nonce: toB64(nonce),
    ct: toB64(ct),
  };
}

/**
 * Open a sealed envelope with the developer's secret key. Mirror of
 * sealToPublicKey — kept identical to public/muvlk-decrypt.mjs.
 * @param {object} envelope
 * @param {string} recipientSecB64 developer archive secret key (base64)
 * @returns {string} plaintext
 */
export function openFromSecretKey(envelope, recipientSecB64) {
  if (!envelope || envelope.alg !== ARCHIVE_ALG) {
    throw new Error('Archive: unsupported or missing envelope alg.');
  }
  const secret = fromB64(recipientSecB64);
  const epk = fromB64(envelope.epk);
  const nonce = fromB64(envelope.nonce);
  const ct = fromB64(envelope.ct);
  const shared = x25519SharedSecret(secret, epk);
  // Recompute recipient public from secret to bind the KDF exactly as sealing did.
  const recipientPub = x25519.getPublicKey(secret);
  const key = deriveKey(shared, epk, recipientPub);
  const pt = xchacha20poly1305(key, nonce).decrypt(ct);
  return new TextDecoder().decode(pt);
}
