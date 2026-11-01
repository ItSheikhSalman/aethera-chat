import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { openStore, sealStore } from '../../src/lib/server/storeEnvelope.js';
import { STATE_DEFAULTS, validateState } from '../../src/lib/server/stateSchema.js';
import { databaseOptions } from '../../src/lib/server/postgresState.js';

const names = Object.keys(STATE_DEFAULTS).sort();
const digest = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function checkBackup(backup) {
  if (backup?.format !== 'muvlk-state-backup-v1' || !Array.isArray(backup.records) || backup.records.length !== names.length || backup.digest !== digest(backup.records)) throw new Error('Backup validation failed.');
  const seen = new Set();
  for (const row of backup.records) {
    if (!names.includes(row.name) || seen.has(row.name) || !/^[1-9][0-9]*$/.test(String(row.revision))) throw new Error('Backup validation failed.');
    seen.add(row.name); validateState(row.name, openStore(row.name, row.envelope));
  }
  return backup;
}
function bundle(records, origin) {
  return checkBackup({ format: 'muvlk-state-backup-v1', createdAt: new Date().toISOString(), origin, records, digest: digest(records) });
}
export async function writeBackup(destination, backup) {
  checkBackup(backup);
  const handle = await fs.open(destination, 'wx', 0o600);
  try { await handle.writeFile(JSON.stringify(sealStore('state_backup', backup))); await handle.sync(); }
  finally { await handle.close(); }
  if (process.platform !== 'win32') {
    const directory = await fs.open(path.dirname(path.resolve(destination)), 'r');
    try { await directory.sync(); } finally { await directory.close(); }
  }
}
export async function readBackup(source) {
  return checkBackup(openStore('state_backup', JSON.parse(await fs.readFile(source, 'utf8'))));
}
export async function exportFiles(directory, { newInstall = false, quiesced = false, allowPlaintext = false } = {}) {
  if (!quiesced) throw new Error('Stop all writers and explicitly confirm quiescence first.');
  const entries = await fs.readdir(directory);
  if (newInstall && entries.some(name => name.endsWith('.json'))) throw new Error('New-install initialization requires an empty state source; never mix it with historical records.');
  const unknown = entries.filter(name => name.endsWith('.json') && !names.includes(name.slice(0, -5)));
  if (unknown.length) throw new Error('Unrecognized state files require an explicit migration decision.');
  const records = [];
  for (const name of names) {
    let envelope;
    try { envelope = JSON.parse(await fs.readFile(path.join(directory, name + '.json'), 'utf8')); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      // Historical authoritative stores must exist unless this is explicitly a new install.
      if (!newInstall && ['billing', 'api_keys', 'revoked_sessions', 'rooms'].includes(name)) throw new Error('Required historical state missing; recover/reconcile it before migration.');
      envelope = sealStore(name, structuredClone(STATE_DEFAULTS[name]));
    }
    if (envelope?.format !== 'muvlk-store-v1') {
      if (!allowPlaintext) throw new Error('Legacy plaintext requires explicit conversion of an offline copy.');
      envelope = sealStore(name, validateState(name, envelope));
    }
    validateState(name, openStore(name, envelope));
    records.push({ name, revision: '1', envelope });
  }
  return bundle(records, newInstall ? 'explicit-new-install' : 'quiesced-file-export');
}
export async function exportDatabase(client) {
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    const marker = await client.query('SELECT version FROM muvlk_state.checkpoint WHERE id = 1');
    if (marker.rows[0]?.version !== 1) throw new Error('No initialized checkpoint.');
    const records = (await client.query('SELECT name, revision, envelope FROM muvlk_state.records ORDER BY name')).rows;
    const backup = bundle(records, 'database-snapshot');
    await client.query('COMMIT'); return backup;
  } catch (error) { await client.query('ROLLBACK'); throw error; }
}
export async function restoreDatabase(client, backup, runtimeRole) {
  checkBackup(backup);
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(runtimeRole || '')) throw new Error('A distinct least-privileged runtime role is required.');
  await client.query('BEGIN');
  try {
    const role = (await client.query('SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls FROM pg_roles WHERE rolname = $1 AND rolname <> current_user', [runtimeRole])).rows[0];
    if (!role || role.rolsuper || role.rolcreatedb || role.rolcreaterole || role.rolreplication || role.rolbypassrls) throw new Error('Unsafe runtime role.');
    const memberships = await client.query('SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.member WHERE r.rolname = $1', [runtimeRole]);
    if (memberships.rowCount) throw new Error('Runtime role must not inherit other roles.');
    await client.query(await fs.readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
    for (const row of backup.records) await client.query('INSERT INTO muvlk_state.records(name, revision, envelope) VALUES ($1,$2,$3)', [row.name, row.revision, row.envelope]);
    await client.query('INSERT INTO muvlk_state.checkpoint(id, version, source_digest) VALUES (1,1,$1)', [backup.digest]);
    // Role is validated above; values and all record names remain parameterized.
    await client.query(`GRANT USAGE ON SCHEMA muvlk_state TO "${runtimeRole}"`);
    await client.query(`GRANT SELECT ON muvlk_state.records, muvlk_state.checkpoint TO "${runtimeRole}"`);
    await client.query(`GRANT UPDATE (envelope, revision, updated_at) ON muvlk_state.records TO "${runtimeRole}"`);
    // FOR SHARE requires UPDATE permission on some column, but never allows schema/version changes.
    await client.query(`GRANT UPDATE (restored_at) ON muvlk_state.checkpoint TO "${runtimeRole}"`);
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  const option = name => { const i = args.indexOf('--' + name); return i < 0 ? undefined : args[i + 1]; };
  if (command === 'export-files') {
    await writeBackup(option('output'), await exportFiles(option('input'), { newInstall: args.includes('--new-install'), quiesced: args.includes('--quiesced'), allowPlaintext: args.includes('--convert-plaintext-copy') }));
  } else if (command === 'verify') {
    const backup = await readBackup(option('input'));
    console.log(JSON.stringify({ valid: true, stores: backup.records.length, digest: backup.digest })); return;
  } else if (['export-db', 'restore-empty-db'].includes(command)) {
    if (command === 'restore-empty-db' && !args.includes('--quiesced')) throw new Error('Quiescence confirmation required.');
    const client = new pg.Client(databaseOptions());
    client.on('error', () => {}); // Subsequent query/commit rejects; CLI reports only a sanitized failure.
    try {
      await client.connect();
      if (command === 'export-db') await writeBackup(option('output'), await exportDatabase(client));
      else await restoreDatabase(client, await readBackup(option('input')), option('runtime-role'));
    } finally { await client.end(); }
  } else throw new Error('Use export-files, export-db, verify or restore-empty-db.');
  console.log('State transfer completed. No source records were overwritten.');
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(() => {
  console.error('State transfer refused. Check the offline source, encryption key, TLS, role and empty target; no credentials or records are logged.'); process.exitCode = 1;
});
