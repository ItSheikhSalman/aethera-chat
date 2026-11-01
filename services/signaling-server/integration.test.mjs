import assert from 'node:assert/strict';
import { test, before, after } from 'node:test';
import { createRequire } from 'node:module';
import { randomBytes, createHash, generateKeyPairSync, sign } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import { forwardIntegration } from '../../src/lib/server/integrationProxy.js';

const require = createRequire(import.meta.url);
const { IntegrationAuthority, registryFromEnvironment, isIntegrationRoom } = require('./integration.js');
const { createIntegrationHttp } = require('./integrationHttp.js');
const WebSocket = require('ws');
const secretA = randomBytes(32).toString('base64url'), secretB = randomBytes(32).toString('base64url');
const hash = value => createHash('sha256').update(value).digest('hex');
const origin = 'https://gharwork.example', originB = 'https://other.example', standardOrigin = 'https://muvlk.example';
const allPermissions = ['sessions:create', 'sessions:read', 'participants:authorize', 'participants:revoke', 'sessions:end', 'application:revoke'];
const registry = [
  { appId: 'gharwork', secretHash: hash(secretA), origins: [origin], permissions: allPermissions },
  { appId: 'other', secretHash: hash(secretB), origins: [originB] },
  { appId: 'disabled', secretHash: hash(secretA), origins: [origin], enabled: false },
  { appId: 'reader', secretHash: hash(secretB), origins: [originB], permissions: ['sessions:read'] },
];
function device(participantId = 'ali', extra = {}) {
  const keys = generateKeyPairSync('ed25519');
  return { keys, body: { participantId, deviceId: 'phone', origin,
    authenticationPublicKey: keys.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64url'),
    encryptionPublicKey: randomBytes(32).toString('base64url'), ...extra } };
}
function fixture(options = {}) {
  let time = 1000000;
  const disconnected = [];
  const authority = new IntegrationAuthority({ applications: registry, now: () => time, disconnect: ws => disconnected.push(ws), ...options });
  const app = authority.authenticate('gharwork', 'Bearer ' + secretA), other = authority.apps.has('other') ? authority.authenticate('other', 'Bearer ' + secretB) : null;
  return { authority, app, other, disconnected, advance: milliseconds => { time += milliseconds; } };
}
const rejects = (fn, status) => assert.throws(fn, error => error.status === status);
const authorized = (authority, grant) => authority.authorize(grant.token, grant.rendezvousId, grant.peerId, grant.origin);

