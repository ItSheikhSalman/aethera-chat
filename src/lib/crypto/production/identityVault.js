// ============================================================
// MUVLK Identity Vault (Protocol V3)
//
// Encrypted at-rest storage for persistent identity private keys.
// VaultKey = Argon2id(unlockSecret, salt), then the serialized identity is
// sealed with XChaCha20-Poly1305 under that key.
//
// Argon2id parameters (correction #14) were BENCHMARKED, not assumed:
//
//   m=64MiB t=3 p=1 → ~1070 ms   (chosen)
//   m=64MiB t=3 p=2 → ~1033 ms
//   m=64MiB t=3 p=4 → ~1059 ms   ← no gain over p=1
//   m=64MiB t=2 p=1 →  ~720 ms
//   m=32MiB t=4 p=1 →  ~701 ms
//   m=19MiB t=2 p=1 →  ~210 ms
//
// Finding: parallelism > 1 buys NOTHING in browser/Node JavaScript because
// noble's Argon2 is single-threaded — p only changes lane structure, not
// wall-clock. We therefore freeze p=1 and spend the budget on memory/time.
// Target: ~1 s intentional unlock latency on a desktop (slower on mobile,
// which is acceptable for a deliberate unlock action).
//
// Every parameter is stored INSIDE the vault format so future migration is
// possible without guessing what produced an existing vault.
//
// Derivation runs in a Worker where practical (browser) to avoid freezing the
// UI for ~1 s; falls back to synchronous derivation elsewhere.
// ============================================================

import { argon2id } from '@noble/hashes/argon2.js';
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { generateIdentity } from './identity.js';

export const VAULT_FORMAT_VERSION = 1;
export const KDF_VERSION = 1;

/**
 * Frozen, benchmarked Argon2id parameters. Kept in the vault record so an old
 * vault can always be reopened even after these defaults change.
 */
export const ARGON2_PARAMS = {
  algorithm: 'argon2id',
  KDFVersion: KDF_VERSION,
  MemoryCost: 65536, // KiB = 64 MiB
  TimeCost: 3,
  Parallelism: 1,    // benchmarked: >1 gives no speedup in JS
  DKLen: 32,
};

const VAULT_STORAGE_KEY = 'muvlk.identityVault.v1';
const DB_NAME = 'muvlk-identity';
const DB_STORE = 'vault';

// ------------------------------------------------------------
// MZ-P2-002: KDF parameter bounds.
//
// openVault() derives Argon2id with parameters taken from the (untrusted)
// vault record so that a record produced with older/other parameters can still
// be opened. Without bounds, a crafted record can force an arbitrarily
// expensive derivation (e.g. MemoryCost = 4 GiB) → memory-exhaustion / hang
// DoS on unlock. These hard ceilings are validated BEFORE any argon2id() call.
//
// The ceilings sit generously above the chosen production parameters
// (m=64 MiB, t=3, p=1, dkLen=32) to allow future parameter migration, while
// staying well under what would exhaust a browser tab.
// ------------------------------------------------------------
export const KDF_BOUNDS = Object.freeze({
  MIN_MEMORY_COST: 8192,      // 8 MiB (KiB units) — floor for meaningful hardness
  MAX_MEMORY_COST: 1048576,   // 1 GiB (KiB units) — hard ceiling
  MIN_TIME_COST: 1,
  MAX_TIME_COST: 16,
  MIN_PARALLELISM: 1,
  MAX_PARALLELISM: 4,
  MIN_DKLEN: 16,
  MAX_DKLEN: 64,
});

/** Thrown when vault KDF parameters fall outside the hard policy bounds. */
export class VaultKdfParamsError extends Error {
  constructor(message) {
    super(message);
    this.name = 'VaultKdfParamsError';
    this.code = 'VAULT_KDF_PARAMS_OUT_OF_BOUNDS';
  }
}

function isInt(n) {
  return typeof n === 'number' && Number.isFinite(n) && Math.floor(n) === n;
}

