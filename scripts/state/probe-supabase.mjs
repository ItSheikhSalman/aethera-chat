import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { databaseOptions } from '../../src/lib/server/postgresState.js';

// This opt-in probe only reads connection/role metadata. It does not initialize
// state or substitute for the synthetic workflow/recovery suite on a test project.
export function supabaseProbeConfig(env, project, runtimeRole, migrationRole) {
  assert.match(project || '', /^[a-z0-9]{8,64}$/);
  for (const role of [runtimeRole, migrationRole]) assert.match(role || '', /^[a-z][a-z0-9_]{0,62}$/);
  assert.notEqual(runtimeRole, migrationRole);
  assert.equal(env.MUVLK_STATE_DATABASE_MODE, 'transaction');
  const configs = [databaseOptions(env), databaseOptions(env, { migration: true })];
  for (const [index, config] of configs.entries()) {
    const url = new URL(config.connectionString), role = index ? migrationRole : runtimeRole;
    const mode = index ? (env.MUVLK_STATE_MIGRATION_DATABASE_MODE || 'direct') : 'transaction';
    assert.equal(url.pathname, '/postgres');
    assert.equal(config.ssl.rejectUnauthorized, true);
    if (mode === 'direct') {
      assert.equal(url.hostname, `db.${project}.supabase.co`);
      assert.equal(decodeURIComponent(url.username), role);
      assert.equal(url.port || '5432', '5432');
    } else {
      assert.match(url.hostname, /^[a-z0-9-]+\.pooler\.supabase\.com$/);
      assert.equal(decodeURIComponent(url.username), `${role}.${project}`);
      assert.equal(url.port, mode === 'transaction' ? '6543' : '5432');
    }
  }
  return configs;
}

// Only fixed categories leave the process; server text can contain credentials.
export function probeFailureCategory(error) {
  const categories = {
    '28P01': 'PASSWORD_AUTHENTICATION_FAILED', '28000': 'LOGIN_REJECTED',
    '42501': 'PRIVILEGE_DENIED', '53300': 'CONNECTION_LIMIT',
    ENOTFOUND: 'ENDPOINT_DNS', EAI_AGAIN: 'ENDPOINT_DNS',
    ECONNREFUSED: 'CONNECTION_UNAVAILABLE', ECONNRESET: 'CONNECTION_LOST', ETIMEDOUT: 'CONNECTION_TIMEOUT',
    ERR_TLS_CERT_ALTNAME_INVALID: 'TLS_HOSTNAME', CERT_HAS_EXPIRED: 'TLS_CERTIFICATE',
    UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'TLS_CERTIFICATE', SELF_SIGNED_CERT_IN_CHAIN: 'TLS_CERTIFICATE',
    DEPTH_ZERO_SELF_SIGNED_CERT: 'TLS_CERTIFICATE', ERR_ASSERTION: 'CONFIGURATION_OR_PRIVILEGE_GATE',
  };
  return Object.hasOwn(categories, error?.code) ? categories[error.code] : 'PROVIDER_VALIDATION_FAILED';
}