test('integration is explicitly disabled by default and malformed enabled registry fails closed', () => {
  assert.equal(registryFromEnvironment({}), null);
  assert.equal(registryFromEnvironment({ MUVLK_INTEGRATION_ENABLED: 'true' }), null);
  assert.throws(() => registryFromEnvironment({ MUVLK_INTEGRATION_ENABLED: '1' }));
  for (const value of ['null', '[]', '{}', 'false', '"registry"']) assert.throws(() => registryFromEnvironment({ MUVLK_INTEGRATION_ENABLED: '1', MUVLK_INTEGRATION_APPLICATIONS: value }));
});
test('invalid configured resource limits fail closed instead of removing capacity bounds', () => {
  for (const devicesPerSession of [NaN, Infinity, 0, -1, 65, 1.5, '10']) assert.throws(() => fixture({ limits: { devicesPerSession } }));
  assert.throws(() => fixture({ limits: { sessions: 1025 } }));
  assert.throws(() => fixture({ limits: { unbounded: true } }));
});
test('valid application credential authenticates', () => assert.equal(fixture().app.appId, 'gharwork'));
for (const [name, appId, header] of [
  ['missing', 'gharwork', undefined], ['invalid', 'gharwork', 'Bearer ' + secretB], ['disabled', 'disabled', 'Bearer ' + secretA],
  ['wrong application', 'other', 'Bearer ' + secretA], ['unknown application', 'unknown', 'Bearer ' + secretA],
  ['Basic scheme', 'gharwork', 'Basic ' + secretA], ['trailing whitespace', 'gharwork', 'Bearer ' + secretA + ' '],
  ['multiple credentials', 'gharwork', 'Bearer ' + secretA + ', Bearer ' + secretB], ['lowercase scheme', 'gharwork', 'bearer ' + secretA],
  ['header array', 'gharwork', ['Bearer ' + secretA]], ['empty credential', 'gharwork', 'Bearer '],
]) test('application authentication rejects ' + name, () => rejects(() => fixture().authority.authenticate(appId, header), 401));
test('credential overlap, expiration and removal support operator rotation', () => {
  const { authority, advance } = fixture({ applications: [{ appId: 'gharwork', origins: [origin], credentials: [{ secretHash: hash(secretA), expiresAt: 1001000 }, { secretHash: hash(secretB) }] }] });
  authority.authenticate('gharwork', 'Bearer ' + secretB); advance(1000);
  rejects(() => authority.authenticate('gharwork', 'Bearer ' + secretA), 401);
  authority.authenticate('gharwork', 'Bearer ' + secretB);
});
for (const badOrigin of ['*', 'https://gharwork.example/', 'https://evil-gharwork.example/path', 'http://gharwork.example', 'https://user:password@gharwork.example']) {
  test('registry rejects non-exact/insecure origin ' + badOrigin, () => assert.throws(() => fixture({ applications: [{ ...registry[0], origins: [badOrigin] }] })));
}
test('registry rejects plaintext credential, duplicate app and unknown permissions', () => {
  for (const applications of [[{ ...registry[0], secretHash: secretA }], [registry[0], registry[0]], [{ ...registry[0], permissions: ['admin'] }]]) assert.throws(() => fixture({ applications }));
});
test('session creation has random IDs, active state, maximum lifetime and no storage coupling', () => {
  const { authority, app } = fixture();
  const sessions = Array.from({ length: 100 }, () => authority.createSession(app, {}));
  assert.equal(new Set(sessions.map(value => value.sessionId)).size, 100);
  assert.ok(sessions.every(value => /^[A-Za-z0-9_-]{43}$/.test(value.sessionId) && value.state === 'active' && isIntegrationRoom(value.rendezvousId)));
  for (const body of [{ ttlSeconds: 86401 }, { ttlSeconds: 0 }, { ttlSeconds: '300' }, { appId: 'other' }, { storage: { mode: 'external' } }, null, []]) rejects(() => authority.createSession(app, body), 400);
});
test('application permission and object identity are enforced', () => {
  const { authority, app } = fixture();
  const reader = authority.authenticate('reader', 'Bearer ' + secretB);
  rejects(() => authority.createSession(reader, {}), 403);
  rejects(() => authority.createSession({ ...app }, {}), 401);
  rejects(() => authority.enroll(reader, 'x'.repeat(43), device().body), 403);
});
test('session access is isolated across applications', () => {
  const { authority, app, other } = fixture(), session = authority.createSession(app, {});
  rejects(() => authority.session(other, session.sessionId), 404);
  rejects(() => authority.enroll(other, session.sessionId, device().body), 404);
});
test('idempotent creation is scoped, detects changed request and cannot reopen ended sessions', () => {
  const { authority, app, other, advance } = fixture(), key = 'booking_123_request';
  const session = authority.createSession(app, {}, key);
  assert.equal(authority.createSession(app, { ttlSeconds: 3600, maxParticipants: 10 }, key).sessionId, session.sessionId);
  rejects(() => authority.createSession(app, { ttlSeconds: 60 }, key), 409);
  assert.notEqual(authority.createSession(other, {}, key).sessionId, session.sessionId);
  authority.revokeSession(authority.session(app, session.sessionId));
  assert.equal(authority.createSession(app, {}, key).state, 'ended');
  advance(60000); authority.sweep(); assert.equal(authority.idempotency.has('gharwork:' + key), false);
});
test('session and device capacity remain bounded', () => {
  const { authority, app } = fixture({ limits: { sessions: 1, sessionsPerApp: 1, devicesPerSession: 1, tokens: 1 } });
  const session = authority.createSession(app, {});
  rejects(() => authority.createSession(app, {}), 429);
  authority.enroll(app, session.sessionId, device().body);
  rejects(() => authority.enroll(app, session.sessionId, device('ahmed').body), 429);
});
test('token is opaque, hashes only are retained, scoped operations and TTL are bounded', () => {
  const { authority, app } = fixture(), session = authority.createSession(app, { ttlSeconds: 60 });
  const d = device(), grant = authority.enroll(app, session.sessionId, d.body);
  assert.match(grant.token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(grant.expiresAt, session.expiresAt);
  assert.ok(authority.tokens.has(hash(grant.token)) && !authority.tokens.has(grant.token));
  assert.ok(!JSON.stringify([...authority.tokens]).includes(grant.token));
  assert.ok(!JSON.stringify(authority.describe(authority.session(app, session.sessionId))).includes(grant.token));
  assert.deepEqual(grant.operations, ['signaling:join', 'signaling:send']);
  for (const body of [{ ttlSeconds: 601 }, { operations: ['chat'] }, { operations: ['signaling:send'] }, { origin: origin + '.evil' }, { authenticationPublicKey: 'bad' }, { encryptionPublicKey: Buffer.alloc(32).toString('base64url') }]) {
    rejects(() => authority.enroll(app, session.sessionId, { ...d.body, ...body }), body.origin ? 403 : 400);
  }
});
test('wrong session, peer/device, origin, malformed and developer tokens fail authorization', () => {
  const { authority, app } = fixture(), session = authority.createSession(app, {}), second = authority.createSession(app, {});
  const grant = authority.enroll(app, session.sessionId, device().body);
  authorized(authority, grant);
  for (const values of [[grant.token, second.rendezvousId, grant.peerId, origin], [grant.token, grant.rendezvousId, 'f'.repeat(32), origin],
    [grant.token, grant.rendezvousId, grant.peerId, originB], [secretA, grant.rendezvousId, grant.peerId, origin], ['invalid', grant.rendezvousId, grant.peerId, origin]]) rejects(() => authority.authorize(...values), 403);
});
test('device proof requires the approved private key and an unexpired challenge', () => {
  const { authority, app, advance } = fixture(), d = device(), session = authority.createSession(app, {});
  const grant = authority.enroll(app, session.sessionId, d.body), auth = authorized(authority, grant), pending = authority.challenge(auth, origin);
  const signature = sign(null, Buffer.from(pending.proof, 'base64url'), d.keys.privateKey).toString('base64url');
  authority.verifyProof(auth, pending, signature);
  rejects(() => authority.verifyProof(auth, pending, sign(null, Buffer.from(pending.proof, 'base64url'), device().keys.privateKey).toString('base64url')), 403);
  rejects(() => authority.verifyProof(auth, null, signature), 403);
  advance(10000); rejects(() => authority.verifyProof(auth, pending, signature), 403);
});
test('changed device key or origin requires explicit backend revocation', () => {
  const { authority, app } = fixture(), session = authority.createSession(app, {});
  authority.enroll(app, session.sessionId, device().body);
  rejects(() => authority.enroll(app, session.sessionId, device().body), 409);
  authority.revokeDevices(authority.session(app, session.sessionId), 'ali');
  authority.enroll(app, session.sessionId, device().body);
});
test('token replacement and participant revocation invalidate and disconnect all devices', () => {
  const { authority, app, disconnected } = fixture(), session = authority.createSession(app, {}), d = device();
  const first = authority.enroll(app, session.sessionId, d.body), ws = {};
  authority.attach(ws, authorized(authority, first));
  const replacement = authority.enroll(app, session.sessionId, d.body);
  assert.deepEqual(disconnected, [ws]); rejects(() => authorized(authority, first), 403);
  const tablet = authority.enroll(app, session.sessionId, { ...device().body, deviceId: 'tablet' });
  authority.revokeDevices(authority.session(app, session.sessionId), 'ali');
  for (const grant of [first, replacement, tablet]) rejects(() => authorized(authority, grant), 403);
  assert.equal(authority.tokens.size, 0);
});
test('expired tokens are rejected without waiting for sweep and active sockets close on sweep', () => {
  const { authority, app, disconnected, advance } = fixture(), session = authority.createSession(app, {});
  const grant = authority.enroll(app, session.sessionId, device('ali', { ttlSeconds: 1 }).body), ws = {};
  authority.attach(ws, authorized(authority, grant)); advance(1000);
  rejects(() => authorized(authority, grant), 403); assert.equal(authority.isActive(ws), false);
  authority.sweep(); assert.deepEqual(disconnected, [ws]); assert.equal(authority.tokens.size, 0);
});
for (const [name, action] of [['ended', 'end'], ['expired', 'expire'], ['revoked', 'app']]) test('session ' + name + ' invalidates tokens and cleans state', () => {
  const { authority, app, advance, disconnected } = fixture(), session = authority.createSession(app, { ttlSeconds: 1 });
  const grant = authority.enroll(app, session.sessionId, device().body), ws = {};
  authority.attach(ws, authorized(authority, grant));
  if (action === 'end') authority.revokeSession(authority.session(app, session.sessionId));
  if (action === 'app') authority.revokeApplication(app);
  if (action === 'expire') { advance(1000); authority.sweep(); }
  assert.equal(authority.sessions.get(session.sessionId).state, name);
  rejects(() => authorized(authority, grant), 403); assert.deepEqual(disconnected, [ws]);
  advance(60000); authority.sweep(); assert.equal(authority.sessions.size, 0);
  assert.ok(isIntegrationRoom(session.rendezvousId));
});
test('only one active socket per device token and destroy cleans all RAM state', () => {
  const { authority, app } = fixture(), session = authority.createSession(app, {}), grant = authority.enroll(app, session.sessionId, device().body);
  authority.attach({}, authorized(authority, grant)); rejects(() => authority.attach({}, authorized(authority, grant)), 409);
  authority.destroy(); assert.equal(authority.sessions.size + authority.tokens.size + authority.connections.size + authority.apps.size, 0);
});

test('per-application capacity and expired device slots remain bounded until backend revocation', () => {
  const { authority, app, other, advance } = fixture({ limits: { sessionsPerApp: 1, devicesPerSession: 1 } });
  const session = authority.createSession(app, {});
  rejects(() => authority.createSession(app, {}), 429);
  assert.equal(authority.createSession(other, {}).appId, other.appId);
  const d = device(), grant = authority.enroll(app, session.sessionId, { ...d.body, ttlSeconds: 1 });
  advance(1000); authority.sweep();
  rejects(() => authorized(authority, grant), 403);
  rejects(() => authority.enroll(app, session.sessionId, device('ahmed').body), 429);
  const refreshed = authority.enroll(app, session.sessionId, d.body);
  assert.equal(refreshed.peerId, grant.peerId);
  authority.revokeDevices(authority.session(app, session.sessionId), 'ali');
  assert.equal(authority.enroll(app, session.sessionId, device('ahmed').body).participantId, 'ahmed');
});

let child, base, disabledChild, disabledBase;
const sockets = new Set();
async function start(enabled, extra = {}) {
  const child = spawn(process.execPath, [fileURLToPath(new URL('./server.js', import.meta.url))], { env: { ...process.env,
    NODE_ENV: 'development', PORT: '0', SIGNALING_HOST: '127.0.0.1', ALLOWED_ORIGINS: standardOrigin,
    SELF_PING_URL: '', RENDER_EXTERNAL_URL: '', MUVLK_INTEGRATION_ENABLED: enabled ? '1' : '0',
    MUVLK_INTEGRATION_APPLICATIONS: JSON.stringify(registry), MAX_JOINS_PER_IP_PER_MINUTE: '200', ...extra }, stdio: ['ignore', 'pipe', 'pipe'] });
  const base = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Signaling test startup timed out.')), 10000);
    child.stdout.on('data', bytes => { const match = /Listening on 127\.0\.0\.1:(\d+)/.exec(String(bytes)); if (match) { clearTimeout(timeout); resolve('http://127.0.0.1:' + match[1]); } });
    child.stderr.on('data', () => {});
    child.once('exit', code => { clearTimeout(timeout); reject(new Error('Signaling test startup exited: ' + code)); });
  });
  return { child, base };
}
before(async () => { ({ child, base } = await start(true)); const disabled = await start(false); disabledChild = disabled.child; disabledBase = disabled.base; });
after(async () => {
  for (const ws of sockets) ws.terminate();
  for (const proc of [child, disabledChild]) if (proc && proc.exitCode === null) { const closed = new Promise(resolve => proc.once('exit', resolve)); proc.kill(); await closed; }
});
async function api(path = '/sessions', { method = 'POST', body = {}, app = 'gharwork', secret = secretA, headers = {}, target = base } = {}) {
  const response = await fetch(target + '/api/v1/integration' + path, { method, headers: { 'Content-Type': 'application/json', 'X-Muvlk-Application': app, Authorization: 'Bearer ' + secret, ...headers },
    body: method === 'POST' ? JSON.stringify(body) : undefined });
  const json = await response.json();
  assert.equal(json.success, response.ok);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  return { response, json, data: json.data };
}
async function open(browserOrigin = origin, target = base, query = '') {
  return await new Promise((resolve, reject) => {
    const ws = new WebSocket(target.replace('http:', 'ws:') + '/v1' + query, { origin: browserOrigin }); sockets.add(ws);
    ws.once('open', () => resolve(ws)); ws.once('error', reject);
  });
}
function message(ws, type, send) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { ws.off('message', receive); reject(new Error('Expected ' + type)); }, 3000);
    const receive = (bytes, binary) => {
      if (binary) { if (type === 'binary') { clearTimeout(timer); ws.off('message', receive); resolve(bytes); } return; }
      const value = JSON.parse(String(bytes));
      if (value.type === type) { clearTimeout(timer); ws.off('message', receive); resolve(value); }
    };
    ws.on('message', receive); if (send) ws.send(typeof send === 'string' || Buffer.isBuffer(send) ? send : JSON.stringify(send));
  });
}
const join = grant => ({ type: 'ROOM_JOIN', rendezvousId: grant.rendezvousId, peerId: grant.peerId, integration: { token: grant.token } });
async function live(participantId = 'ali', extra = {}) {
  const session = (await api()).data, d = device(participantId, extra);
  const grant = (await api('/sessions/' + session.sessionId + '/participants', { body: d.body })).data;
  return { session, d, grant };
}
async function connect(grant, d, ws) {
  ws ||= await open(grant.origin);
  const challenge = await message(ws, 'INTEGRATION_CHALLENGE', join(grant));
  const signature = sign(null, Buffer.from(challenge.proof, 'base64url'), d.keys.privateKey).toString('base64url');
  const peers = await message(ws, 'PEER_LIST', { ...join(grant), integration: { token: grant.token, signature } });
  return { ws, peers, signature };
}
test('real HTTP control API authenticates, creates, retrieves, and idempotently ends a session', async () => {
  const { data: session, response } = await api(); assert.equal(response.status, 201);
  assert.equal((await api('/sessions/' + session.sessionId, { method: 'GET' })).data.state, 'active');
  for (let i = 0; i < 2; i++) assert.equal((await api('/sessions/' + session.sessionId, { method: 'DELETE' })).data.state, 'ended');
  assert.equal((await api('/sessions/' + session.sessionId + '/participants', { body: device().body })).response.status, 409);
});
test('real HTTP rejects missing, invalid, disabled, malformed, isolated and insufficient credentials', async () => {
  for (const options of [{ headers: { Authorization: '' } }, { secret: secretB }, { app: 'disabled' }, { headers: { Authorization: 'Basic bad' } }]) assert.equal((await api('/sessions', options)).response.status, 401);
  assert.equal((await api('/sessions', { app: 'reader', secret: secretB })).response.status, 403);
  const session = (await api()).data;
  assert.equal((await api('/sessions/' + session.sessionId, { method: 'GET', app: 'other', secret: secretB })).response.status, 404);
});
test('real HTTP rejects browser control access, queries, unknown fields, invalid bodies and methods', async () => {
  for (const headers of [{ Origin: origin }, { 'Sec-Fetch-Site': 'same-origin' }]) assert.equal((await api('/sessions', { headers })).response.status, 403);
  assert.equal((await api('/sessions?secret=placeholder')).response.status, 400);
  assert.equal((await api('/sessions', { body: { appId: 'other' } })).response.status, 400);
  assert.equal((await api('/sessions', { body: null })).response.status, 400);
  assert.equal((await api('/sessions', { method: 'GET' })).response.status, 405);
  assert.equal((await api('/sessions', { headers: { 'Content-Type': 'text/plain' } })).response.status, 415);
  const malformed = await fetch(base + '/api/v1/integration/sessions', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Muvlk-Application': 'gharwork', Authorization: 'Bearer ' + secretA }, body: '{' });
  assert.equal(malformed.status, 400);
  assert.equal((await api('/sessions', { body: { filler: 'x'.repeat(17000) } })).response.status, 413);
});
test('real HTTP create idempotency returns same session and rejects conflicts', async () => {
  const headers = { 'Idempotency-Key': 'booking_123_live_request' };
  assert.equal((await api('/sessions', { headers })).data.sessionId, (await api('/sessions', { headers })).data.sessionId);
  assert.equal((await api('/sessions', { headers, body: { ttlSeconds: 1 } })).response.status, 409);
});
test('integration-disabled server preserves standard signaling and denies reserved namespaces permanently', async () => {
  assert.equal((await api('/sessions', { target: disabledBase })).response.status, 404);
  const ws = await open(standardOrigin, disabledBase);
  assert.equal((await message(ws, 'PEER_LIST', { type: 'ROOM_JOIN', rendezvousId: 'standard-disabled-room', peerId: 'a'.repeat(32) })).peers.length, 0);
  assert.match((await message(ws, 'ERROR', { type: 'ROOM_JOIN', rendezvousId: 'muvlk-integration:v1:' + randomBytes(32).toString('base64url'), peerId: 'a'.repeat(32) })).message, /authorization failed/);
});
test('integration origins cannot join standard rooms; room IDs alone and foreign tokens cannot join integration', async () => {
  const { grant } = await live(), ws = await open();
  for (const request of [{ type: 'ROOM_JOIN', rendezvousId: 'standard', peerId: grant.peerId }, { type: 'ROOM_JOIN', rendezvousId: grant.rendezvousId, peerId: grant.peerId },
    { ...join(grant), rendezvousId: 'muvlk-integration:v1:' + randomBytes(32).toString('base64url') }, { ...join(grant), peerId: 'f'.repeat(32) }]) await message(ws, 'ERROR', request);
  const wrongOrigin = await open(originB); await message(wrongOrigin, 'ERROR', join(grant));
  const publicSocket = await open(standardOrigin); await message(publicSocket, 'ERROR', { type: 'ROOM_JOIN', rendezvousId: grant.rendezvousId, peerId: grant.peerId });
});
test('real WebSocket proof rejects wrong key, consumed proof, cross-socket replay and simultaneous reuse', async () => {
  const { grant, d } = await live(), ws = await open();
  const challenge = await message(ws, 'INTEGRATION_CHALLENGE', join(grant));
  const signature = sign(null, Buffer.from(challenge.proof, 'base64url'), d.keys.privateKey).toString('base64url');
  await message(ws, 'ERROR', { ...join(grant), integration: { token: grant.token, signature: sign(null, Buffer.from(challenge.proof, 'base64url'), device().keys.privateKey).toString('base64url') } });
  await message(ws, 'ERROR', { ...join(grant), integration: { token: grant.token, signature } });
  const other = await open(); await message(other, 'ERROR', { ...join(grant), integration: { token: grant.token, signature } });
  await connect(grant, d, ws);
  const otherChallenge = await message(other, 'INTEGRATION_CHALLENGE', join(grant));
  await message(other, 'ERROR', { ...join(grant), integration: { token: grant.token, signature: sign(null, Buffer.from(otherChallenge.proof, 'base64url'), d.keys.privateKey).toString('base64url') } });
});
test('real WebSocket routes existing JSON and binary negotiation without chat and preserves PING', async () => {
  const { session, grant, d } = await live(), alice = (await connect(grant, d)).ws;
  const bobDevice = device('ahmed'), bobGrant = (await api('/sessions/' + session.sessionId + '/participants', { body: bobDevice.body })).data;
  const joined = message(alice, 'ROOM_JOIN'); const bob = (await connect(bobGrant, bobDevice)).ws; assert.equal((await joined).peerId, bobGrant.peerId);
  const offer = message(bob, 'OFFER'); alice.send(JSON.stringify({ type: 'OFFER', to: bobGrant.peerId, payload: { sdp: 'negotiation-fixture' }, from: 'spoof' }));
  assert.equal((await offer).from, grant.peerId);
  const binary = Buffer.alloc(164); binary.writeUInt16BE(122, 0); Buffer.from(grant.peerId, 'hex').copy(binary, 38); Buffer.from(bobGrant.peerId, 'hex').copy(binary, 54); binary.writeUInt16BE(4, 70);
  const forwarded = message(bob, 'binary'); alice.send(binary); assert.deepEqual(await forwarded, binary);
  const spoof = Buffer.from(binary); spoof[38] ^= 1; await message(alice, 'ERROR', spoof);
  await message(alice, 'ERROR', { type: 'CHAT_MESSAGE', to: bobGrant.peerId, text: 'rejected' });
  await message(alice, 'PONG', { type: 'PING' });
});
test('participant operations restrict signaling and TURN without exposing future SDK features', async () => {
  const { grant, d } = await live('ali', { operations: ['signaling:join'] }), { ws } = await connect(grant, d);
  assert.match((await message(ws, 'ERROR', { type: 'OFFER', to: 'f'.repeat(32) })).message, /not permitted/);
  assert.match((await message(ws, 'ERROR', { type: 'TURN_CREDENTIALS' })).message, /not permitted/);
});
test('revocation closes active socket, notifies remaining peer and blocks reconnect', async () => {
  const { session, grant, d } = await live(), alice = (await connect(grant, d)).ws;
  const bobDevice = device('ahmed'), bobGrant = (await api('/sessions/' + session.sessionId + '/participants', { body: bobDevice.body })).data;
  const bob = (await connect(bobGrant, bobDevice)).ws;
  const left = message(bob, 'ROOM_LEAVE'), closed = new Promise(resolve => alice.once('close', code => resolve(code)));
  assert.equal((await api('/sessions/' + session.sessionId + '/participants/ali', { method: 'DELETE' })).response.status, 200);
  assert.equal((await left).peerId, grant.peerId); assert.equal(await closed, 4403);
  await message(await open(), 'ERROR', join(grant));
});
test('ended session closes sockets, rejects old credentials and stays reserved', async () => {
  const { session, grant, d } = await live(), { ws } = await connect(grant, d), closed = new Promise(resolve => ws.once('close', resolve));
  await api('/sessions/' + session.sessionId, { method: 'DELETE' }); await closed;
  await message(await open(), 'ERROR', join(grant));
  await message(await open(standardOrigin), 'ERROR', { type: 'ROOM_JOIN', rendezvousId: grant.rendezvousId, peerId: grant.peerId });
});
test('expired token closes live socket and rejects reconnect on real timer', async () => {
  const { grant, d } = await live('ali', { ttlSeconds: 1 }), { ws } = await connect(grant, d);
  const code = await new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error('Expired socket stayed open.')), 3500); ws.once('close', code => { clearTimeout(timer); resolve(code); }); });
  assert.equal(code, 4403); await message(await open(), 'ERROR', join(grant));
});
test('expired session rejects HTTP enrollment and real signaling connections', async () => {
  const session = (await api('/sessions', { body: { ttlSeconds: 1 } })).data;
  await new Promise(resolve => setTimeout(resolve, 1050));
  assert.equal((await api('/sessions/' + session.sessionId, { method: 'GET' })).data.state, 'expired');
  assert.equal((await api('/sessions/' + session.sessionId + '/participants', { body: device().body })).response.status, 409);
});
test('secure origin upgrade rejects hostile origins and credentials in URL', async () => {
  await assert.rejects(open('https://evil-gharwork.example'));
  await assert.rejects(open(origin, base, '?token=placeholder'));
});
test('real standard signaling remains compatible with duplicate join and peer departure', async () => {
  const alice = await open(standardOrigin), bob = await open(standardOrigin), room = randomBytes(32).toString('hex');
  await message(alice, 'PEER_LIST', { type: 'ROOM_JOIN', rendezvousId: room, peerId: 'a'.repeat(32), protocolVersion: 1 });
  await message(bob, 'ERROR', { type: 'ROOM_JOIN', rendezvousId: room, peerId: 'a'.repeat(32), protocolVersion: 1 });
  assert.deepEqual((await message(bob, 'PEER_LIST', { type: 'ROOM_JOIN', rendezvousId: room, peerId: 'b'.repeat(32), protocolVersion: 1 })).peers, ['a'.repeat(32)]);
  const leave = message(alice, 'ROOM_LEAVE'); bob.send(JSON.stringify({ type: 'ROOM_LEAVE' })); assert.equal((await leave).peerId, 'b'.repeat(32));
});
test('HTTP transport enforcement ignores untrusted forwarding headers and rate limits are per application', async () => {
  const authority = fixture().authority;
  const handler = createIntegrationHttp(authority, { production: true });
  const server = http.createServer(async (req, res) => { await handler(req, res); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try { assert.equal((await api('/sessions', { target: 'http://127.0.0.1:' + server.address().port, headers: { 'X-Forwarded-Proto': 'https' } })).response.status, 426); }
  finally { await new Promise(resolve => server.close(resolve)); }
  const limited = createIntegrationHttp(authority, { rateLimits: { app: 1, ip: 100, global: 100 } });
  const server2 = http.createServer(async (req, res) => { await limited(req, res); });
  await new Promise(resolve => server2.listen(0, '127.0.0.1', resolve));
  const target = 'http://127.0.0.1:' + server2.address().port;
  try {
    assert.equal((await api('/sessions', { target })).response.status, 201);
    const rejected = await api('/sessions', { target }); assert.equal(rejected.response.status, 429); assert.equal(rejected.response.headers.get('retry-after'), '60');
    assert.equal((await api('/sessions', { target, app: 'other', secret: secretB })).response.status, 201);
  } finally { await new Promise(resolve => server2.close(resolve)); }
});
test('server-only Next forwarder passes credentials to authority, retains no state and sanitizes failures', async () => {
  const saved = { ...process.env };
  try {
    process.env.NODE_ENV = 'development'; process.env.MUVLK_INTEGRATION_ENABLED = '1'; process.env.MUVLK_INTEGRATION_CONTROL_ORIGIN = base;
    const request = (extra = {}) => new Request('http://localhost:3000/api/v1/integration/sessions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + secretA, 'X-Muvlk-Application': 'gharwork', ...extra }, body: '{}' });
    const response = await forwardIntegration(request()); assert.equal(response.status, 201); assert.equal((await response.json()).data.state, 'active');
    assert.equal((await forwardIntegration(request({ Authorization: 'Bearer invalid' }))).status, 401);
    assert.equal((await forwardIntegration(request({ Origin: origin }))).status, 403);
    process.env.MUVLK_INTEGRATION_CONTROL_ORIGIN = 'http://evil.example'; assert.equal((await forwardIntegration(request())).status, 503);
    process.env.MUVLK_INTEGRATION_CONTROL_ORIGIN = base + '/redirect'; assert.equal((await forwardIntegration(request())).status, 503);
    process.env.MUVLK_INTEGRATION_ENABLED = '0'; assert.equal((await forwardIntegration(request())).status, 404);
  } finally { for (const key of ['NODE_ENV', 'MUVLK_INTEGRATION_ENABLED', 'MUVLK_INTEGRATION_CONTROL_ORIGIN']) if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; }
});

function rawControl(target, { headers = [], bytes = '{}', incomplete = false } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(target + '/api/v1/integration/sessions', { method: 'POST', headers: [
      'Host', new URL(target).host, 'Content-Type', 'application/json', 'X-Muvlk-Application', 'gharwork',
      'Authorization', 'Bearer ' + secretA, ...headers,
    ] }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => { resolve({ status: res.statusCode, headers: res.headers, body: JSON.parse(Buffer.concat(chunks)) }); req.destroy(); });
    });
    req.on('error', reject);
    if (incomplete) req.write(bytes); else req.end(bytes);
  });
}

