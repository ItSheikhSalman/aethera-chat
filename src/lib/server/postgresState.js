import fs from 'node:fs';
import pg from 'pg';
import { AsyncLocalStorage } from 'node:async_hooks';
import { checkServerIdentity } from 'node:tls';
import { openStore, sealStore } from './storeEnvelope.js';
import { validateState, STATE_DEFAULTS } from './stateSchema.js';

const context = new AsyncLocalStorage();
let pool;
export class StateUnavailable extends Error {
  constructor() { super('Account storage is unavailable. Please contact the operator.'); this.name = 'StateUnavailable'; }
}
export class StateCommitUncertain extends StateUnavailable {
  constructor() { super(); this.code = 'STATE_COMMIT_UNCERTAIN'; }
}

export function databaseOptions(env = process.env) {
  let url;
  try { url = new URL(env.MUVLK_STATE_DATABASE_URL); } catch { throw new StateUnavailable(); }
  // URL SSL options can override node-postgres's explicit verification policy.
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.search || url.hash || !url.username || !url.pathname.slice(1)) throw new StateUnavailable();
  const localTest = env.MUVLK_STATE_TEST_DATABASE === '1' && env.NODE_ENV === 'test' && !env.VERCEL && !env.RENDER && ['127.0.0.1', '[::1]'].includes(url.hostname);
  const ssl = localTest ? false : {
    rejectUnauthorized: true,
    // pg omits SNI for literal IPs; always verify the actual configured host.
    checkServerIdentity: (_hostname, cert) => checkServerIdentity(url.hostname.replace(/^\[|\]$/g, ''), cert),
    ...(env.MUVLK_STATE_DATABASE_CA_FILE ? { ca: fs.readFileSync(env.MUVLK_STATE_DATABASE_CA_FILE, 'utf8') } : {}),
  };
  return { connectionString: url.href, ssl, max: 4, connectionTimeoutMillis: 5000, idleTimeoutMillis: 10000, statement_timeout: 15000, query_timeout: 20000, application_name: 'muvlk-website-state' };
}

export function statePool() {
  if (!pool) {
    pool = new pg.Pool(databaseOptions());
    pool.on('error', () => console.error('[state] Database connection unavailable.'));
  }
  return pool;
}
export async function closeStatePool() { const current = pool; pool = undefined; if (current) await current.end(); }

export async function checkStateReadiness() {
  try {
    const result = await statePool().query('SELECT name, envelope FROM muvlk_state.records WHERE name = ANY($1::text[]) AND EXISTS (SELECT 1 FROM muvlk_state.checkpoint WHERE id = 1 AND version = 1)', [Object.keys(STATE_DEFAULTS)]);
    if (result.rowCount !== Object.keys(STATE_DEFAULTS).length) throw new StateUnavailable();
    for (const row of result.rows) decode(row.name, row);
  } catch { throw new StateUnavailable(); }
}

function decode(name, row) {
  if (!row) throw new StateUnavailable();
  try { return validateState(name, openStore(name, row.envelope)); } catch { throw new StateUnavailable(); }
}
function checkedNames(names) {
  const sorted = [...new Set(names)].sort();
  if (!sorted.length || sorted.some(name => !Object.hasOwn(STATE_DEFAULTS, name))) throw new StateUnavailable();
  return sorted;
}

export async function readPostgresStore(name) {
  checkedNames([name]);
  const active = context.getStore();
  if (active) {
    if (active.nested) throw new Error('Concurrent transaction scopes must be sequential.');
    if (!active.records.has(name)) throw new Error('Transaction did not declare this store.');
    return structuredClone(active.records.get(name));
  }
  try {
    const { rows } = await statePool().query('SELECT envelope FROM muvlk_state.records WHERE name = $1 AND EXISTS (SELECT 1 FROM muvlk_state.checkpoint WHERE id = 1 AND version = 1)', [name]);
    return decode(name, rows[0]);
  } catch { throw new StateUnavailable(); }
}

export async function mutatePostgresStore(name, mutator) {
  const active = context.getStore();
  if (!active) return postgresTransaction([name], () => mutatePostgresStore(name, mutator));
  if (active.nested) throw new Error('Concurrent transaction scopes must be sequential.');
  if (!active.records.has(name)) throw new Error('Transaction did not declare this store.');
  if (active.mutating.has(name)) throw new Error('Concurrent mutations of one transaction record must be sequential.');
  // A rejected nested mutation must not leak partial edits if its caller catches it.
  active.mutating.add(name);
  try {
    const data = structuredClone(active.records.get(name));
    const result = await mutator(data);
    validateState(name, data);
    active.records.set(name, data); active.dirty.add(name);
    return structuredClone(result);
  } finally { active.mutating.delete(name); }
}

export async function postgresTransaction(names, callback) {
  const sorted = checkedNames(names), active = context.getStore();
  if (active) {
    if (sorted.some(name => !active.records.has(name))) throw new Error('Nested transaction did not declare all stores.');
    if (active.nested || active.mutating.size) throw new Error('Nested transaction scopes must be sequential and outside a record mutator.');
    const child = { ...active, records: structuredClone(active.records), dirty: new Set(active.dirty), mutating: new Set() };
    active.nested = true;
    try {
      const result = await context.run(child, callback);
      active.records = child.records; active.dirty = child.dirty;
      return result;
    } finally { active.nested = false; }
  }
  let client, begun = false, broken = false;
  // Checked-out clients can emit an error while a callback has no active query.
  // Absorb that event and fail the transaction instead of crashing the process.
  const onConnectionError = () => { broken = true; };
  try {
    try {
      client = await statePool().connect();
      client.on('error', onConnectionError);
      await client.query('BEGIN'); begun = true;
      await client.query("SET LOCAL lock_timeout = '5s'");
      await client.query("SET LOCAL idle_in_transaction_session_timeout = '30s'");
      const marker = await client.query('SELECT version FROM muvlk_state.checkpoint WHERE id = 1 FOR SHARE');
      if (marker.rows[0]?.version !== 1) throw new StateUnavailable();
    } catch { throw new StateUnavailable(); }
    const tx = { records: new Map(), revisions: new Map(), dirty: new Set(), mutating: new Set() };
    for (const name of sorted) {
      let row;
      try { row = (await client.query('SELECT envelope, revision FROM muvlk_state.records WHERE name = $1 FOR UPDATE', [name])).rows[0]; }
      catch { throw new StateUnavailable(); }
      tx.records.set(name, decode(name, row)); tx.revisions.set(name, row.revision);
    }
    // No automatic callback replay: callbacks must not send network notifications.
    const result = await context.run(tx, callback);
    try {
      if (broken) throw new StateUnavailable();
      for (const name of sorted.filter(name => tx.dirty.has(name))) {
        const update = await client.query('UPDATE muvlk_state.records SET envelope = $1, revision = revision + 1, updated_at = now() WHERE name = $2 AND revision = $3', [sealStore(name, tx.records.get(name)), name, tx.revisions.get(name)]);
        if (update.rowCount !== 1) throw new StateUnavailable();
      }
      try { await client.query('COMMIT'); begun = false; }
      catch { throw new StateCommitUncertain(); }
    } catch (error) { broken = true; throw error instanceof StateCommitUncertain ? error : new StateUnavailable(); }
    return result;
  } finally {
    if (client) {
      if (begun) try { await client.query('ROLLBACK'); } catch { broken = true; }
      client.release(broken);
      client.removeListener('error', onConnectionError);
    }
  }
}
