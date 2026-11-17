import test from 'node:test';
import assert from 'node:assert/strict';
import { productionValues, retrieveProductionSecrets, verifiedStorageSecret, retrieveProductionDatabase, existingRuntimeCandidate } from './finalize-production.mjs';
import { sealStore } from '../src/lib/server/storeEnvelope.js';
const local = { MUVLK_STATE_DATABASE_URL: 'postgresql://fixture:fixture@db.example.test/postgres', MUVLK_ADMIN_PASSWORD_HASH: 'scrypt:' + 'a'.repeat(32) + ':' + 'b'.repeat(128) };
test('production recovery uses the original deployment key and excludes tokens and operator credentials', () => {
  const values = productionValues({ ...local, VERCEL_TOKEN: 'dummy-token', MUVLK_STATE_MIGRATION_DATABASE_URL: 'postgresql://owner:synthetic-owner-password@db.example.test/postgres', MUVLK_STATE_MIGRATION_DATABASE_MODE: 'session', MUVLK_STATE_MIGRATION_DATABASE_CA_FILE: 'private-owner-ca.crt' }, { MUVLK_STORAGE_SECRET: 'original-key-'.repeat(4), SESSION_SECRET: 'original-session-'.repeat(4) });
  assert.equal(values.MUVLK_STORAGE_SECRET, 'original-key-'.repeat(4));
  assert.equal(values.SESSION_SECRET, 'original-session-'.repeat(4));
  assert.equal(values.VERCEL_TOKEN, undefined);
  assert(!Object.keys(values).some(name => name.startsWith('MUVLK_STATE_MIGRATION_')));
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

test('existing production runtime retrieval decrypts only connection settings, ignoring preview and owner credentials', async () => {
  const envs = [
    { id: 'db', key: 'MUVLK_STATE_DATABASE_URL', target: ['production'], value: 'encrypted-canary' },
    { id: 'mode', key: 'MUVLK_STATE_DATABASE_MODE', target: ['production'] },
    { id: 'preview', key: 'MUVLK_STATE_DATABASE_URL', target: ['preview'] },
    { id: 'branch', key: 'MUVLK_STATE_DATABASE_URL', target: ['production'], gitBranch: 'other' },
    { id: 'owner', key: 'MUVLK_STATE_MIGRATION_DATABASE_URL', target: ['production'] },
  ];
  const calls = [];
  const values = await retrieveProductionDatabase(envs, async id => {
    calls.push(id); return { key: id === 'db' ? 'MUVLK_STATE_DATABASE_URL' : 'MUVLK_STATE_DATABASE_MODE', value: id === 'db' ? 'synthetic-private-connection' : 'transaction' };
  });
  assert.deepEqual(calls, ['db', 'mode']);
  assert.equal(values.MUVLK_STATE_DATABASE_URL, 'synthetic-private-connection');
  assert.equal(values.MUVLK_STATE_MIGRATION_DATABASE_URL, undefined);
  assert.deepEqual(await retrieveProductionDatabase(envs.filter(entry => entry.id !== 'db'), async () => { throw new Error('Unexpected retrieval'); }), {});
  await assert.rejects(retrieveProductionDatabase(envs, async () => ({ key: 'OTHER', value: 'canary' })), /runtime configuration/);
});

test('existing runtime candidate stays within the configured project and keeps storage/admin credentials', () => {
  const ref = 'abcdefghijklmnopqrst';
  const selected = { ...local, MUVLK_STATE_DATABASE_URL: `postgresql://postgres:synthetic@db.${ref}.supabase.co:5432/postgres`, MUVLK_STATE_DATABASE_MODE: 'session', MUVLK_STATE_DATABASE_CA_FILE: 'local-trusted-ca.crt', MUVLK_STORAGE_SECRET: 'original-root' };
  const deployed = { MUVLK_STATE_DATABASE_URL: `postgresql://muvlk_runtime.${ref}:synthetic@aws-0-eu-west-1.pooler.supabase.com:6543/postgres`, MUVLK_STATE_DATABASE_CA_PEM_BASE64: 'synthetic-production-ca', MUVLK_STORAGE_SECRET: 'must-not-override', MUVLK_ADMIN_PASSWORD_HASH: 'must-not-override' };
  const candidate = existingRuntimeCandidate(selected, deployed);
  assert.equal(candidate.MUVLK_STATE_DATABASE_MODE, 'transaction');
  assert.equal(candidate.MUVLK_STATE_DATABASE_CA_FILE, undefined);
  assert.equal(candidate.MUVLK_STATE_DATABASE_CA_PEM_BASE64, deployed.MUVLK_STATE_DATABASE_CA_PEM_BASE64);
  assert.equal(candidate.MUVLK_STORAGE_SECRET, selected.MUVLK_STORAGE_SECRET);
  assert.equal(candidate.MUVLK_ADMIN_PASSWORD_HASH, selected.MUVLK_ADMIN_PASSWORD_HASH);
  assert.equal(existingRuntimeCandidate(selected, { ...deployed, MUVLK_STATE_DATABASE_URL: deployed.MUVLK_STATE_DATABASE_URL.replace(ref, 'abcdefghijklmnopqrsx') }), null);
  assert.equal(existingRuntimeCandidate(selected, {}), null);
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
