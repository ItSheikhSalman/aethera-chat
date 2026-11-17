import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import pg from 'pg';
import { databaseOptions, checkStateReadiness, closeStatePool } from '../src/lib/server/postgresState.js';
import { openStore } from '../src/lib/server/storeEnvelope.js';
import { inspectAccess } from './supabase-permissions.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const unavailable = (message, code) => Object.assign(new Error(message), { safe: true, ...(code ? { code } : {}) });

export function connectionCandidates(env) {
  const direct = new URL(env.MUVLK_STATE_DATABASE_URL);
  // Encode password punctuation before writing a value that Next also reads.
  const encode = value => encodeURIComponent(decodeURIComponent(value)).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16));
  direct.username = encode(direct.username); direct.password = encode(direct.password);
  const original = { ...env, MUVLK_STATE_DATABASE_URL: direct.href };
  databaseOptions(original);
  const project = /^db\.([a-z0-9]{20})\.supabase\.co$/.exec(direct.hostname)?.[1];
  const region = env.MUVLK_STATE_DATABASE_REGION;
  if (!project || !region) return [original];
  if (!/^[a-z]{2}(?:-[a-z]+){1,2}-[1-9]$/.test(region)) throw unavailable('Invalid configured Supabase region.');
  const pooled = [0, 1].map(index => {
    const url = new URL(direct);
    url.hostname = `aws-${index}-${region}.pooler.supabase.com`;
    url.username = encodeURIComponent(decodeURIComponent(direct.username) + '.' + project);
    url.port = '5432';
    return { ...env, MUVLK_STATE_DATABASE_URL: url.href, MUVLK_STATE_DATABASE_MODE: 'session', MUVLK_STATE_POOL_MAX: '1' };
  });
  return [...pooled, original];
}

export function storageSecretFor(records, configured) {
  if (!records.length && !configured) return crypto.randomBytes(32).toString('hex');
  if (!configured || configured.length < 32) throw unavailable('Existing encrypted records need their original MUVLK_STORAGE_SECRET. Set it privately in .env.local; do not use a new key.');
  const previous = process.env.MUVLK_STORAGE_SECRET;
  try {
    process.env.MUVLK_STORAGE_SECRET = configured;
    for (const row of records) openStore(row.name, row.envelope);
  } catch {
    throw unavailable('The storage secret does not unlock the existing records. Existing data is unchanged; use the original secret.');
  } finally {
    if (previous === undefined) delete process.env.MUVLK_STORAGE_SECRET;
    else process.env.MUVLK_STORAGE_SECRET = previous;
  }
  return configured;
}

