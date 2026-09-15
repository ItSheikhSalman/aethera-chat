/**
 * Key Schedule for Muvlk Protocol
 * Formal HKDF implementation (RFC 5869) using Web Crypto API.
 */

/**
 * HKDF-Extract(salt, IKM) -> PRK
 * @param {Uint8Array} salt 
 * @param {Uint8Array} ikm 
 * @returns {Promise<CryptoKey>} PRK as an HMAC key
 */
export async function hkdfExtract(salt, ikm) {
  let actualSalt = salt;
  if (!actualSalt || actualSalt.length === 0) {
    actualSalt = new Uint8Array(64); // SHA-512 block size is 128 bytes, but hash is 64 bytes. For HKDF-SHA-512, salt default is HashLen zero bytes.
  }

  // Import salt as HMAC key
  const saltKey = await crypto.subtle.importKey(
    'raw',
    actualSalt,
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign']
  );

  // Extract PRK
  const prkBuffer = await crypto.subtle.sign('HMAC', saltKey, ikm);
  return await crypto.subtle.importKey(
    'raw',
    prkBuffer,
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign']
  );
}

/**
 * HKDF-Expand(PRK, info, L) -> OKM
 * @param {CryptoKey} prkKey 
 * @param {Uint8Array|string} info 
 * @param {number} lengthInBytes 
 * @returns {Promise<Uint8Array>} OKM
 */
