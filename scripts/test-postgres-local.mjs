import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import net from 'node:net';
import { execFileSync, spawn } from 'node:child_process';
import pg from 'pg';

// Use existing local PostgreSQL/OpenSSL binaries. Never downloads or contacts a provider.
assert.ok(!process.env.VERCEL && !process.env.RENDER, 'Run on a local/test machine only');
assert.ok(path.isAbsolute(process.env.MUVLK_TEST_PG_BIN || ''), 'Set MUVLK_TEST_PG_BIN to the installed PostgreSQL bin directory');
fs.mkdirSync('artifacts', { recursive: true });
const data = fs.mkdtempSync(path.resolve('artifacts/postgres-cluster-'));
const executable = name => path.join(process.env.MUVLK_TEST_PG_BIN, name + (process.platform === 'win32' ? '.exe' : ''));
const log = fs.openSync(data + '.setup.log', 'wx');
const run = (name, args) => execFileSync(executable(name), args, { windowsHide: true, stdio: ['ignore', log, log], timeout: 60000 });
const port = await new Promise(resolve => { const server = net.createServer(); server.listen(0, '127.0.0.1', () => { const value = server.address().port; server.close(() => resolve(value)); }); });
const password = crypto.randomBytes(32).toString('hex'), passwordFile = data + '.test-password';
fs.writeFileSync(passwordFile, password + '\n', { flag: 'wx', mode: 0o600 });
let started = false;
try {
  run('initdb', ['-D', data, '-A', 'scram-sha-256', '-U', 'postgres', '--pwfile', passwordFile, '--no-locale', '-E', 'UTF8']);
  execFileSync(process.env.MUVLK_TEST_OPENSSL || 'openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', path.join(data, 'test.key'), '-out', path.join(data, 'test.crt'), '-days', '1', '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'], { windowsHide: true, stdio: ['ignore', log, log], timeout: 30000 });
  if (process.platform !== 'win32') fs.chmodSync(path.join(data, 'test.key'), 0o600);
  fs.appendFileSync(path.join(data, 'postgresql.conf'), "\nssl=on\nssl_cert_file='test.crt'\nssl_key_file='test.key'\n");
  run('pg_ctl', ['-D', data, '-l', path.join(data, 'server.log'), '-o', `-h 127.0.0.1 -p ${port}`, '-w', 'start']); started = true;
  const admin = new pg.Client({ host: '127.0.0.1', port, user: 'postgres', password, database: 'postgres' });
  const database = 'muvlk_test_' + crypto.randomBytes(8).toString('hex');
  try { await admin.connect(); await admin.query('CREATE DATABASE ' + database); } finally { await admin.end(); }
  const url = new URL(`postgresql://postgres@127.0.0.1:${port}/${database}`); url.password = password;
  const env = { ...process.env, NODE_ENV: 'test', MUVLK_STATE_TEST_DATABASE: '1', MUVLK_STATE_TEST_ADMIN_URL: url.href,
    MUVLK_TEST_PG_CTL: executable('pg_ctl'), MUVLK_TEST_PG_DATA: data, MUVLK_TEST_PG_CA: path.join(data, 'test.crt'), MUVLK_TEST_PG_SCRAM: '1' };
  fs.writeFileSync(path.join(data, 'test-run.json'), JSON.stringify({ data, database, port, scram: true, tls: true, syntheticOnly: true }));
  const child = spawn(process.execPath, ['scripts/test-postgres-state.mjs'], { env, windowsHide: true, stdio: 'inherit' });
  process.exitCode = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', code => resolve(code ?? 1)); });
} finally {
  if (started) run('pg_ctl', ['-D', data, '-w', 'stop', '-m', 'fast']);
  fs.closeSync(log);
}
