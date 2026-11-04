import assert from 'node:assert/strict';

export const normalizeSql = text => text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');

// Keep the already reviewed migration intact. PostgreSQL 16+ CREATEROLE alone
// does not let its caller own/grant through a newly created NOLOGIN owner role.
// These memberships point TO the provisioning caller, never from a bot role
// to the caller. The setting resets at COMMIT/ROLLBACK, including failed DDL.
export function productionInitializationSql(migration) {
  const sql = normalizeSql(migration);
  assert.equal((sql.match(/^BEGIN;$/gm) || []).length, 1);
  assert.equal((sql.match(/^COMMIT;$/gm) || []).length, 1);
  return sql.replace(/^BEGIN;$/m, "BEGIN;\nSET LOCAL createrole_self_grant = 'inherit,set';");
}
