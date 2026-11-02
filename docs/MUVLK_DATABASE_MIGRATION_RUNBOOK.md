# Shared-state migration runbook

Status: IMPLEMENTED / TESTED with synthetic local PostgreSQL 17.6.
Historical production migration: BLOCKED BY EXTERNAL DEPENDENCY and approval.
No live customer, payment, pairing or account records were inspected or changed.

Supabase is now the preferred provider; use `SUPABASE_SHARED_STATE.md` for the
connection/role setup. `RENDER_SHARED_STATE_RELEASE.md` remains an alternative.
PostgreSQL shared
state is for website billing/authentication/control metadata, not standard chat
history. The optional developer ciphertext adapter uses a separate schema and
must not be confused with this migration.

## Preconditions and inventory

### Fresh university deployment, separate from the preserved fixture

The user has selected the existing local application root for the fresh
deployment. Do not use that root with the current staging runtime URL. The
staging configuration has different roots and its completed fixture is preserved.

[Supabase's Free plan](https://supabase.com/docs/guides/platform/billing-on-supabase)
documents two active free projects across organizations where the account is
Owner/Administrator; paused projects do not count. This is a plan allowance,
not verified account capacity. Prefer a second Free project in an eligible
organization if the account has a slot. Do not upgrade, delete/pause staging,
or assume a branch/extra database is free. No second target currently exists
in the available verified configuration and no provider resource was created.

After the operator identifies/approves that target, record its project reference
and creation provenance, verify it differs from staging, and inspect its catalog
read-only before any initialization. Confirm no pre-existing application data
or `muvlk_state` schema; unknown data blocks initialization. Create/review the
separate restricted runtime and migrator roles only within that approved target,
using the role/TLS procedure in `SUPABASE_SHARED_STATE.md`.

Use the existing local `settings.json` session root for `SESSION_SECRET` and its
effective storage root (unset `MUVLK_STORAGE_SECRET` retains the same fallback;
setting it explicitly to that existing root is equivalent). Do not generate or
rotate application keys. Do not copy local historical data into this fresh target.
With explicit new-target initialization approval, use a new empty protected
source directory and `export-files --new-install --quiesced`, then the existing
`restore-empty-db` / `verify-restored-db` flow below. Inspect exact nine-document
counts, revisions, source digest, runtime grants and TLS before enabling writers.

The fresh private Vercel import draft uses the selected local root and contains
no staging database URL. Complete it only with the new target's runtime URL and
verified CA; never export the migrator login to Vercel. Existing staging workflow
tests must not be repeated as part of this fresh target's initialization.

The disposable Supabase staging schema has been initialized and its protected
baseline/post-init backups verified; see `MUVLK_STAGING_INITIALIZATION_RESULT.md`.
Do not repeat initialization. The approved Windows Time repair and bounded hosted
workflow now pass; see `MUVLK_HOSTED_WORKFLOW_RESULT.md`. Independent HTTPS/NTP
and database UTC agree within one second. The original five-hour operator-clock
error is resolved without rewriting the valid database checkpoint. Historical
evidence retains its original labels. The new protected final backup records
the approved advanced revisions; no new workflow or restore is authorized here.

1. Approve durable PostgreSQL with the required availability, verified TLS,
   database capacity, protected backups, retention and a restoration rehearsal.
   Supabase Free can pause and does not include downloadable managed backups;
   expiring Render Free PostgreSQL is not permanent billing storage. No resource is provisioned
   by the source repository or normal web requests.
2. Identify the authoritative historical writer and record cutoff. An empty or
   missing local file on Vercel is not proof that historical records are empty.
   Preserve existing `MUVLK_STORAGE_SECRET` and `SESSION_SECRET` derivation roots
   exactly, including any effective legacy configured roots. Store keys outside
   backups with separately controlled access. Do not rotate keys during migration.
3. Inventory all nine documents: `billing`, `api_keys`, `revoked_sessions`,
   `rooms`, `otp`, `bot_events`, `room_limits`, `bot_sessions`, `bot_orders`.
   Inventory the standalone bot's encrypted authentication, event inbox,
   delivery ledger and lease separately; they are NOT in this website backup.
4. Stop/drain old website writers and bot sending. Keep only one authoritative
   writer set. Make an approved read-only offline source copy with restricted
   ACLs. On Windows mode 0600 alone is insufficient; verify actual ACLs.
5. Require operator reconciliation of orders/payment references, subscription
   ownership/plan, API-key IDs/hashes, session revocations, audit links, outbox
   IDs and acknowledged message IDs. Never manufacture records to pass import.

## Export and authenticate

Supply credentials through the operator environment, not command-line values.
Commands show paths/names only; `backups/` is ignored by Git.

```sh
node scripts/state/transfer.mjs export-files --input /secure/offline-copy --output backups/pre-migration.muvlk-state-backup --quiesced
node scripts/state/transfer.mjs verify --input backups/pre-migration.muvlk-state-backup
```

The envelope remains `muvlk-store-v1`: existing AES-256-GCM/HKDF/AAD, with an
authenticated encrypted outer bundle. Export preserves encrypted inner envelopes.
The tool refuses overwrite, empty/corrupt input, unknown stores, wrong keys,
duplicate order/key IDs, reused active payment references and invalid relations.
It prints counts and digests, never customer identities, messages or credentials.

Missing newly introduced stores require an explicit reviewed option, e.g.
`--initialize-new-stores otp,bot_events,room_limits`. This never authorizes missing
historical billing, API keys, revocations or room records. Retained helper stores
need individual decisions. The bundle records which stores were initialized.
Reissue old process-local OTPs after cutover. `--new-install` is only for a
verified empty installation, and `--convert-plaintext-copy` only for an approved
offline legacy copy. Neither is a production recovery shortcut.

## Restore to an empty database

Create a separate migration owner and runtime LOGIN role. Runtime must not own
the database, inherit other roles, or have superuser/CREATEDB/CREATEROLE/
REPLICATION/BYPASSRLS. Restrict CONNECT/network access; remove unrelated grants.
Use the verified provider direct endpoint or an approved session pooler for the
operator connection; never the transaction pooler. No `sslmode` query options
or certificate-verification bypasses are accepted.

With `MUVLK_STATE_MIGRATION_DATABASE_URL` set to the migration owner, its separate
CA configuration, and `MUVLK_STATE_MIGRATION_DATABASE_MODE=direct` (or `session`):

```sh
node scripts/state/transfer.mjs restore-empty-db --input backups/pre-migration.muvlk-state-backup --runtime-role muvlk_runtime --quiesced
node scripts/state/transfer.mjs verify-restored-db --input backups/pre-migration.muvlk-state-backup
```

Schema version is **1**, under `muvlk_state`. A transaction creates the schema,
records, revision counters, source digest and minimum runtime column grants.
An existing schema stops restore; there is no automatic overwrite/drop mode.
Normal requests cannot create schema, insert missing rows or delete documents.

Keep writers stopped through verification. `verify-restored-db` checks the
checkpoint's source digest and every exact record/revision/envelope in one
repeatable-read snapshot, ignoring only immaterial JSON object key ordering.
It also repeats semantic reconciliation. Count equality alone is insufficient.

If COMMIT acknowledgement is lost, the restore may already be durable. The CLI
reports `Restore outcome is uncertain`. Reconnect with a fresh client and run
`verify-restored-db`. If it differs, keep the target intact and investigate;
never drop the schema and retry or assume the source backup reflects later writes.

## Staging, backup and cutover

1. Use the runtime role in staging; verify `/api/healthz`, OTP single use,
   authorized manual approval, duplicate approval, revocation, notification
   claims/ACKs, origin isolation and room creation/join. Use synthetic data.
2. Verify real provider TLS/ACLs, outages, pool budget (default one for transaction
   pooling, four for direct/session per Node process),
   restart, backup restore and monitoring. Local tests do not verify provider HA.
3. Take coordinated encrypted website and bot backups and record identifiers,
   cutoff, source/deployment IDs, count digest, encryption-key IDs and the sole
   bot lease holder. Never include secrets in an audit report.
4. With separate production approval, configure exactly one website writer set
   and the existing single paired bot. Reconcile delivered/uncertain sends before
   enabling its outbox. A message ACK does not approve a payment.
5. Enable writes only after verification; monitor errors, queue depth, database
   locks/connections and duplicate approvals. Keep the offline source intact.

Recurring backup commands, using a suitably privileged read role:

```sh
node scripts/state/transfer.mjs export-db --output backups/checkpoint.muvlk-state-backup
node scripts/state/transfer.mjs verify --input backups/checkpoint.muvlk-state-backup
```

The CLI does not install a backup scheduler or off-service retention. Approve and
verify those controls for the selected provider. Recovery objectives must reflect actual backups.
See `MUVLK_ROLLBACK_RUNBOOK.md` before changing any active writer.

For the completed bounded workflow rehearsal, see `MUVLK_HOSTED_WORKFLOW_RESULT.md`
and its protected final backup. The approved manifest is
`MUVLK_HOSTED_SYNTHETIC_TEST_PLAN.md`. Its cleanup preserves row names and original
envelopes but deliberately advances four revisions/timestamps. An old revision-1
backup is not an exact post-workflow comparison target. Preserve the baseline,
export a new final-state backup under a new name, authenticate it, and use its
exact records/revisions when later rehearsing restore into a separately approved
empty target. Never use a cleanup operation as a production migration procedure.
