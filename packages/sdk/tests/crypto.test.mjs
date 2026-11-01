import assert from 'node:assert/strict';
import { test, before } from 'node:test';
import sodium from 'libsodium-wrappers';
import { build } from 'esbuild';
import { DeviceIdentity, IdentityPins, MuvlkClient } from '../dist/index.js';
import { createHash } from 'node:crypto';
let seal, open, textSize, alice, bob, a, b;
const peer = d => createHash('sha256').update(JSON.stringify(['muvlk-integration-peer-v1', 'test-app', 'x'.repeat(43), d.participantId, d.deviceId, d.authenticationPublicKey, d.encryptionPublicKey])).digest('hex').slice(0, 32);
const content = () => ({ version: 1, kind: 'text', appId: 'test-app', sessionId: 'x'.repeat(43), sender: { participantId: a.participantId, deviceId: a.deviceId, peerId: a.peerId }, recipient: { participantId: b.participantId, deviceId: b.deviceId, peerId: b.peerId }, id: sodium.to_base64(sodium.randombytes_buf(24), sodium.base64_variants.URLSAFE_NO_PADDING), createdAt: Date.now(), expiresAt: Date.now() + 50000, body: 'Private message <script>safe text</script>' });
before(async () => {
  await sodium.ready;
  await build({ entryPoints: ['src/envelope.ts'], outfile: '.test-build/envelope.js', bundle: true, format: 'esm', platform: 'browser', external: ['libsodium-wrappers'] });
  ({ seal, open, textSize } = await import('../.test-build/envelope.js'));
  alice = await DeviceIdentity.generate('ali', 'phone', 'https://app.example'); bob = await DeviceIdentity.generate('ahmed', 'phone', 'https://app.example');
  a = { ...alice.enrollment, peerId: peer(alice.enrollment) }; b = { ...bob.enrollment, peerId: peer(bob.enrollment) };
});
test('separate generated signing/encryption keys prove possession without a private-key export API', async () => {
  assert.notEqual(a.authenticationPublicKey, a.encryptionPublicKey);
  const bytes = sodium.randombytes_buf(128), sig = await alice.signProof(bytes);
  const pub = await crypto.subtle.importKey('raw', sodium.from_base64(a.authenticationPublicKey, sodium.base64_variants.URLSAFE_NO_PADDING), 'Ed25519', false, ['verify']);
  assert.equal(await crypto.subtle.verify('Ed25519', pub, sodium.from_base64(sig, sodium.base64_variants.URLSAFE_NO_PADDING), bytes), true);
  assert.equal(Object.keys(alice).includes('privateKey'), false); assert.equal(typeof alice.exportPrivateKey, 'undefined');
});
test('100 authenticated box round trips use distinct nonces and hide text', () => {
  const nonces = new Set();
  for (let i = 0; i < 100; i++) { const c = content(), e = seal(alice, b, c); nonces.add(e.nonce);
    assert.equal(JSON.stringify(e).includes(c.body), false); assert.equal(open(bob, a, b, e, 'test-app', 'x'.repeat(43)).body, c.body); }
  assert.equal(nonces.size, 100);
});
test('ciphertext, nonce, authenticated routing and version tampering are rejected', () => {
  const e = seal(alice, b, content());
  for (const key of ['ciphertext', 'nonce']) { const bytes = sodium.from_base64(e[key], sodium.base64_variants.URLSAFE_NO_PADDING); bytes[0] ^= 1;
    assert.throws(() => open(bob, a, b, { ...e, [key]: sodium.to_base64(bytes, sodium.base64_variants.URLSAFE_NO_PADDING) }, 'test-app', 'x'.repeat(43))); }
  for (const [key, value] of [['version', 2], ['id', 'forged'], ['createdAt', e.createdAt + 1], ['expiresAt', e.expiresAt + 1], ['appId', 'foreign'], ['sessionId', 'z'.repeat(43)], ['recipientPeerId', a.peerId], ['senderPeerId', b.peerId]]) assert.throws(() => open(bob, a, b, { ...e, [key]: value }, 'test-app', 'x'.repeat(43)));
});
test('wrong recipient keys and substituted participant/device identity fail closed', () => {
  const e = seal(alice, b, content());
  assert.throws(() => open(alice, a, b, e, 'test-app', 'x'.repeat(43)));
  assert.throws(() => open(bob, { ...a, participantId: 'mallory' }, b, e, 'test-app', 'x'.repeat(43)));
  assert.throws(() => open(bob, a, { ...b, deviceId: 'other' }, e, 'test-app', 'x'.repeat(43)));
});
test('sender-device encrypted copy decrypts only under its correctly bound context', () => {
  const c = { ...content(), recipient: { participantId: a.participantId, deviceId: a.deviceId, peerId: a.peerId } };
  const e = seal(alice, a, c); assert.equal(open(alice, a, a, e, 'test-app', 'x'.repeat(43)).body, c.body);
  assert.throws(() => open(bob, a, a, e, 'test-app', 'x'.repeat(43)));
});
test('oversized/empty text and oversized encoded envelopes are rejected', () => {
  assert.throws(() => textSize('')); assert.throws(() => textSize('x'.repeat(16385))); assert.throws(() => textSize('\u20ac'.repeat(6000)));
  textSize('x'.repeat(16384)); assert.throws(() => seal(alice, b, { ...content(), body: '\0'.repeat(16000) }));
});
test('expired, overlong, noncanonical and malformed encrypted envelopes are rejected', () => {
  const e = seal(alice, b, content());
  for (const changed of [{ ...e, expiresAt: Date.now() - 1 }, { ...e, expiresAt: e.createdAt + 60001 }, { ...e, nonce: e.nonce + '=' }, { ...e, ciphertext: '!' }, { ...e, extra: true }, null]) assert.throws(() => open(bob, a, b, changed, 'test-app', 'x'.repeat(43)));
});
test('pins reject either key or origin substitution until explicit re-enrollment', () => {
  const pins = new IdentityPins(); pins.verify('test-app', a);
  for (const changed of [{ ...a, authenticationPublicKey: b.authenticationPublicKey }, { ...a, encryptionPublicKey: b.encryptionPublicKey }, { ...a, origin: 'https://evil.example' }]) assert.throws(() => pins.verify('test-app', changed), /re-enrollment/);
  pins.allowReenrollment('test-app', 'ali', 'phone'); pins.verify('test-app', { ...a, encryptionPublicKey: b.encryptionPublicKey });
});
test('unsupported persistence, disabled SDK, URL credentials and silent relay downgrade are rejected', () => {
  const options = { enabled: true, appId: 'test-app', identity: alice, signalingUrl: 'wss://signal.example/v1', authorize: async () => {}, fetchSession: async () => {} };
  for (const extra of [{ enabled: false }, { storage: { mode: 'local' } }, { signalingUrl: 'wss://signal.example/v1?token=secret' }, { iceTransportPolicy: 'relay' }]) assert.throws(() => new MuvlkClient({ ...options, ...extra }));
});
test('destroyed identity cannot sign, encrypt or decrypt', async () => {
  const doomed = await DeviceIdentity.generate('ali', 'temporary', 'https://app.example'); doomed.destroy();
  await assert.rejects(doomed.signProof(new Uint8Array([1]))); assert.throws(() => doomed.box(new Uint8Array(), sodium.randombytes_buf(24), b.encryptionPublicKey));
});
test('same-turn destruction, concurrent connects and uncooperative authorization cancel safely', { timeout: 1000 }, async () => {
  let calls = 0;
  const options = { enabled: true, appId: 'test-app', identity: alice, signalingUrl: 'wss://signal.example/v1',
    authorize: async () => { calls++; throw new Error('No authorization expected'); }, fetchSession: async () => {} };
  const destroyed = new MuvlkClient(options), pending = destroyed.connect(); destroyed.destroy();
  await assert.rejects(pending); assert.equal(destroyed.status, 'destroyed'); assert.equal(calls, 0);
  const concurrent = new MuvlkClient(options), first = concurrent.connect();
  await assert.rejects(concurrent.connect(), error => error.code === 'already_connected');
  await assert.rejects(first); assert.equal(calls, 1); concurrent.destroy();
  let entered;
  const started = new Promise(resolve => { entered = resolve; });
  const stalled = new MuvlkClient({ ...options, authorize: () => { entered(); return new Promise(() => {}); } });
  const unfinished = stalled.connect();
  await started; stalled.destroy();
  await assert.rejects(unfinished); assert.equal(stalled.status, 'destroyed');
});
