import assert from 'node:assert/strict';
import test from 'node:test';
import { setupDeveloperState, setupDiagnostic } from './setup-supabase.mjs';
import { STATE_DEFAULTS } from '../src/lib/server/stateSchema.js';
import { sealStore, openStore } from '../src/lib/server/storeEnvelope.js';

const encoded = 'scrypt:' + 'a'.repeat(32) + ':' + 'b'.repeat(128);
const previous = process.env.MUVLK_STORAGE_SECRET;
process.env.MUVLK_STORAGE_SECRET = 'synthetic-developer-setup-root-'.repeat(3);
test.after(() => { if (previous === undefined) delete process.env.MUVLK_STORAGE_SECRET; else process.env.MUVLK_STORAGE_SECRET = previous; });

const columnRows = [
  ['checkpoint', 'id', 'integer'], ['checkpoint', 'version', 'integer'],
  ['checkpoint', 'source_digest', 'text'], ['checkpoint', 'restored_at', 'timestamp with time zone'],
  ['records', 'name', 'text'], ['records', 'revision', 'bigint'],
  ['records', 'envelope', 'jsonb'], ['records', 'updated_at', 'timestamp with time zone'],
].map(([table_name, column_name, data_type]) => ({ table_name, column_name, data_type, is_nullable: 'NO' }));

function fixture({ fresh = false, incomplete = false, badColumns = false, denied = false, failAfterWrite = false } = {}) {
  const billing = structuredClone(STATE_DEFAULTS.billing);
  billing.orders.push({ id: 'retained-fixture-order' });
  let saved = fresh ? {} : Object.fromEntries(['billing', 'rooms', 'room_limits'].map(name => [name, { revision: 4, envelope: sealStore(name, name === 'billing' ? billing : STATE_DEFAULTS[name]) }]));
  let pending, tables = !fresh, checkpoint = !fresh;
  const statements = [];
  return {
    statements, snapshot: () => structuredClone(saved),
    async query(sql, args) {
      statements.push(sql);
      const rows = value => ({ rows: value, rowCount: value.length });
      if (sql === 'BEGIN') { pending = structuredClone(saved); return rows([]); }
      if (sql === 'ROLLBACK') { pending = undefined; return rows([]); }
      if (sql === 'COMMIT') { saved = pending; pending = undefined; return rows([]); }
      if (sql.startsWith('SET LOCAL') || sql.startsWith('SELECT pg_advisory')) return rows([]);
      if (sql.startsWith('SELECT to_regclass')) return rows([{ checkpoint: tables ? 'muvlk_state.checkpoint' : null, records: tables && !incomplete ? 'muvlk_state.records' : null }]);
      if (sql === 'CREATE fixture schema') { if (!fresh) throw Object.assign(new Error('DDL is denied'), { code: '42501' }); tables = true; return rows([]); }
      if (/^(CREATE|REVOKE|ALTER)/.test(sql)) throw new Error('Unexpected schema mutation');
      if (sql.includes('information_schema.columns')) return rows(badColumns ? columnRows.filter(row => row.column_name !== 'envelope') : columnRows);
      if (sql.startsWith('SELECT version')) return rows(checkpoint ? [{ version: 1 }] : []);
      if (sql.startsWith('SELECT envelope')) {
        if (failAfterWrite && args[0] === 'rooms') throw Object.assign(new Error('Synthetic post-write failure'), { code: '57014' });
        return rows(pending[args[0]] ? [{ envelope: pending[args[0]].envelope }] : []);
      }
      if (sql.startsWith('UPDATE muvlk_state.records')) {
        if (denied) throw Object.assign(new Error('password-canary must never leave the test'), { code: '42501', detail: 'secret-detail-canary' });
        pending[args[0]] = { revision: pending[args[0]].revision + 1, envelope: args[1] }; return rows([]);
      }
      if (sql.startsWith('INSERT INTO muvlk_state.records')) { pending[args[0]] = { revision: 1, envelope: args[1] }; return rows([]); }
      if (sql.startsWith('INSERT INTO muvlk_state.checkpoint')) { if (checkpoint) throw Object.assign(new Error('Checkpoint INSERT denied'), { code: '42501' }); checkpoint = true; return rows([]); }
      throw new Error('Unexpected setup statement');
    },
  };
}

