import { PORTAL_STORES, validateState } from '../src/lib/server/stateSchema.js';
import { openStore } from '../src/lib/server/storeEnvelope.js';

const accessSQL = `SELECT current_user::text AS operator_role, session_user::text AS session_role,
  current_database() AS database_name, target.rolname AS runtime_role,
  schema.oid::text AS schema_oid, pg_get_userbyid(schema.nspowner) AS schema_owner,
  records.oid::text AS records_oid, pg_get_userbyid(records.relowner) AS records_owner,
  checkpoint.oid::text AS checkpoint_oid, pg_get_userbyid(checkpoint.relowner) AS checkpoint_owner,
  records.relrowsecurity OR checkpoint.relrowsecurity AS row_security,
  has_schema_privilege(target.oid, schema.oid, 'USAGE') AS schema_usage,
  has_table_privilege(target.oid, records.oid, 'SELECT') AS records_select,
  has_column_privilege(target.oid, records.oid, 'envelope', 'UPDATE') AS records_envelope_update,
  has_column_privilege(target.oid, records.oid, 'revision', 'UPDATE') AS records_revision_update,
  has_column_privilege(target.oid, records.oid, 'updated_at', 'UPDATE') AS records_updated_at_update,
  has_table_privilege(target.oid, checkpoint.oid, 'SELECT') AS checkpoint_select,
  has_column_privilege(target.oid, checkpoint.oid, 'restored_at', 'UPDATE') AS checkpoint_lock_update
FROM pg_roles target
LEFT JOIN pg_namespace schema ON schema.nspname = 'muvlk_state'
LEFT JOIN pg_class records ON records.relnamespace = schema.oid AND records.relname = 'records'
LEFT JOIN pg_class checkpoint ON checkpoint.relnamespace = schema.oid AND checkpoint.relname = 'checkpoint'
WHERE target.rolname = COALESCE($1::text, current_user::text)`;

const failure = message => Object.assign(new Error(message), { setupMessage: message, code: '42501', setupStage: 'runtime-privileges' });

export function quoteRole(role) {
  if (typeof role !== 'string' || !role || Buffer.byteLength(role) > 63 || /[\x00-\x1f\x7f]/.test(role) || role.toLowerCase() === 'public') throw failure('Refusing an invalid or PUBLIC database role.');
  return '"' + role.replaceAll('"', '""') + '"';
}

// Operator credentials must address the same database, even across Supabase endpoints.
export function sameDatabaseTarget(runtimeURL, migrationURL) {
  const identity = value => {
    const url = new URL(value);
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.search || url.hash || !url.username) throw failure('Invalid operator connection.');
    const direct = /^db\.([a-z0-9]{20})\.supabase\.co$/.exec(url.hostname)?.[1];
    const pooled = /^aws-[0-9]+-[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname)
      ? /\.([a-z0-9]{20})$/.exec(decodeURIComponent(url.username))?.[1] : undefined;
    return JSON.stringify([direct || pooled || url.hostname, direct || pooled ? 'supabase' : url.port || '5432', url.pathname]);
  };
  return identity(runtimeURL) === identity(migrationURL);
}

export async function inspectAccess(client, role = null) {
  const row = (await client.query(accessSQL, [role])).rows[0];
  if (!row) throw failure('The intended runtime role no longer exists.');
  quoteRole(row.runtime_role);
  if (row.operator_role !== row.session_role) throw failure('Unexpected pooled database role. Reconnect without a persistent SET ROLE.');
  return row;
}

export function requiredGrants(access) {
  const role = quoteRole(access.runtime_role), grants = [];
  const add = (key, owner, sql, authoritySQL) => {
    if (!access[key]) grants.push({ key, owner, sql, authoritySQL });
  };
  add('schema_usage', access.schema_owner, `GRANT USAGE ON SCHEMA muvlk_state TO ${role}`, "SELECT has_schema_privilege(current_user, 'muvlk_state', 'USAGE WITH GRANT OPTION') AS allowed");
  for (const table of ['records', 'checkpoint']) {
    add(table + '_select', access[table + '_owner'], `GRANT SELECT ON muvlk_state.${table} TO ${role}`, `SELECT has_table_privilege(current_user, 'muvlk_state.${table}', 'SELECT WITH GRANT OPTION') AS allowed`);
  }
  for (const column of ['envelope', 'revision', 'updated_at']) {
    add('records_' + column + '_update', access.records_owner, `GRANT UPDATE (${column}) ON muvlk_state.records TO ${role}`, `SELECT has_column_privilege(current_user, 'muvlk_state.records', '${column}', 'UPDATE WITH GRANT OPTION') AS allowed`);
  }
  // FOR SHARE needs UPDATE on a column; schema/version remain unmodifiable.
  add('checkpoint_lock_update', access.checkpoint_owner, `GRANT UPDATE (restored_at) ON muvlk_state.checkpoint TO ${role}`, "SELECT has_column_privilege(current_user, 'muvlk_state.checkpoint', 'restored_at', 'UPDATE WITH GRANT OPTION') AS allowed");
  return grants;
}

