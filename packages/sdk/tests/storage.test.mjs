import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { createHash, randomBytes } from 'node:crypto';
import { DeviceIdentity } from '../dist/index.js';
import { sealHistory, openHistory, validateHistory } from '../dist/history-validation.js';
let alice, bob, a, b, access;
const sessionId = 'x'.repeat(43);
const device = identity => ({ ...identity.enrollment, peerId: createHash('sha256').update(JSON.stringify(['muvlk-integration-peer-v1', 'test-app', sessionId, identity.enrollment.participantId, identity.enrollment.deviceId, identity.enrollment.authenticationPublicKey, identity.enrollment.encryptionPublicKey])).digest('hex').slice(0, 32) });
const metadata = () => ({ appId: 'test-app', conversationId: 'booking_001', sessionId, id: randomBytes(24).toString('base64url'), sender: a, recipient: b, target: b, copy: 'recipient', createdAt: Date.now() - 70000, liveExpiresAt: Date.now() - 10000, retainUntil: Date.now() + 60000 });
before(async () => {
  alice = await DeviceIdentity.generate('ali', 'phone', 'https://app.example'); bob = await DeviceIdentity.generate('ahmed', 'phone', 'https://app.example'); a = device(alice); b = device(bob);
  access = { version: 1, scope: { version: 1, appId: 'test-app', accountId: 'bob', conversationId: 'booking_001', deviceId: 'phone' }, participantId: 'ahmed', origin: 'https://app.example', token: randomBytes(32).toString('base64url'), expiresAt: Date.now() + 60000, canSend: true, retentionSeconds: 604800, permissions: ['read', 'write'], sessions: [{ sessionId, devices: [a, b] }] };
});
test('historical boxes decrypt after live expiry without changing live envelopes', () => {
  const e = sealHistory(alice, metadata(), 'History survives live expiration');
  assert.equal(openHistory(bob, e, access), 'History survives live expiration');
  assert.equal(JSON.stringify(e).includes('History survives'), false);
});
test('stored ciphertext and authenticated conversation/retention/device context reject tampering', () => {
  const e = sealHistory(alice, metadata(), 'Integrity');
  for (const change of [{ retainUntil: e.retainUntil + 1 }, { conversationId: 'other' }, { id: 'forged' }, { version: 2 }, { sender: b }, { recipient: a }, { ciphertext: (e.ciphertext[0] === 'A' ? 'B' : 'A') + e.ciphertext.slice(1) }]) assert.throws(() => openHistory(bob, { ...e, ...change }, access));
  assert.throws(() => openHistory(alice, e, access));
  assert.throws(() => openHistory(bob, e, { ...access, scope: { ...access.scope, conversationId: 'wrong' } }));
});
test('historical retention, plaintext fields, malformed metadata and oversized ciphertext fail closed', () => {
  const e = sealHistory(alice, metadata(), 'Limits');
  for (const changed of [{ ...e, text: 'plaintext' }, { ...e, retainUntil: 0 }, { ...e, nonce: '!' }, { ...e, ciphertext: 'x'.repeat(70000) }, { ...e, createdAt: NaN }]) assert.throws(() => validateHistory(changed));
  assert.throws(() => openHistory(bob, { ...e, retainUntil: Date.now() - 1 }, access));
});
test('recipient-side local cache uses the same authenticated box primitive', () => {
  const e = sealHistory(bob, metadata(), 'Received local cache'); assert.equal(openHistory(bob, e, access), 'Received local cache');
});