test('existing schema grants and checkpoint are preserved while initial admin access is stored', async () => {
  const client = fixture();
  const before = client.snapshot();
  await setupDeveloperState(client, { encoded, schemaSQL: 'CREATE fixture schema' });
  const after = client.snapshot();
  assert.equal(openStore('billing', after.billing.envelope).portal.adminPasswordHash, encoded);
  assert.deepEqual(openStore('billing', after.billing.envelope).orders, [{ id: 'retained-fixture-order' }]);
  assert.deepEqual(after.rooms, before.rooms); assert.deepEqual(after.room_limits, before.room_limits);
  assert.equal(after.billing.revision, before.billing.revision + 1);
  assert(!client.statements.some(sql => /^(CREATE|REVOKE|ALTER|INSERT INTO muvlk_state.checkpoint)/.test(sql)));
});

test('a second setup preserves all encrypted records and revisions without writes', async () => {
  const client = fixture();
  await setupDeveloperState(client, { encoded, schemaSQL: 'CREATE fixture schema' });
  const before = client.snapshot(); client.statements.length = 0;
  await setupDeveloperState(client, { encoded: encoded.replaceAll('b', 'c'), schemaSQL: 'CREATE fixture schema' });
  assert.deepEqual(client.snapshot(), before);
  assert(!client.statements.some(sql => /^(UPDATE|INSERT|CREATE|REVOKE|ALTER)/.test(sql)));
});

test('fresh setup creates only missing tables, records and checkpoint', async () => {
  const client = fixture({ fresh: true });
  await setupDeveloperState(client, { encoded, schemaSQL: 'CREATE fixture schema' });
  assert.deepEqual(Object.keys(client.snapshot()).sort(), ['billing', 'room_limits', 'rooms']);
  assert.equal(openStore('billing', client.snapshot().billing.envelope).portal.adminPasswordHash, encoded);
  assert.equal(client.statements.filter(sql => sql.startsWith('INSERT INTO muvlk_state.checkpoint')).length, 1);
});

test('incomplete or incompatible schema stops before record changes', async () => {
  for (const options of [{ incomplete: true }, { badColumns: true }]) {
    const client = fixture(options), before = client.snapshot();
    await assert.rejects(setupDeveloperState(client, { encoded, schemaSQL: 'CREATE fixture schema' }));
    assert.deepEqual(client.snapshot(), before);
    assert(!client.statements.some(sql => /^(CREATE|UPDATE|INSERT)/.test(sql)));
    assert.equal(client.statements.at(-1), 'ROLLBACK');
  }
});

test('permission errors report exact setup stage and SQLSTATE without server secrets', async () => {
  const client = fixture({ denied: true }), before = client.snapshot();
  let error;
  try { await setupDeveloperState(client, { encoded, schemaSQL: 'CREATE fixture schema' }); } catch (value) { error = value; }
  assert.deepEqual(setupDiagnostic(error, error.setupStage), { stage: 'record-update-billing', code: '42501', category: 'DATABASE_PRIVILEGE_DENIED' });
  assert(!JSON.stringify(setupDiagnostic(error, error.setupStage)).includes('canary'));
  assert.deepEqual(client.snapshot(), before);
});

test('failure after the admin update rolls the transaction back', async () => {
  const client = fixture({ failAfterWrite: true }), before = client.snapshot();
  await assert.rejects(setupDeveloperState(client, { encoded, schemaSQL: 'CREATE fixture schema' }), { code: '57014' });
  assert.deepEqual(client.snapshot(), before);
  assert.equal(client.statements.at(-1), 'ROLLBACK');
});