/**
 * Validate Argon2id parameters against KDF_BOUNDS BEFORE derivation.
 * Throws VaultKdfParamsError on any out-of-range / malformed value.
 * @param {{MemoryCost:number,TimeCost:number,Parallelism:number,DKLen:number}} p
 */
export function assertKdfParamsWithinBounds(p) {
  if (!p || typeof p !== 'object') {
    throw new VaultKdfParamsError('vault: missing KDF parameters');
  }
  const checks = [
    ['MemoryCost', p.MemoryCost, KDF_BOUNDS.MIN_MEMORY_COST, KDF_BOUNDS.MAX_MEMORY_COST],
    ['TimeCost', p.TimeCost, KDF_BOUNDS.MIN_TIME_COST, KDF_BOUNDS.MAX_TIME_COST],
    ['Parallelism', p.Parallelism, KDF_BOUNDS.MIN_PARALLELISM, KDF_BOUNDS.MAX_PARALLELISM],
    ['DKLen', p.DKLen, KDF_BOUNDS.MIN_DKLEN, KDF_BOUNDS.MAX_DKLEN],
  ];
  for (const [name, value, min, max] of checks) {
    if (!isInt(value)) {
      throw new VaultKdfParamsError(`vault: KDF ${name} must be an integer, got ${value}`);
    }
    if (value < min || value > max) {
      throw new VaultKdfParamsError(
        `vault: KDF ${name}=${value} outside allowed bounds [${min}, ${max}]`
      );
    }
  }
  return true;
}

// ------------------------------------------------------------
// Argon2id derivation (Worker-preferred)
// ------------------------------------------------------------

/** Synchronous derivation. Blocks for ~1 s — prefer deriveVaultKey(). */
export function deriveVaultKeySync(unlockSecret, salt, params = ARGON2_PARAMS) {
  // MZ-P2-002: reject out-of-bounds params BEFORE the expensive derivation.
  assertKdfParamsWithinBounds(params);
  const pwd = typeof unlockSecret === 'string' ? new TextEncoder().encode(unlockSecret) : unlockSecret;
  return argon2id(pwd, salt, {
    m: params.MemoryCost,
    t: params.TimeCost,
    p: params.Parallelism,
    dkLen: params.DKLen,
  });
}

/**
 * Derive the VaultKey, using a module Worker when one is available so a ~1 s
 * derivation does not freeze the UI. Falls back to synchronous derivation when
 * Workers are unavailable (Node, SSR, restricted contexts).
 */
export async function deriveVaultKey(unlockSecret, salt, params = ARGON2_PARAMS) {
  // MZ-P2-002: reject out-of-bounds params BEFORE derivation — including before
  // dispatching to the Worker, so a malicious record cannot exhaust memory
  // there either.
  assertKdfParamsWithinBounds(params);
  const pwd = typeof unlockSecret === 'string' ? new TextEncoder().encode(unlockSecret) : unlockSecret;

  if (typeof window !== 'undefined' && typeof Worker !== 'undefined') {
    try {
      return await new Promise((resolve, reject) => {
        const w = new Worker(new URL('./argon2Worker.js', import.meta.url), { type: 'module' });
        const timer = setTimeout(() => {
          w.terminate();
          reject(new Error('vault worker timeout'));
        }, 20000);
        w.onmessage = (e) => {
          clearTimeout(timer);
          w.terminate();
          if (e.data?.ok) resolve(new Uint8Array(e.data.key));
          else reject(new Error(e.data?.error || 'worker derivation failed'));
        };
        w.onerror = (err) => {
          clearTimeout(timer);
          w.terminate();
          reject(err instanceof Error ? err : new Error('worker error'));
        };
        w.postMessage({
          pwd,
          salt,
          m: params.MemoryCost,
          t: params.TimeCost,
          p: params.Parallelism,
          dkLen: params.DKLen,
        });
      });
    } catch {
      // Worker unavailable in this environment — derive inline instead.
    }
  }

  return deriveVaultKeySync(pwd, salt, params);
}

