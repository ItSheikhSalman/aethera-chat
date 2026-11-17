import assert from 'node:assert/strict';
import test from 'node:test';
import { bootstrapAdministrator } from '../src/lib/server/portalDefaults.mjs';
import { STATE_DEFAULTS, validateState } from '../src/lib/server/stateSchema.js';

const encoded = 'scrypt:' + 'a'.repeat(32) + ':' + 'b'.repeat(128);
test('initial administrator hash is persisted without replacing legacy billing data', () => {
  const data = structuredClone(STATE_DEFAULTS.billing);
  data.orders.push({ id: 'retained-order' });
  assert.equal(bootstrapAdministrator(data, encoded), true);
  assert.equal(data.portal.adminPasswordHash, encoded);
  assert.deepEqual(data.orders, [{ id: 'retained-order' }]);
  validateState('billing', data);
});
test('setup preserves users, plans, keys, sessions and an administrator password changed later', () => {
  const data = structuredClone(STATE_DEFAULTS.billing);
  bootstrapAdministrator(data, encoded);
  data.portal.adminPasswordHash = encoded.replaceAll('b', 'c');
  data.portal.sessions.fixture = { kind: 'admin' };
  data.portal.plans[0].price = 2500;
  const before = structuredClone(data);
  assert.equal(bootstrapAdministrator(data, encoded), false);
  assert.deepEqual(data, before);
});
test('plaintext and malformed hashes cannot initialize administrator access', () => {
  for (const value of [undefined, '', 'plaintext-password', 'scrypt:a:b']) {
    const data = structuredClone(STATE_DEFAULTS.billing);
    assert.throws(() => bootstrapAdministrator(data, value));
    assert.equal(data.portal, undefined);
  }
});