export async function hkdfExpand(prkKeyInput, info, lengthInBytes) {
  let prkKey = prkKeyInput;
  if (prkKeyInput instanceof Uint8Array) {
    prkKey = await crypto.subtle.importKey('raw', prkKeyInput, { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  }
  const infoBytes = typeof info === 'string' ? new TextEncoder().encode(info) : info;
  
  const hashLen = 64; // SHA-512
  const n = Math.ceil(lengthInBytes / hashLen);
  if (n > 255) throw new Error('HKDF-Expand length too large');
  
  const okm = new Uint8Array(n * hashLen);
  let previousT = new Uint8Array(0);
  
  for (let i = 1; i <= n; i++) {
    const tInput = new Uint8Array(previousT.length + infoBytes.length + 1);
    tInput.set(previousT, 0);
    tInput.set(infoBytes, previousT.length);
    tInput.set([i], previousT.length + infoBytes.length);
    
    const tBuffer = await crypto.subtle.sign('HMAC', prkKey, tInput);
    previousT = new Uint8Array(tBuffer);
    okm.set(previousT, (i - 1) * hashLen);
  }
  
  return okm.slice(0, lengthInBytes);
}

/**
 * Convenience function for full HKDF
 */
export async function hkdfFull(salt, ikm, info, lengthInBytes) {
  const prk = await hkdfExtract(salt, ikm);
  return await hkdfExpand(prk, info, lengthInBytes);
}

/**
 * Helper: Derive a CryptoKey (AES-GCM) directly from HKDF
 */
export async function deriveSymmetricKey(salt, ikm, info) {
  const okm = await hkdfFull(salt, ikm, info, 32); // 256-bit key
  return await crypto.subtle.importKey(
    'raw',
    okm,
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt']
  );
}

// ============================================================
// Protocol V3 Key Tree
//
// Every purpose gets an independently-derived subkey from the SessionRoot with
// a distinct domain-separated label (correction: message key separation).
// Compromise of one subkey does not reveal any sibling, since each is an
// independent HKDF-Expand output.
//
// SessionRoot
//  ├── muvlk-v3/ratchet-root       → RatchetRoot      (reserved for Phase 3)
//  ├── muvlk-v3/message-key        → MessageKey       (XChaCha20-Poly1305, 32B)
//  ├── muvlk-v3/file-kek           → FileKEK          (AES-256-GCM, 32B)
//  ├── muvlk-v3/file-metadata-key  → FileMetadataKey  (32B)
//  ├── muvlk-v3/call-root          → CallRoot         (32B)
//  ├── muvlk-v3/sas-key            → SASKey           (32B)
//  ├── muvlk-v3/replay-key         → ReplayKey        (32B)
//  ├── muvlk-v3/confirm-root       → ConfirmationRoot (64B, HMAC)
//  ├── muvlk-v3/exporter           → ExporterSecret   (32B)
//  └── muvlk-v3/rekey-secret       → RekeySecret      (32B)
// ============================================================

export const V3_KEY_LABELS = {
  ratchetRoot: 'muvlk-v3/ratchet-root',
  messageKey: 'muvlk-v3/message-key',
  fileKek: 'muvlk-v3/file-kek',
  fileMetadataKey: 'muvlk-v3/file-metadata-key',
  callRoot: 'muvlk-v3/call-root',
  sasKey: 'muvlk-v3/sas-key',
  replayKey: 'muvlk-v3/replay-key',
  confirmRoot: 'muvlk-v3/confirm-root',
  exporter: 'muvlk-v3/exporter',
  rekeySecret: 'muvlk-v3/rekey-secret',
};

/**
 * Derive the initial RatchetRoot0 from a SessionRoot.
 *
 * @param {Uint8Array} sessionRoot 32-byte session root
 * @returns {Promise<Uint8Array>} 32-byte initial ratchet root
 */
export async function deriveRatchetRoot(sessionRoot) {
  if (!(sessionRoot instanceof Uint8Array) || sessionRoot.length === 0) {
    throw new Error('deriveRatchetRoot: sessionRoot must be a non-empty Uint8Array');
  }
  const prk = await crypto.subtle.importKey(
    'raw',
    sessionRoot,
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign']
  );
  return await hkdfExpand(prk, V3_KEY_LABELS.ratchetRoot, 32);
}

/**
 * Derive the complete V3 key tree from a SessionRoot.
 *
 * @param {Uint8Array} sessionRoot 32-byte session root from deriveSessionRoot()
 * @returns {Promise<object>} raw byte subkeys, plus CryptoKey handles where the
 *   consuming API (Web Crypto for files/media) requires them.
 */
export async function deriveV3KeyTree(sessionRoot) {
  if (!(sessionRoot instanceof Uint8Array) || sessionRoot.length === 0) {
    throw new Error('deriveV3KeyTree: sessionRoot must be a non-empty Uint8Array');
  }

  const prk = await crypto.subtle.importKey(
    'raw',
    sessionRoot,
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign']
  );

  const [
    ratchetRoot,
    messageKey,
    fileKekBytes,
    fileMetadataKeyBytes,
    callRoot,
    sasKey,
    replayKey,
    confirmRoot,
    exporterSecret,
    rekeySecret,
  ] = await Promise.all([
    hkdfExpand(prk, V3_KEY_LABELS.ratchetRoot, 32),
    hkdfExpand(prk, V3_KEY_LABELS.messageKey, 32),
    hkdfExpand(prk, V3_KEY_LABELS.fileKek, 32),
    hkdfExpand(prk, V3_KEY_LABELS.fileMetadataKey, 32),
    hkdfExpand(prk, V3_KEY_LABELS.callRoot, 32),
    hkdfExpand(prk, V3_KEY_LABELS.sasKey, 32),
    hkdfExpand(prk, V3_KEY_LABELS.replayKey, 32),
    hkdfExpand(prk, V3_KEY_LABELS.confirmRoot, 64),
    hkdfExpand(prk, V3_KEY_LABELS.exporter, 32),
    hkdfExpand(prk, V3_KEY_LABELS.rekeySecret, 32),
  ]);

  // Files and media go through Web Crypto AES-GCM, so import those as CryptoKeys.
  const [fileKek, fileMetadataKey, mediaCallRoot] = await Promise.all([
    crypto.subtle.importKey('raw', fileKekBytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']),
    crypto.subtle.importKey('raw', fileMetadataKeyBytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']),
    Promise.resolve(callRoot),
  ]);

  return {
    // Raw bytes
    ratchetRoot,
    messageKey,          // XChaCha20-Poly1305 key (raw bytes, noble API)
    callRoot,
    sasKey,
    replayKey,
    confirmRoot,
    exporterSecret,
    rekeySecret,
    fileKekBytes,
    fileMetadataKeyBytes,
    // Web Crypto handles
    fileKek,
    fileMetadataKey,
    mediaCallRoot,
  };
}

/**
 * Generate HMAC tag
 */
export async function generateMac(keyBuffer, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    keyBuffer,
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, message);
  return new Uint8Array(signature);
}
