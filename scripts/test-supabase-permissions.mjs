import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureRuntimeAccess, requiredGrants, quoteRole, sameDatabaseTarget, verifyRuntimeWrites } from './supabase-permissions.mjs';
import { setupDiagnostic } from './setup-supabase.mjs';
import { PORTAL_STORES, STATE_DEFAULTS } from '../src/lib/server/stateSchema.js';
import { sealStore } from '../src/lib/server/storeEnvelope.js';

const base = {
  operator_role: 'postgres', session_role: 'postgres', runtime_role: 'postgres', database_name: 'postgres',
  schema_oid: '11', schema_owner: 'muvlk_migrator', records_oid: '12', records_owner: 'muvlk_migrator',
  checkpoint_oid: '13', checkpoint_owner: 'muvlk_migrator', row_security: false,
  schema_usage: true, records_select: true, checkpoint_select: true,
  records_envelope_update: true, records_revision_update: true, records_updated_at_update: true, checkpoint_lock_update: true,
};
const missing = { records_envelope_update: false, records_revision_update: false, records_updated_at_update: false, checkpoint_lock_update: false };
const updateSQL = [
  'GRANT UPDATE (envelope) ON muvlk_state.records TO "postgres"',
  'GRANT UPDATE (revision) ON muvlk_state.records TO "postgres"',
  'GRANT UPDATE (updated_at) ON muvlk_state.records TO "postgres"',
  'GRANT UPDATE (restored_at) ON muvlk_state.checkpoint TO "postgres"',
];

function fixture({ access = {}, authority = true, member = false, setDenied = false, ineffective = false, failGrant = 0 } = {}) {
  let saved = { ...base, ...access }, pending, activeRole = saved.operator_role, grants = 0;
  const statements = [], parameters = [];
  return {
    statements, parameters, snapshot: () => structuredClone(saved),
    async query(sql, args) {
      statements.push(sql); parameters.push(args);
      const rows = value => ({ rows: value, rowCount: value.length });
      if (sql === 'BEGIN') { pending = structuredClone(saved); return rows([]); }
      if (sql === 'COMMIT') { saved = pending; pending = undefined; return rows([]); }
      if (sql === 'ROLLBACK') { pending = undefined; activeRole = saved.operator_role; return rows([]); }
      if (sql.startsWith('SELECT current_user::text')) return rows([{ ...(pending || saved), operator_role: activeRole }]);
      if (sql.startsWith('SELECT has_')) return rows([{ allowed: authority }]);
      if (sql.startsWith('SELECT pg_has_role')) return rows([{ allowed: member }]);
      if (sql.startsWith('SET LOCAL ROLE')) {
        if (setDenied) throw Object.assign(new Error('private-server-detail-canary'), { code: '42501' });
        activeRole = sql.endsWith(' NONE') ? saved.operator_role : saved.records_owner;
        return rows([]);
      }
      if (sql.startsWith('SET LOCAL')) return rows([]);
      if (sql.startsWith('GRANT')) {
        if (++grants === failGrant) throw Object.assign(new Error('private-grant-canary'), { code: '42501' });
        if (!ineffective) {
          if (sql.includes('UPDATE (restored_at)')) pending.checkpoint_lock_update = true;
          for (const col of ['envelope', 'revision', 'updated_at']) if (sql.includes('UPDATE (' + col + ')')) pending['records_' + col + '_update'] = true;
        }
        return rows([]);
      }
      throw new Error('Unexpected permission statement');
    },
  };
}

test('repair grants only missing record UPDATE columns and checkpoint locking, then is idempotent', async () => {
  const client = fixture({ access: missing });
  assert.equal(await ensureRuntimeAccess(client), true);
  assert.deepEqual(client.statements.filter(sql => sql.startsWith('GRANT')), updateSQL);
  assert.equal(requiredGrants(client.snapshot()).length, 0);
  assert(!client.statements.some(sql => /^(ALTER|CREATE|REVOKE|UPDATE|INSERT|DELETE)/.test(sql)));
  client.statements.length = 0;
  assert.equal(await ensureRuntimeAccess(client), false);
  assert(!client.statements.some(sql => /^(BEGIN|GRANT|SET)/.test(sql)));
});

test('existing NOINHERIT owner membership is used only with transaction-local SET ROLE', async () => {
  const client = fixture({ access: missing, authority: false, member: true });
  await ensureRuntimeAccess(client);
  assert(client.statements.includes('SET LOCAL ROLE "muvlk_migrator"'));
  assert.equal(client.snapshot().operator_role, 'postgres');
  assert(!client.statements.some(sql => /^GRANT .*muvlk_migrator/.test(sql)));
  assert.equal(client.statements.filter(sql => sql === 'SET LOCAL ROLE NONE').length, 4);
});

