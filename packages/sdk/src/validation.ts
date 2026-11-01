import sodium from 'libsodium-wrappers';
export class SdkError extends Error {
  constructor(public readonly code: string, message: string) { super(message); this.name = 'SdkError'; }
}
export function check(condition: unknown, code = 'invalid_data'): asserts condition {
  if (!condition) throw new SdkError(code, 'SDK validation failed.');
}
export function object(value: unknown, keys: readonly string[]): asserts value is Record<string, unknown> {
  check(value !== null && typeof value === 'object' && !Array.isArray(value));
  check(Object.keys(value).length === keys.length && Object.keys(value).every(key => keys.includes(key)));
}
export const id = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);
export const peerId = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
export const sessionId = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
export const encode = (value: Uint8Array): string => sodium.to_base64(value, sodium.base64_variants.URLSAFE_NO_PADDING);
export function decode(value: unknown, length?: number): Uint8Array {
  check(typeof value === 'string' && /^[A-Za-z0-9_-]+$/.test(value));
  const result = sodium.from_base64(value, sodium.base64_variants.URLSAFE_NO_PADDING);
  check(encode(result) === value && (length === undefined || result.length === length));
  return result;
}
export function origin(value: string): string {
  const url = new URL(value);
  check(url.origin === value && (url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))), 'invalid_origin');
  return value;
}
export async function assignedPeerId(appId: string, session: string, device: import('./types.js').Enrollment): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(['muvlk-integration-peer-v1', appId, session, device.participantId, device.deviceId, device.authenticationPublicKey, device.encryptionPublicKey]));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash).map(v => v.toString(16).padStart(2, '0')).join('').slice(0, 32);
}
