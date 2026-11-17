import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { databaseOptions } from '../src/lib/server/postgresState.js';
import { sealStore, openStore } from '../src/lib/server/storeEnvelope.js';
import { STATE_DEFAULTS, PORTAL_STORES, validateState } from '../src/lib/server/stateSchema.js';

// Existing encrypted records are verified and never overwritten by setup.
let pool;
let client;
try {
  if (!process.env.MUVLK_STORAGE_SECRET || process.env.MUVLK_STORAGE_SECRET.length < 32) throw new Error('Set the persistent MUVLK_STORAGE_SECRET before initializing Supabase. Existing databases must use their original storage secret.');
  pool = new pg.Pool(databaseOptions());
  client = await pool.connect();
  await client.query('BEGIN');
  await client.query("SELECT pg_advisory_xact_lock(hashtext('muvlk-developer-setup'))");
  await client.query(await fs.readFile(fileURLToPath(new URL('../infra/supabase/developer-schema.sql', import.meta.url)), 'utf8'));
  const marker = await client.query('SELECT version FROM muvlk_state.checkpoint WHERE id = 1');
  if (marker.rowCount && marker.rows[0].version !== 1) throw new Error('Unsupported existing schema version.');
  for (const name of PORTAL_STORES) {
    const result = await client.query('SELECT envelope FROM muvlk_state.records WHERE name = $1 FOR UPDATE', [name]);
    if (result.rowCount) validateState(name, openStore(name, result.rows[0].envelope));
    else await client.query('INSERT INTO muvlk_state.records (name, revision, envelope) VALUES ($1, 1, $2)', [name, sealStore(name, STATE_DEFAULTS[name])]);
  }
  await client.query("INSERT INTO muvlk_state.checkpoint (id, version, source_digest) VALUES (1, 1, 'developer-portal-v1') ON CONFLICT (id) DO NOTHING");
  await client.query('COMMIT');
  console.log('Supabase developer storage is ready. Existing records were preserved.');
} catch (error) {
  if (client) await client.query('ROLLBACK').catch(() => {});
  console.error('Supabase setup did not complete. Verify the connection, TLS certificate, schema privileges and original storage secret.');
  process.exitCode = 1;
} finally { client?.release(); await pool?.end(); }
