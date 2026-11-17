import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { databaseOptions } from '../src/lib/server/postgresState.js';
import { sealStore, openStore } from '../src/lib/server/storeEnvelope.js';
import { STATE_DEFAULTS, PORTAL_STORES, validateState } from '../src/lib/server/stateSchema.js';
import { bootstrapAdministrator } from '../src/lib/server/portalDefaults.mjs';
import { ensureRuntimeAccess, sameDatabaseTarget, verifyRuntimeWrites } from './supabase-permissions.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const requiredColumns = {
  checkpoint: { id: 'integer', version: 'integer', source_digest: 'text', restored_at: 'timestamp with time zone' },
  records: { name: 'text', revision: 'bigint', envelope: 'jsonb', updated_at: 'timestamp with time zone' },
};
const knownFailure = message => Object.assign(new Error(message), { setupMessage: message });

export function setupDiagnostic(error, stage) {
  const code = /^[A-Z0-9]{5}$/.test(error?.code || '') ? error.code : 'LOCAL_VALIDATION';
  const category = {
    '42501': 'DATABASE_PRIVILEGE_DENIED', '42703': 'SCHEMA_COLUMN_MISMATCH',
    '42P01': 'SCHEMA_TABLE_MISSING', '23514': 'DATABASE_CONSTRAINT_REJECTED',
    '28P01': 'DATABASE_AUTHENTICATION_FAILED', '57014': 'DATABASE_STATEMENT_TIMEOUT',
    '55P03': 'DATABASE_LOCK_TIMEOUT',
  }[code] || (stage === 'commit' || stage?.endsWith('-commit') ? 'COMMIT_OUTCOME_UNCERTAIN' : 'SETUP_FAILED');
  return { stage, code, category };
}

// Existing deployments need permitted record UPDATEs, rather than schema-owner DDL.
export async function setupDeveloperState(client, { encoded, schemaSQL, onStage = () => {} } = {}) {
  let stage = 'begin';
  const mark = value => { stage = value; onStage(value); };
  const query = (sql, args) => client.query(sql, args);
  try {
    await query('BEGIN');
    await query("SET LOCAL statement_timeout = '15s'");
    await query("SET LOCAL lock_timeout = '5s'");
    await query("SELECT pg_advisory_xact_lock(hashtext('muvlk-developer-setup'))");
    mark('schema-inspect');
    const existing = (await query("SELECT to_regclass('muvlk_state.checkpoint')::text AS checkpoint, to_regclass('muvlk_state.records')::text AS records")).rows[0];
    if (Boolean(existing.checkpoint) !== Boolean(existing.records)) throw knownFailure('Existing schema is incomplete. Preserve it and repair the missing table with its owner.');
    if (!existing.records) {
      mark('schema-create');
      await query(schemaSQL);
    }
    mark('schema-validate');
    const columns = (await query("SELECT table_name, column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema = 'muvlk_state' AND table_name IN ('checkpoint', 'records')")).rows;
    for (const [table, required] of Object.entries(requiredColumns)) {
      for (const [name, type] of Object.entries(required)) {
        if (!columns.some(column => column.table_name === table && column.column_name === name && column.data_type === type && column.is_nullable === 'NO')) throw knownFailure('Existing schema columns do not match the application. No records were replaced.');
      }
    }
    mark('checkpoint-read');
    const marker = await query('SELECT version FROM muvlk_state.checkpoint WHERE id = 1');
    if (marker.rowCount && marker.rows[0].version !== 1) throw knownFailure('Unsupported existing schema version.');
    for (const name of PORTAL_STORES) {
      mark('record-read-' + name);
      const result = await query('SELECT envelope FROM muvlk_state.records WHERE name = $1 FOR UPDATE', [name]);
      const data = result.rowCount ? openStore(name, result.rows[0].envelope) : structuredClone(STATE_DEFAULTS[name]);
      mark('record-validate-' + name);
      validateState(name, data);
      const changed = name === 'billing' && encoded ? bootstrapAdministrator(data, encoded) : false;
      validateState(name, data);
      if (!result.rowCount) {
        mark('record-insert-' + name);
        await query('INSERT INTO muvlk_state.records (name, revision, envelope) VALUES ($1, 1, $2)', [name, sealStore(name, data)]);
      } else if (changed) {
        mark('record-update-' + name);
        await query('UPDATE muvlk_state.records SET revision = revision + 1, envelope = $2, updated_at = now() WHERE name = $1', [name, sealStore(name, data)]);
      }
    }
    // ON CONFLICT DO NOTHING still requires INSERT privilege; skip existing markers.
    if (!marker.rowCount) {
      mark('checkpoint-insert');
      await query("INSERT INTO muvlk_state.checkpoint (id, version, source_digest) VALUES (1, 1, 'developer-portal-v1')");
    }
    mark('commit');
    await query('COMMIT');
  } catch (error) {
    await query('ROLLBACK').catch(() => {});
    error.setupStage = stage;
    throw error;
  }
}

export async function main() {
  let pool, client, ownerPool, ownerClient, stage = 'configuration';
  try {
    if (!process.env.MUVLK_STORAGE_SECRET || process.env.MUVLK_STORAGE_SECRET.length < 32) throw knownFailure('Set the original persistent storage secret before setup.');
    pool = new pg.Pool(databaseOptions());
    stage = 'connect';
    client = await pool.connect();
    if (!client.connection.stream.authorized) throw knownFailure('Database TLS verification did not pass.');
    if (process.env.MUVLK_STATE_MIGRATION_DATABASE_URL) {
      stage = 'operator-configuration';
      if (!sameDatabaseTarget(process.env.MUVLK_STATE_DATABASE_URL, process.env.MUVLK_STATE_MIGRATION_DATABASE_URL)) throw knownFailure('The private operator connection must address the same Supabase project/database.');
      ownerPool = new pg.Pool(databaseOptions(process.env, { migration: true }));
      stage = 'operator-connect';
      ownerClient = await ownerPool.connect();
      if (!ownerClient.connection.stream.authorized) throw knownFailure('Operator database TLS verification did not pass.');
    }
    const operator = ownerClient || client;
    const report = value => console.log('Database runtime access: ' + JSON.stringify(value));
    stage = 'runtime-privileges';
    const tables = (await operator.query("SELECT to_regclass('muvlk_state.checkpoint')::text AS checkpoint, to_regclass('muvlk_state.records')::text AS records")).rows[0];
    if (tables.records && tables.checkpoint) await ensureRuntimeAccess(client, operator, report);
    await setupDeveloperState(operator, {
      encoded: process.env.MUVLK_ADMIN_PASSWORD_HASH,
      schemaSQL: await fs.readFile(path.join(root, 'infra/supabase/developer-schema.sql'), 'utf8'),
      onStage: value => { stage = value; },
    });
    stage = 'runtime-privileges';
    await ensureRuntimeAccess(client, operator, report);
    stage = 'runtime-write-check';
    await verifyRuntimeWrites(client);
    console.log('Supabase developer storage and runtime locks/UPDATE permissions are ready. Initial admin access is stored encrypted; existing accounts and configured admin credentials were preserved.');
  } catch (error) {
    console.error('Supabase setup did not complete: ' + JSON.stringify(setupDiagnostic(error, error.setupStage || stage)));
    if (error.setupMessage) console.error(error.setupMessage);
    if (error.ownerSQL) console.error('Required owner SQL (contains no credentials):\n' + error.ownerSQL);
    console.error('Production configuration, Git push and deployment must remain stopped until setup succeeds.');
    process.exitCode = 1;
  } finally { ownerClient?.release(); client?.release(); await ownerPool?.end(); await pool?.end(); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
