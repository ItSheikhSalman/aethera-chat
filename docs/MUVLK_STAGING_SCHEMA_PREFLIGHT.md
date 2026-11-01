# Muvlk staging schema preflight - 2026-11-01

**Status: read-only database preflight and local synthetic backup completed.
Schema initialization has NOT run. Approval and the identity/recovery
confirmations below remain pending.**

Source: `integration/signaling-bot-monorepo` at
`69f08d3123d59dd7d372b4ec9f41e34fb4f2a7aa`. Existing application/migration source
is unchanged. No commit, push, deployment, production connection, credential
rotation, historical import, provider configuration change or database mutation
was performed. Existing unrelated working-tree changes remain untouched.

## Evidence and target boundary

- Saved successful provider probe: `2026-11-01T11:49:42.4055960Z`.
- Fresh runtime/migrator probe and catalog snapshot:
  `2026-11-01T11:59:40.509Z`; PostgreSQL **17.11**, verified TLS **1.3**.
- Follow-up DDL watcher/API metadata inspection: `2026-11-01T12:02:30.262Z`.
- Both URLs are internally checked against the existing saved project reference
  `ifbmwewzkqfcgyjhrwpr`, database `postgres`, distinct `muvlk_runtime` and
  `muvlk_migrator` roles, runtime transaction port 6543 and operator session port
  5432. Hosts, passwords and complete connection strings are not in this report.
- `muvlk_state` does not exist. `public` contains zero relations and zero
  non-extension functions. Neither custom role owns a relation. The only
  non-system schemas are `auth`, `extensions`, `graphql`, `graphql_public`,
  `pgbouncer`, `public`, `realtime`, `storage`, and `vault`.
- The existing `supabase_realtime` publication is not FOR ALL TABLES and has
  zero published tables. No custom-role default privileges are configured.
- Both roles pass LOGIN, non-superuser, no CREATEDB/CREATEROLE/REPLICATION/
  BYPASSRLS, no database ownership/membership, and no unrelated effective
  relation/schema access gates. Runtime database CREATE=false; migrator=true.
  Application pool maximum=1; server max_connections=60; actual Supavisor client
  capacity remains unknown. Server capacity is not a provider plan limit.
- One other runtime backend was visible with application_name `Supavisor`;
  its state is not visible to the migrator. This is not proof of an active
  writer or of global quiescence. No website/bot process was started here.

**Identity confirmation pending:** the browser inventory contained a tab titled
`General | Settings | muvlk-staging | ItSheikhSalman's Org | Supabase`. The tool
then stopped because it could not verify whether the browser URL was allowed.
No further UI action was attempted. The tab title alone does not establish the
name-to-reference mapping. Confirm in General settings that the reference above
is the authorized disposable `muvlk-staging` project, with no authoritative
customer/billing history and no external writers using these staging roles.

"Empty" is verified for the application target and public application objects.
Supabase's built-in schemas/tables exist and were not read for record contents.
This is not a claim that every provider-managed table contains zero rows.
No production database was contacted to establish a comparison.

Evidence: `artifacts/staging-schema-preflight-20261101/catalog.json` and
`details.json`. All database queries used explicit READ ONLY transactions;
transaction-local settings and ROLLBACK do not initialize application state.

## Exact schema and constraint manifest

The importer reads the current `scripts/state/schema.sql`, then inserts the
approved encrypted records/checkpoint and issues the grants in
`scripts/state/transfer.mjs`, all inside one transaction. No migration-framework
history table or Supabase migration command is involved.

| Object | Definition / effect |
| --- | --- |
| Schema | `CREATE SCHEMA muvlk_state`; owned by current user `muvlk_migrator`; revoke all schema rights from PUBLIC |
| `checkpoint.id` | integer PRIMARY KEY, implicitly NOT NULL, CHECK `(id = 1)` |
| `checkpoint.version` | integer NOT NULL, CHECK `(version = 1)` |
| `checkpoint.source_digest` | text NOT NULL; exact approved record-array SHA-256 below |
| `checkpoint.restored_at` | timestamptz NOT NULL DEFAULT `now()` |
| `records.name` | text PRIMARY KEY, implicitly NOT NULL, CHECK `(name ~ '^[a-z][a-z0-9_]{0,40}$')` |
| `records.revision` | bigint NOT NULL, CHECK `(revision > 0)` |
| `records.envelope` | jsonb NOT NULL, CHECK `(envelope->>'format' = 'muvlk-store-v1')` |
| `records.updated_at` | timestamptz NOT NULL DEFAULT `now()` |
| Unique B-tree indexes | `checkpoint_pkey (id)`, `records_pkey (name)` |
| CHECK constraints | `checkpoint_id_check`, `checkpoint_version_check`, `records_name_check`, `records_revision_check`, `records_envelope_check` |
| Table PUBLIC privileges | `REVOKE ALL ON ALL TABLES IN SCHEMA muvlk_state FROM PUBLIC` |

