import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { createIsolatedService } from '../server/index.mjs';

const opaque = () => randomBytes(32).toString('base64url');
const deferred = () => {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
};
function defaults(publicOrigin = 'http://127.0.0.1:3046') {
  const claims = { appId: 'app_a', accountId: 'account_a', participantId: 'alice', deviceId: 'phone', conversationId: 'booking_a',
    sessionId: opaque(), sessionExpiresAt: Date.now() + 90000, parentOrigin: 'http://localhost:3047', mode: 'ephemeral', label: 'Private booking chat' };
  return { claims, options: {
    publicOrigin, parentOrigins: [claims.parentOrigin], signalingUrl: 'ws://127.0.0.1:3048/v1', allowLoopback: true,
    authorizeLaunch: async () => structuredClone(claims),
    authenticateFrame: async req => req.headers.cookie === 'isolated-test=alice' ? { accountId: 'account_a', subjectId: 'independent_alice' } : null,
    authorizeAccess: async () => true,
    authorizeDevice: async (_claims, device) => ({ grant: { appId: claims.appId, sessionId: claims.sessionId, origin: publicOrigin, participantId: device.participantId, deviceId: device.deviceId } }),
    fetchSession: async () => ({ appId: claims.appId, sessionId: claims.sessionId, state: 'active' }),
  } };
}
async function fixture(t, overrides = {}) {
  let service;
  const server = createServer((req, res) => { void service.handle(req, res); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address(), publicOrigin = `http://127.0.0.1:${address.port}`;
  const { claims, options } = defaults(publicOrigin);
  Object.assign(options, typeof overrides === 'function' ? overrides({ claims, options, publicOrigin }) : overrides);
  service = createIsolatedService(options);
  t.after(async () => { service.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  const request = ({ path = '/api/frame', method = 'POST', body, headers = {}, timeout = 15000 } = {}) => new Promise((resolve, reject) => {
    const bytes = body === undefined ? undefined : typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
    const req = httpRequest(publicOrigin + path, { method, headers: { ...(method === 'POST' ? { origin: publicOrigin, 'content-type': 'application/json', cookie: 'isolated-test=alice' } : {}), ...headers } }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8'); let value;
        try { value = JSON.parse(text); } catch { value = text; }
        resolve({ status: res.statusCode, headers: res.headers, value });
      });
      res.on('error', reject);
    });
    req.setTimeout(timeout, () => req.destroy(new Error('Test request timed out')));
    req.on('error', reject); req.end(bytes);
  });
  const launch = () => service.issueLaunch({ accountId: claims.accountId }, { booking: 'booking_a' });
  const redeem = async (entry, { headers, payload = {}, sequence = 0 } = {}) => request({ headers, body: { binding: entry.binding, sequence, action: 'redeem', payload: { token: entry.token, challenge: opaque(), sessionId: entry.sessionId, ...payload } } });
  const open = async () => {
    const entry = await launch(), result = await redeem(entry); assert.equal(result.status, 200);
    let sequence = 0;
    return { entry, result, call: (action, payload = {}, extra = {}) => request({ ...extra, headers: { 'x-muvlk-frame': result.value.access, ...extra.headers }, body: { binding: entry.binding, sequence: ++sequence, action, payload } }) };
  };
  return { service, request, launch, redeem, open, claims, options, publicOrigin };
}
function device(claims, publicOrigin) {
  const pair = generateKeyPairSync('ed25519');
  const authenticationPublicKey = pair.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64url');
  return { pair, enrollment: { participantId: claims.participantId, deviceId: claims.deviceId, origin: publicOrigin,
    authenticationPublicKey, encryptionPublicKey: opaque() } };
}
async function prove(f, view, identity = device(f.claims, f.publicOrigin)) {
  const challenge = await view.call('challenge', { enrollment: identity.enrollment }); assert.equal(challenge.status, 200);
  const signature = sign(null, Buffer.from(challenge.value.proof, 'base64url'), identity.pair.privateKey).toString('base64url');
  const authorized = await view.call('authorize', { signature }); assert.equal(authorized.status, 200);
  return { identity, challenge, signature, authorized };
}

test('configuration requires an independent origin, TLS by default, all trust callbacks, and relay credentials', () => {
  const { options } = defaults();
  const invalid = [
    { parentOrigins: [options.publicOrigin] }, { parentOrigins: ['http://127.0.0.1:9999'] }, { allowLoopback: false },
    { publicOrigin: 'http://private.example' }, { publicOrigin: options.publicOrigin + '/' },
    { parentOrigins: ['https://parent.example/path'] }, { parentOrigins: [] },
    { signalingUrl: 'ws://signaling.example/v1' }, { signalingUrl: options.signalingUrl + '?secret=a' },
    { signalingUrl: 'wss://user:password@signaling.example/v1' }, { signalingUrl: 'wss://signaling.example/other' },
    { iceTransportPolicy: 'relay' }, { iceTransportPolicy: 'invalid' },
    ...['authorizeLaunch', 'authenticateFrame', 'authorizeAccess', 'authorizeDevice', 'fetchSession'].map(key => ({ [key]: undefined })),
  ];
  for (const changed of invalid) assert.throws(() => createIsolatedService({ ...options, ...changed }), undefined, JSON.stringify(Object.keys(changed)));
  const secure = createIsolatedService({ ...options, allowLoopback: false, publicOrigin: 'https://private.example', parentOrigins: ['https://app.example'], signalingUrl: 'wss://signal.example/v1' });
  secure.close();
  const relay = createIsolatedService({ ...options, iceTransportPolicy: 'relay', iceServers: [{ urls: 'turns:relay.example:5349', username: 'short_lived', credential: 'test_credential' }] });
  relay.close();
});

test('launch rejects malformed trusted claims, unsupported persistence, and closed service', async t => {
  const f = await fixture(t);
  for (const change of [{ accountId: '../escape' }, { sessionId: 'bad' }, { sessionExpiresAt: Date.now() - 1 }, { parentOrigin: 'https://other.example' }, { mode: 'external' }, { mode: 'local' }, { label: 'x'.repeat(81) }]) {
    const previous = { ...f.claims }; Object.assign(f.claims, change);
    await assert.rejects(f.launch); Object.assign(f.claims, previous);
  }
  f.service.close(); await assert.rejects(f.launch);
});

test('launch URL/config contain no capability; one redemption consumes the launch and pins the account subject', async t => {
  const f = await fixture(t), launch = await f.launch();
  assert.equal(new URL(launch.frameUrl).origin, f.publicOrigin);
  assert.ok(!launch.frameUrl.includes(launch.token));
  const config = await f.request({ path: `/config/${launch.binding}`, method: 'GET' });
  assert.equal(config.status, 200); assert.equal(config.value.binding, launch.binding);
  assert.ok(!JSON.stringify(config.value).includes(launch.token));
  const accepted = await f.redeem(launch); assert.equal(accepted.status, 200); assert.match(accepted.value.access, /^[A-Za-z0-9_-]{43}$/);
  assert.equal((await f.redeem(launch)).status, 403);
  assert.equal((await f.request({ path: `/config/${launch.binding}`, method: 'GET' })).status, 410);
  assert.equal((await f.request({ path: `/frame/${launch.binding}`, method: 'GET' })).status, 410);
});

test('a stolen launch capability cannot replace independent login or account authentication', async t => {
  const f = await fixture(t, { authenticateFrame: async req => req.headers.cookie === 'isolated-test=alice' ? { accountId: 'account_a', subjectId: 'alice' } : req.headers.cookie === 'isolated-test=bob' ? { accountId: 'account_b', subjectId: 'bob' } : null });
  const launch = await f.launch();
  assert.equal((await f.redeem(launch, { headers: { cookie: '' } })).status, 403);
  assert.equal((await f.redeem(launch, { headers: { cookie: 'isolated-test=bob' } })).status, 403);
  assert.equal((await f.redeem(launch)).status, 200);
});

test('redeem binds the exact token, sequence, session, and approved business policy', async t => {
  let permitted = true;
  const f = await fixture(t, { authorizeAccess: async () => permitted });
  const launch = await f.launch();
  assert.equal((await f.redeem(launch, { payload: { token: opaque() } })).status, 403);
  assert.equal((await f.redeem(launch, { payload: { sessionId: opaque() } })).status, 403);
  assert.equal((await f.redeem(launch, { sequence: 1 })).status, 403);
  assert.equal((await f.redeem(launch, { payload: { extra: 'untrusted' } })).status, 400);
  permitted = false; assert.equal((await f.redeem(launch)).status, 403);
  permitted = true; assert.equal((await f.redeem(launch)).status, 403, 'denied redemption cannot be reused');
});

test('HTTP ingress enforces Host, Origin, fetch-site, JSON, URL and exact schemas', async t => {
  const f = await fixture(t), launch = await f.launch();
  const body = { binding: launch.binding, sequence: 0, action: 'redeem', payload: { token: launch.token, challenge: opaque(), sessionId: launch.sessionId } };
  for (const headers of [{ host: 'foreign.example' }, { origin: '' }, { origin: 'https://parent.example' }, { 'sec-fetch-site': 'cross-site' }, { origin: [f.publicOrigin, f.publicOrigin] }, { 'x-muvlk-frame': ['a', 'b'] }]) {
    assert.equal((await f.request({ body, headers })).status, 403);
  }
  assert.equal((await f.request({ body, headers: { 'content-type': 'text/plain' } })).status, 415);
  assert.equal((await f.request({ path: '/api/frame?token=secret', body })).status, 400);
  assert.equal((await f.request({ path: '/api/launch', body })).status, 404);
  assert.equal((await f.request({ body: '{bad json' })).status, 400);
  assert.equal((await f.request({ body: Buffer.from([0xff, 0xfe]) })).status, 400);
  assert.equal((await f.request({ body: { ...body, accountId: 'account_b' } })).status, 400);
  assert.equal((await f.request({ body: { ...body, sequence: 0.5 } })).status, 400);
  assert.equal((await f.redeem(launch)).status, 200);
});

test('security response headers restrict frame authority and disable plaintext-sensitive browser capabilities', async t => {
  const f = await fixture(t), launch = await f.launch();
  const response = await f.request({ method: 'GET', path: `/frame/${launch.binding}` });
  assert.equal(response.status, 200);
  assert.equal(response.headers['cache-control'], 'no-store');
  assert.equal(response.headers['referrer-policy'], 'no-referrer');
  assert.equal(response.headers['x-content-type-options'], 'nosniff');
  assert.equal(response.headers['cross-origin-resource-policy'], 'same-origin');
  assert.match(response.headers['content-security-policy'], /frame-ancestors http:\/\/localhost:3047;/);
  assert.match(response.headers['content-security-policy'], /form-action 'none'/);
  assert.match(response.headers['content-security-policy'], /require-trusted-types-for 'script'/);
  assert.match(response.headers['permissions-policy'], /camera=\(\), microphone=\(\)/);
  assert.ok(!String(response.value).includes(launch.token));
  assert.equal((await f.request({ method: 'GET', path: '/healthz' })).status, 200);
});

test('access credentials bind a single launch, monotonic request sequence, and stable independent subject', async t => {
  let subject = 'subject_a';
  const f = await fixture(t, { authenticateFrame: async () => ({ accountId: 'account_a', subjectId: subject }) });
  const first = await f.open(), second = await f.open();
  const command = { binding: first.entry.binding, sequence: 1, action: 'command', payload: { action: 'ping' } };
  assert.equal((await f.request({ body: command, headers: { 'x-muvlk-frame': second.result.value.access } })).status, 403);
  assert.equal((await f.request({ body: { ...command, sequence: 2 }, headers: { 'x-muvlk-frame': first.result.value.access } })).status, 403);
  assert.equal((await first.call('command', { action: 'ping' })).status, 200);
  assert.equal((await f.request({ body: command, headers: { 'x-muvlk-frame': first.result.value.access } })).status, 403);
  subject = 'subject_b'; assert.equal((await first.call('command', { action: 'ping' })).status, 403);
});

test('device challenge proves the enrolled Ed25519 key and rejects wrong key, replay, and identity substitution', async t => {
  let calls = 0;
  const f = await fixture(t, ({ options }) => {
    const original = options.authorizeDevice;
    return { authorizeDevice: async (...args) => { calls++; return original(...args); } };
  });
  const view = await f.open(), identity = device(f.claims, f.publicOrigin);
  for (const changed of [{ participantId: 'bob' }, { deviceId: 'foreign_phone' }, { origin: 'https://foreign.example' }, { authenticationPublicKey: 'bad' }, { encryptionPublicKey: opaque() + 'x' }]) {
    assert.equal((await view.call('challenge', { enrollment: { ...identity.enrollment, ...changed } })).status, 400);
  }
  const challenge = await view.call('challenge', { enrollment: identity.enrollment }); assert.equal(challenge.status, 200);
  const wrongPair = generateKeyPairSync('ed25519');
  const wrong = sign(null, Buffer.from(challenge.value.proof, 'base64url'), wrongPair.privateKey).toString('base64url');
  assert.equal((await view.call('authorize', { signature: wrong })).status, 403); assert.equal(calls, 0);
  const original = sign(null, Buffer.from(challenge.value.proof, 'base64url'), identity.pair.privateKey).toString('base64url');
  assert.equal((await view.call('authorize', { signature: original })).status, 403, 'failed proof attempt consumes challenge');
  const result = await prove(f, view, identity); assert.equal(calls, 1);
  assert.equal((await view.call('authorize', { signature: result.signature })).status, 403);
  assert.equal((await view.call('challenge', { enrollment: device(f.claims, f.publicOrigin).enrollment })).status, 403);
  assert.equal((await view.call('snapshot')).status, 200);
});

test('device proof from one frame cannot authorize another frame even with identical enrolled keys', async t => {
  const f = await fixture(t), first = await f.open(), second = await f.open(), identity = device(f.claims, f.publicOrigin);
  const challenge = await first.call('challenge', { enrollment: identity.enrollment });
  assert.equal((await second.call('challenge', { enrollment: identity.enrollment })).status, 200);
  const signature = sign(null, Buffer.from(challenge.value.proof, 'base64url'), identity.pair.privateKey).toString('base64url');
  assert.equal((await second.call('authorize', { signature })).status, 403);
  assert.equal((await first.call('authorize', { signature })).status, 200);
});

test('grant callbacks cannot substitute the application, session, origin, participant or device', async t => {
  for (const changed of [{ appId: 'app_b' }, { sessionId: opaque() }, { origin: 'https://foreign.example' }, { participantId: 'bob' }, { deviceId: 'tablet' }]) {
    await t.test(Object.keys(changed)[0], async t => {
      const f = await fixture(t, ({ options }) => {
        const original = options.authorizeDevice;
        return { authorizeDevice: async (...args) => { const result = await original(...args); return { ...result, grant: { ...result.grant, ...changed } }; } };
      });
      const view = await f.open(), identity = device(f.claims, f.publicOrigin);
      const challenge = await view.call('challenge', { enrollment: identity.enrollment });
      const signature = sign(null, Buffer.from(challenge.value.proof, 'base64url'), identity.pair.privateKey).toString('base64url');
      assert.equal((await view.call('authorize', { signature })).status, 403);
      assert.equal((await view.call('snapshot')).status, 400);
    });
  }
});

test('local history requires explicit configuration, an authorized device, and current policy', async t => {
  let allowed = true, historyCalls = 0;
  const f = await fixture(t, ({ claims }) => {
    claims.mode = 'local';
    return { authorizeAccess: async () => allowed, historyAuthorization: async c => { historyCalls++; return { conversationId: c.conversationId }; } };
  });
  const view = await f.open();
  assert.equal((await view.call('history')).status, 400); assert.equal(historyCalls, 0);
  await prove(f, view); assert.equal((await view.call('history')).status, 200); assert.equal(historyCalls, 1);
  allowed = false; assert.equal((await view.call('history')).status, 403); assert.equal(historyCalls, 1);
});

test('only lifecycle commands are accepted; close invalidates access immediately', async t => {
  const f = await fixture(t), view = await f.open();
  for (const action of ['sendText', 'readHistory', 'exportKeys', 'eval', 'upload']) assert.equal((await view.call('command', { action })).status, 400);
  assert.equal((await view.call('command', { action: 'ping', plaintext: 'should never be accepted' })).status, 400);
  for (const action of ['ping', 'status', 'disconnect']) assert.equal((await view.call('command', { action })).status, 200);
  assert.equal((await view.call('command', { action: 'close' })).status, 200);
  assert.equal((await view.call('command', { action: 'ping' })).status, 403);
});

test('concurrent redemption has one winner and an in-flight request excludes another frame action', async t => {
  const waiting = deferred(), entered = deferred(); let hold = true;
  const f = await fixture(t, { authorizeAccess: async (_claims, operation) => { if (hold && operation === 'redeem') { entered.resolve(); await waiting.promise; } return true; } });
  const launch = await f.launch(), first = f.redeem(launch); await entered.promise;
  const second = await f.redeem(launch); assert.equal(second.status, 429); assert.equal(second.value.error, 'isolation_busy');
  hold = false; waiting.resolve(); assert.equal((await first).status, 200);
  assert.equal((await f.redeem(launch)).status, 403);
});

test('session expiration and closing service reject late authorization results', async t => {
  await t.test('expiry during policy check', async t => {
    const wait = deferred(), entered = deferred();
    const f = await fixture(t, ({ claims }) => { claims.sessionExpiresAt = Date.now() + 200; return { authorizeAccess: async () => { entered.resolve(); await wait.promise; return true; } }; });
    const launch = await f.launch(), pending = f.redeem(launch); await entered.promise;
    await new Promise(resolve => setTimeout(resolve, 230)); wait.resolve();
    assert.equal((await pending).status, 403);
  });
  await t.test('service close during policy check', async t => {
    const wait = deferred(), entered = deferred();
    const f = await fixture(t, { authorizeAccess: async () => { entered.resolve(); await wait.promise; return true; } });
    const pending = f.redeem(await f.launch()); await entered.promise; f.service.close(); wait.resolve();
    assert.equal((await pending).status, 403);
  });
  await t.test('service close during device authorization', async t => {
    const wait = deferred(), entered = deferred();
    const f = await fixture(t, ({ options }) => {
      const original = options.authorizeDevice;
      return { authorizeDevice: async (...args) => { entered.resolve(); await wait.promise; return original(...args); } };
    });
    const view = await f.open(), identity = device(f.claims, f.publicOrigin), challenge = await view.call('challenge', { enrollment: identity.enrollment });
    const signature = sign(null, Buffer.from(challenge.value.proof, 'base64url'), identity.pair.privateKey).toString('base64url');
    const pending = view.call('authorize', { signature }); await entered.promise; f.service.close(); wait.resolve();
    assert.equal((await pending).status, 403);
  });
});

test('per-frame rate limit is bounded and failed requests do not expose callback secrets', async t => {
  const f = await fixture(t), view = await f.open();
  for (let i = 0; i < 39; i++) assert.equal((await view.call('command', { action: 'ping' })).status, 200);
  const limited = await view.call('command', { action: 'ping' }); assert.equal(limited.status, 429); assert.equal(limited.value.error, 'isolation_rate');
  const g = await fixture(t, { authenticateFrame: async () => { throw Object.assign(new Error('SECRET_PRIVATE_KEY'), { status: 500, code: 'SECRET_PRIVATE_KEY' }); } });
  const rejected = await g.redeem(await g.launch()); assert.equal(rejected.status, 403); assert.deepEqual(rejected.value, { error: 'isolation_denied' });
});

test('oversized requests fail before any independent authentication callback', async t => {
  let callbacks = 0;
  const f = await fixture(t, { authenticateFrame: async () => { callbacks++; return null; } });
  try {
    assert.equal((await f.request({ body: 'x'.repeat(9000) })).status, 413);
  } catch (error) {
    // Node may terminate the request socket when the streaming body iterator rejects.
    assert.equal(error.code, 'ECONNRESET');
  }
  assert.equal(callbacks, 0);
});

test('the 64 in-flight HTTP bound rejects work before invoking additional authentication callbacks', async t => {
  const release = deferred(), full = deferred(); let entered = 0;
  const f = await fixture(t, { authenticateFrame: async () => {
    if (++entered === 64) full.resolve();
    await release.promise; return { accountId: 'account_a', subjectId: 'subject_a' };
  } });
  t.after(() => release.resolve());
  const launch = await f.launch(), pending = Array.from({ length: 64 }, () => f.redeem(launch));
  await full.promise;
  const excess = await f.redeem(launch); assert.equal(excess.status, 429); assert.equal(excess.value.error, 'isolation_capacity'); assert.equal(entered, 64);
  release.resolve();
  const completed = await Promise.all(pending);
  assert.equal(completed.filter(value => value.status === 200).length, 1);
  assert.ok(completed.every(value => [200, 403, 429].includes(value.status)));
});

test('per-address request rate includes unknown routes and rejects the 401st request', async t => {
  const f = await fixture(t);
  for (let i = 0; i < 400; i++) assert.equal((await f.request({ method: 'GET', path: '/missing' })).status, 404);
  const denied = await f.request({ method: 'GET', path: '/missing' });
  assert.equal(denied.status, 429); assert.equal(denied.value.error, 'isolation_rate');
});

test('a callback cannot reveal an account or secret through an isolation-prefixed error code', async t => {
  const f = await fixture(t, { authenticateFrame: async () => { throw Object.assign(new Error('private'), { code: 'isolation_private_account_secret' }); } });
  const response = await f.redeem(await f.launch());
  assert.equal(response.status, 403); assert.deepEqual(response.value, { error: 'isolation_denied' });
});

test('asynchronous launch authorization and live launch count have separate finite caps', async t => {
  const release = deferred();
  const f = await fixture(t, ({ claims }) => ({ authorizeLaunch: async () => { await release.promise; return claims; } }));
  const launches = Array.from({ length: 40 }, () => f.launch()); release.resolve();
  const results = await Promise.allSettled(launches);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 32);
  assert.equal(results.filter(r => r.status === 'rejected' && r.reason.code === 'isolation_capacity').length, 8);
  for (let i = 32; i < 256; i++) await f.launch();
  await assert.rejects(f.launch, { code: 'isolation_capacity' });
});