export async function probeConnection(config, role, runtime) {
  const client = new pg.Client(config);
  client.on('error', () => {});
  try {
    await client.connect();
    assert.equal(client.connection.stream.encrypted, true);
    assert.equal(client.connection.stream.authorized, true);
    await client.query('BEGIN READ ONLY');
    await client.query("SET LOCAL statement_timeout = '15s'");
    await client.query("SET LOCAL lock_timeout = '5s'");
    await client.query("SET LOCAL idle_in_transaction_session_timeout = '30s'");
    const first = (await client.query('SELECT current_user AS role, pg_backend_pid() AS pid, $1::integer AS parameter', [7])).rows[0];
    assert.equal(first.role, role); assert.equal(first.parameter, 7);
    const flags = (await client.query('SELECT rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls, EXISTS (SELECT 1 FROM pg_auth_members WHERE member = r.oid) AS memberships, EXISTS (SELECT 1 FROM pg_database WHERE datdba = r.oid AND datname = current_database()) AS owns_database FROM pg_roles r WHERE rolname = current_user')).rows[0];
    assert.deepEqual(flags, { rolcanlogin: true, rolsuper: false, rolcreatedb: false, rolcreaterole: false, rolreplication: false, rolbypassrls: false, memberships: false, owns_database: false });
    const access = (await client.query(`SELECT
      session_user = current_user AS session_identity,
      has_database_privilege(current_user, current_database(), 'CONNECT') AS connect,
      has_database_privilege(current_user, current_database(), 'CREATE') AS create,
      (SELECT rolconnlimit FROM pg_roles WHERE rolname = current_user) AS role_limit,
      current_setting('max_connections')::integer AS backend_limit,
      (SELECT count(*)::integer FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname NOT IN ('information_schema', 'muvlk_state') AND has_schema_privilege(current_user, oid, 'CREATE')) AS unrelated_schema_create,
      (SELECT count(*)::integer FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname !~ '^pg_' AND n.nspname NOT IN ('information_schema', 'muvlk_state') AND c.relkind IN ('r','v','m','f','p') AND has_schema_privilege(current_user, n.oid, 'USAGE') AND (has_table_privilege(current_user, c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(current_user, c.oid, 'SELECT,INSERT,UPDATE,REFERENCES'))) AS unrelated_relation_grants,
      (SELECT count(*)::integer FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE p.prosecdef AND n.nspname !~ '^pg_' AND n.nspname NOT IN ('information_schema', 'muvlk_state') AND has_schema_privilege(current_user, n.oid, 'USAGE') AND has_function_privilege(current_user, p.oid, 'EXECUTE')) AS security_definer_functions
    `)).rows[0];
    assert.equal(access.session_identity, true); assert.equal(access.connect, true);
    assert.equal(access.create, !runtime);
    for (const key of ['unrelated_schema_create', 'unrelated_relation_grants', 'security_definer_functions']) assert.equal(access[key], 0);
    const schema = (await client.query("SELECT nspowner = (SELECT oid FROM pg_roles WHERE rolname = current_user) AS owned FROM pg_namespace WHERE nspname = 'muvlk_state'")).rows[0];
    if (runtime) {
      assert.equal((await client.query("SELECT has_database_privilege(current_user, current_database(), 'CREATE') AS can_create")).rows[0].can_create, false);
      if (schema) {
        assert.equal(schema.owned, false);
        const grants = (await client.query("SELECT has_schema_privilege(current_user, 'muvlk_state', 'USAGE') AS usage, has_schema_privilege(current_user, 'muvlk_state', 'CREATE') AS create, has_table_privilege(current_user, 'muvlk_state.records', 'SELECT') AS read, has_column_privilege(current_user, 'muvlk_state.records', 'envelope', 'UPDATE') AS update, has_table_privilege(current_user, 'muvlk_state.records', 'INSERT') AS insert, has_table_privilege(current_user, 'muvlk_state.records', 'DELETE') AS delete, has_table_privilege(current_user, 'muvlk_state.records', 'TRUNCATE') AS truncate")).rows[0];
        assert.deepEqual(grants, { usage: true, create: false, read: true, update: true, insert: false, delete: false, truncate: false });
      }
    }
    const last = (await client.query("SELECT pg_backend_pid() AS pid, current_setting('statement_timeout') AS statement, current_setting('lock_timeout') AS lock, current_setting('idle_in_transaction_session_timeout') AS idle")).rows[0];
    assert.equal(first.pid, last.pid); assert.equal(last.statement, '15s'); assert.equal(last.lock, '5s');
    assert.equal(last.idle, '30s');
    await client.query('ROLLBACK');
    return { verifiedTLS: true, tlsProtocol: client.connection.stream.getProtocol(), expectedRole: true, singleBackendTransaction: true, unnamedParameters: true, timeoutsVerified: true,
      unrelatedAccessDenied: true, roleConnectionLimit: access.role_limit, backendMaxConnections: access.backend_limit,
      applicationPoolMax: config.max, providerPoolerClientLimit: 'UNKNOWN', schemaPresent: Boolean(schema), runtimeGrantsChecked: runtime && Boolean(schema) };
  } finally { await client.end(); }
}

async function main() {
  const option = name => { const i = process.argv.indexOf('--' + name); return i < 0 ? undefined : process.argv[i + 1]; };
  const runtimeRole = option('runtime-role'), migrationRole = option('migration-role');
  const configs = supabaseProbeConfig(process.env, option('authorized-disposable-project'), runtimeRole, migrationRole);
  const runtime = await probeConnection(configs[0], runtimeRole, true);
  const migration = await probeConnection(configs[1], migrationRole, false);
  console.log(JSON.stringify({ passed: true, readOnly: true, runtime, migration, workflowValidation: 'NOT RUN' }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(error => {
  console.log(JSON.stringify({ passed: false, readOnly: true, category: probeFailureCategory(error) }));
  console.error('Supabase probe refused or failed. Verify explicit disposable-project authorization, endpoints, verified TLS and dedicated roles. No credentials or database records are logged.');
  process.exitCode = 1;
});