export function configWithValues(config, values) {
  for (const [name, value] of Object.entries(values)) {
    if (!/^[A-Z][A-Z0-9_]+$/.test(name) || typeof value !== 'string' || /['$\r\n\\]/.test(value)) throw unavailable('A configuration value cannot be written safely. Keep the existing private configuration.');
    // Replace every duplicate so a stale value cannot override a verified key.
    config = config.split(/\r?\n/).filter(line => !new RegExp('^\\s*(?:export\\s+)?' + name + '\\s*=').test(line)).join('\n').replace(/\s*$/, '') + `\n${name}='${value}'\n`;
  }
  return config;
}

async function saveConfig(values) {
  const ignored = spawnSync('git', ['check-ignore', '--quiet', '--no-index', '--', '.env.local'], { cwd: root, windowsHide: true });
  if (ignored.status !== 0) throw unavailable('.env.local must be Git-ignored before saving credentials.');
  const target = path.join(root, '.env.local');
  const stat = await fs.lstat(target);
  if (!stat.isFile() || stat.isSymbolicLink()) throw unavailable('The private configuration must be a regular file.');
  const config = configWithValues(await fs.readFile(target, 'utf8'), values);
  const temporary = path.join(root, `.env.connect-${crypto.randomUUID()}.local`);
  try { await fs.writeFile(temporary, config, { flag: 'wx', mode: 0o600 }); await fs.rename(temporary, target); }
  finally { await fs.unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
}

async function inspect(candidate) {
  const client = new pg.Client(databaseOptions(candidate));
  client.on('error', () => {});
  try {
    await client.connect();
    if (!client.connection.stream.authorized) throw unavailable('Database TLS verification did not pass.');
    await client.query('BEGIN READ ONLY');
    await client.query("SET LOCAL statement_timeout = '15s'");
    await client.query("SET LOCAL lock_timeout = '5s'");
    const table = await client.query("SELECT to_regclass('muvlk_state.records')::text AS name");
    const records = table.rows[0].name ? (await client.query('SELECT name, envelope FROM muvlk_state.records ORDER BY name')).rows : [];
    const access = table.rows[0].name ? await inspectAccess(client) : null;
    await client.query('ROLLBACK');
    return { records, access };
  } finally { await client.end().catch(() => {}); }
}

export async function inspectDatabaseState(env, onEndpoint = () => {}) {
  const candidates = connectionCandidates(env);
  let selected, records, access;
  for (const candidate of candidates) {
    const host = new URL(candidate.MUVLK_STATE_DATABASE_URL).hostname;
    onEndpoint(host);
    try { ({ records, access } = await inspect(candidate)); selected = candidate; break; }
    catch (error) {
      if (error.safe) throw error;
      if (['EACCES', 'EPERM'].includes(error.code)) throw unavailable('Database networking is denied in this terminal. Run npm.cmd run connect:supabase in your normal PowerShell terminal. No database writes occurred.', error.code);
      if (error.code === '28P01') throw unavailable('Supabase rejected the database password. Correct the private connection in .env.local.');
      const tryNext = ['ENETUNREACH', 'EHOSTUNREACH', 'ENOENT', 'ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT'].includes(error.code) || /tenant.*not.*found|timeout/i.test(error.message);
      if (!tryNext) throw unavailable('Database verification failed. Check the trusted CA and project connection settings; no secrets were printed.');
    }
  }
  if (!selected) throw unavailable('No configured Supabase endpoint connected. Save the project Session pooler connection in .env.local and retry.');
  return { selected, records, access };
}

export async function main() {
  process.chdir(root);
  process.loadEnvFile('.env.local');
  if (process.argv.includes('--check-config')) {
    console.log(JSON.stringify({ production: 'https://muvlk.vercel.app', endpoints: connectionCandidates(process.env).map(env => ({ host: new URL(env.MUVLK_STATE_DATABASE_URL).hostname, mode: env.MUVLK_STATE_DATABASE_MODE || 'direct', verifiedTLSRequired: true })) }, null, 2));
    return;
  }
  const { selected, records } = await inspectDatabaseState(process.env, host => console.log(`Checking ${host} with verified TLS...`));
  const secret = storageSecretFor(records, selected.MUVLK_STORAGE_SECRET || selected.SESSION_SECRET);
  const sessionSecret = selected.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
  if (sessionSecret.length < 32) throw unavailable('SESSION_SECRET must contain at least 32 characters.');
  if (!/^scrypt[:$][a-f0-9]{32}[:$][a-f0-9]{128}$/.test(selected.MUVLK_ADMIN_PASSWORD_HASH || '')) throw unavailable('Configure the private administrator hash with npm.cmd run setup:admin first.');
  await saveConfig({ MUVLK_STATE_BACKEND: 'postgres', MUVLK_STATE_DATABASE_URL: selected.MUVLK_STATE_DATABASE_URL, MUVLK_STATE_DATABASE_MODE: selected.MUVLK_STATE_DATABASE_MODE || 'direct', MUVLK_STATE_POOL_MAX: '1', MUVLK_STORAGE_SECRET: secret, SESSION_SECRET: sessionSecret });
  Object.assign(process.env, selected, { MUVLK_STORAGE_SECRET: secret, SESSION_SECRET: sessionSecret, MUVLK_STATE_BACKEND: 'postgres', MUVLK_STATE_POOL_MAX: '1' });
  const setup = spawnSync(process.execPath, [path.join(root, 'scripts/setup-supabase.mjs')], { cwd: root, env: process.env, stdio: 'inherit', windowsHide: true });
  if (setup.status !== 0) throw unavailable('Database setup did not finish. The private secret is saved for a safe retry; do not regenerate it.');
  try { await checkStateReadiness(); } finally { await closeStatePool(); }
  await fs.mkdir(path.join(root, 'artifacts'), { recursive: true });
  await fs.writeFile(path.join(root, 'artifacts/supabase-finalize-result.json'), JSON.stringify({ databaseReady: true, runtimeLocksAndUpdatePermissionsVerified: true, verifiedTLS: true, existingRecordsPreserved: true, endpoint: new URL(selected.MUVLK_STATE_DATABASE_URL).hostname, productionTarget: 'https://muvlk.vercel.app', deployed: false, checkedAt: new Date().toISOString() }, null, 2));
  console.log('Supabase schema and encrypted account storage are ready. Existing records were preserved.');
  console.log('Production target: https://muvlk.vercel.app. Vercel production configuration and deployment still need verification.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.safe ? error.message : 'Setup could not finish. Check connection access and private configuration; existing data is preserved.'); process.exitCode = 1; });
}