// ------------------------------------------------------------
// Identity serialization for at-rest storage
// ------------------------------------------------------------

function u32(n) {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n, false);
  return b;
}

/** Length-prefixed binary encoding of the secret identity material. */
export function serializeIdentitySecret(identity) {
  const parts = [
    identity.identityId,
    identity.mldsaPublicKey,
    identity.mldsaSecretKey,
    identity.slhPublicKey,
    identity.slhSecretKey,
  ];
  let total = 4; // keyGeneration
  for (const p of parts) total += 4 + p.length;

  const out = new Uint8Array(total);
  let o = 0;
  out.set(u32(identity.keyGeneration || 1), o); o += 4;
  for (const p of parts) {
    out.set(u32(p.length), o); o += 4;
    out.set(p, o); o += p.length;
  }
  return out;
}

export function deserializeIdentitySecret(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let o = 0;
  const keyGeneration = view.getUint32(o, false); o += 4;
  const read = () => {
    if (o + 4 > bytes.length) throw new Error('vault: truncated identity record');
    const len = view.getUint32(o, false); o += 4;
    if (o + len > bytes.length) throw new Error('vault: truncated identity field');
    const v = bytes.slice(o, o + len); o += len;
    return v;
  };
  const identityId = read();
  const mldsaPublicKey = read();
  const mldsaSecretKey = read();
  const slhPublicKey = read();
  const slhSecretKey = read();
  return { identityId, mldsaPublicKey, mldsaSecretKey, slhPublicKey, slhSecretKey, keyGeneration };
}

// ------------------------------------------------------------
// Vault sealing / opening (pure, storage-independent)
// ------------------------------------------------------------

/**
 * Seal an identity into a versioned vault record. All KDF parameters travel
 * with the record (correction #14).
 */
export async function sealVault(identity, unlockSecret) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const nonce = crypto.getRandomValues(new Uint8Array(24));
  const vaultKey = await deriveVaultKey(unlockSecret, salt);

  const plaintext = serializeIdentitySecret(identity);
  // AAD binds the record's own metadata so parameters cannot be swapped.
  const aad = new TextEncoder().encode(
    `muvlk-vault|${VAULT_FORMAT_VERSION}|${ARGON2_PARAMS.KDFVersion}|${ARGON2_PARAMS.MemoryCost}|${ARGON2_PARAMS.TimeCost}|${ARGON2_PARAMS.Parallelism}|${ARGON2_PARAMS.DKLen}`
  );
  const ciphertext = xchacha20poly1305(vaultKey, nonce, aad).encrypt(plaintext);

  vaultKey.fill(0);
  plaintext.fill(0);

  return {
    FormatVersion: VAULT_FORMAT_VERSION,
    KDF: { ...ARGON2_PARAMS, Salt: Array.from(salt) },
    Nonce: Array.from(nonce),
    Ciphertext: Array.from(ciphertext),
    CreatedAt: Date.now(),
  };
}

/**
 * Open a vault record with the unlock secret. Throws on a wrong secret
 * (Poly1305 tag mismatch) or a tampered record.
 */
export async function openVault(record, unlockSecret) {
  if (!record || record.FormatVersion !== VAULT_FORMAT_VERSION) {
    throw new Error(`vault: unsupported format version ${record?.FormatVersion}`);
  }
  const kdf = record.KDF;
  if (!kdf || kdf.algorithm !== 'argon2id') throw new Error('vault: unsupported KDF');

  // MZ-P2-002: validate the record's KDF parameters at the parse boundary,
  // before allocating anything or deriving. Rejects DoS records fail-closed.
  assertKdfParamsWithinBounds(kdf);

  const salt = new Uint8Array(kdf.Salt);
  const nonce = new Uint8Array(record.Nonce);
  const ciphertext = new Uint8Array(record.Ciphertext);

  // Derive with the parameters STORED IN THE RECORD, not current defaults.
  const vaultKey = await deriveVaultKey(unlockSecret, salt, kdf);

  const aad = new TextEncoder().encode(
    `muvlk-vault|${record.FormatVersion}|${kdf.KDFVersion}|${kdf.MemoryCost}|${kdf.TimeCost}|${kdf.Parallelism}|${kdf.DKLen}`
  );

  let plaintext;
  try {
    plaintext = xchacha20poly1305(vaultKey, nonce, aad).decrypt(ciphertext);
  } finally {
    vaultKey.fill(0);
  }

  const identity = deserializeIdentitySecret(plaintext);
  plaintext.fill(0);
  return identity;
}

