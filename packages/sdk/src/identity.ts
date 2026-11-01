import sodium from 'libsodium-wrappers';
import { check, decode, encode, id, object, origin, peerId, sessionId, SdkError } from './validation.js';
import type { ApprovedDevice, Enrollment } from './types.js';
import type { VaultScopeV1 } from './storageTypes.js';
import { backupEnrollment, deviceFingerprint, openEncryptionBackup, sealEncryptionBackup } from './recovery.js';
import type { EncryptedDeviceBackupV1 } from './recovery.js';

export interface WrappedIdentityV1 {
  version: 1; scope: VaultScopeV1; enrollment: Enrollment; signingKey: CryptoKey;
  nonce: string; ciphertext: string;
}

export class DeviceIdentity {
  readonly enrollment: Readonly<Enrollment>;
  #signingKey: CryptoKey | undefined;
  #encryptionKey: Uint8Array | undefined;
  #historical: Enrollment[];
  private constructor(enrollment: Enrollment, signingKey: CryptoKey, encryptionKey: Uint8Array, historical: Enrollment[] = []) {
    this.enrollment = Object.freeze(enrollment);
    this.#signingKey = signingKey; this.#encryptionKey = encryptionKey;
    this.#historical = historical;
  }
  static async generate(participantId: string, deviceId: string, browserOrigin: string): Promise<DeviceIdentity> {
    await sodium.ready;
    check(id(participantId) && id(deviceId)); origin(browserOrigin);
    const signing = await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify']) as CryptoKeyPair;
    const encryption = sodium.crypto_box_keypair();
    return new DeviceIdentity({ participantId, deviceId, origin: browserOrigin,
      authenticationPublicKey: encode(new Uint8Array(await crypto.subtle.exportKey('raw', signing.publicKey))),
      encryptionPublicKey: encode(encryption.publicKey) }, signing.privateKey, encryption.privateKey);
  }
  async signProof(bytes: Uint8Array): Promise<string> {
    check(this.#signingKey, 'identity_destroyed');
    return encode(new Uint8Array(await crypto.subtle.sign('Ed25519', this.#signingKey, new Uint8Array(bytes))));
  }
  fingerprint(appId: string): Promise<string> { return deviceFingerprint(appId, this.enrollment); }
  box(plaintext: Uint8Array, nonce: Uint8Array, recipientPublicKey: string): Uint8Array {
    check(this.#encryptionKey, 'identity_destroyed');
    return sodium.crypto_box_easy(plaintext, nonce, decode(recipientPublicKey, 32), this.#encryptionKey);
  }
  open(ciphertext: Uint8Array, nonce: Uint8Array, senderPublicKey: string): Uint8Array {
    check(this.#encryptionKey, 'identity_destroyed');
    return sodium.crypto_box_open_easy(ciphertext, nonce, decode(senderPublicKey, 32), this.#encryptionKey);
  }
  async wrapForVault(key: CryptoKey, scope: VaultScopeV1, pins: IdentityPins): Promise<WrappedIdentityV1> {
    check(this.#signingKey && this.#encryptionKey, 'identity_destroyed');
    const nonce = crypto.getRandomValues(new Uint8Array(12));
    const aad = new TextEncoder().encode(JSON.stringify(['muvlk-device-vault-v1', scope, this.enrollment]));
    const bytes = new TextEncoder().encode(JSON.stringify({ encryptionKey: encode(this.#encryptionKey), pins: pins.snapshot(), historical: this.#historical }));
    try {
      return { version: 1, scope, enrollment: { ...this.enrollment }, signingKey: this.#signingKey,
        nonce: encode(nonce), ciphertext: encode(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: aad }, key, bytes))) };
    } finally { sodium.memzero(bytes); }
  }
  static async restoreVault(record: WrappedIdentityV1, key: CryptoKey, scope: VaultScopeV1): Promise<{ identity: DeviceIdentity; pins: IdentityPins }> {
    await sodium.ready;
    check(record.version === 1 && JSON.stringify(record.scope) === JSON.stringify(scope), 'vault_scope');
    const e = record.enrollment;
    backupEnrollment(e);
    check(e.participantId === scope.participantId && e.deviceId === scope.deviceId && e.origin === scope.origin, 'vault_scope');
    check(record.signingKey instanceof CryptoKey && !record.signingKey.extractable && record.signingKey.type === 'private' && record.signingKey.algorithm.name === 'Ed25519' && record.signingKey.usages.length === 1 && record.signingKey.usages[0] === 'sign', 'vault_corrupt');
    check(typeof record.ciphertext === 'string' && record.ciphertext.length <= 1048576, 'vault_corrupt');
    const aad = new TextEncoder().encode(JSON.stringify(['muvlk-device-vault-v1', scope, e]));
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(decode(record.nonce, 12)), additionalData: aad }, key, new Uint8Array(decode(record.ciphertext))));
    let encryptionKey: Uint8Array | undefined;
    try {
      const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plain));
      object(value, Object.hasOwn(value, 'historical') ? ['encryptionKey', 'pins', 'historical'] : ['encryptionKey', 'pins']);
      encryptionKey = decode(value.encryptionKey, 32);
      check(encode(sodium.crypto_scalarmult_base(encryptionKey)) === e.encryptionPublicKey, 'vault_corrupt');
      const publicSigning = await crypto.subtle.importKey('raw', new Uint8Array(decode(e.authenticationPublicKey, 32)), 'Ed25519', false, ['verify']);
      const challenge = crypto.getRandomValues(new Uint8Array(32));
      check(await crypto.subtle.verify('Ed25519', publicSigning, await crypto.subtle.sign('Ed25519', record.signingKey, challenge), challenge), 'vault_corrupt');
      const historical = DeviceIdentity.#history(value.historical ?? [], e);
      const pins = IdentityPins.restore(value.pins), identity = new DeviceIdentity({ ...e }, record.signingKey, encryptionKey, historical);
      encryptionKey = undefined; return { identity, pins };
    } finally { sodium.memzero(plain); if (encryptionKey) sodium.memzero(encryptionKey); }
  }
  static #history(value: unknown, enrollment: Enrollment): Enrollment[] {
    check(Array.isArray(value) && value.length <= 16, 'backup_format');
    const seen = new Set<string>();
    return value.map(entry => {
      backupEnrollment(entry);
      check(entry.participantId === enrollment.participantId && entry.deviceId === enrollment.deviceId && entry.origin === enrollment.origin && entry.encryptionPublicKey === enrollment.encryptionPublicKey, 'backup_key');
      check(!seen.has(entry.authenticationPublicKey), 'backup_format'); seen.add(entry.authenticationPublicKey);
      return { ...entry };
    });
  }
  matchesHistoryRecipient(enrollment: Enrollment): boolean {
    check(this.#encryptionKey && this.#signingKey, 'identity_destroyed');
    const tuple = (e: Enrollment) => JSON.stringify([e.participantId, e.deviceId, e.origin, e.authenticationPublicKey, e.encryptionPublicKey]);
    return [this.enrollment, ...this.#historical].some(e => tuple(e) === tuple(enrollment));
  }
  async exportEncryptedBackup(scope: VaultScopeV1, pins: IdentityPins, password: string): Promise<EncryptedDeviceBackupV1> {
    check(this.#encryptionKey && this.#signingKey, 'identity_destroyed');
    const encryptionKey = this.#encryptionKey;
    const plaintext = new TextEncoder().encode(JSON.stringify({ version: 1, encryptionKey: encode(this.#encryptionKey), pins: pins.snapshot(), historical: this.#historical }));
    try {
      const backup = await sealEncryptionBackup(scope, this.enrollment, plaintext, password);
      check(this.#encryptionKey === encryptionKey && this.#signingKey, 'identity_destroyed'); return backup;
    }
    finally { sodium.memzero(plaintext); }
  }
  static async importEncryptedBackup(input: unknown, password: string, scope: VaultScopeV1): Promise<{ identity: DeviceIdentity; pins: IdentityPins }> {
    const { backup, plaintext } = await openEncryptionBackup(input, password, scope);
    let encryptionKey: Uint8Array | undefined;
    try {
      const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plaintext));
      check(value.version === 1 && Object.keys(value).length === 4 && ['version', 'encryptionKey', 'pins', 'historical'].every(field => Object.hasOwn(value, field)), 'backup_format');
      encryptionKey = decode(value.encryptionKey, 32);
      check(encode(sodium.crypto_scalarmult_base(encryptionKey)) === backup.enrollment.encryptionPublicKey, 'backup_key');
      const pins = IdentityPins.restore(value.pins), historical = DeviceIdentity.#history(value.historical, backup.enrollment);
      if (!historical.some(e => e.authenticationPublicKey === backup.enrollment.authenticationPublicKey)) historical.push({ ...backup.enrollment });
      check(historical.length <= 16, 'backup_capacity');
      const signing = await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify']) as CryptoKeyPair;
      const enrollment = { participantId: scope.participantId, deviceId: scope.deviceId, origin: scope.origin,
        authenticationPublicKey: encode(new Uint8Array(await crypto.subtle.exportKey('raw', signing.publicKey))), encryptionPublicKey: backup.enrollment.encryptionPublicKey };
      pins.allowReenrollment(scope.appId, scope.participantId, scope.deviceId);
      const identity = new DeviceIdentity(enrollment, signing.privateKey, encryptionKey, historical); encryptionKey = undefined;
      return { identity, pins };
    } finally { sodium.memzero(plaintext); if (encryptionKey) sodium.memzero(encryptionKey); }
  }
  destroy(): void {
    if (this.#encryptionKey) sodium.memzero(this.#encryptionKey);
    this.#encryptionKey = undefined; this.#signingKey = undefined;
    this.#historical = [];
  }
}

export class IdentityPins {
  #pins = new Map<string, string>();
  verify(appId: string, device: ApprovedDevice): void {
    IdentityPins.#scope(appId); backupEnrollment({ participantId: device.participantId, deviceId: device.deviceId, origin: device.origin, authenticationPublicKey: device.authenticationPublicKey, encryptionPublicKey: device.encryptionPublicKey });
    const key = JSON.stringify([appId, device.participantId, device.deviceId]);
    const value = JSON.stringify([device.authenticationPublicKey, device.encryptionPublicKey, device.origin]);
    const previous = this.#pins.get(key);
    if (previous && previous !== value) throw new SdkError('key_changed', 'An approved device key changed; explicit re-enrollment is required.');
    check(previous || this.#pins.size < 4096, 'pin_capacity');
    this.#pins.set(key, value);
  }
  allowReenrollment(appId: string, participantId: string, deviceId: string): void {
    IdentityPins.#scope(appId); check(id(participantId) && id(deviceId), 'invalid_data');
    this.#pins.delete(JSON.stringify([appId, participantId, deviceId]));
  }
  clear(): void { this.#pins.clear(); }
  snapshot(): [string, string][] { return [...this.#pins]; }
  static #scope(appId: unknown): void {
    check(typeof appId === 'string', 'vault_corrupt');
    const parts = appId.split(':');
    check(id(appId) || (parts.length === 4 && id(parts[0]) && parts[1] === 'history' && sessionId(parts[2]) && peerId(parts[3])), 'vault_corrupt');
  }
  static restore(entries: unknown): IdentityPins {
    check(Array.isArray(entries) && entries.length <= 4096, 'vault_corrupt');
    const pins = new IdentityPins();
    for (const entry of entries) {
      check(Array.isArray(entry) && entry.length === 2 && entry.every(item => typeof item === 'string' && item.length <= 1024), 'vault_corrupt');
      let scope: unknown, value: unknown;
      try { scope = JSON.parse(entry[0]); value = JSON.parse(entry[1]); } catch { throw new SdkError('vault_corrupt', 'Stored device pins are invalid.'); }
      check(Array.isArray(scope) && scope.length === 3 && id(scope[1]) && id(scope[2]), 'vault_corrupt'); IdentityPins.#scope(scope[0]);
      check(Array.isArray(value) && value.length === 3 && typeof value[2] === 'string', 'vault_corrupt');
      decode(value[0], 32); decode(value[1], 32); origin(value[2]);
      check(JSON.stringify(scope) === entry[0] && JSON.stringify(value) === entry[1], 'vault_corrupt');
      check(!pins.#pins.has(entry[0]), 'vault_corrupt'); pins.#pins.set(entry[0], entry[1]);
    }
    return pins;
  }
}
