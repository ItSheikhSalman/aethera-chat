import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHash, randomBytes, generateKeyPairSync } from 'node:crypto';

const require = createRequire(import.meta.url);
const { IntegrationAuthority, registryFromEnvironment } = require('./integration.js');
const { registryConfiguration, startRegistrySync, MAX_AGE_MS, MAX_BYTES } = require('./integrationRegistry.js');
const secret = randomBytes(32).toString('base64url');
const app = { appId: 'managed', secretHash: createHash('sha256').update(secret).digest('hex'), origins: ['https://managed.example'], maxParticipants: 2 };
const enroll = () => ({ participantId: 'alice', deviceId: 'browser', origin: app.origins[0],
  authenticationPublicKey: generateKeyPairSync('ed25519').publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64url'),
  encryptionPublicKey: randomBytes(32).toString('base64url') });
const configuration = { endpoint: 'https://console.example/api/integration-registry', secret };

test('console API keys authorize SDK control only under their own registered application hash', () => {
  const key = 'muvlk_sk_' + randomBytes(32).toString('hex');
  const authority = new IntegrationAuthority({ applications: [{ ...app, secretHash: createHash('sha256').update(key).digest('hex') }] });
  assert.equal(authority.authenticate(app.appId, 'Bearer ' + key).appId, app.appId);
  assert.throws(() => authority.authenticate('unknown', 'Bearer ' + key));
  assert.throws(() => authority.authenticate(app.appId, 'Bearer ' + secret));
  authority.destroy();
});

test('managed configuration requires an exact credential and HTTPS in production; empty static configuration remains opt-in', () => {
  const env = { NODE_ENV: 'production', MUVLK_INTEGRATION_REGISTRY_URL: configuration.endpoint, MUVLK_INTEGRATION_REGISTRY_SECRET: secret };
  assert.deepEqual(registryConfiguration(env), configuration);
  for (const changes of [{ MUVLK_INTEGRATION_REGISTRY_SECRET: 'short' }, { MUVLK_INTEGRATION_REGISTRY_URL: 'http://localhost:3000' }, { MUVLK_INTEGRATION_REGISTRY_URL: 'https://console.example?secret=x' }]) assert.throws(() => registryConfiguration({ ...env, ...changes }));
  assert.equal(registryConfiguration({}), null);
  assert.throws(() => registryFromEnvironment({ MUVLK_INTEGRATION_ENABLED: '1', MUVLK_INTEGRATION_APPLICATIONS: '[]' }));
  assert.deepEqual(registryFromEnvironment({ MUVLK_INTEGRATION_ENABLED: '1', MUVLK_INTEGRATION_APPLICATIONS: '[]' }, true), []);
});

test('unchanged snapshots preserve live authority; key/origin/permission changes revoke sessions and tokens', () => {
  const authority = new IntegrationAuthority({ applications: [app] });
  const before = authority.authenticate(app.appId, 'Bearer ' + secret);
  const session = authority.createSession(before, {}), grant = authority.enroll(before, session.sessionId, enroll());
  authority.replaceApplications([structuredClone(app)]);
  assert.equal(authority.authenticate(app.appId, 'Bearer ' + secret), before);
  assert.equal(authority.tokens.size, 1);
  assert.equal(authority.authorize(grant.token, grant.rendezvousId, grant.peerId, grant.origin).session.state, 'active');
  assert.throws(() => authority.replaceApplications([{ ...app, origins: ['http://remote.example'] }]));
  assert.equal(authority.tokens.size, 1);
  authority.replaceApplications([{ ...app, origins: ['https://changed.example'] }]);
  assert.equal(authority.tokens.size, 0);
  assert.equal(authority.sessions.get(session.sessionId).state, 'revoked');
  assert.throws(() => authority.authorize(grant.token, grant.rendezvousId, grant.peerId, grant.origin));
  authority.replaceApplications([]);
  assert.throws(() => authority.authenticate(app.appId, 'Bearer ' + secret));
  authority.destroy();
});

test('registry transport sends no browser headers and stale remote access is revoked while static apps remain', async () => {
  const staticApp = { ...app, appId: 'static', origins: ['https://static.example'] };
  const authority = new IntegrationAuthority({ applications: [staticApp] });
  let clock = 0, fail = false, requestOptions;
  const logs = [];
  const sync = startRegistrySync(authority, configuration, [staticApp], { now: () => clock, log: line => logs.push(line),
    request: async (url, options) => { assert.equal(url, configuration.endpoint); requestOptions = options;
      if (fail) throw new Error('Untrusted exception ' + secret);
      return Response.json({ version: 1, applications: [app] });
    } });
  try {
    await sync.refresh();
    assert.equal(requestOptions.redirect, 'error');
    assert.deepEqual(Object.keys(requestOptions.headers), ['Authorization']);
    assert.equal(authority.authenticate('managed', 'Bearer ' + secret).appId, 'managed');
    fail = true; clock = MAX_AGE_MS - 1; await sync.refresh(); assert(authority.apps.has('managed'));
    clock = MAX_AGE_MS; sync.expire(); assert(!authority.apps.has('managed')); assert(authority.apps.has('static'));
    assert(!logs.join('\n').includes(secret));
  } finally { await sync.close(); authority.destroy(); }
});

test('invalid, oversized and colliding remote snapshots never grant new access', async () => {
  const staticApp = { ...app, appId: 'static' }, authority = new IntegrationAuthority({ applications: [staticApp] });
  let response = () => Response.json({ version: 1, applications: [{ ...app, appId: 'static' }] });
  const sync = startRegistrySync(authority, configuration, [staticApp], { log: () => {}, request: async () => response() });
  try {
    await sync.refresh(); assert.deepEqual([...authority.apps.keys()], ['static']);
    response = () => new Response('x'.repeat(MAX_BYTES + 1)); await sync.refresh(); assert(!authority.apps.has('managed'));
    response = () => Response.json({ version: 1, applications: [{ ...app, origins: ['http://remote.example'] }] });
    await sync.refresh(); assert(!authority.apps.has('managed'));
    response = () => Response.json({ version: 1, applications: [{ ...app, origins: ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://[::1]:5173'] }] });
    await sync.refresh();
    for (const origin of ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://[::1]:5173']) {
      assert(authority.acceptsOrigin(origin));
      const application = authority.authenticate(app.appId, 'Bearer ' + secret);
      const session = authority.createSession(application, {});
      assert.equal(authority.enroll(application, session.sessionId, { ...enroll(), origin }).origin, origin);
    }
    assert(!authority.acceptsOrigin('http://localhost.attacker.example:5173'));
    response = () => Response.json({ version: 1, applications: [app] }); await sync.refresh(); assert(authority.apps.has('managed'));
    response = () => Response.json({ version: 1, applications: [] }); await sync.refresh(); assert(!authority.apps.has('managed'));
  } finally { await sync.close(); authority.destroy(); }
});