test('duplicate authorization/application headers and invalid UTF-8 cannot mutate state', async () => {
  for (const headers of [['Authorization', 'Bearer ' + secretB], ['X-Muvlk-Application', 'other'], ['Content-Type', 'text/plain']]) {
    assert.equal((await rawControl(base, { headers })).status, 400);
  }
  const bytes = Buffer.concat([Buffer.from('{"ttlSeconds":60,"unexpected":"'), Buffer.from([0xc0, 0xaf]), Buffer.from('"}')]);
  assert.equal((await rawControl(base, { bytes })).status, 400);
});

test('chunked request size and stalled bodies are bounded before any session is created', async () => {
  const { authority } = fixture();
  const handler = createIntegrationHttp(authority, { bodyTimeoutMs: 40 });
  const server = http.createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const target = 'http://127.0.0.1:' + server.address().port;
    assert.equal((await rawControl(target, { bytes: 'x'.repeat(16385) })).status, 413);
    const response = await rawControl(target, { bytes: '{', incomplete: true });
    assert.equal(response.status, 408); assert.equal(response.headers.connection, 'close');
    assert.equal(authority.sessions.size, 0);
  } finally { await new Promise(resolve => server.close(resolve)); }
});

test('unauthenticated flooding and authenticated control calls have independent IP and global caps', async () => {
  const { authority } = fixture();
  const handler = createIntegrationHttp(authority, { trustProxy: true, rateLimits: { global: 3, ip: 1, app: 100 } });
  const server = http.createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const target = 'http://127.0.0.1:' + server.address().port;
  try {
    assert.equal((await api('/sessions', { target, secret: secretB, headers: { 'X-Forwarded-For': '192.0.2.1' } })).response.status, 401);
    assert.equal((await api('/sessions', { target, headers: { 'X-Forwarded-For': '192.0.2.1' } })).response.status, 429);
    assert.equal((await api('/sessions', { target, headers: { 'X-Forwarded-For': '192.0.2.2' } })).response.status, 201);
    assert.equal((await api('/sessions', { target, headers: { 'X-Forwarded-For': '192.0.2.3' } })).response.status, 429);
  } finally { await new Promise(resolve => server.close(resolve)); }
});

