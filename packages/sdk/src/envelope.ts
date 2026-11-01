import sodium from 'libsodium-wrappers';
import type { ApprovedDevice, DeviceReference, EncryptedEnvelopeV1 } from './types.js';
import type { DeviceIdentity } from './identity.js';
import { check, decode, encode, object, peerId, id } from './validation.js';

export const TEXT_MAX_BYTES = 16384;
export const ENVELOPE_MAX_BYTES = 32768;
export interface Content {
  version: 1; kind: 'text' | 'ack' | 'signal' | 'control'; appId: string; sessionId: string;
  sender: DeviceReference; recipient: DeviceReference; id: string;
  createdAt: number; expiresAt: number; body: string;
}
const fields = ['version', 'algorithm', 'appId', 'sessionId', 'senderPeerId', 'recipientPeerId', 'id', 'createdAt', 'expiresAt', 'nonce', 'ciphertext'];
export const reference = (d: ApprovedDevice): DeviceReference => ({ participantId: d.participantId, deviceId: d.deviceId, peerId: d.peerId });
export const randomId = (): string => encode(sodium.randombytes_buf(24));
export function textSize(text: string): void {
  check(typeof text === 'string' && text.length > 0 && new TextEncoder().encode(text).length <= TEXT_MAX_BYTES, 'message_size');
}
export function seal(identity: DeviceIdentity, recipient: ApprovedDevice, content: Content): EncryptedEnvelopeV1 {
  const nonce = sodium.randombytes_buf(sodium.crypto_box_NONCEBYTES);
  const plaintext = new TextEncoder().encode(JSON.stringify(content));
  try {
    const ciphertext = identity.box(plaintext, nonce, recipient.encryptionPublicKey);
    const envelope: EncryptedEnvelopeV1 = { version: 1, algorithm: 'crypto_box_curve25519xsalsa20poly1305',
      appId: content.appId, sessionId: content.sessionId, senderPeerId: content.sender.peerId, recipientPeerId: content.recipient.peerId,
      id: content.id, createdAt: content.createdAt, expiresAt: content.expiresAt, nonce: encode(nonce), ciphertext: encode(ciphertext) };
    check(new TextEncoder().encode(JSON.stringify(envelope)).length <= ENVELOPE_MAX_BYTES, 'message_size');
    return Object.freeze(envelope);
  } finally { sodium.memzero(plaintext); }
}
export function open(identity: DeviceIdentity, sender: ApprovedDevice, recipient: ApprovedDevice, envelope: unknown, appId: string, sessionId: string): Content {
  object(envelope, fields);
  check(envelope.version === 1 && envelope.algorithm === 'crypto_box_curve25519xsalsa20poly1305');
  check(envelope.appId === appId && envelope.sessionId === sessionId && envelope.senderPeerId === sender.peerId && envelope.recipientPeerId === recipient.peerId);
  check(peerId(envelope.senderPeerId) && peerId(envelope.recipientPeerId) && id(envelope.id));
  check(Number.isSafeInteger(envelope.createdAt) && Number.isSafeInteger(envelope.expiresAt));
  const createdAt = envelope.createdAt as number, expiresAt = envelope.expiresAt as number;
  check(createdAt <= Date.now() + 5000 && expiresAt > Date.now() && expiresAt > createdAt && expiresAt - createdAt <= 60000, 'envelope_expired');
  check(typeof envelope.ciphertext === 'string' && envelope.ciphertext.length <= ENVELOPE_MAX_BYTES);
  const plaintext = identity.open(decode(envelope.ciphertext), decode(envelope.nonce, sodium.crypto_box_NONCEBYTES), sender.encryptionPublicKey);
  try {
    const c: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plaintext));
    object(c, ['version', 'kind', 'appId', 'sessionId', 'sender', 'recipient', 'id', 'createdAt', 'expiresAt', 'body']);
    object(c.sender, ['participantId', 'deviceId', 'peerId']); object(c.recipient, ['participantId', 'deviceId', 'peerId']);
    check(c.version === 1 && ['text', 'ack', 'signal', 'control'].includes(c.kind as string));
    for (const key of ['appId', 'sessionId', 'id', 'createdAt', 'expiresAt'] as const) check(c[key] === envelope[key]);
    for (const key of ['participantId', 'deviceId', 'peerId'] as const) check(c.sender[key] === sender[key] && c.recipient[key] === recipient[key]);
    check(typeof c.body === 'string');
    if (c.kind === 'text') textSize(c.body); else check(new TextEncoder().encode(c.body).length <= TEXT_MAX_BYTES);
    return c as unknown as Content;
  } finally { sodium.memzero(plaintext); }
}
