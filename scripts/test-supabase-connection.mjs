import test from 'node:test';
import assert from 'node:assert/strict';
import { connectionCandidates, storageSecretFor, configWithValues } from './connect-supabase.mjs';
import { databaseOptions } from '../src/lib/server/postgresState.js';
import { sealStore } from '../src/lib/server/storeEnvelope.js';

const fixture = {
  MUVLK_STATE_DATABASE_URL: 'postgresql://postgres:dummy%24%27password@db.abcdefghijklmnopqrst.supabase.co:5432/postgres',
  MUVLK_STATE_DATABASE_MODE: 'direct', MUVLK_STATE_DATABASE_REGION: 'eu-west-1',
};

test('fallbacks keep the same Supabase project and credentials with verified TLS', () => {
  const candidates = connectionCandidates(fixture);
  assert.deepEqual(candidates.map(env => new URL(env.MUVLK_STATE_DATABASE_URL).hostname), ['aws-0-eu-west-1.pooler.supabase.com', 'aws-1-eu-west-1.pooler.supabase.com', 'db.abcdefghijklmnopqrst.supabase.co']);
  for (const env of candidates) {
    const url = new URL(env.MUVLK_STATE_DATABASE_URL);
    assert.equal(decodeURIComponent(url.password), "dummy$'password");
    assert.equal(databaseOptions(env).ssl.rejectUnauthorized, true);
    assert.equal(url.pathname, '/postgres');
    assert.equal(decodeURIComponent(url.username), url.hostname.startsWith('db.') ? 'postgres' : 'postgres.abcdefghijklmnopqrst');
  }
  const written = configWithValues('', { MUVLK_STATE_DATABASE_URL: candidates[0].MUVLK_STATE_DATABASE_URL });
  assert(!written.includes("dummy$'password"));
});

test('unrelated hosts and already configured poolers are never replaced', () => {
  for (const url of ['postgresql://dummy:fixture-password@database.example.test:5432/postgres', 'postgresql://postgres.abcdefghijklmnopqrst:fixture-password@aws-1-eu-west-1.pooler.supabase.com:5432/postgres']) {
    const env = { ...fixture, MUVLK_STATE_DATABASE_URL: url };
    assert.equal(connectionCandidates(env).length, 1);
    assert.equal(new URL(connectionCandidates(env)[0].MUVLK_STATE_DATABASE_URL).hostname, new URL(url).hostname);
  }
  assert.throws(() => connectionCandidates({ ...fixture, MUVLK_STATE_DATABASE_REGION: 'eu-west-1.attacker.test' }));
  assert.throws(() => connectionCandidates({ ...fixture, MUVLK_STATE_DATABASE_URL: fixture.MUVLK_STATE_DATABASE_URL + '?sslmode=disable' }));
});

test('only an empty database gets a new key; existing ciphertext needs its original key', () => {
  const original = 'a'.repeat(64), previous = process.env.MUVLK_STORAGE_SECRET;
  let records;
  try { process.env.MUVLK_STORAGE_SECRET = original; records = [{ name: 'billing', envelope: sealStore('billing', { orders: [], subscriptions: {}, audit: [] }) }]; }
  finally { if (previous === undefined) delete process.env.MUVLK_STORAGE_SECRET; else process.env.MUVLK_STORAGE_SECRET = previous; }
  const snapshot = structuredClone(records);
  assert.match(storageSecretFor([], undefined), /^[a-f0-9]{64}$/);
  assert.equal(storageSecretFor(records, original), original);
  assert.throws(() => storageSecretFor(records, undefined), /original/);
  assert.throws(() => storageSecretFor(records, 'b'.repeat(64)), /does not unlock/);
  assert.deepEqual(records, snapshot);
  assert.equal(process.env.MUVLK_STORAGE_SECRET, previous);
});

test('private configuration keeps the admin hash and replaces stale duplicate values', () => {
  const hash = 'scrypt:' + 'a'.repeat(32) + ':' + 'b'.repeat(128);
  const config = `# private\r\nMUVLK_ADMIN_PASSWORD_HASH='${hash}'\r\nMUVLK_STORAGE_SECRET=stale\r\n export MUVLK_STORAGE_SECRET = other-stale\r\nUNRELATED=value\r\n`;
  const secret = 'c'.repeat(64), result = configWithValues(config, { MUVLK_STORAGE_SECRET: secret });
  assert(result.includes(`MUVLK_ADMIN_PASSWORD_HASH='${hash}'`));
  assert(result.includes('UNRELATED=value'));
  assert.equal(result.match(/^MUVLK_STORAGE_SECRET=/gm).length, 1);
  assert(!result.includes('stale'));
  for (const value of ["bad'value", 'bad$value', 'bad\nvalue', 'bad\\value']) assert.throws(() => configWithValues(config, { MUVLK_STORAGE_SECRET: value }), /safely/);
});