test('a foreign application token cannot authenticate to another application session on a real socket', async () => {
  const { grant } = await live();
  const session = (await api('/sessions', { app: 'other', secret: secretB })).data;
  const d = device('other-user', { origin: originB });
  const otherGrant = (await api('/sessions/' + session.sessionId + '/participants', { app: 'other', secret: secretB, body: d.body })).data;
  const ws = await open(originB);
  await message(ws, 'ERROR', { ...join(otherGrant), integration: { token: grant.token } });
  await connect(otherGrant, d, ws);
});

test('grant refresh closes the previous live connection; device revocation leaves other devices active', async () => {
  const { session, grant, d } = await live(), alice = (await connect(grant, d)).ws;
  const closed = new Promise(resolve => alice.once('close', resolve));
  const replacement = (await api('/sessions/' + session.sessionId + '/participants', { body: d.body })).data;
  assert.equal(await closed, 4403);
  await message(await open(), 'ERROR', join(grant));
  const replacementSocket = (await connect(replacement, d)).ws;
  const tablet = device('ali', { deviceId: 'tablet' });
  const tabletGrant = (await api('/sessions/' + session.sessionId + '/participants', { body: tablet.body })).data;
  const tabletSocket = (await connect(tabletGrant, tablet)).ws;
  const revoked = new Promise(resolve => replacementSocket.once('close', resolve));
  assert.equal((await api('/sessions/' + session.sessionId + '/participants/ali/devices/phone', { method: 'DELETE' })).response.status, 200);
  assert.equal(await revoked, 4403); await message(tabletSocket, 'PONG', { type: 'PING' });
});