// ------------------------------------------------------------
// IndexedDB persistence
// ------------------------------------------------------------

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
  });
}

export async function persistVaultRecord(record) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).put(record, VAULT_STORAGE_KEY);
    tx.oncomplete = () => { db.close(); resolve(true); };
    tx.onerror = () => { db.close(); reject(tx.error || new Error('vault persist failed')); };
  });
}

export async function loadVaultRecord() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readonly');
    const req = tx.objectStore(DB_STORE).get(VAULT_STORAGE_KEY);
    req.onsuccess = () => { db.close(); resolve(req.result || null); };
    req.onerror = () => { db.close(); reject(req.error || new Error('vault load failed')); };
  });
}

export async function deleteVaultRecord() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).delete(VAULT_STORAGE_KEY);
    tx.oncomplete = () => { db.close(); resolve(true); };
    tx.onerror = () => { db.close(); reject(tx.error || new Error('vault delete failed')); };
  });
}

// ------------------------------------------------------------
// Vault lifecycle
// ------------------------------------------------------------

export class IdentityVault {
  constructor() {
    this.record = null;
    this.identity = null; // decrypted secret material, in memory only while unlocked
  }

  get isUnlocked() {
    return this.identity !== null;
  }

  /** Create a brand-new identity and seal it. Slow (SLH keygen + Argon2id). */
  async create(unlockSecret) {
    const identity = generateIdentity();
    this.record = await sealVault(identity, unlockSecret);
    this.identity = identity;
    try {
      await persistVaultRecord(this.record);
    } catch {
      // Storage unavailable (private mode, blocked site data) — the vault still
      // works for this session; the caller decides whether to warn.
    }
    return identity;
  }

  /** Load the persisted record without unlocking it. */
  async load() {
    this.record = await loadVaultRecord();
    return this.record;
  }

  async unlock(unlockSecret) {
    if (!this.record) await this.load();
    if (!this.record) throw new Error('vault: no stored identity');
    this.identity = await openVault(this.record, unlockSecret);
    return this.identity;
  }

  /** Wipe decrypted key material from memory. */
  lock() {
    if (this.identity) {
      for (const k of ['mldsaSecretKey', 'slhSecretKey', 'mldsaPublicKey', 'slhPublicKey', 'identityId']) {
        const buf = this.identity[k];
        if (buf instanceof Uint8Array) buf.fill(0);
      }
      this.identity = null;
    }
  }

  /**
   * Rotate the stored identity. The new certificate must be authorized by the
   * previous key — see identity.rotateIdentity / verifyRotation. The old
   * identity is kept in the returned chain entry so the authorization
   * signature can be produced and shipped to peers.
   */
  async rotate(unlockSecret) {
    if (!this.isUnlocked) throw new Error('vault: unlock before rotating');
    const { rotateIdentity } = await import('./identity.js');
    const previous = this.identity;
    const result = rotateIdentity(previous);

    this.record = await sealVault(result.identity, unlockSecret);
    this.identity = result.identity;
    try {
      await persistVaultRecord(this.record);
    } catch {
      // Non-fatal, as in create().
    }

    return result; // { identity, signedCert, rotationAuthorization, previousIdentityKeyHash }
  }
}
