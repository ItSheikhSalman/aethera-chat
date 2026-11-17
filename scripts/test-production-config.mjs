import test from 'node:test';
import assert from 'node:assert/strict';
import { productionValues } from './finalize-production.mjs';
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