test('scoped TURN credentials expire no later than integration access', async () => {
  const testServer = await start(true, { TURN_SHARED_SECRET: randomBytes(32).toString('hex') });
  try {
    const session = (await api('/sessions', { target: testServer.base })).data, d = device('ali', { ttlSeconds: 30, operations: ['signaling:join', 'turn:credentials'] });
    const grant = (await api('/sessions/' + session.sessionId + '/participants', { target: testServer.base, body: d.body })).data;
    const { ws } = await connect(grant, d, await open(origin, testServer.base));
    const { credentials } = await message(ws, 'TURN_CREDENTIALS', { type: 'TURN_CREDENTIALS' });
    assert.ok(credentials.expiresAt <= grant.expiresAt && credentials.expiresAt > Date.now());
  } finally { const closed = new Promise(resolve => testServer.child.once('exit', resolve)); testServer.child.kill(); await closed; }
});

test('production integration joins reject insecure sockets even on an allowed standard origin', async () => {
  const testServer = await start(true, { NODE_ENV: 'production', ALLOWED_ORIGINS: origin });
  try {
    const ws = await open(origin, testServer.base);
    await message(ws, 'ERROR', { type: 'ROOM_JOIN', rendezvousId: 'muvlk-integration:v1:' + randomBytes(32).toString('base64url'), peerId: 'a'.repeat(32), integration: { token: randomBytes(32).toString('base64url') } });
    await assert.rejects(open(originB, testServer.base));
  } finally { const closed = new Promise(resolve => testServer.child.once('exit', resolve)); testServer.child.kill(); await closed; }
});