test('missing owner authority and denied SET capability refuse repair and preserve privileges', async () => {
  for (const options of [{ member: false }, { member: true, setDenied: true }]) {
    const client = fixture({ access: missing, authority: false, ...options }), before = client.snapshot();
    let error;
    try { await ensureRuntimeAccess(client); } catch (value) { error = value; }
    assert.equal(error.code, '42501');
    assert.match(error.ownerSQL, /GRANT UPDATE \(restored_at\)/);
    assert(!JSON.stringify(setupDiagnostic(error, error.setupStage)).includes('canary'));
    assert.deepEqual(client.snapshot(), before);
    assert.equal(client.statements.at(-1), 'ROLLBACK');
    assert(!client.statements.some(sql => sql.startsWith('GRANT')));
  }
});

test('partial or ineffective grants roll back, rather than claiming readiness', async () => {
  for (const options of [{ failGrant: 2 }, { ineffective: true }]) {
    const client = fixture({ access: missing, ...options }), before = client.snapshot();
    await assert.rejects(ensureRuntimeAccess(client), { code: '42501' });
    assert.deepEqual(client.snapshot(), before);
    assert.equal(client.statements.at(-1), 'ROLLBACK');
    assert(!client.statements.includes('COMMIT'));
  }
});

test('operator must address the same database and application objects', async () => {
  const runtime = fixture({ access: missing });
  for (const access of [{ database_name: 'other_db' }, { records_oid: '999' }, { records_owner: 'other_owner' }]) {
    const operator = fixture({ access });
    await assert.rejects(ensureRuntimeAccess(runtime, operator), /does not match/);
    assert(!operator.statements.some(sql => sql.startsWith('GRANT')));
  }
  const ref = 'abcdefghijklmnopqrst', other = 'abcdefghijklmnopqrsx';
  const direct = `postgresql://postgres:synthetic@db.${ref}.supabase.co:5432/postgres`;
  const session = `postgresql://muvlk_migrator.${ref}:synthetic@aws-0-eu-west-1.pooler.supabase.com:5432/postgres`;
  assert(sameDatabaseTarget(direct, session));
  assert(!sameDatabaseTarget(direct, session.replace(ref, other)));
  assert(!sameDatabaseTarget(direct, session.replace('/postgres', '/other')));
  assert(!sameDatabaseTarget('postgresql://runtime:synthetic@db.example.test:5432/state', 'postgresql://owner:synthetic@db.example.test:5433/state'));
  assert.throws(() => sameDatabaseTarget(direct, session + '?sslmode=disable'));
});

test('role quoting preserves punctuation as one identifier and rejects PUBLIC/control characters', () => {
  assert.equal(quoteRole('runtime"; GRANT ALL; --'), '"runtime""; GRANT ALL; --"');
  for (const role of ['public', 'PUBLIC', '', 'x\nGRANT ALL', 'x\0', 'x'.repeat(64)]) assert.throws(() => quoteRole(role));
  const plan = requiredGrants({ ...base, ...missing, runtime_role: 'runtime"name' });
  assert(plan.every(item => item.sql.endsWith('TO "runtime""name"')));
});

test('row security and unexpected pooled roles stop before any grant', async () => {
  for (const access of [{ row_security: true }, { records_oid: null }, { operator_role: 'unexpected' }]) {
    const client = fixture({ access: { ...missing, ...access } });
    await assert.rejects(ensureRuntimeAccess(client));
    assert(!client.statements.some(sql => /^(BEGIN|GRANT|SET)/.test(sql)));
  }
});

test('runtime verification checks both real locks and UPDATE permissions without changing records', async () => {
  const previous = process.env.MUVLK_STORAGE_SECRET;
  process.env.MUVLK_STORAGE_SECRET = 'synthetic-permission-fixture-root-'.repeat(3);
  try {
    const records = PORTAL_STORES.map(name => ({ name, envelope: sealStore(name, STATE_DEFAULTS[name]) }));
    for (const denied of [null, 'FOR SHARE', 'FOR UPDATE', 'UPDATE muvlk_state.records']) {
      const statements = [];
      const client = { async query(sql) {
        statements.push(sql);
        if (denied && sql.includes(denied)) throw Object.assign(new Error('private-lock-canary'), { code: '42501' });
        return { rows: sql.includes('FOR SHARE') ? [{ version: 1 }] : sql.includes('FOR UPDATE') ? structuredClone(records) : [] };
      } };
      if (denied) await assert.rejects(verifyRuntimeWrites(client), { code: '42501' });
      else await verifyRuntimeWrites(client);
      assert.equal(statements.at(-1), 'ROLLBACK');
      assert(!statements.includes('COMMIT'));
      assert(statements.filter(sql => sql.startsWith('UPDATE')).every(sql => sql.endsWith('WHERE false')));
    }
  } finally { if (previous === undefined) delete process.env.MUVLK_STORAGE_SECRET; else process.env.MUVLK_STORAGE_SECRET = previous; }
});
