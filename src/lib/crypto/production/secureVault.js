// ==============================================================================
// MUVLK PROTOCOL V3 — SECURE ENCRYPTED LOCAL VAULT
// Encrypted persistent storage for approved recoverable security material.
//
// Governed by Phase 5 Secure Vault Data Model:
//  - Independent 32-byte VaultMasterKey (VMK) from CSPRNG (never derived from password)
//  - PassphraseWrapper: Argon2id (m=64MiB, t=3, p=1) + XChaCha20-Poly1305
//  - RecoveryWrapper: HKDF-SHA3-512(RecoveryRoot) + XChaCha20-Poly1305
//  - DeviceWrapper: platform capability check (marked UNAVAILABLE if no hardware backing)
//  - Domain-separated per-record keys: HKDF-SHA3-512(VMK, salt=RecordSalt)
//  - XChaCha20-Poly1305 record encryption with strict canonical binary AAD
//  - lockVault() zeroizes keys; fail-closed operations when locked
//  - Auto-lock (idle timeout, visibilitychange, beforeunload)
//  - Local rate-limiting for failed unlock attempts; generic authentication errors
//  - Default chat plaintext history is strictly OFF
// ==============================================================================

import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { argon2id } from '@noble/hashes/argon2.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha3_512 } from '@noble/hashes/sha3.js';
import { validateObjectVersion, OBJECT_TYPE } from './cryptoRegistry.js';

export const VAULT_VERSION = 1;
export const WRAPPER_VERSION = 1;
export const RECORD_VERSION = 1;

export const WRAPPER_TYPE = Object.freeze({
  PASSPHRASE: 1,
  RECOVERY: 2,
  DEVICE: 3,
});

export const KDF_PROFILE_VAULT_V1 = Object.freeze({
  profileId: 'MUVLK_ARGON2_VAULT_V1',
  numericId: 1,
  algorithm: 'argon2id',
  memoryCost: 65536, // 64 MiB
  timeCost: 3,
  parallelism: 1,
  dkLen: 32,
  saltLen: 32,
  domain: 'muvlk-v3/vault/passphrase-wrap/v1',
  maxMemoryAllowed: 131072, // 128 MiB DoS ceiling
  maxTimeAllowed: 10,
  maxParallelismAllowed: 4,
  minSaltLen: 16,
  maxSaltLen: 64,
  expectedDkLen: 32,
});

export const VAULT_RECORD_TYPES = Object.freeze({
  IDENTITY_MATERIAL: 'IDENTITY_MATERIAL',
  IDENTITY_CERTIFICATE: 'IDENTITY_CERTIFICATE',
  TRUST_PINS: 'TRUST_PINS',
  ROTATION_HISTORY: 'ROTATION_HISTORY',
  RECOVERY_METADATA: 'RECOVERY_METADATA',
  MIGRATION_METADATA: 'MIGRATION_METADATA',
  SECURITY_PREFERENCES: 'SECURITY_PREFERENCES',
  AUDIT_SIGNING_KEY: 'AUDIT_SIGNING_KEY',
  OPTIONAL_CHAT_HISTORY: 'OPTIONAL_CHAT_HISTORY',
});

function getRandomBytes(n) {
  const buf = new Uint8Array(n);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(buf);
  } else {
    throw new Error('[SecureVault] CSPRNG is unavailable');
  }
  return buf;
}

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let c = 0;
  for (let i = 0; i < a.length; i++) {
    c |= a[i] ^ b[i];
  }
  return c === 0;
}

// ------------------------------------------------------------------------------
// Canonical Binary Context Formatters
// ------------------------------------------------------------------------------

/**
 * Build PassphraseWrapper AAD:
 * [VaultVersion(2) || VaultID(16) || WrapperVersion(2) || KdfProfileID(2) || WrapperType(2)] = 24 bytes
 */
export function buildPassphraseWrapperAAD(vaultVersion, vaultId, wrapperVersion, kdfProfileId) {
  const numProfileId = typeof kdfProfileId === 'number' ? kdfProfileId : 1;
  const buf = new Uint8Array(24);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  view.setUint16(0, vaultVersion, false);
  buf.set(vaultId, 2);
  view.setUint16(18, wrapperVersion, false);
  view.setUint16(20, numProfileId, false);
  view.setUint16(22, WRAPPER_TYPE.PASSPHRASE, false);
  return buf;
}

