import assert from 'node:assert/strict';
import test from 'node:test';
import { randomBytes } from 'node:crypto';
import { MuvlkServer, MuvlkControlError } from '../server/control.mjs';

const secret = randomBytes(32).toString('base64url'), appId = 'any-product';
const session = { appId, sessionId: 'A'.repeat(43), state: 'active', devices: [] };
const enrollment = { participantId: 'customer', deviceId: 'browser', origin: 'https://product.example',
  authenticationPublicKey: randomBytes(32).toString('base64url'), encryptionPublicKey: randomBytes(32).toString('base64url') };

test('server client accepts registered key formats and rejects hashes, malformed credentials and unsafe origins', () => {
  for (const applicationSecret of ['a'.repeat(64), 'muvlk_sk_invalid', 'x']) assert.throws(() => new MuvlkServer({ appId, applicationSecret }), MuvlkControlError);
  assert(new MuvlkServer({ appId, applicationSecret: 'muvlk_sk_' + 'a'.repeat(64) }));
  for (const controlOrigin of ['http://example.test', 'https://example.test/path', 'https://user:pass@example.test']) assert.throws(() => new MuvlkServer({ appId, applicationSecret: secret, controlOrigin }), MuvlkControlError);
  assert.throws(() => new MuvlkServer({ appId, applicationSecret: secret, controlOrigin: 'http://localhost:8080' }));
  assert(new MuvlkServer({ appId, applicationSecret: secret, controlOrigin: 'http://localhost:8080', allowLocalDevelopment: true }));
});

test('control client unwraps session and authorization responses without forwarding browser credentials', async () => {
  const requests = [];
  const server = new MuvlkServer({ appId, applicationSecret: secret, request: async (url, options) => {
    requests.push({ url, options });
    const grant = { appId, sessionId: session.sessionId, participantId: enrollment.participantId, deviceId: enrollment.deviceId, token: 'B'.repeat(43) };
    return Response.json({ success: true, data: url.endsWith('/participants') ? grant : session });
  } });
  assert.deepEqual(await server.createSession({ idempotencyKey: 'fixture_idempotency_01' }), session);
  assert.equal(requests[0].options.headers['Idempotency-Key'], 'fixture_idempotency_01');
  const authorization = await server.authorizeDevice(session.sessionId, enrollment);
  assert.equal(authorization.grant.participantId, enrollment.participantId); assert.deepEqual(authorization.session, session);
  assert.equal(requests.length, 3);
  for (const { url, options } of requests) {
    assert(url.startsWith('https://muvlk.onrender.com/api/v1/integration/'));
    assert.equal(options.redirect, 'error'); assert.equal(options.cache, 'no-store');
    assert.equal(options.headers.Authorization, 'Bearer ' + secret);
    assert(!Object.keys(options.headers).some(key => /origin|cookie|sec-fetch/i.test(key)));
  }
  assert(!JSON.stringify(server).includes(secret));
});

test('HTTP diagnostics sanitize remote errors, bound response sizes and reject mismatched sessions', async () => {
  const server = request => new MuvlkServer({ appId, applicationSecret: secret, request });
  for (const status of [401, 403, 404, 409, 426, 429, 503]) {
    await assert.rejects(server(async () => new Response(secret, { status, headers: { 'Retry-After': '60' } })).getSession(session.sessionId),
      error => error.status === status && !error.message.includes(secret) && error.retryAfter === 60);
  }
  await assert.rejects(server(async () => new Response('x'.repeat(65537))).getSession(session.sessionId), { code: 'invalid_response' });
  await assert.rejects(server(async () => Response.json({ success: true, data: { ...session, sessionId: 'B'.repeat(43) } })).getSession(session.sessionId), { code: 'invalid_response' });
  await assert.rejects(server(async () => { throw new Error(secret); }).getSession(session.sessionId), error => error.code === 'unavailable' && !error.message.includes(secret));
});
