import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { DeviceIdentity } from '../../sdk/dist/index.js';
import { sealHistory } from '../../sdk/dist/history-validation.js';
import { CursorCodec, EncryptedStorageService } from '../src/index.mjs';
import { checkedAccess, prepareRecords } from '../src/security.mjs';

const scope = { version: 1, appId: 'application', accountId: 'account-a', conversationId: 'booking', deviceId: 'phone' };
const keys = { currentKeyId: 'rotation1', keys: { rotation1: randomBytes(32).toString('base64url') } };
let alice, bob, a, b, access, envelope;
before(async () => {
  alice = await DeviceIdentity.generate('alice', 'phone', 'https://application.example'); bob = await DeviceIdentity.generate('bob', 'phone', 'https://application.example');
  a = { ...alice.enrollment, peerId: 'a'.repeat(32) }; b = { ...bob.enrollment, peerId: 'b'.repeat(32) };
  access = { ...scope, participantId: 'alice', device: a, expiresAt: Date.now() + 60000, permissions: ['read', 'write', 'delete'], retentionSeconds: 3600,
    accounts: { alice: 'account-a', bob: 'account-b' }, sessions: [{ sessionId: 's'.repeat(43), devices: [a, b], createdAt: Date.now() - 1000, expiresAt: Date.now() + 60000 }] };
  envelope = sealHistory(alice, { appId: scope.appId, conversationId: scope.conversationId, sessionId: access.sessions[0].sessionId, id: randomBytes(24).toString('base64url'), sender: a, recipient: b, target: b, copy: 'recipient', createdAt: Date.now(), liveExpiresAt: Date.now() + 60000, retainUntil: Date.now() + 3600000 }, 'Never stored as plaintext');
});
test('durable cursor signing survives restart, supports rotation and rejects forged or foreign scopes', () => {
  const first = new CursorCodec(keys), cursor = first.encode(scope, 'newer', 42), restored = new CursorCodec(keys);
  assert.equal(restored.decode(cursor, scope, 'newer'), 42);
  assert.throws(() => restored.decode(cursor, { ...scope, accountId: 'foreign' }, 'newer'), { code: 'storage_cursor_scope' });
  assert.throws(() => restored.decode(cursor, scope, 'older'), { code: 'storage_cursor_scope' });
  assert.throws(() => restored.decode(cursor.slice(0, -1) + (cursor.endsWith('A') ? 'B' : 'A'), scope, 'newer'), { code: 'storage_cursor_invalid' });
  const rotated = new CursorCodec({ currentKeyId: 'rotation2', keys: { ...keys.keys, rotation2: randomBytes(32).toString('base64url') } });
  assert.equal(rotated.decode(cursor, scope, 'newer'), 42);
  const removed = new CursorCodec({ currentKeyId: 'rotation2', keys: { rotation2: randomBytes(32).toString('base64url') } });
  assert.throws(() => removed.decode(cursor, scope, 'newer'), { code: 'storage_cursor_expired', status: 409 });
});
test('trusted scope/account/device/permission/expiry policy rejects browser-supplied authority', () => {
  const snapshot = checkedAccess(access, scope, 'write');
  assert.deepEqual(snapshot, access); assert.notEqual(snapshot, access);
  for (const change of [{accountId:'other'}, {appId:'other'}, {conversationId:'other'}, {deviceId:'other'}]) assert.throws(() => checkedAccess(access, {...scope,...change}, 'write'), {code:'storage_scope'});
  assert.throws(() => checkedAccess({ ...access, expiresAt: Date.now() - 1 }, scope, 'read'), { code: 'storage_authorization' });
  assert.throws(() => checkedAccess({ ...access, permissions: ['read'] }, scope, 'write'), { code: 'storage_permission' });
});
test('ciphertext validation rejects plaintext, foreign sender, malformed metadata and unauthorized recipient', () => {
  const records = prepareRecords([envelope], access); assert.equal(records[0].accountId, 'account-b'); assert.equal(JSON.stringify(records).includes('Never stored as plaintext'), false);
  for (const e of [{ ...envelope, text: 'plaintext' }, { ...envelope, sender: b }, { ...envelope, appId: 'foreign' }, { ...envelope, nonce: '!' }]) assert.throws(() => prepareRecords([e], access));
  assert.throws(() => prepareRecords([envelope], { ...access, accounts: {} }), { code: 'storage_recipient' });
});
test('HTTP boundary authenticates each operation and never forwards foreign scope or plaintext to drivers', async () => {
  const writes = [], audits = []; let authCalls = 0;
  const service = new EncryptedStorageService({ allowedOrigin: 'https://application.example',
    authenticate: req => { authCalls++; return req.headers.get('cookie') === 'session=authenticated' ? { accountId: 'account-a' } : undefined; },
    authorize: async (_principal, conversation) => { assert.equal(conversation, 'booking'); return access; },
    adapter: { save: async (ctx, records) => { writes.push({ ctx, records }); return { inserted: true }; } }, audit: e => audits.push(e) });
  const request = (body, headers = {}) => new Request('https://application.example/api/history/save', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://application.example', Cookie: 'session=authenticated', ...headers }, body: JSON.stringify(body) });
  assert.equal((await service.handle(request({ scope, envelopes: [envelope] }), 'save')).status, 200);
  assert.equal((await service.handle(request({ scope, envelopes: [envelope] }, { Cookie: 'missing' }), 'save')).status, 401);
  assert.equal((await service.handle(request({ scope: { ...scope, accountId: 'other' }, envelopes: [envelope] }), 'save')).status, 403);
  assert.equal((await service.handle(request({ scope, envelopes: [{ ...envelope, text: 'plaintext' }] }), 'save')).status, 400);
  assert.equal((await service.handle(request({ scope, envelopes: [envelope] }, { Origin: 'https://hostile.example' }), 'save')).status, 403);
  assert.equal(writes.length, 1); assert.equal(authCalls, 4);
  assert.equal(JSON.stringify(audits).includes('Never stored as plaintext'), false); assert.equal(JSON.stringify(audits).includes(envelope.ciphertext), false);
});
test('storage HTTP rate limiting is scoped and aborted uncooperative database work cannot return success', async () => {
  const service = new EncryptedStorageService({ allowedOrigin: 'https://application.example', authenticate: () => ({ account: 'a' }),
    authorize: async () => access, adapter: { list: async () => ({ version: 1, envelopes: [] }) } });
  const request = signal => new Request('https://application.example/api/history/list', { method: 'POST', signal,
    headers: { 'Content-Type': 'application/json', Origin: 'https://application.example' }, body: JSON.stringify({ scope, query: {} }) });
  for (let i = 0; i < 240; i++) assert.equal((await service.handle(request(), 'list')).status, 200);
  const limited = await service.handle(request(), 'list'); assert.equal(limited.status, 429); assert.equal((await limited.json()).error, 'storage_rate_limit');
  let started;
  const entered = new Promise(resolve => { started = resolve; });
  const blocked = new EncryptedStorageService({ allowedOrigin: 'https://application.example', authenticate: () => ({}), authorize: async () => access,
    adapter: { list: () => { started(); return new Promise(() => {}); } } });
  const controller = new AbortController(), response = blocked.handle(request(controller.signal), 'list');
  await entered; controller.abort(); assert.equal((await response).status, 408);
});
test('retention, session deadline and current account mapping are enforced', () => {
  assert.throws(() => checkedAccess({ ...access, accounts: { alice: 'other' } }, scope, 'read'), { code: 'storage_account' });
  assert.throws(() => prepareRecords([{ ...envelope, createdAt: Date.now() - 2000, liveExpiresAt: Date.now() + 10000 }], { ...access, retentionSeconds: 1 }), { code: 'storage_envelope_expired' });
  assert.throws(() => prepareRecords([envelope], { ...access, sessions: [{ ...access.sessions[0], expiresAt: envelope.liveExpiresAt - 1 }] }), { code: 'storage_envelope_expired' });
});