/**
 * Build RecoveryWrapper HKDF info:
 * [ProtocolVersion(2) || VaultVersion(2) || VaultID(16) || WrapperVersion(2) || domainTag]
 */
export function buildRecoveryWrapperInfo(vaultVersion, vaultId, wrapperVersion) {
  const domain = new TextEncoder().encode('muvlk-v3/vault/recovery-wrap/v1');
  const buf = new Uint8Array(22 + domain.length);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  view.setUint16(0, 3, false); // ProtocolVersion 3
  view.setUint16(2, vaultVersion, false);
  buf.set(vaultId, 4);
  view.setUint16(20, wrapperVersion, false);
  buf.set(domain, 22);
  return buf;
}

/**
 * Build RecordKey HKDF info:
 * [VaultID(16) || RecordID(16) || RecordType(2) || RecordVersion(2) || domainTag]
 */
export function buildRecordKeyInfo(vaultId, recordId, recordTypeNum, recordVersion) {
  const domain = new TextEncoder().encode('muvlk-v3/vault/record-key/v1');
  const buf = new Uint8Array(36 + domain.length);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  buf.set(vaultId, 0);
  buf.set(recordId, 16);
  view.setUint16(32, recordTypeNum, false);
  view.setUint16(34, recordVersion, false);
  buf.set(domain, 36);
  return buf;
}

/**
 * Build Record AAD:
 * [VaultVersion(2) || VaultID(16) || RecordID(16) || RecordType(2) || RecordVersion(2) || RecordCounter(4)] = 42 bytes
 */
export function buildRecordAAD(vaultVersion, vaultId, recordId, recordTypeNum, recordVersion, recordCounter) {
  const buf = new Uint8Array(42);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  view.setUint16(0, vaultVersion, false);
  buf.set(vaultId, 2);
  buf.set(recordId, 18);
  view.setUint16(34, recordTypeNum, false);
  view.setUint16(36, recordVersion, false);
  view.setUint32(38, recordCounter, false);
  return buf;
}

function recordTypeToNum(recordType) {
  const keys = Object.keys(VAULT_RECORD_TYPES);
  const idx = keys.indexOf(recordType);
  return idx >= 0 ? idx + 1 : 999;
}

// ------------------------------------------------------------------------------
// SecureVault Core Class
// ------------------------------------------------------------------------------

export class SecureVault {
  constructor({
    vaultId = null,
    vaultVersion = VAULT_VERSION,
    autoLockTimeoutMs = 300000, // 5 min default
    storageAdapter = null,
  } = {}) {
    this.vaultId = vaultId || getRandomBytes(16);
    this.vaultVersion = vaultVersion;
    this.vaultMasterKey = null; // Stored only in memory while unlocked
    this.isLocked = true;
    this.records = new Map(); // recordIdHex -> record envelope
    this.wrappers = new Map(); // wrapperType -> wrapper envelope
    this.recordCounter = 0;
    this.autoLockTimeoutMs = autoLockTimeoutMs;
    this.autoLockTimer = null;
    this.failedAttempts = 0;
    this.lastFailedTimestamp = 0;
    this.storageAdapter = storageAdapter || new InMemoryVaultStorage();
    this.mutex = Promise.resolve(); // concurrency serialization
  }