test('production HTTP accepts TLS termination only with explicit trusted-proxy configuration', async t => {
  const options = ({ publicOrigin }) => ({ publicOrigin: publicOrigin.replace('http:', 'https:'), parentOrigins: ['https://parent.example'], allowLoopback: false, signalingUrl: 'wss://signal.example/v1' });
  const direct = await fixture(t, options);
  assert.equal((await direct.request({ method: 'GET', path: '/healthz' })).status, 403);
  assert.equal((await direct.request({ method: 'GET', path: '/healthz', headers: { 'x-forwarded-proto': 'https' } })).status, 403);
  const proxy = await fixture(t, context => ({ ...options(context), trustProxy: true }));
  assert.equal((await proxy.request({ method: 'GET', path: '/healthz', headers: { 'x-forwarded-proto': 'http' } })).status, 403);
  assert.equal((await proxy.request({ method: 'GET', path: '/healthz', headers: { 'x-forwarded-proto': 'https,http' } })).status, 403);
  const accepted = await proxy.request({ method: 'GET', path: '/healthz', headers: { 'x-forwarded-proto': 'https' } });
  assert.equal(accepted.status, 200); assert.equal(accepted.headers['strict-transport-security'], 'max-age=31536000');
});

test('callback deadline rejects a callback which ignores AbortSignal without consuming unbounded time', { timeout: 14000 }, async t => {
  const f = await fixture(t, { authenticateFrame: async () => new Promise(() => {}) });
  const started = Date.now(), response = await f.redeem(await f.launch());
  assert.equal(response.status, 503); assert.equal(response.value.error, 'isolation_timeout');
  assert.ok(Date.now() - started >= 9900 && Date.now() - started < 13000);
});