The two primary-key constraints plus five CHECK constraints are the seven named
constraints. There are no foreign keys, identity/serial columns, sequences,
additional explicit indexes, application triggers/functions/views, policies,
extensions, publications, exposed-API changes or chat-history tables. RLS is not
enabled; access uses the private schema and dedicated SQL roles. PostgreSQL also
creates ordinary implementation objects: table row/array types, catalog entries,
and TOAST storage/indexes for the variable-length tables. No separate application
type or TOAST DDL is submitted.

These are the **actual** existing constraints: SQL does not validate SHA-256
syntax, authenticate ciphertext, enforce exactly nine record names, or implement
payment-reference uniqueness. A CHECK expression evaluating NULL passes, so the
JSON format CHECK alone does not reject a missing `format` field. The importer
and runtime perform strict envelope authentication, name/state validation and
semantic reconciliation; this preflight does not silently strengthen the schema.

## Exact data and encryption manifest

Insert exactly nine rows into `muvlk_state.records`, in the order below, with
revision **1** and each envelope taken byte-for-byte semantically from the
approved backup (JSONB property order may change). The following values are
synthetic plaintext defaults for review only; PostgreSQL receives encrypted
envelopes, not these plaintext objects.

| Name | Initial plaintext |
| --- | --- |
| `api_keys` | `{"keys":[]}` |
| `billing` | `{"orders":[],"subscriptions":{},"audit":[],"whatsappNotifications":[]}` |
| `bot_events` | `{"events":{},"limits":{}}` |
| `bot_orders` | `{"links":{}}` |
| `bot_sessions` | `{"sessions":{}}` |
| `otp` | `{"codes":{},"issued":{},"attempts":{}}` |
| `revoked_sessions` | `{"tokens":{}}` |
| `room_limits` | `{"attempts":{},"limits":{}}` |
| `rooms` | `{"rooms":[]}` |

Each envelope has `format`, `nonce`, `tag`, and `ciphertext`; AES-256-GCM uses a
fresh 12-byte nonce, the existing HKDF-SHA256 storage key derivation and
`muvlk-store-v1:<record-name>` AAD. The outer backup is separately authenticated
and encrypted with the `state_backup` purpose/name. Existing staging-only key
roots from the secure configuration are used; no roots are generated or rotated
by initialization. Record names, revisions, timestamps and checkpoint digest
remain database metadata. No payment, customer, message, API credential, OTP or
paired-bot state is synthesized beyond the empty default structures.

Insert one initialization marker:

```text
muvlk_state.checkpoint:
  id = 1
  version = 1
  source_digest = 4cf7aa3f8899cb50008ba1881caf8c3bb8d4de7449cd3c0e85b70a6472a3c642
  restored_at = transaction timestamp
```

All nine `updated_at` values also default to the initialization transaction's
timestamp. No existing row is updated or deleted during this initial import.

## Grants and provider side effects

```sql
GRANT USAGE ON SCHEMA muvlk_state TO "muvlk_runtime";
GRANT SELECT ON muvlk_state.records, muvlk_state.checkpoint TO "muvlk_runtime";
GRANT UPDATE (envelope, revision, updated_at) ON muvlk_state.records TO "muvlk_runtime";
GRANT UPDATE (restored_at) ON muvlk_state.checkpoint TO "muvlk_runtime";
```

The checkpoint timestamp UPDATE grant supports runtime `FOR SHARE` locking.
Runtime receives no schema CREATE, whole-table UPDATE, INSERT, DELETE, TRUNCATE,
REFERENCES, TRIGGER, MAINTAIN, record-name UPDATE or checkpoint id/version/digest
UPDATE. Migrator owns the new schema/tables and retains its existing database
CREATE privilege. No login, password, role membership, global default privilege
or provider-wide permission changes are in this approval. Revoking migrator
database CREATE later would require a separately reviewed command/probe policy.

