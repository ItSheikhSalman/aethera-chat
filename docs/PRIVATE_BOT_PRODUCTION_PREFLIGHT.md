# Private bot production preflight: eurbslkwzxlluwgmwtjs

Current status: the owner verified production initialization with all 17
post-checks passing. Do not rerun initialization. See the
[current activation handoff](PRIVATE_BOT_ACTIVATION.md) for credentials, TLS,
admin-only pairing and recovery preparation. Existing muvlk_state fingerprint:
`4769559d42c0f2f064fd00d3c845c6e2`.

This document retains the reviewed pre-initialization evidence and rollback
boundaries as history. Earlier absent-resource/PENDING statements below describe
that earlier checkpoint, not current work or a repeated approval request.

## Exact SQL manifest

The machine-readable review manifest is
`docs/manifests/private-bot-production-sql.json`. SHA-256 covers UTF-8 text with
LF line endings and no BOM so Windows checkout conversion cannot silently change
the reviewed SQL's meaning. Run `node scripts/verify-bot-production-manifest.mjs`
to verify all pinned SQL and the exact resource list before any operator action.

The original migration hash remains
`793e7ead8b941ec5ca9daf136c8b7def34872b1e932f436d14e6392cf18f723d`.
The prepared production initialization hash is
`b31ec1febd649f04d7721c6bd440d8a6107a35afe47c3c21ea598e97639e750e`.
It is the unchanged migration plus transaction-local
`SET LOCAL createrole_self_grant = 'inherit,set'` immediately after `BEGIN`.
This PostgreSQL 16+ provisioning requirement was verified on local PostgreSQL
17.6 with a nonsuperuser CREATEROLE operator. With the default empty setting,
the original migration fails with SQLSTATE 42501 and creates no roles.
The setting gives only the creating operator membership in the new roles;
bot roles never inherit the operator's authority. It resets at COMMIT/ROLLBACK.
It does not alter global settings or existing role memberships.

| File | Scope |
| --- | --- |
| `services/whatsapp-bot/sql/000-production-preflight.sql` | Read-only catalog/size/connection inspection; one sanitized JSON result, ends with ROLLBACK. No records, keys, role passwords or function bodies are read. |
| `services/whatsapp-bot/sql/001-private-state.sql` | Proposed one-time transaction creating exactly the resources below. Application requires separate explicit approval after the production gates pass. |
| `services/whatsapp-bot/sql/002-production-initialization-verify.sql` | Read-only post-initialization assertions; empty state, exact grants/resources, isolation. Ends with ROLLBACK. |
| `artifacts/bot-production-initialization/INITIALIZE_REVIEWED.sql` | Offline-generated production application file; pinned original migration plus the transaction-local operator setting. Review and approve this exact hash before execution. |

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

## Historical production catalog before initialization

The owner reports successful read-only execution on `eurbslkwzxlluwgmwtjs`:

| Check | Owner-reported result |
| --- | --- |
| Read-only | ON |
| Existing `muvlk_state` | Present |
| New `muvlk_bot_state` | Absent |
| Bot role-name conflicts | None |
| Bot tables/functions, PUBLIC grants, publication memberships | None |
| Database bytes | 11,015,859 (about 10.51 MiB) |
| Observed connections / configured maximum | 16 / 60 |

These results match the pinned migration's required absent-resource baseline.
They are owner-provided production evidence, not a new connection by this agent.
The complete JSON, application catalog fingerprint, server version, reserved
connections and operator role privileges were not included in the summary.
Retain the complete JSON privately and compare it after initialization. An absent
schema's empty grants/publications do not prove the eventual created schema's
isolation. The new post-initialization verifier checks that separately.

Historical initialization gates (now owner-verified; hosted runtime TLS and
pooler capacity still require the current handoff checks):

- New schema and all three bot role names must be absent. Unexpected existing
  resources require review; do not drop/reuse them or rerun provisioning blindly.
- `muvlk_state` must remain the existing application schema. Preserve its catalog
  fingerprint for comparison; the query does not read ciphertext or root values.
- Confirm actual Free quota and Usage metrics in the dashboard. Historical
  planning values are 500 MB database, 1 GB file Storage and 5 GB uncached egress;
  they are not current verified account capacity. The reported 11,015,859 bytes
  is approximately 2.20% of a nominal 500,000,000-byte quota, if that quota still
  applies. Storage bucket allowance does
  not increase PostgreSQL capacity. The bot cap is 16 MiB encrypted rows plus
  indexes, TOAST/WAL/bloat and backup overhead. Historical synthetic data is about
  3.59 MB, not the size of the authoritative production source.
- SQL reports current database bytes, `max_connections`, reserved slots and
  observed connection counts. These are PostgreSQL metrics, not Supavisor's
  client limit/pool size or a permanent capacity guarantee. Record those limits
  separately from the dashboard and verify sufficient headroom alongside current
  website load. The observed difference of 44 slots is gross headroom at one
  instant, not an allocation guarantee. Worker uses one pooled connection; import
  is one offline client. These hosted connection/egress checks gate import and
  activation; an empty schema does not start either client.
- Confirm the Data API exposed schemas omit `muvlk_bot_state`, and it has no
  Realtime publication. Keep bot roles out of `authenticator` memberships and
  application roles. Review inherited/PUBLIC access to existing schemas without
  modifying production permissions automatically.
- After a separately approved schema application, rerun the same read-only query
  and the new `002-production-initialization-verify.sql`.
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

The owner now requests preparation for fresh pairing. The staged workflow in
[PRIVATE_BOT_FRESH_PAIRING.md](PRIVATE_BOT_FRESH_PAIRING.md) preserves the legacy
tree/root and requires a separately approved fresh identity/session, private
state location and explicit pairing authorization. It has not been executed.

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
The new offline encrypted archive tool and its synthetic restore drill are
documented in the current activation handoff. No real-state drill has run.

For future remote-state disaster recovery, retain a consistent encrypted
snapshot restricted to the bot schema, including BOTH schema and data, and the
separate original pairing root; a DDL-only dump and the schema
name alone is not enough to recover the latest key/ledger changes. Existing
offline pre-import files become stale once the remote worker writes new state.
Designate backup frequency and acceptable loss window before activation. Supabase
Free pause/managed-backup limitations do not constitute a backup strategy.

Rollback boundaries:

1. Before provisioning, stop at this preflight. There is nothing to roll back.
2. A failed initialization transaction aborts; issue ROLLBACK/close the session
   if the SQL client leaves it open. An ambiguous connection result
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

Use the [current activation handoff](PRIVATE_BOT_ACTIVATION.md): privately assign the prepared restricted-role
passwords after scoped authorization and verify actual Supavisor TLS/role access.
Initialization is already complete; do not regenerate or execute its DDL.
