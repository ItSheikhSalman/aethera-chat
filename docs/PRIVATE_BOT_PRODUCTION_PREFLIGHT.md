# Private bot production preflight: eurbslkwzxlluwgmwtjs

Status on 2026-11-04: **source reviewed and locally tested; production gate
BLOCKED; schema/import/connection/deployment approval NOT granted.** This
document supersedes earlier unverified key-continuity assumptions. It does not
authorize running the migration.

## Exact SQL manifest

The machine-readable review manifest is
`docs/manifests/private-bot-production-sql.json`. SHA-256 covers UTF-8 text with
LF line endings and no BOM so Windows checkout conversion cannot silently change
the reviewed SQL's meaning. Run `node scripts/verify-bot-production-manifest.mjs`
to verify both files and the exact resource list before any operator action.

| File | Scope |
| --- | --- |
| `services/whatsapp-bot/sql/000-production-preflight.sql` | Read-only catalog/size/connection inspection; one sanitized JSON result, ends with ROLLBACK. No records, keys, role passwords or function bodies are read. |
| `services/whatsapp-bot/sql/001-private-state.sql` | Proposed one-time transaction creating exactly the resources below. Application requires separate explicit approval after the production gates pass. |

Schema: `muvlk_bot_state`, owned by new NOLOGIN role `muvlk_bot_owner`.
Tables: `muvlk_bot_state.namespace`, `muvlk_bot_state.records`.
Fixed logical namespace: `muvlk-private-admin-v1`.

| Function signature | Only permitted login |
| --- | --- |
| `claim(uuid)` | `muvlk_bot_runtime` |
| `probe(uuid)` | `muvlk_bot_runtime` |
| `read_page(uuid,text)` | `muvlk_bot_runtime` |
| `put(uuid,text,bigint,text)` | `muvlk_bot_runtime` |
| `release(uuid)` | `muvlk_bot_runtime` |
| `begin_import()` | `muvlk_bot_import` |
| `import_record(text,text)` | `muvlk_bot_import` |
| `finish_import(integer)` | `muvlk_bot_import` |

All eight functions have fixed `pg_catalog` search paths, qualified object names,
SECURITY DEFINER under the dedicated owner and explicit `session_user` checks.
PUBLIC receives no schema/table/function grant. Runtime/import receive schema
USAGE and only their listed function EXECUTE grants, never raw table privileges.
Both tables enable RLS with no client policies. The owner alone may bypass its
own tables' RLS; it cannot log in and is not a runtime-role membership.

All three new roles are nonsuperusers without database/role creation, replication
or RLS bypass. Runtime/import are NOINHERIT logins with connection limits 2 and 1.
No passwords are supplied in SQL. Provisioning credentials never belong on
Render. Bot runtime/import credentials must be independent of the existing
Supabase administrator, website `muvlk_runtime` and `muvlk_migrator` credentials.

The migration has no reference to or DDL/DML for `muvlk_state`, auth/storage
schemas, existing user records or encryption roots. Existing conflicting bot
role/schema names cause the transaction to fail, not replace anything.

## What is actually verified

Local PostgreSQL tests create separate synthetic `anon`, `authenticated`,
`muvlk_runtime`, `muvlk_migrator`, `authenticator`, `service_role` (with BYPASSRLS)
and a PUBLIC-only login. All seven are refused by all eight bot
functions, both tables and attempts to become any bot role (SQLSTATE 42501).
Tests also verify the manifest, RLS, ownership/search paths, no PUBLIC grants,
no publication membership and unchanged `muvlk_state` catalog/canary data.
These are actual PostgreSQL tests, not text-only assertions. They are not proof
of current production membership/grants; production must be inspected separately.

The existing 47 bot checks, 74 signaling/integration checks and 12,302-record
synthetic restoration cover authenticated encryption, wrong roots, duplicate
leases, poisoned commits, uncertain sends, ACK retry, registered-state guards,
private runtime wiring and unchanged `/healthz`/WebSocket behavior. Exact current
run evidence and commit are recorded under
`artifacts/bot-production-preflight-20261104/`.

## Production catalog, capacity and connections: blocked remotely

The database hostname resolves, but connecting to
`db.eurbslkwzxlluwgmwtjs.supabase.co:5432` is denied with `EACCES`. No database
authentication was attempted. Fetching https://supabase.com/pricing also fails
with curl exit 7. Current production size, role grants, schema conflicts,
Supavisor configuration, plan and account headroom are therefore **NOT VERIFIED**.

Minimum independent next action: in the authenticated Supabase dashboard,
confirm project `eurbslkwzxlluwgmwtjs`, then run only
`000-production-preflight.sql` in its SQL editor and retain its sanitized JSON.
The constant project label in SQL is not evidence of the connected project;
the owner must confirm the dashboard's actual project identity. This is read-only
and does not initialize bot state. Do not run `001-private-state.sql` yet.

Review these results before requesting schema approval:

- New schema and all three bot role names must be absent. Unexpected existing
  resources require review; do not drop/reuse them or rerun provisioning blindly.
- `muvlk_state` must remain the existing application schema. Preserve its catalog
  fingerprint for comparison; the query does not read ciphertext or root values.
