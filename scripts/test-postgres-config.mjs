import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rootCertificates } from 'node:tls';
import pg from 'pg';
import { databaseOptions, StateUnavailable } from '../src/lib/server/postgresState.js';
import { supabaseProbeConfig, probeFailureCategory } from './state/probe-supabase.mjs';

const runtime = 'postgresql://muvlk_runtime.example:test@aws-0-test.pooler.supabase.com:6543/postgres';
const migration = 'postgresql://muvlk_migrator:test@db.example.supabase.co:5432/postgres';
const env = { MUVLK_STATE_DATABASE_URL: runtime, MUVLK_STATE_DATABASE_MODE: 'transaction' };

test('provider failure reports fixed categories without server error text or unknown codes', () => {
  assert.equal(probeFailureCategory({ code: '28P01', message: 'SYNTHETIC_SECRET_CANARY' }), 'PASSWORD_AUTHENTICATION_FAILED');
  assert.equal(probeFailureCategory({ code: 'ERR_TLS_CERT_ALTNAME_INVALID' }), 'TLS_HOSTNAME');
  for (const code of ['SYNTHETIC_SECRET_CANARY', '__proto__', undefined]) {
    assert.equal(probeFailureCategory({ code, message: 'SYNTHETIC_SECRET_CANARY' }), 'PROVIDER_VALIDATION_FAILED');
  }
});

test('Supabase transaction mode has one bounded connection and no startup timeout GUC', () => {
  const options = databaseOptions(env), client = new pg.Client(options);
  assert.equal(options.max, 1);
  assert.equal(options.connectionTimeoutMillis, 5000);
  assert.equal(options.query_timeout, 20000);
  assert.equal(options.ssl.rejectUnauthorized, true);
  assert.equal(client.getStartupConf().statement_timeout, undefined);
  assert.equal(client.getStartupConf().options, undefined);
});

test('direct/session connections preserve the existing defaults', () => {
  for (const mode of [undefined, 'direct', 'session']) {
    const options = databaseOptions({ ...env, MUVLK_STATE_DATABASE_MODE: mode });
    assert.equal(options.max, 4);
    assert.equal(new pg.Client(options).getStartupConf().statement_timeout, '15000');
  }
});

test('pool size and connection modes fail closed on unsupported values', () => {
  for (const value of ['0', '5', '100', '-1', 'NaN', '1.5', ' 1', '01']) {
    assert.throws(() => databaseOptions({ ...env, MUVLK_STATE_POOL_MAX: value }), StateUnavailable);
  }
  assert.equal(databaseOptions({ ...env, MUVLK_STATE_POOL_MAX: '2' }).max, 2);
  assert.throws(() => databaseOptions({ ...env, MUVLK_STATE_DATABASE_MODE: 'auto' }), StateUnavailable);
});

test('no URL parameter can override TLS; failures redact URL credentials', () => {
  for (const suffix of ['?sslmode=disable', '?sslmode=require', '?sslrootcert=bad', '#fragment']) {
    assert.throws(() => databaseOptions({ ...env, MUVLK_STATE_DATABASE_URL: runtime + suffix }), error =>
      error instanceof StateUnavailable && !error.message.includes('test') && !error.message.includes('postgresql:'));
  }
});

test('TLS validates configured hostname including pooler hostname, never project host substitution', () => {
  const ssl = databaseOptions(env).ssl;
  assert.equal(ssl.checkServerIdentity('ignored', { subjectaltname: 'DNS:aws-0-test.pooler.supabase.com' }), undefined);
  assert.equal(ssl.checkServerIdentity('ignored', { subjectaltname: 'DNS:db.example.supabase.co' }).code, 'ERR_TLS_CERT_ALTNAME_INVALID');
  for (const host of ['VERCEL', 'RENDER']) assert.equal(databaseOptions({ ...env, NODE_ENV: 'test', MUVLK_STATE_TEST_DATABASE: '1', [host]: '1' }).ssl.rejectUnauthorized, true);
});

test('server-only base64 CA accepts certificates, rejects malformed or conflicting configuration', () => {
  const ca = rootCertificates[0], encoded = Buffer.from(ca).toString('base64');
  assert.equal(databaseOptions({ ...env, MUVLK_STATE_DATABASE_CA_PEM_BASE64: encoded }).ssl.ca, ca);
  for (const bad of ['invalid', Buffer.from('not a certificate').toString('base64'), encoded + '\n', 'A'.repeat(131073)]) {
    assert.throws(() => databaseOptions({ ...env, MUVLK_STATE_DATABASE_CA_PEM_BASE64: bad }), StateUnavailable);
  }
  assert.throws(() => databaseOptions({ ...env, MUVLK_STATE_DATABASE_CA_FILE: 'missing.pem' }), StateUnavailable);
  assert.throws(() => databaseOptions({ ...env, MUVLK_STATE_DATABASE_CA_PEM_BASE64: encoded, MUVLK_STATE_DATABASE_CA_FILE: 'other.pem' }), StateUnavailable);
});

test('migration requires its own URL and rejects transaction pooling', () => {
  assert.throws(() => databaseOptions(env, { migration: true }), StateUnavailable);
  const operator = { ...env, MUVLK_STATE_MIGRATION_DATABASE_URL: migration };
  for (const mode of ['direct', 'session']) {
    const options = databaseOptions({ ...operator, MUVLK_STATE_MIGRATION_DATABASE_MODE: mode }, { migration: true });
    assert.equal(options.connectionString, migration);
    assert.equal(options.max, 1);
    assert.equal(options.application_name, 'muvlk-state-migration');
  }
  assert.throws(() => databaseOptions({ ...operator, MUVLK_STATE_MIGRATION_DATABASE_MODE: 'transaction' }, { migration: true }), StateUnavailable);
});

test('runtime and migration trust stores are independently selected', () => {
  const ca = rootCertificates[0];
  const operator = { ...env, MUVLK_STATE_DATABASE_CA_FILE: 'runtime-only.pem', MUVLK_STATE_MIGRATION_DATABASE_URL: migration, MUVLK_STATE_MIGRATION_DATABASE_CA_PEM_BASE64: Buffer.from(ca).toString('base64') };
  assert.equal(databaseOptions(operator, { migration: true }).ssl.ca, ca);
});

test('hosted read-only probe requires one explicitly authorized project and distinct custom roles', () => {
  const project = 'synthetictestproject0';
  const config = { ...env,
    MUVLK_STATE_DATABASE_URL: runtime.replace('runtime.example', `runtime.${project}`),
    MUVLK_STATE_MIGRATION_DATABASE_URL: migration.replace('db.example', `db.${project}`),
  };
  assert.equal(supabaseProbeConfig(config, project, 'muvlk_runtime', 'muvlk_migrator').length, 2);
  for (const ref of [undefined, 'differenttestproject']) assert.throws(() => supabaseProbeConfig(config, ref, 'muvlk_runtime', 'muvlk_migrator'));
  assert.throws(() => supabaseProbeConfig(config, project, 'muvlk_runtime', 'muvlk_runtime'));
  assert.throws(() => supabaseProbeConfig({ ...config, MUVLK_STATE_DATABASE_URL: runtime.replace('pooler.supabase.com', 'pooler.attacker.invalid') }, project, 'muvlk_runtime', 'muvlk_migrator'));
});
