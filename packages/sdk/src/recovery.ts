import sodium from 'libsodium-wrappers';
import type { Enrollment } from './types.js';
import type { VaultScopeV1 } from './storageTypes.js';
import { check, decode, encode, id, object, origin, SdkError } from './validation.js';

export const BACKUP_MAX_BYTES = 1048576;
export interface EncryptedDeviceBackupV1 {
  version: 1; purpose: 'muvlk-encryption-backup-v1'; algorithm: 'AES-256-GCM';
  kdf: 'PBKDF2-HMAC-SHA-256'; iterations: 600000; createdAt: number;
  scope: VaultScopeV1; enrollment: Enrollment; salt: string; nonce: string; ciphertext: string;
}
export function backupEnrollment(value: unknown): asserts value is Enrollment {
  object(value, ['participantId', 'deviceId', 'origin', 'authenticationPublicKey', 'encryptionPublicKey']);
  check(id(value.participantId) && id(value.deviceId) && typeof value.origin === 'string', 'backup_scope'); origin(value.origin);
  check(!decode(value.authenticationPublicKey, 32).every(b => b === 0) && !decode(value.encryptionPublicKey, 32).every(b => b === 0), 'backup_key');
}
function scopeChecked(value: unknown): asserts value is VaultScopeV1 {
  object(value, ['version', 'appId', 'accountId', 'participantId', 'deviceId', 'origin']);
  check(value.version === 1 && [value.appId, value.accountId, value.participantId, value.deviceId].every(id) && typeof value.origin === 'string', 'backup_scope'); origin(value.origin);
}
function aad(backup: Omit<EncryptedDeviceBackupV1, 'ciphertext'>): Uint8Array {
  const { scope: s, enrollment: e } = backup;
  return new TextEncoder().encode(JSON.stringify([backup.version, backup.purpose, backup.algorithm, backup.kdf, backup.iterations, backup.createdAt,
    [s.version, s.appId, s.accountId, s.participantId, s.deviceId, s.origin], [e.participantId, e.deviceId, e.origin, e.authenticationPublicKey, e.encryptionPublicKey], backup.salt, backup.nonce]));
}
export async function backupWrappingKey(password: string, salt: string): Promise<CryptoKey> {
  check(typeof password === 'string' && password.length >= 12 && password.length <= 1024, 'backup_password');
  const bytes = new TextEncoder().encode(password);
  try {
    const material = await crypto.subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveKey']);
    return await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: new Uint8Array(decode(salt, 32)), iterations: 600000 }, material,
      { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  } finally { bytes.fill(0); }
}
export async function sealEncryptionBackup(scope: VaultScopeV1, enrollment: Enrollment, plaintext: Uint8Array, password: string): Promise<EncryptedDeviceBackupV1> {
  await sodium.ready; scopeChecked(scope); backupEnrollment(enrollment);
  check(enrollment.participantId === scope.participantId && enrollment.deviceId === scope.deviceId && enrollment.origin === scope.origin, 'backup_scope');
  const header: Omit<EncryptedDeviceBackupV1, 'ciphertext'> = { version: 1, purpose: 'muvlk-encryption-backup-v1', algorithm: 'AES-256-GCM', kdf: 'PBKDF2-HMAC-SHA-256', iterations: 600000,
    createdAt: Date.now(), scope: { ...scope }, enrollment: { ...enrollment }, salt: encode(crypto.getRandomValues(new Uint8Array(32))), nonce: encode(crypto.getRandomValues(new Uint8Array(12))) };
  check(plaintext instanceof Uint8Array && plaintext.length > 0 && plaintext.length <= BACKUP_MAX_BYTES / 2, 'backup_size');
  const bytes = new Uint8Array(plaintext);
  try {
    const key = await backupWrappingKey(password, header.salt);
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: new Uint8Array(decode(header.nonce, 12)), additionalData: new Uint8Array(aad(header)), tagLength: 128 }, key, bytes);
    const backup: EncryptedDeviceBackupV1 = { ...header, ciphertext: encode(new Uint8Array(ciphertext)) };
    check(new TextEncoder().encode(JSON.stringify(backup)).length <= BACKUP_MAX_BYTES, 'backup_size');
    return backup;
  } finally { sodium.memzero(bytes); }
}
export async function openEncryptionBackup(input: unknown, password: string, target: VaultScopeV1): Promise<{ backup: EncryptedDeviceBackupV1; plaintext: Uint8Array }> {
  // Snapshot before any async work so scope validation and decryption use one input.
  try { input = structuredClone(input); target = structuredClone(target); }
  catch { throw new SdkError('backup_format', 'Backup must contain serializable data.'); }
  scopeChecked(target);
  let serialized: string | undefined;
  try { serialized = JSON.stringify(input); } catch { throw new SdkError('backup_format', 'Backup must contain serializable data.'); }
  check(typeof serialized === 'string' && new TextEncoder().encode(serialized).length <= BACKUP_MAX_BYTES, 'backup_size');
  await sodium.ready;
  object(input, ['version', 'purpose', 'algorithm', 'kdf', 'iterations', 'createdAt', 'scope', 'enrollment', 'salt', 'nonce', 'ciphertext']);
  check(input.version === 1 && input.purpose === 'muvlk-encryption-backup-v1' && input.algorithm === 'AES-256-GCM' && input.kdf === 'PBKDF2-HMAC-SHA-256' && input.iterations === 600000, 'backup_format');
  check(Number.isSafeInteger(input.createdAt) && (input.createdAt as number) > 0 && (input.createdAt as number) <= Date.now() + 5000, 'backup_format');
  scopeChecked(input.scope); backupEnrollment(input.enrollment);
  const source = input.scope;
  check(['appId', 'accountId', 'participantId', 'deviceId', 'origin'].every(field => source[field as keyof VaultScopeV1] === target[field as keyof VaultScopeV1]), 'backup_scope');
  check(input.enrollment.participantId === source.participantId && input.enrollment.deviceId === source.deviceId && input.enrollment.origin === source.origin, 'backup_scope');
  decode(input.salt, 32); decode(input.nonce, 12); check(typeof input.ciphertext === 'string' && decode(input.ciphertext).length >= 16, 'backup_format');
  const backup = input as unknown as EncryptedDeviceBackupV1, key = await backupWrappingKey(password, backup.salt);
  try {
    const plaintext = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(decode(backup.nonce, 12)), additionalData: new Uint8Array(aad(backup)), tagLength: 128 }, key, new Uint8Array(decode(backup.ciphertext))));
    return { backup, plaintext };
  } catch { throw new SdkError('backup_unlock_failed', 'Wrong backup secret or damaged backup; identity was not restored.'); }
}
export async function deviceFingerprint(appId: string, enrollment: Enrollment): Promise<string> {
  await sodium.ready; check(id(appId), 'invalid_data'); backupEnrollment(enrollment);
  const input = new TextEncoder().encode(JSON.stringify(['muvlk-device-fingerprint-v1', appId, enrollment.participantId, enrollment.deviceId, enrollment.origin, enrollment.authenticationPublicKey, enrollment.encryptionPublicKey]));
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', input));
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('').match(/.{8}/g)!.join(' ');
}
