import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DeviceIdentity } from '../dist/index.js';
import { sealHistory } from '../dist/history-validation.js';
import { ReferenceHistoryBackend } from '../examples/gharwork/storage-backend.mjs';

const origin = 'https://app.example';
const sid = () => randomBytes(32).toString('base64url');
const device = (identity, sessionId) => ({ ...identity.enrollment, peerId: createHash('sha256').update(JSON.stringify(['muvlk-integration-peer-v1', 'gharwork-demo', sessionId, identity.enrollment.participantId, identity.enrollment.deviceId, identity.enrollment.authenticationPublicKey, identity.enrollment.encryptionPublicKey])).digest('hex').slice(0, 32) });
async function setup(file) {
  const sessionId = sid(), alice = await DeviceIdentity.generate('ali', 'phone', origin), bob = await DeviceIdentity.generate('ahmed', 'phone', origin);
  const a = device(alice, sessionId), b = device(bob, sessionId);
  const backend = new ReferenceHistoryBackend({ file, origin, canSend: () => true, currentSession: () => sessionId }); await backend.initialize();
  await backend.enrollment({ sessionId, createdAt: Date.now() - 1000, expiresAt: Date.now() + 60000, devices: [a, b] });
  const login = randomBytes(32).toString('base64url');
  const auth = async (identity, role, loginToken = login) => {
    const scope = { version: 1, appId: 'gharwork-demo', accountId: identity.enrollment.participantId + '-account', conversationId: 'booking_001', deviceId: 'phone' };
    const c = backend.challenge(role, loginToken, { scope, enrollment: identity.enrollment });
    return backend.authorize(role, loginToken, { scope, enrollment: identity.enrollment, challenge: c.challenge, signature: await identity.signProof(Buffer.from(c.proof, 'base64url')) });
  };
  const envelope = () => sealHistory(alice, { appId: 'gharwork-demo', conversationId: 'booking_001', sessionId, id: randomBytes(24).toString('base64url'), sender: a, recipient: b, target: b, copy: 'recipient', createdAt: Date.now(), liveExpiresAt: Date.now() + 10000, retainUntil: Date.now() + 60000 }, 'Ciphertext-only reference content');
  return { backend, alice, bob, a, b, sessionId, login, auth, envelope };
}
test('reference backend authenticates every read/write, isolates accounts/conversations and rejects plaintext', async () => {
  const h = await setup(), access = await h.auth(h.alice, 'customer'), recipient = await h.auth(h.bob, 'provider');
  const save = body => h.backend.handle('save', 'customer', h.login, access.token, body);
  const e = h.envelope();
  await assert.rejects(save({ scope: access.scope, envelopes: [{ ...e, text: 'plaintext' }] }), { code: 'history_envelope' });
  for (const scope of [{ ...access.scope, accountId: 'ahmed-account' }, { ...access.scope, conversationId: 'foreign' }, { ...access.scope, appId: 'foreign' }, { ...access.scope, deviceId: 'foreign' }]) await assert.rejects(save({ scope, envelopes: [e] }));
  await assert.rejects(h.backend.handle('save', 'customer', h.login, 'missing', { scope: access.scope, envelopes: [e] }));
  await assert.rejects(h.backend.handle('save', 'provider', h.login, recipient.token, { scope: recipient.scope, envelopes: [e] }));
  assert.equal((await save({ scope: access.scope, envelopes: [e] })).inserted, true);
  assert.equal((await save({ scope: access.scope, envelopes: [e] })).inserted, false);
  await assert.rejects(save({ scope: access.scope, envelopes: [{ ...e, ciphertext: (e.ciphertext[0] === 'A' ? 'B' : 'A') + e.ciphertext.slice(1) }] }), { code: 'history_conflict' });
  assert.equal((await h.backend.handle('list', 'provider', h.login, recipient.token, { scope: recipient.scope, query: {} })).envelopes.length, 1);
  await assert.rejects(h.backend.handle('list', 'provider', 'different-login', recipient.token, { scope: recipient.scope, query: {} }));
  await h.backend.revokeDevice('ahmed', 'phone');
  await assert.rejects(h.backend.handle('list', 'provider', h.login, recipient.token, { scope: recipient.scope, query: {} }), { code: 'history_device_revoked' });
  h.alice.destroy(); h.bob.destroy();
});
test('reference backend forbids silent cross-session key changes and accepts prior-session authorized outbox', async () => {
  const h = await setup(), e = h.envelope(), newSessionId = sid();
  await h.backend.ended(h.sessionId);
  await h.backend.enrollment({ sessionId: newSessionId, createdAt: Date.now(), expiresAt: Date.now() + 60000, devices: [device(h.alice, newSessionId), device(h.bob, newSessionId)] });
  const access = await h.auth(h.alice, 'customer');
  assert.equal((await h.backend.handle('save', 'customer', h.login, access.token, { scope: access.scope, envelopes: [e] })).inserted, true);
  const replacement = await DeviceIdentity.generate('ali', 'phone', origin);
  await assert.rejects(h.backend.enrollment({ sessionId: sid(), createdAt: Date.now(), expiresAt: Date.now() + 60000, devices: [device(replacement, newSessionId)] }), { code: 'history_key_changed' });
  await h.backend.revokeDevice('ali', 'phone');
  await h.backend.enrollment({ sessionId: newSessionId, createdAt: Date.now(), expiresAt: Date.now() + 60000, devices: [device(replacement, newSessionId)] });
  replacement.destroy(); h.alice.destroy(); h.bob.destroy();
});
test('reference backend file write failure is atomic and same IDs recover on a later write', async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'muvlk-reference-'));
  try {
    const h = await setup(path.join(folder, 'history.json')), access = await h.auth(h.alice, 'customer'), e = h.envelope();
    const originalFile = h.backend.file;
    h.backend.file = path.join(folder, 'blocked'); await fs.mkdir(h.backend.file);
    await assert.rejects(h.backend.handle('save', 'customer', h.login, access.token, { scope: access.scope, envelopes: [e] }));
    assert.equal(h.backend.snapshot().records.length, 0);
    h.backend.file = originalFile;
    assert.equal((await h.backend.handle('save', 'customer', h.login, access.token, { scope: access.scope, envelopes: [e] })).inserted, true);
    const restored = new ReferenceHistoryBackend({ file: originalFile, origin, canSend: () => false }); await restored.initialize();
    assert.equal(restored.snapshot().records.length, 1);
    assert.equal((await fs.readFile(originalFile, 'utf8')).includes('Ciphertext-only reference content'), false);
    h.alice.destroy(); h.bob.destroy();
  } finally {
    const target = await fs.realpath(folder), root = await fs.realpath(os.tmpdir()), relative = path.relative(root, target);
    assert.ok(relative.startsWith('muvlk-reference-') && !relative.includes(path.sep) && !path.isAbsolute(relative));
    await fs.rm(target, { recursive: true, force: true });
  }
});