Observed default grants belong to provider/admin roles and do not apply to
objects created by `muvlk_migrator`. The existing `pgrst_ddl_watch` event trigger
will run for CREATE SCHEMA/TABLE and enqueue `NOTIFY pgrst, 'reload schema'` for
commit. Inspection found no grant/data mutation in that function. The other
observed grant watchers are tagged CREATE EXTENSION and will not fire here;
the drop watchers are irrelevant unless a later separate drop is approved.
Provider watchers are retained unchanged. No Realtime membership is added.

Actual Data API exposed-schema configuration is **unverified**: SQL session and
role settings did not expose `pgrst.db_schemas`. Confirm `muvlk_state` is excluded
in the dashboard. The plan itself never adds it; postchecks require anon,
authenticated and service_role to lack schema USAGE.

## Backup and recovery prerequisites

| Prerequisite | Evidence / current status |
| --- | --- |
| Concrete synthetic baseline | Created locally at `2026-11-01T12:02:49.029Z`; ID `muvlk-staging-synthetic-v1-20261101` |
| Backup path | `backups/staging-preflight-20261101/baseline.muvlk-state-backup`; new file, no overwrite |
| File SHA-256 | `12ac5c3cae47e5c8e5b6c7d09c52b07fe29754bc3077b2767f85cbda0b25dc4b` |
| Authenticated record digest | `4cf7aa3f8899cb50008ba1881caf8c3bb8d4de7449cd3c0e85b70a6472a3c642` |
| Local access protection | Parent inheritance removed; directory/files allow only current Windows user and SYSTEM; child ACLs checked; no reparse points; Git ignores backup and environment |
| Restore keys readable | Fresh-process decrypt/validate passed at `2026-11-01T12:04:05.091Z`; every plaintext equals its empty default |
| Integrity failures | Fresh-process wrong-key rejection and in-memory ciphertext-tamper rejection passed; original backup unchanged |
| Recovery tooling/source pin | Baseline manifest records SHA-256 for eight schema/migration/crypto/config files; planned operations refuse changed source or changed backup |
| Local historical test evidence | Existing 22 offline migration guards and 25 local PostgreSQL groups include exact restore, transactional rollback and uncertain outcomes; inspected, not rerun or relabeled as hosted proof |
| Independent key recovery | Not verified. Keys are in the protected staging env, separate from the backup directory but on the same machine. An off-machine protected recovery copy is not established |
| Off-machine retention/scheduler | Not verified/installed. This is a local synthetic baseline, not a production backup service |
| Supabase plan/managed backups/PITR | Not verified for this project. Do not assume a managed snapshot or PITR exists; no paid feature requested |
| Hosted restore drill/RPO/RTO | Not run or measured; requires a separately authorized empty target and schema writes |

Disposable staging can be approved with explicit acceptance of this local-only
synthetic recovery scope. Loss of this machine and its only key copy would lose
this encrypted fixture. Production remains blocked on independently recoverable
keys/backups, approved retention/availability, authoritative history and a measured
restore drill. Provider-managed backups do not replace separately protected keys
or custom-role credentials. Baileys authentication/inbox/ledger backup is separate.

Evidence: `backup-manifest.json` and `backup-verification.json` in the preflight
artifact directory. Sandbox ACL inspection was denied; the elevated read-only
verification succeeded without weakening the protected files. No backup is
represented as a pre-existing production snapshot.

## Exact commands proposed after explicit approval