test('Next forwarder cancels stalled bodies, bounds streaming input and sanitizes oversized authority output', async () => {
  const saved = { ...process.env };
  let server;
  try {
    process.env.NODE_ENV = 'development'; process.env.MUVLK_INTEGRATION_ENABLED = '1'; process.env.MUVLK_INTEGRATION_CONTROL_ORIGIN = base;
    const url = 'http://localhost:3000/api/v1/integration/sessions';
    const options = { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + secretA, 'X-Muvlk-Application': 'gharwork' }, duplex: 'half' };
    let cancelled = false;
    const controller = new AbortController();
    const pending = forwardIntegration(new Request(url, { ...options, signal: controller.signal, body: new ReadableStream({ cancel() { cancelled = true; } }) }));
    controller.abort(); assert.equal((await pending).status, 408); assert.equal(cancelled, true);
    const tooLarge = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(16385)); controller.close(); } });
    assert.equal((await forwardIntegration(new Request(url, { ...options, body: tooLarge }))).status, 413);
    server = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ success: true, data: 'x'.repeat(65536) })); });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    process.env.MUVLK_INTEGRATION_CONTROL_ORIGIN = 'http://127.0.0.1:' + server.address().port;
    const response = await forwardIntegration(new Request(url, { ...options, body: '{}' }));
    assert.equal(response.status, 502); assert.equal((await response.json()).error.code, 'unavailable');
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    for (const key of ['NODE_ENV', 'MUVLK_INTEGRATION_ENABLED', 'MUVLK_INTEGRATION_CONTROL_ORIGIN']) if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key];
  }
});