function signature(access) {
  return JSON.stringify(['database_name', 'schema_oid', 'schema_owner', 'records_oid', 'records_owner', 'checkpoint_oid', 'checkpoint_owner'].map(key => access[key]));
}

function checkedSchema(access) {
  if (!access.records_oid || !access.checkpoint_oid || !access.schema_oid) throw failure('Initialize or repair both application tables with their existing owner before configuring runtime access.');
  if (access.row_security) throw failure('Existing row-security policies require an owner review. Setup will not disable or bypass them.');
}

// Grants use only existing owner membership or explicit grant options; no new memberships.
export async function ensureRuntimeAccess(runtime, operator = runtime, onReport = () => {}) {
  const before = await inspectAccess(runtime);
  checkedSchema(before);
  const plan = requiredGrants(before);
  onReport({ runtimeRole: before.runtime_role, recordsOwner: before.records_owner, checkpointOwner: before.checkpoint_owner, missing: plan.map(item => item.key) });
  if (!plan.length) return false;
  let stage = 'runtime-privileges';
  try {
    await operator.query('BEGIN');
    await operator.query("SET LOCAL statement_timeout = '15s'");
    await operator.query("SET LOCAL lock_timeout = '5s'");
    const target = await inspectAccess(operator, before.runtime_role);
    if (signature(before) !== signature(target)) throw failure('Operator connection does not match the inspected application tables.');
    for (const item of plan) {
      stage = 'runtime-authority-' + item.key;
      const authority = (await operator.query(item.authoritySQL)).rows[0]?.allowed;
      let switched = false;
      if (!authority) {
        const member = (await operator.query("SELECT pg_has_role(current_user, $1, 'MEMBER') AS allowed", [item.owner])).rows[0]?.allowed;
        if (!member) throw failure('The current connection cannot grant the missing access. Use the existing schema-owner connection privately as MUVLK_STATE_MIGRATION_DATABASE_URL.');
        // PostgreSQL verifies SET capability too (including PG16 set_option).
        await operator.query('SET LOCAL ROLE ' + quoteRole(item.owner));
        switched = true;
      }
      stage = 'runtime-grant-' + item.key;
      await operator.query(item.sql);
      if (switched) await operator.query('SET LOCAL ROLE NONE');
    }
    stage = 'runtime-grants-verify';
    const after = await inspectAccess(operator, before.runtime_role);
    if (signature(before) !== signature(after) || requiredGrants(after).length) throw failure('Required runtime permissions were not granted. No partial grant transaction was saved.');
    stage = 'runtime-grants-commit';
    await operator.query('COMMIT');
    return true;
  } catch (error) {
    await operator.query('ROLLBACK').catch(() => {});
    error.setupStage = stage;
    if (error.code === '42501') {
      error.setupMessage ||= 'Existing owner access is required to grant runtime permissions. No new role membership was created.';
      error.ownerSQL = '-- Run with the existing object owners; do not change ownership or encryption keys.\nBEGIN;\n' + plan.map(item => item.sql + ';').join('\n') + '\nCOMMIT;';
    }
    throw error;
  }
}

export async function verifyRuntimeWrites(client) {
  let stage = 'runtime-lock-checkpoint';
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL statement_timeout = '15s'");
    await client.query("SET LOCAL lock_timeout = '5s'");
    const marker = (await client.query('SELECT version FROM muvlk_state.checkpoint WHERE id = 1 FOR SHARE')).rows[0];
    if (marker?.version !== 1) throw failure('Runtime checkpoint is unavailable.');
    stage = 'runtime-lock-records';
    const { rows } = await client.query('SELECT name, envelope FROM muvlk_state.records WHERE name = ANY($1::text[]) ORDER BY name FOR UPDATE', [PORTAL_STORES]);
    if (rows.length !== PORTAL_STORES.length || new Set(rows.map(row => row.name)).size !== PORTAL_STORES.length || rows.some(row => !PORTAL_STORES.includes(row.name))) throw failure('Runtime cannot access all required portal records.');
    for (const row of rows) validateState(row.name, openStore(row.name, row.envelope));
    stage = 'runtime-update-permissions';
    // Check the real UPDATE columns without changing records, timestamps or revisions.
    await client.query('UPDATE muvlk_state.records SET envelope = envelope, revision = revision, updated_at = updated_at WHERE false');
    await client.query('ROLLBACK');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    error.setupStage = stage;
    throw error;
  }
}