Run from `D:\Chatting Website`, sequentially, stopping on any failure. These
commands are **prepared, NOT executed**:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File artifacts/staging-schema-preflight-20261101/run.ps1 -Task restore-empty-db
powershell.exe -NoProfile -ExecutionPolicy Bypass -File artifacts/staging-schema-preflight-20261101/run.ps1 -Task verify-restored-db
powershell.exe -NoProfile -ExecutionPolicy Bypass -File artifacts/staging-schema-preflight-20261101/run.ps1 -Task postcheck
powershell.exe -NoProfile -ExecutionPolicy Bypass -File artifacts/staging-schema-preflight-20261101/run.ps1 -Task export-db
powershell.exe -NoProfile -ExecutionPolicy Bypass -File artifacts/staging-schema-preflight-20261101/run.ps1 -Task verify-export
```

The reviewed local wrapper verifies ACLs, removes inherited PostgreSQL/Muvlk/Node
settings in its child process, loads only `.env.supabase-test.local`, and pins
the project reference/roles/TLS before connecting. It contains no deployment,
message-send, production lookup, DROP, DELETE or retry action. ExecutionPolicy
applies only to the invoked PowerShell process; no persistent policy is changed.

| Command | Expected effects |
| --- | --- |
| `restore-empty-db` | Authenticate pinned baseline; compare source hashes and empty defaults; rerun both read-only role probes and empty-target/default-grant checks; call existing `restoreDatabase` once. BEGIN; validate runtime role; execute schema SQL; nine record INSERTs; one checkpoint INSERT; four GRANT statements; COMMIT. This is the **only database-writing step** |
| `verify-restored-db` | Fresh connection; read-only repeatable-read comparison of exact marker, nine names/revisions/envelopes and semantic counts to baseline |
| `postcheck` | Read-only checks of owners, indexes/constraints, RLS state, exact runtime table/column privileges, API-role schema exclusion, publication exclusion and authenticated runtime readiness; write only sanitized local `postcheck.json` |
| `export-db` | Verify target still equals baseline, then read a repeatable-read database snapshot into new protected `post-init.muvlk-state-backup`; no database write |
| `verify-export` | Offline authenticate the exported backup and compare all normalized records/revisions/envelopes to the baseline; print counts and file hash only |

The wrapper calls the same functions as these existing CLI operations:

```text
transfer.mjs restore-empty-db --input backups/staging-preflight-20261101/baseline.muvlk-state-backup --runtime-role muvlk_runtime --quiesced
transfer.mjs verify-restored-db --input backups/staging-preflight-20261101/baseline.muvlk-state-backup
transfer.mjs export-db --output backups/staging-preflight-20261101/post-init.muvlk-state-backup
transfer.mjs verify --input backups/staging-preflight-20261101/post-init.muvlk-state-backup
```

Do not invoke the raw CLI with an inherited production environment; it does not
itself pin the project reference. Quiescence means no staging writers through
verification, not stopping the existing production website or bot. No hosted
workflow, fault injection or destructive localhost harness is included.

Already executed preparation tasks were `preflight`, `details`, `prepare-backup`
and `verify-backup` through the same wrapper. Only local fixture/report files were
created. New Node entry points passed syntax checks; future database mutation
and post-initialization paths remain unexecuted by design.

## Rollback and uncertainty

1. An ordinary pre-COMMIT failure runs ROLLBACK. Schema, tables, record inserts,
   marker and grants are transactional. Existing schema causes refusal; there
   is no overwrite, IF NOT EXISTS import, or drop-before-retry behavior.
2. A lost COMMIT response or wrapper deadline can leave the outcome unknown.
   Preserve the backup and target, keep staging writers stopped and run the
   proposed `verify-restored-db` command with a fresh connection. A timeout is
   not proof of rollback. Never rerun initialization blindly.
3. If exact verification succeeds, treat the import as committed and continue
   read-only validation. If it differs or is unavailable, preserve evidence and
   investigate before any further write. If absence is conclusively verified,
   obtain a reviewed retry decision; no automatic retry is planned.
4. After confirmed success, leave the synthetic schema intact. Reverting to an
   absent schema would be destructive cleanup and requires separate explicit
   approval; **no DROP command is included in this approval**.
5. Recovery rehearsal uses the authenticated backup and preserved keys on a
   separately approved new empty target. No production rollback/deployment is
   involved. Never apply this empty baseline to production or over newer data.

## Approval requested

Before executing any database-writing step, confirm the project identity and
absence of history/external staging writers, confirm Data API exclusion, and
either supply the non-secret recovery status or explicitly accept local-only
recovery for this disposable fixture. Then explicitly approve:

> Initialize only disposable muvlk-staging project ifbmwewzkqfcgyjhrwpr using
> synthetic baseline muvlk-staging-synthetic-v1-20261101 and digest
> 4cf7aa3f8899cb50008ba1881caf8c3bb8d4de7449cd3c0e85b70a6472a3c642,
> with the exact schema, ten rows, grants, read-only verification and local
> post-init export in this manifest. No production, deployment, main push,
> cleanup/drop or hosted fault tests.

This document is an approval packet, not approval itself.