test('application revocation closes all its sessions and leaves another application connected', async () => {
  const isolated = await start(true);
  try {
    const session = (await api('/sessions', { target: isolated.base })).data;
    const d = device(), grant = (await api('/sessions/' + session.sessionId + '/participants', { target: isolated.base, body: d.body })).data;
    const ws = (await connect(grant, d, await open(origin, isolated.base))).ws;
    const second = (await api('/sessions', { target: isolated.base })).data;
    const secondDevice = device('ahmed'), secondGrant = (await api('/sessions/' + second.sessionId + '/participants', { target: isolated.base, body: secondDevice.body })).data;
    const secondWs = (await connect(secondGrant, secondDevice, await open(origin, isolated.base))).ws;
    const foreign = (await api('/sessions', { target: isolated.base, app: 'other', secret: secretB })).data;
    const foreignDevice = device('customer', { origin: originB }), foreignGrant = (await api('/sessions/' + foreign.sessionId + '/participants', { target: isolated.base, app: 'other', secret: secretB, body: foreignDevice.body })).data;
    const foreignWs = (await connect(foreignGrant, foreignDevice, await open(originB, isolated.base))).ws;
    const closed = [ws, secondWs].map(socket => new Promise(resolve => socket.once('close', resolve)));
    assert.equal((await api('/application', { target: isolated.base, method: 'DELETE' })).response.status, 200);
    assert.deepEqual(await Promise.all(closed), [4403, 4403]);
    assert.equal((await api('/sessions', { target: isolated.base })).response.status, 401);
    await assert.rejects(open(origin, isolated.base));
    await message(await open(standardOrigin, isolated.base), 'ERROR', join(grant));
    await message(foreignWs, 'PONG', { type: 'PING' });
    assert.equal((await api('/sessions/' + foreign.sessionId, { target: isolated.base, app: 'other', secret: secretB, method: 'GET' })).data.state, 'active');
  } finally {
    const exited = new Promise(resolve => isolated.child.once('exit', resolve)); isolated.child.kill(); await exited;
  }
});

