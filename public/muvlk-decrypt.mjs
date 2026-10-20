// ============================================================
// MUVLK Archive Decryptor — drop-in Node helper
//
// Use this in YOUR OWN backend to read messages you archived from a MUVLK
// room with encrypted persistence enabled. MUVLK never holds your secret
// key and can never read these messages — only you can, with this helper.
//
//   npm i @noble/curves @noble/ciphers @noble/hashes
//
//   import { openArchiveEnvelope } from './muvlk-decrypt.mjs';
//   const message = JSON.parse(openArchiveEnvelope(envelope, process.env.MUVLK_ARCHIVE_SECRET));
//
// `envelope` is the object you received on your webhook / SDK onMessage:
//   { v:1, alg:'x25519-xchacha20poly1305', epk, nonce, ct }
// `secretKeyB64` is the archive SECRET key you generated in the Console.
//
// This is the exact mirror of the widget's sealing routine. Keep in sync
// with src/lib/crypto/production/archiveEnvelope.js.
// ============================================================

import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { x25519 } from '@noble/curves/ed25519.js';

const ARCHIVE_ALG = 'x25519-xchacha20poly1305';

const fromB64 = (s) => new Uint8Array(Buffer.from(s, 'base64'));

function deriveKey(shared, epk, recipientPub) {
  const buf = new Uint8Array(shared.length + epk.length + recipientPub.length);
  buf.set(shared, 0);
  buf.set(epk, shared.length);
  buf.set(recipientPub, shared.length + epk.length);
  return sha256(buf);
}

/**
 * Decrypt one archive envelope. Returns the original plaintext string
 * (JSON of the MUVLK message object). Throws on tamper / wrong key.
 * @param {{v:number,alg:string,epk:string,nonce:string,ct:string}} envelope
 * @param {string} secretKeyB64
 * @returns {string}
 */
export function openArchiveEnvelope(envelope, secretKeyB64) {
  if (!envelope || envelope.alg !== ARCHIVE_ALG) {
    throw new Error('MUVLK archive: unsupported or missing envelope alg.');
  }
  const secret = fromB64(secretKeyB64);
  const epk = fromB64(envelope.epk);
  const nonce = fromB64(envelope.nonce);
  const ct = fromB64(envelope.ct);
  const shared = x25519.getSharedSecret(secret, epk);
  const recipientPub = x25519.getPublicKey(secret);
  const key = deriveKey(shared, epk, recipientPub);
  const pt = xchacha20poly1305(key, nonce).decrypt(ct);
  return new TextDecoder().decode(pt);
}

export default openArchiveEnvelope;
