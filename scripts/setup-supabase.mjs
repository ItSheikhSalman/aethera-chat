import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { databaseOptions } from '../src/lib/server/postgresState.js';
import { sealStore, openStore } from '../src/lib/server/storeEnvelope.js';
import { STATE_DEFAULTS, PORTAL_STORES, validateState } from '../src/lib/server/stateSchema.js';
import { bootstrapAdministrator } from '../src/lib/server/portalDefaults.mjs';

// Verify encrypted records; add only missing state and the initial admin hash.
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
    const data = result.rowCount ? openStore(name, result.rows[0].envelope) : structuredClone(STATE_DEFAULTS[name]);
    validateState(name, data);
    const changed = name === 'billing' && process.env.MUVLK_ADMIN_PASSWORD_HASH
      ? bootstrapAdministrator(data, process.env.MUVLK_ADMIN_PASSWORD_HASH) : false;
    validateState(name, data);
    if (!result.rowCount) await client.query('INSERT INTO muvlk_state.records (name, revision, envelope) VALUES ($1, 1, $2)', [name, sealStore(name, data)]);
    else if (changed) await client.query('UPDATE muvlk_state.records SET revision = revision + 1, envelope = $2 WHERE name = $1', [name, sealStore(name, data)]);
  }
  await client.query("INSERT INTO muvlk_state.checkpoint (id, version, source_digest) VALUES (1, 1, 'developer-portal-v1') ON CONFLICT (id) DO NOTHING");
  await client.query('COMMIT');
  console.log('Supabase developer storage is ready. Initial admin access is stored encrypted; existing accounts and configured admin credentials were preserved.');
} catch (error) {
  if (client) await client.query('ROLLBACK').catch(() => {});
  console.error('Supabase setup did not complete. Verify the connection, TLS certificate, schema privileges and original storage secret.');
  process.exitCode = 1;
} finally { client?.release(); await pool?.end(); }