test('a process restart with the same registry loses session authority and rejects old tokens and proofs', async () => {
  let isolated = await start(true);
  try {
    const session = (await api('/sessions', { target: isolated.base })).data;
    const d = device(), grant = (await api('/sessions/' + session.sessionId + '/participants', { target: isolated.base, body: d.body })).data;
    const { signature } = await connect(grant, d, await open(origin, isolated.base));
    const exited = new Promise(resolve => isolated.child.once('exit', resolve)); isolated.child.kill(); await exited;
    isolated = await start(true);
    assert.equal((await api('/sessions/' + session.sessionId, { target: isolated.base, method: 'GET' })).response.status, 404);
    const ws = await open(origin, isolated.base);
    await message(ws, 'ERROR', join(grant));
    await message(ws, 'ERROR', { ...join(grant), integration: { token: grant.token, signature } });
    await message(await open(standardOrigin, isolated.base), 'ERROR', { type: 'ROOM_JOIN', rendezvousId: grant.rendezvousId, peerId: grant.peerId });
    assert.notEqual((await api('/sessions', { target: isolated.base })).data.sessionId, session.sessionId);
  } finally {
    if (isolated.child.exitCode === null) {
      const exited = new Promise(resolve => isolated.child.once('exit', resolve)); isolated.child.kill(); await exited;
    }
  }
});
