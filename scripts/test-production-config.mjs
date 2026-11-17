import test from 'node:test';
import assert from 'node:assert/strict';
import { productionValues, retrieveProductionSecrets, verifiedStorageSecret } from './finalize-production.mjs';
import { sealStore } from '../src/lib/server/storeEnvelope.js';
const local = { MUVLK_STATE_DATABASE_URL: 'postgresql://fixture:fixture@db.example.test/postgres', MUVLK_ADMIN_PASSWORD_HASH: 'scrypt:' + 'a'.repeat(32) + ':' + 'b'.repeat(128) };
test('production recovery uses the original deployment key and excludes tokens', () => {
  const values = productionValues({ ...local, VERCEL_TOKEN: 'dummy-token' }, { MUVLK_STORAGE_SECRET: 'original-key-'.repeat(4), SESSION_SECRET: 'original-session-'.repeat(4) });
  assert.equal(values.MUVLK_STORAGE_SECRET, 'original-key-'.repeat(4));
  assert.equal(values.SESSION_SECRET, 'original-session-'.repeat(4));
  assert.equal(values.VERCEL_TOKEN, undefined);
  assert.equal(values.MUVLK_STATE_BACKEND, 'postgres');
});
test('missing original encryption key stops setup instead of generating a new key', () => {
  assert.throws(() => productionValues(local), /original storage secret/i);
});
test('existing verified local keys are preserved and plaintext admin passwords are refused', () => {
  const values = productionValues({ ...local, MUVLK_STORAGE_SECRET: 'local-key-'.repeat(4) }, { MUVLK_STORAGE_SECRET: 'other-key-'.repeat(4) });
  assert.equal(values.MUVLK_STORAGE_SECRET, 'local-key-'.repeat(4));
  assert.throws(() => productionValues({ ...local, MUVLK_STORAGE_SECRET: 'local-key-'.repeat(4), MUVLK_ADMIN_PASSWORD_HASH: 'plaintext-password' }));
});

test('encrypted list values are never treated as secrets; each production root is retrieved individually', async () => {
  const envs = [
    { id: 'storage', key: 'MUVLK_STORAGE_SECRET', target: ['production'], value: 'encrypted-list-value'.repeat(70) },
    { id: 'session', key: 'SESSION_SECRET', target: ['production'], value: 'encrypted-list-value'.repeat(70) },
    { id: 'preview', key: 'MUVLK_STORAGE_SECRET', target: ['preview'], value: 'preview-list-value' },
    { id: 'branch', key: 'SESSION_SECRET', target: ['production'], gitBranch: 'other', value: 'branch-list-value' },
    { id: 'unrelated', key: 'UNRELATED_SECRET', target: ['production'], value: 'unrelated-list-value' },
  ];
  const calls = [];
  const values = await retrieveProductionSecrets(envs, async id => { calls.push(id); return { key: id === 'storage' ? 'MUVLK_STORAGE_SECRET' : 'SESSION_SECRET', value: id + '-original-key-'.repeat(3) }; });
  assert.deepEqual(calls, ['storage', 'session']);
  assert.equal(values.MUVLK_STORAGE_SECRET, 'storage' + '-original-key-'.repeat(3));
  assert.equal(values.SESSION_SECRET, 'session' + '-original-key-'.repeat(3));
});

test('a mismatched secret response stops recovery', async () => {
  await assert.rejects(retrieveProductionSecrets([{ id: 'one', key: 'SESSION_SECRET', target: ['production'] }], async () => ({ key: 'OTHER_SECRET', value: 'x'.repeat(64) })), /decrypted server secret/);
});

test('cached encrypted values are replaced only by a root that decrypts all existing records', () => {
  const previous = process.env.MUVLK_STORAGE_SECRET;
  const original = 'fixture-original-storage-root-'.repeat(3);
  try {
    process.env.MUVLK_STORAGE_SECRET = original;
    const records = [{ name: 'billing', envelope: sealStore('billing', { orders: [], subscriptions: {} }) }];
    process.env.MUVLK_STORAGE_SECRET = 'wrong-cached-value'.repeat(70);
    const snapshot = structuredClone(records);
    const local = { MUVLK_STORAGE_SECRET: 'wrong-cached-value'.repeat(70), SESSION_SECRET: 'wrong-session-value'.repeat(70) };
    assert.equal(verifiedStorageSecret(records, local, { MUVLK_STORAGE_SECRET: original }), original);
    assert.equal(verifiedStorageSecret(records, local, { SESSION_SECRET: original }), original);
    assert.throws(() => verifiedStorageSecret(records, local, {}), /None.*unlock/);
    assert.deepEqual(records, snapshot);
    assert.equal(process.env.MUVLK_STORAGE_SECRET, local.MUVLK_STORAGE_SECRET);
  } finally { if (previous === undefined) delete process.env.MUVLK_STORAGE_SECRET; else process.env.MUVLK_STORAGE_SECRET = previous; }
});
