import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareRecords } from '../src/security.mjs';

test('a backend can validate ciphertext immediately without initializing a browser device', () => {
  const time = Date.now();
  const sender = { participantId: 'alice', deviceId: 'phone', peerId: 'a'.repeat(32), origin: 'http://localhost:5173',
    authenticationPublicKey: Buffer.alloc(32).toString('base64url'), encryptionPublicKey: Buffer.alloc(32).toString('base64url') };
  const recipient = { ...sender, participantId: 'bob', peerId: 'b'.repeat(32) };
  const session = { sessionId: 's'.repeat(43), createdAt: time - 1000, expiresAt: time + 60000, devices: [sender, recipient] };
  const access = { appId: 'app', conversationId: 'chat', device: sender, retentionSeconds: 3600,
    sessions: [session], accounts: { alice: 'alice-account', bob: 'bob-account' } };
  const envelope = { version: 1, purpose: 'muvlk-history-v1', algorithm: 'crypto_box_curve25519xsalsa20poly1305',
    appId: 'app', conversationId: 'chat', sessionId: session.sessionId, id: 'message',
    sender, recipient, target: recipient, copy: 'recipient', createdAt: time, liveExpiresAt: time + 30000,
    retainUntil: time + 3600000, nonce: Buffer.alloc(24).toString('base64url'), ciphertext: Buffer.alloc(16).toString('base64url') };
  assert.equal(prepareRecords([envelope], access)[0].accountId, 'bob-account');
  assert.throws(() => prepareRecords([{ ...envelope, ciphertext: envelope.ciphertext + '=' }], access), { code: 'storage_envelope' });
});
