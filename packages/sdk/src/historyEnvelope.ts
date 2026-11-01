import sodium from 'libsodium-wrappers';
import type { DeviceIdentity, IdentityPins } from './identity.js';
import type { HistoryAuthorizationV1, HistoryEnvelopeV1 } from './storageTypes.js';
import type { ApprovedDevice } from './types.js';
import { assignedPeerId, check, decode, encode, id, object, origin, peerId, sessionId } from './validation.js';
import { textSize } from './envelope.js';

export const HISTORY_MAX_BYTES = 65536;
export const deviceTuple = (d: ApprovedDevice): unknown[] => [d.participantId, d.deviceId, d.peerId, d.origin, d.authenticationPublicKey, d.encryptionPublicKey];
const fields = ['version', 'purpose', 'algorithm', 'appId', 'conversationId', 'sessionId', 'id', 'sender', 'recipient', 'target', 'copy', 'createdAt', 'liveExpiresAt', 'retainUntil', 'nonce', 'ciphertext'];
export function validateHistory(value: unknown): asserts value is HistoryEnvelopeV1 {
  object(value, fields); check(value.version === 1 && value.purpose === 'muvlk-history-v1' && value.algorithm === 'crypto_box_curve25519xsalsa20poly1305');
  check(id(value.appId) && id(value.conversationId) && sessionId(value.sessionId) && id(value.id));
  for (const field of ['sender', 'recipient', 'target'] as const) {
    const d = value[field]; object(d, ['participantId', 'deviceId', 'peerId', 'origin', 'authenticationPublicKey', 'encryptionPublicKey']);
    check(id(d.participantId) && id(d.deviceId) && peerId(d.peerId)); decode(d.authenticationPublicKey, 32); decode(d.encryptionPublicKey, 32);
    check(typeof d.origin === 'string'); origin(d.origin);
  }
  check(value.copy === 'sender' || value.copy === 'recipient');
  check(Number.isSafeInteger(value.createdAt) && Number.isSafeInteger(value.liveExpiresAt) && Number.isSafeInteger(value.retainUntil));
  check((value.createdAt as number) > 0 && (value.liveExpiresAt as number) >= (value.createdAt as number) && (value.liveExpiresAt as number) - (value.createdAt as number) <= 60000 &&
    (value.retainUntil as number) > (value.createdAt as number) && (value.retainUntil as number) - (value.createdAt as number) <= 31536000000);
  check(typeof value.ciphertext === 'string' && value.ciphertext.length <= HISTORY_MAX_BYTES);
  check(decode(value.ciphertext).length >= 16); decode(value.nonce, 24);
  check(new TextEncoder().encode(JSON.stringify(value)).length <= HISTORY_MAX_BYTES, 'history_size');
}
function context(e: HistoryEnvelopeV1): unknown[] {
  return [e.version, e.purpose, e.algorithm, e.appId, e.conversationId, e.sessionId, e.id,
    deviceTuple(e.sender), deviceTuple(e.recipient), deviceTuple(e.target), e.copy, e.createdAt, e.liveExpiresAt, e.retainUntil];
}
export function sealHistory(identity: DeviceIdentity, metadata: Omit<HistoryEnvelopeV1, 'version' | 'purpose' | 'algorithm' | 'nonce' | 'ciphertext'>, text: string): HistoryEnvelopeV1 {
  textSize(text);
  const envelope: HistoryEnvelopeV1 = { version: 1, purpose: 'muvlk-history-v1', algorithm: 'crypto_box_curve25519xsalsa20poly1305', ...metadata, nonce: '', ciphertext: '' };
  const local = identity.enrollment;
  const asSender = local.authenticationPublicKey === metadata.sender.authenticationPublicKey && local.encryptionPublicKey === metadata.sender.encryptionPublicKey;
  const asRecipient = local.authenticationPublicKey === metadata.recipient.authenticationPublicKey && local.encryptionPublicKey === metadata.recipient.encryptionPublicKey;
  check(asSender || asRecipient, 'history_key');
  const nonce = sodium.randombytes_buf(24), plaintext = new TextEncoder().encode(JSON.stringify({ context: context(envelope), text }));
  try {
    envelope.nonce = encode(nonce); envelope.ciphertext = encode(identity.box(plaintext, nonce, (asSender ? metadata.recipient : metadata.sender).encryptionPublicKey));
    validateHistory(envelope); return Object.freeze(envelope);
  } finally { sodium.memzero(plaintext); }
}
export function authorizeEnvelope(e: HistoryEnvelopeV1, access: HistoryAuthorizationV1, localRecipient: boolean): void {
  validateHistory(e); check(e.appId === access.scope.appId && e.conversationId === access.scope.conversationId, 'history_scope');
  check(e.retainUntil > Date.now() && e.createdAt <= Date.now() + 5000, 'history_expired');
  const session = access.sessions.find(s => s.sessionId === e.sessionId); check(session, 'history_session');
  for (const device of [e.sender, e.recipient, e.target]) {
    const approved = session.devices.find(d => d.peerId === device.peerId);
    check(approved && JSON.stringify(deviceTuple(approved)) === JSON.stringify(deviceTuple(device)), 'history_device');
  }
  check(e.target.peerId !== e.sender.peerId && (e.copy === 'recipient' ? e.target.peerId === e.recipient.peerId : e.sender.peerId === e.recipient.peerId), 'history_context');
  if (localRecipient) check(e.recipient.participantId === access.participantId && e.recipient.deviceId === access.scope.deviceId, 'history_recipient');
}
export function openHistory(identity: DeviceIdentity, e: HistoryEnvelopeV1, access: HistoryAuthorizationV1): string {
  authorizeEnvelope(e, access, true);
  check(identity.matchesHistoryRecipient(e.recipient), 'history_key');
  const plaintext = identity.open(decode(e.ciphertext), decode(e.nonce, 24), e.sender.encryptionPublicKey);
  try {
    const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plaintext)); object(value, ['context', 'text']);
    check(JSON.stringify(value.context) === JSON.stringify(context(e)), 'history_integrity'); textSize(value.text as string);
    return value.text as string;
  } finally { sodium.memzero(plaintext); }
}
export async function verifyHistoryAccess(access: HistoryAuthorizationV1, scope: import('./types.js').StorageScopeV1, identity: DeviceIdentity, pins: IdentityPins): Promise<void> {
  check(access && access.version === 1 && JSON.stringify(access.scope) === JSON.stringify(scope) && access.participantId === identity.enrollment.participantId && access.origin === identity.enrollment.origin, 'history_scope');
  check(sessionId(access.token) && Number.isSafeInteger(access.expiresAt) && access.expiresAt > Date.now() && access.expiresAt <= Date.now() + 300000, 'history_authorization_expired');
  check(Array.isArray(access.permissions) && access.permissions.every(p => ['read', 'write', 'delete'].includes(p)) && access.permissions.includes('read') && typeof access.canSend === 'boolean');
  check(Number.isSafeInteger(access.retentionSeconds) && access.retentionSeconds >= 1 && access.retentionSeconds <= 31536000);
  check(Array.isArray(access.sessions) && access.sessions.length <= 128 && new Set(access.sessions.map(s => s.sessionId)).size === access.sessions.length);
  for (const session of access.sessions) {
    check(sessionId(session.sessionId) && Array.isArray(session.devices) && session.devices.length <= 64);
    const peers = new Set<string>();
    for (const device of session.devices) {
      object(device, ['participantId', 'deviceId', 'peerId', 'origin', 'authenticationPublicKey', 'encryptionPublicKey']);
      check(id(device.participantId) && id(device.deviceId) && peerId(device.peerId) && !peers.has(device.peerId));
      peers.add(device.peerId); origin(device.origin); decode(device.authenticationPublicKey, 32); decode(device.encryptionPublicKey, 32);
      check(device.peerId === await assignedPeerId(scope.appId, session.sessionId, device), 'history_device'); pins.verify(`${scope.appId}:history:${session.sessionId}:${device.peerId}`, device);
    }
  }
}