- Confirm actual Free quota and Usage metrics in the dashboard. Historical
  planning values are 500 MB database, 1 GB file Storage and 5 GB uncached egress;
  they are not current verified account capacity. Storage bucket allowance does
  not increase PostgreSQL capacity. The bot cap is 16 MiB encrypted rows plus
  indexes, TOAST/WAL/bloat and backup overhead. Historical synthetic data is about
  3.59 MB, not the size of the authoritative production source.
- SQL reports current database bytes, `max_connections`, reserved slots and
  observed connection counts. These are PostgreSQL metrics, not Supavisor's
  client limit/pool size or a permanent capacity guarantee. Record those limits
  separately from the dashboard and verify sufficient headroom alongside current
  website load. Worker uses one pooled connection; import is one offline client.
- Confirm the Data API exposed schemas omit `muvlk_bot_state`, and it has no
  Realtime publication. Keep bot roles out of `authenticator` memberships and
  application roles. Review inherited/PUBLIC access to existing schemas without
  modifying production permissions automatically.
- After a separately approved schema application, rerun the same read-only query.
  Expect two exact tables/eight exact functions and no access or memberships for
  `anon`, `authenticated`, PUBLIC or normal Muvlk roles. Normal provider
  administrators remain privileged; this does not claim to hide state from a
  database superuser. Bot runtime/import must not gain access to application data.

## Pairing key and authoritative state: concrete blockers

A strictly read-only check of the preserved legacy source found:

- The existing `settings.json.sessionSecret` authenticates the encrypted
  `auth_session/creds.json` using the unchanged existing HKDF/AES-GCM contract.
  No key value was printed, exported or changed. This establishes continuity for
  that one candidate encrypted record, not a deployed environment or every key.
- The authenticated credential record has `registered !== true`.
- `event-inbox.json` is absent; `notification-delivery.json` exists.
- The auth directory contains 12,301 regular files and no linked entries.
- No real auth files were copied/imported and no WhatsApp connection occurred.

The inspected source is **not importable** under the existing registered-state
and complete-history guards. Establish an authoritative protected backup with a
registered identity and matching complete inbox/ledger, or obtain explicit
approval for a fresh distinct pairing identity. Never set `registered: true`,
invent an empty historical inbox or rotate the key to bypass these findings.
Do not stop an old writer, reconnect the bot or perform that fresh pairing under
this preflight task. Actual deployed key equality remains unverified.

## Independent encrypted backup and rollback

The owner receipt for 54 protected files verifies byte-preserving owner/SYSTEM
backup, not a complete authoritative bot snapshot, whole-archive encryption or
off-machine recoverability. Repository bundles preserve code/history, not live
bot recovery. **No independently verified encrypted complete bot-state backup
is available as production readiness evidence in this preflight.**

Before import/activation, the owner must provide a backup receipt containing:
source authority and quiescence time; complete settings/auth/inbox/ledger inventory;
exact root-key provenance (no value); encrypted archive SHA-256 and byte count;
an independent destination outside this D drive and Render's ephemeral disk;
encryption tool/format and key-custody reference; and a successful isolated
decrypt/authenticate/restore drill with registered identity and dedup history.
Encrypt the complete archive, including settings, inbox and ledger metadata;
encrypted auth records alone are insufficient. Use an approved authenticated
encryption backup tool and keep its recovery key separately. Do not place
plaintext archives, root keys, pairing data or password-bearing dumps in Git.
No backup tool is claimed installed/executed by this document.

For future remote-state disaster recovery, retain a consistent encrypted
schema-only bot-data snapshot and the separate original pairing root; the schema
name alone is not enough to recover the latest key/ledger changes. Existing
offline pre-import files become stale once the remote worker writes new state.
Designate backup frequency and acceptable loss window before activation. Supabase
Free pause/managed-backup limitations do not constitute a backup strategy.

Rollback boundaries:

1. Before provisioning, stop at this preflight. There is nothing to roll back.
2. A failed `001` transaction rolls itself back. An ambiguous connection result
   requires read-only catalog inspection; do not retry/drop resources blindly.
3. After schema creation but before import, leave the new empty namespace intact
   with the bot disabled. Any role disablement/removal is a separate operator
   change; no destructive rollback script is supplied.
4. After import or any live processing, disable the bot only through the approved
   service lifecycle, drain its work and preserve the remote data/lease. Keep
   signaling on its unchanged known-good code. Do not downgrade to an old local
   pairing snapshot or replay an earlier inbox/ledger; that can duplicate sends.
5. After a crash, the non-expiring lease stays locked. Prove all previous writers
   are stopped, reconcile uncertain sends with the website outbox and preserve a
   fresh consistent backup before an authorized operator clears that specific
   lease. There is no automatic lease-steal endpoint.
6. Restore a checkpoint only with separate data-restore approval, a verified
   matching root and no live writer. Compare revisions/dedup history and reconcile
   activity after the checkpoint. Database-wide rollback is not detectable from
   the same rolled-back database; retain independent trusted checkpoint evidence.

The safe fallback is signaling with `MUVLK_BOT_ENABLED=0`, not an older bot
writing against newer state. No source rollback changes database records.

## Minimum next operator action

Run **only the reviewed read-only preflight SQL** in the confirmed project's SQL
editor and provide its sanitized JSON plus dashboard Free usage/pooler limits.
In parallel, identify the authoritative registered backup and independent
encrypted-backup receipt. These are the remaining facts needed before a narrowly
scoped schema-application approval request. Import, live pairing, deployment and
main updates remain separately unapproved.