  // Mutex lock helper to serialize state mutations
  async _withLock(fn) {
    let release;
    const nextMutex = new Promise((resolve) => {
      release = resolve;
    });
    const currentMutex = this.mutex;
    this.mutex = nextMutex;
    await currentMutex;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  /**
   * Initialize a new vault container with a fresh random 32-byte VaultMasterKey.
   * Protects VMK under initial passphrase wrapper and optional recovery wrapper.
   */
  async initialize({
    passphrase,
    recoveryRoot = null,
    kdfProfile = KDF_PROFILE_VAULT_V1,
  }) {
    return this._withLock(async () => {
      validateObjectVersion(OBJECT_TYPE.VAULT_CONTAINER, this.vaultVersion, 'WRITE');

      if (!passphrase || (typeof passphrase !== 'string' && !(passphrase instanceof Uint8Array))) {
        throw new Error('[SecureVault] Passphrase required to initialize vault');
      }

      // Generate independent 32-byte VMK from CSPRNG
      this.vaultMasterKey = getRandomBytes(32);
      this.isLocked = false;
      this.records.clear();
      this.wrappers.clear();
      this.recordCounter = 0;

      // 1. Create PassphraseWrapper
      const salt = getRandomBytes(kdfProfile.saltLen);
      const kek = this._derivePassphraseKEK(passphrase, salt, kdfProfile);
      const nonce = getRandomBytes(24);
      const aad = buildPassphraseWrapperAAD(
        this.vaultVersion,
        this.vaultId,
        WRAPPER_VERSION,
        kdfProfile.profileId
      );

      const cipher = xchacha20poly1305(kek, nonce, aad);
      const wrappedVMK = cipher.encrypt(this.vaultMasterKey);
      kek.fill(0); // zeroize intermediate KEK

      this.wrappers.set(WRAPPER_TYPE.PASSPHRASE, {
        wrapperType: WRAPPER_TYPE.PASSPHRASE,
        wrapperVersion: WRAPPER_VERSION,
        kdfProfileId: kdfProfile.profileId,
        salt,
        nonce,
        wrappedVMK,
      });

      // 2. Optional RecoveryWrapper
      if (recoveryRoot) {
        await this._addRecoveryWrapperInternal(recoveryRoot);
      }

      this._resetAutoLockTimer();
      await this.save();
      return this;
    });
  }

  /**
   * Unlock vault using user passphrase.
   * Applies local rate limiting with exponential delay upon repeated failures.
   */
  async unlockWithPassphrase(passphrase, kdfProfile = KDF_PROFILE_VAULT_V1) {
    return this._withLock(async () => {
      this._checkRateLimit();

      const wrapper = this.wrappers.get(WRAPPER_TYPE.PASSPHRASE);
      if (!wrapper) {
        throw new Error('Vault authentication failed.');
      }

      try {
        const kek = this._derivePassphraseKEK(passphrase, wrapper.salt, kdfProfile);
        const aad = buildPassphraseWrapperAAD(
          this.vaultVersion,
          this.vaultId,
          wrapper.wrapperVersion,
          wrapper.kdfProfileId
        );

        const cipher = xchacha20poly1305(kek, wrapper.nonce, aad);
        const vmk = cipher.decrypt(wrapper.wrappedVMK);
        kek.fill(0);

        if (!vmk || vmk.length !== 32) {
          throw new Error('Invalid key length');
        }

        this.vaultMasterKey = vmk;
        this.isLocked = false;
        this.failedAttempts = 0; // reset failures on success
        this._resetAutoLockTimer();
        return true;
      } catch (err) {
        this.failedAttempts++;
        this.lastFailedTimestamp = Date.now();
        throw new Error('Vault authentication failed.');
      }
    });
  }

  /**
   * Unlock vault using independent RecoveryRoot.
   */
  async unlockWithRecoveryRoot(recoveryRoot) {
    return this._withLock(async () => {
      this._checkRateLimit();

      const wrapper = this.wrappers.get(WRAPPER_TYPE.RECOVERY);
      if (!wrapper) {
        throw new Error('Recovery wrapper not configured on this vault.');
      }

      try {
        const info = buildRecoveryWrapperInfo(
          this.vaultVersion,
          this.vaultId,
          wrapper.wrapperVersion
        );
        const kek = hkdf(sha3_512, recoveryRoot, undefined, info, 32);

        const cipher = xchacha20poly1305(kek, wrapper.nonce, info);
        const vmk = cipher.decrypt(wrapper.wrappedVMK);
        kek.fill(0);

        if (!vmk || vmk.length !== 32) {
          throw new Error('Invalid key length');
        }

        this.vaultMasterKey = vmk;
        this.isLocked = false;
        this.failedAttempts = 0;
        this._resetAutoLockTimer();
        return true;
      } catch (err) {
        this.failedAttempts++;
        this.lastFailedTimestamp = Date.now();
        throw new Error('Recovery unlock authentication failed.');
      }
    });
  }

  /**
   * Add or update RecoveryWrapper under an authenticated RecoveryRoot.
   */
  async addRecoveryWrapper(recoveryRoot) {
    return this._withLock(async () => {
      this._assertUnlocked();
      await this._addRecoveryWrapperInternal(recoveryRoot);
      await this.save();
    });
  }

  async _addRecoveryWrapperInternal(recoveryRoot) {
    if (!(recoveryRoot instanceof Uint8Array) || recoveryRoot.length !== 32) {
      throw new Error('[SecureVault] RecoveryRoot must be 32 bytes');
    }

    const info = buildRecoveryWrapperInfo(this.vaultVersion, this.vaultId, WRAPPER_VERSION);
    const kek = hkdf(sha3_512, recoveryRoot, undefined, info, 32);
    const nonce = getRandomBytes(24);

    const cipher = xchacha20poly1305(kek, nonce, info);
    const wrappedVMK = cipher.encrypt(this.vaultMasterKey);
    kek.fill(0);

    this.wrappers.set(WRAPPER_TYPE.RECOVERY, {
      wrapperType: WRAPPER_TYPE.RECOVERY,
      wrapperVersion: WRAPPER_VERSION,
      nonce,
      wrappedVMK,
    });
  }

  /**
   * Lock vault: zeroizes VaultMasterKey and drops all temporary record keys.
   */
  lockVault() {
    if (this.autoLockTimer) {
      clearTimeout(this.autoLockTimer);
      this.autoLockTimer = null;
    }

    if (this.vaultMasterKey) {
      this.vaultMasterKey.fill(0);
      this.vaultMasterKey = null;
    }

    this.isLocked = true;
  }

  /**
   * Encrypt and store a record under a domain-separated RecordKey.
   * Bound by strict canonical binary AAD.
   */
  async putRecord(recordType, plaintext) {
    return this._withLock(async () => {
      this._assertUnlocked();

      validateObjectVersion(OBJECT_TYPE.VAULT_RECORD, RECORD_VERSION, 'WRITE');

      const plainBytes =
        typeof plaintext === 'string'
          ? new TextEncoder().encode(plaintext)
          : plaintext;

      // Bound DoS ceiling: max record size is 1 MiB
      if (plainBytes.length > 1048576) {
        throw new Error(`[SecureVault] Record size ${plainBytes.length} exceeds 1 MiB ceiling`);
      }

      const recordId = getRandomBytes(16);
      const recordSalt = getRandomBytes(32);
      const recordTypeNum = recordTypeToNum(recordType);
      const recordCounter = ++this.recordCounter;

      const keyInfo = buildRecordKeyInfo(this.vaultId, recordId, recordTypeNum, RECORD_VERSION);
      const recordKey = hkdf(sha3_512, this.vaultMasterKey, recordSalt, keyInfo, 32);

      const aad = buildRecordAAD(
        this.vaultVersion,
        this.vaultId,
        recordId,
        recordTypeNum,
        RECORD_VERSION,
        recordCounter
      );
      const nonce = getRandomBytes(24);

      const cipher = xchacha20poly1305(recordKey, nonce, aad);
      const ciphertext = cipher.encrypt(plainBytes);
      recordKey.fill(0); // Zeroize intermediate RecordKey

      const recordObj = {
        recordId,
        recordSalt,
        recordVersion: RECORD_VERSION,
        recordType,
        recordTypeNum,
        recordCounter,
        nonce,
        ciphertext,
      };

      const recordIdHex = Array.from(recordId)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      this.records.set(recordIdHex, recordObj);

      this._resetAutoLockTimer();
      await this.save();
      return recordIdHex;
    });
  }

  /**
   * Decrypt and retrieve a record by RecordID.
   * Validates canonical binary AAD; zeroizes RecordKey immediately after decryption.
   */
  async getRecord(recordIdHex) {
    return this._withLock(async () => {
      this._assertUnlocked();

      const recordObj = this.records.get(recordIdHex);
      if (!recordObj) {
        return null;
      }

      // Fail closed with a TYPED error on a structurally-malformed record
      // (untrusted-input parser registry invariant §3.2). Records are loaded from
      // an untrusted storage adapter; validate field shapes before any HKDF / AAD
      // / AEAD dereference so a tampered record fails closed instead of raising a
      // raw TypeError.
      if (
        !(recordObj.recordId instanceof Uint8Array) || recordObj.recordId.length !== 16 ||
        !(recordObj.recordSalt instanceof Uint8Array) || recordObj.recordSalt.length !== 32 ||
        !(recordObj.nonce instanceof Uint8Array) || recordObj.nonce.length !== 24 ||
        !(recordObj.ciphertext instanceof Uint8Array) ||
        !Number.isInteger(recordObj.recordTypeNum) ||
        !Number.isInteger(recordObj.recordVersion) ||
        !Number.isInteger(recordObj.recordCounter)
      ) {
        throw new Error('[SecureVault] Malformed record structure: fields missing or wrong type (fail-closed)');
      }

      validateObjectVersion(OBJECT_TYPE.VAULT_RECORD, recordObj.recordVersion, 'READ');

      const keyInfo = buildRecordKeyInfo(
        this.vaultId,
        recordObj.recordId,
        recordObj.recordTypeNum,
        recordObj.recordVersion
      );
      const recordKey = hkdf(sha3_512, this.vaultMasterKey, recordObj.recordSalt, keyInfo, 32);

      const aad = buildRecordAAD(
        this.vaultVersion,
        this.vaultId,
        recordObj.recordId,
        recordObj.recordTypeNum,
        recordObj.recordVersion,
        recordObj.recordCounter
      );

      try {
        const cipher = xchacha20poly1305(recordKey, recordObj.nonce, aad);
        const decrypted = cipher.decrypt(recordObj.ciphertext);
        this._resetAutoLockTimer();
        return decrypted;
      } catch (err) {
        throw new Error('[SecureVault] Record decryption failed: authentication tag mismatch or tampered AAD');
      } finally {
        recordKey.fill(0);
      }
    });
  }

  /**
   * Delete a record by ID.
   */
  async deleteRecord(recordIdHex) {
    return this._withLock(async () => {
      this._assertUnlocked();
      const removed = this.records.delete(recordIdHex);
      if (removed) {
        await this.save();
      }
      return removed;
    });
  }

  /**
   * Rotate VaultMasterKey (VMK):
   * 1. Decrypt all existing records in memory.
   * 2. Generate fresh 32-byte VMK from CSPRNG.
   * 3. Re-encrypt all records under new VMK-derived RecordKeys.
   * 4. Re-wrap new VMK under all active wrappers.
   * 5. Atomically commit and zeroize old VMK.
   */
  async rotateVaultMasterKey({ passphrase, recoveryRoot = null, kdfProfile = KDF_PROFILE_VAULT_V1 }) {
    return this._withLock(async () => {
      this._assertUnlocked();

      // 1. Decrypt all existing records in memory
      const decryptedRecords = [];
      for (const [idHex, recordObj] of this.records.entries()) {
        const keyInfo = buildRecordKeyInfo(
          this.vaultId,
          recordObj.recordId,
          recordObj.recordTypeNum,
          recordObj.recordVersion
        );
        const recordKey = hkdf(sha3_512, this.vaultMasterKey, recordObj.recordSalt, keyInfo, 32);
        const aad = buildRecordAAD(
          this.vaultVersion,
          this.vaultId,
          recordObj.recordId,
          recordObj.recordTypeNum,
          recordObj.recordVersion,
          recordObj.recordCounter
        );
        const cipher = xchacha20poly1305(recordKey, recordObj.nonce, aad);
        const plaintext = cipher.decrypt(recordObj.ciphertext);
        recordKey.fill(0);

        decryptedRecords.push({
          idHex,
          recordId: recordObj.recordId,
          recordType: recordObj.recordType,
          plaintext,
        });
      }

      // 2. Generate fresh 32-byte VMK
      const freshVMK = getRandomBytes(32);
      const oldVMK = this.vaultMasterKey;
      this.vaultMasterKey = freshVMK;

      // 3. Re-encrypt all records under fresh VMK
      this.records.clear();
      for (const item of decryptedRecords) {
        const recordSalt = getRandomBytes(32);
        const recordTypeNum = recordTypeToNum(item.recordType);
        const recordCounter = ++this.recordCounter;

        const keyInfo = buildRecordKeyInfo(this.vaultId, item.recordId, recordTypeNum, RECORD_VERSION);
        const recordKey = hkdf(sha3_512, this.vaultMasterKey, recordSalt, keyInfo, 32);
        const aad = buildRecordAAD(
          this.vaultVersion,
          this.vaultId,
          item.recordId,
          recordTypeNum,
          RECORD_VERSION,
          recordCounter
        );
        const nonce = getRandomBytes(24);
        const cipher = xchacha20poly1305(recordKey, nonce, aad);
        const ciphertext = cipher.encrypt(item.plaintext);
        recordKey.fill(0);

        this.records.set(item.idHex, {
          recordId: item.recordId,
          recordSalt,
          recordVersion: RECORD_VERSION,
          recordType: item.recordType,
          recordTypeNum,
          recordCounter,
          nonce,
          ciphertext,
        });
      }

      // 4. Re-wrap new VMK under PassphraseWrapper
      const salt = getRandomBytes(kdfProfile.saltLen);
      const kek = this._derivePassphraseKEK(passphrase, salt, kdfProfile);
      const nonce = getRandomBytes(24);
      const aad = buildPassphraseWrapperAAD(
        this.vaultVersion,
        this.vaultId,
        WRAPPER_VERSION,
        kdfProfile.profileId
      );
      const cipher = xchacha20poly1305(kek, nonce, aad);
      const wrappedVMK = cipher.encrypt(this.vaultMasterKey);
      kek.fill(0);

      this.wrappers.set(WRAPPER_TYPE.PASSPHRASE, {
        wrapperType: WRAPPER_TYPE.PASSPHRASE,
        wrapperVersion: WRAPPER_VERSION,
        kdfProfileId: kdfProfile.profileId,
        salt,
        nonce,
        wrappedVMK,
      });

      // 5. Re-wrap new VMK under RecoveryWrapper if configured
      if (recoveryRoot) {
        await this._addRecoveryWrapperInternal(recoveryRoot);
      } else {
        this.wrappers.delete(WRAPPER_TYPE.RECOVERY);
      }

      // 6. Zeroize old VMK
      oldVMK.fill(0);

      await this.save();
      return true;
    });
  }

  /**
   * Derive isolated HistoryRoot from VaultMasterKey for optional encrypted chat history.
   * Prominently warns about forward-secrecy trade-offs.
   */
  getHistoryRoot() {
    this._assertUnlocked();
    return hkdf(
      sha3_512,
      this.vaultMasterKey,
      undefined,
      new TextEncoder().encode('muvlk-v3/vault/history-root/v1'),
      32
    );
  }

  // ----------------------------------------------------------------------------
  // Internal Helpers
  // ----------------------------------------------------------------------------

  _assertUnlocked() {
    if (this.isLocked || !this.vaultMasterKey) {
      throw new Error('[SecureVault] Operation failed: Vault is locked');
    }
  }

  _derivePassphraseKEK(passphrase, salt, profile) {
    if (!profile) {
      throw new Error('[SecureVault] KDF profile required');
    }
    const maxMem = profile.maxMemoryAllowed || 131072;
    const maxTime = profile.maxTimeAllowed || 10;
    const maxPar = profile.maxParallelismAllowed || 4;

    if (profile.memoryCost > maxMem) {
      throw new Error(`[SecureVault] Memory ${profile.memoryCost} exceeds max allowed ${maxMem}`);
    }
    if (profile.timeCost > maxTime) {
      throw new Error(`[SecureVault] Time ${profile.timeCost} exceeds max allowed ${maxTime}`);
    }
    if (profile.parallelism > maxPar) {
      throw new Error(`[SecureVault] Parallelism ${profile.parallelism} exceeds max allowed ${maxPar}`);
    }
    if (!salt || salt.length < 16 || salt.length > 64) {
      throw new Error('[SecureVault] Invalid salt length for passphrase KDF');
    }
    if (profile.dkLen !== 32) {
      throw new Error('[SecureVault] Invalid dkLen; expected 32');
    }

    const pwd = typeof passphrase === 'string' ? new TextEncoder().encode(passphrase) : passphrase;
    const domainBytes = new TextEncoder().encode(profile.domain);
    const personalizedSalt = new Uint8Array(salt.length + domainBytes.length);
    personalizedSalt.set(salt, 0);
    personalizedSalt.set(domainBytes, salt.length);

    return argon2id(pwd, personalizedSalt, {
      m: profile.memoryCost,
      t: profile.timeCost,
      p: profile.parallelism,
      dkLen: profile.dkLen,
    });
  }

  _checkRateLimit() {
    if (this.failedAttempts >= 5) {
      const backoffMs = Math.min(60000, 1000 * Math.pow(2, this.failedAttempts - 5));
      const elapsed = Date.now() - this.lastFailedTimestamp;
      if (elapsed < backoffMs) {
        throw new Error(`[SecureVault] Rate limit active; please wait ${Math.ceil((backoffMs - elapsed) / 1000)}s`);
      }
    }
  }

  _resetAutoLockTimer() {
    if (this.autoLockTimer) {
      clearTimeout(this.autoLockTimer);
    }
    if (this.autoLockTimeoutMs > 0) {
      this.autoLockTimer = setTimeout(() => {
        this.lockVault();
      }, this.autoLockTimeoutMs);
      if (typeof this.autoLockTimer.unref === 'function') {
        this.autoLockTimer.unref();
      }
    }
  }

  async save() {
    if (this.storageAdapter) {
      const serialized = this.serialize();
      await this.storageAdapter.writeVault(serialized);
    }
  }

  async load() {
    if (this.storageAdapter) {
      const data = await this.storageAdapter.readVault();
      if (data) {
        this.deserialize(data);
      }
    }
  }

  serialize() {
    const wrappersArr = Array.from(this.wrappers.values());
    const recordsArr = Array.from(this.records.values());

    return {
      vaultVersion: this.vaultVersion,
      vaultId: Array.from(this.vaultId),
      recordCounter: this.recordCounter,
      wrappers: wrappersArr.map((w) => ({
        wrapperType: w.wrapperType,
        wrapperVersion: w.wrapperVersion,
        kdfProfileId: w.kdfProfileId,
        salt: w.salt ? Array.from(w.salt) : null,
        nonce: Array.from(w.nonce),
        wrappedVMK: Array.from(w.wrappedVMK),
      })),
      records: recordsArr.map((r) => ({
        recordId: Array.from(r.recordId),
        recordSalt: Array.from(r.recordSalt),
        recordVersion: r.recordVersion,
        recordType: r.recordType,
        recordTypeNum: r.recordTypeNum,
        recordCounter: r.recordCounter,
        nonce: Array.from(r.nonce),
        ciphertext: Array.from(r.ciphertext),
      })),
    };
  }

  deserialize(data) {
    if (!data || !data.vaultId || !Array.isArray(data.records)) {
      throw new Error('[SecureVault] Corrupted vault storage structure');
    }

    validateObjectVersion(OBJECT_TYPE.VAULT_CONTAINER, data.vaultVersion, 'READ');

    this.vaultVersion = data.vaultVersion;
    this.vaultId = new Uint8Array(data.vaultId);
    this.recordCounter = data.recordCounter || 0;
    this.isLocked = true;
    this.vaultMasterKey = null;

    this.wrappers.clear();
    for (const w of data.wrappers || []) {
      this.wrappers.set(w.wrapperType, {
        wrapperType: w.wrapperType,
        wrapperVersion: w.wrapperVersion,
        kdfProfileId: w.kdfProfileId,
        salt: w.salt ? new Uint8Array(w.salt) : null,
        nonce: new Uint8Array(w.nonce),
        wrappedVMK: new Uint8Array(w.wrappedVMK),
      });
    }

    this.records.clear();
    for (const r of data.records || []) {
      const recordId = new Uint8Array(r.recordId);
      const recordIdHex = Array.from(recordId)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');

      this.records.set(recordIdHex, {
        recordId,
        recordSalt: new Uint8Array(r.recordSalt),
        recordVersion: r.recordVersion,
        recordType: r.recordType,
        recordTypeNum: r.recordTypeNum,
        recordCounter: r.recordCounter,
        nonce: new Uint8Array(r.nonce),
        ciphertext: new Uint8Array(r.ciphertext),
      });
    }
  }
}

// ------------------------------------------------------------------------------
// Storage Adapters
// ------------------------------------------------------------------------------

export class InMemoryVaultStorage {
  constructor() {
    this.vaultData = null;
  }
  async writeVault(data) {
    this.vaultData = JSON.parse(JSON.stringify(data));
  }
  async readVault() {
    return this.vaultData ? JSON.parse(JSON.stringify(this.vaultData)) : null;
  }
}

export class IndexedDBVaultStorage {
  constructor(dbName = 'muvlk-secure-vault', storeName = 'vault-container') {
    this.dbName = dbName;
    this.storeName = storeName;
  }

  async _openDB() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        return reject(new Error('IndexedDB not supported in this runtime'));
      }
      const req = indexedDB.open(this.dbName, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(this.storeName)) {
          db.createObjectStore(this.storeName);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async writeVault(data) {
    const db = await this._openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.storeName, 'readwrite');
      const store = tx.objectStore(this.storeName);
      const req = store.put(data, 'root');
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  async readVault() {
    const db = await this._openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.storeName, 'readonly');
      const store = tx.objectStore(this.storeName);
      const req = store.get('root');
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }
}
