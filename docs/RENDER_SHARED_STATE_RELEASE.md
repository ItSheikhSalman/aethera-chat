# Shared state in the existing Render account

Provider update: Supabase PostgreSQL is now preferred; see
[SUPABASE_SHARED_STATE.md](SUPABASE_SHARED_STATE.md) for the current Vercel runtime
and separate operator connection configuration. The Render database instructions
below are retained as an alternative, not a request to provision resources.
No service, database, plan, environment variable or production record was changed
while preparing these source changes. `render.yaml` still starts signaling only.

## Render resources and transport

- Keep `muvlk` signaling at `services/signaling-server`, existing build
  `npm install`, start `npm start`, health `/healthz`, WebSocket `/v1`.
- Use an approved **Render Postgres** database for website shared state. The
  application role needs no database-owner, schema-creation or role-management
  privileges. Migration uses a separate operator connection.
- The user's optional target is the existing Render account for the website too. Prepare
  a separate Node web service at repository root, Node 24,
  build `npm ci && npm run build`, start `npm start -- --hostname 0.0.0.0`.
  Next respects Render's `PORT`. The current Vercel service remains untouched
  until an approved cutover. Do not move domains or disable Vercel until
  an approved staging/cutover verifies authentication, links and callbacks.
- Keep the original paired bot as the only active bot. Moving it still requires
  protected persistent storage, restored pairing/inbox/delivery ledger and a
  verified single-instance lease. Do not enable the combined bot on Free.

Render's documentation, retrieved 2026-11-01, states that Free Postgres expires
after **30 days**, and Free web services can spin down after **15 minutes** of
inactivity. The free workspace provides 750 instance hours per calendar month.
These are not suitable guarantees for permanent billing or an always-connected
bot. Choose a non-expiring database with verified backup/restore coverage before
release. Any paid resource/plan requires explicit approval; none was created.

References: https://render.com/docs/free and
https://render.com/docs/postgresql-creating-connecting.

## TLS and credentials

Render documents that internal database connections use self-signed certificates
and do not support `verify-ca`/`verify-full`. This adapter deliberately requires
certificate verification. Use the **external Render database URL** with a valid
certificate and appropriate inbound IP restrictions, unless a separately tested
verified private TLS path becomes available. Do not set `rejectUnauthorized=false`
or put `sslmode` parameters in the URL. Query parameters are rejected because
node-postgres can use them to override its explicit TLS policy.

Only server-side environment names are used:

| Name | Purpose |
| --- | --- |
| `MUVLK_STATE_BACKEND=postgres` | Select shared state; Render/Vercel reject file fallback |
| `MUVLK_STATE_DATABASE_URL` | Runtime-role PostgreSQL URL, stored as a Render/Vercel secret |
| `MUVLK_STATE_DATABASE_CA_FILE` / `MUVLK_STATE_DATABASE_CA_PEM_BASE64` | Alternative trusted CA sources; certificate and hostname verification remain enabled |
| `MUVLK_STATE_DATABASE_MODE` / `MUVLK_STATE_POOL_MAX` | direct/session: default four connections; transaction: default one; cap 1-4 |
| `MUVLK_STATE_MIGRATION_DATABASE_URL` | Separate operator-only URL required by transfer CLI |
| `MUVLK_STATE_MIGRATION_DATABASE_MODE` | direct or session, never transaction |
| `MUVLK_STATE_MIGRATION_DATABASE_CA_FILE` / `MUVLK_STATE_MIGRATION_DATABASE_CA_PEM_BASE64` | Independently configured operator CA |
| `MUVLK_STORAGE_SECRET` | Preserve the existing effective storage root exactly |
| `SESSION_SECRET` | Preserve session identity and OTP-verifier derivation across instances |

Do not expose these as `NEXT_PUBLIC_*`, arguments in shell history, source files
or logs. Four connections per Node process are allowed by the pool; budget total
connections across all instances, migrations and operators. Queries and lock
waits are bounded. Production roles cannot initialize missing records.

## Migration and backup

The adapter preserves `muvlk-store-v1`, AES-256-GCM, its existing HKDF storage
key and store-name AAD. Runtime state is encrypted before reaching PostgreSQL.
API keys remain hashes; OTPs use a keyed verifier and expiry inside encrypted
state. Encrypted backup bundles preserve the original document envelopes.

1. Inventory authoritative billing, API keys, revocations, room metadata and
   retained bot-helper files. Historical missing state is an error, not evidence
   that there are no customers. Reconcile source completeness through an approved
   operator path. This implementation did not read real records.
2. Pause/drain website and bot writers. Make an access-controlled offline copy
   and preserve its keys independently. On Windows configure restrictive ACLs;
   Unix file mode alone does not establish Windows access control.
3. From the offline copy, export to a new file under ignored `backups/`:

   ```sh
   node scripts/state/transfer.mjs export-files --input /secure/offline-copy --output backups/pre-migration.muvlk-state-backup --quiesced
   node scripts/state/transfer.mjs verify --input backups/pre-migration.muvlk-state-backup
   ```

   Empty/corrupt records fail. Existing encrypted envelopes are retained.
   `--convert-plaintext-copy` explicitly permits legacy plaintext conversion on
   the copy. `--new-install` permits missing historical documents only for an
   independently verified new installation. It must never hide lost history.
   New OTP/dedup/rate-budget stores require an explicit reviewed
   `--initialize-new-stores otp,bot_events,room_limits` selection if absent.
   Missing retained `bot_sessions`/`bot_orders` also require a separate explicit
   decision, never an implicit default. Invalidate/reissue active OTPs at cutover.
4. Have the approved database operator create a dedicated runtime LOGIN role
   without superuser, createdb, createrole, replication, bypass-RLS or inherited
   roles. Restrict database CONNECT access and remove unrelated default grants.
   Keep the operator credential separate. The importer creates the schema and
   grants only schema USAGE, SELECT and specific UPDATE columns to that role.
5. Set `MUVLK_STATE_MIGRATION_DATABASE_URL` to the **migration owner** and its
   separate CA configuration, then:

   ```sh
   node scripts/state/transfer.mjs restore-empty-db --input backups/pre-migration.muvlk-state-backup --runtime-role muvlk_runtime --quiesced
   node scripts/state/transfer.mjs verify-restored-db --input backups/pre-migration.muvlk-state-backup
   ```

   The whole import is transactional. An existing schema refuses restoration;
   no overwrite, merge, truncate or deletion mode is provided. The checkpoint
   marker is created only after every required envelope authenticates.
   Keep writers stopped until exact record/revision/envelope and source-digest
   reconciliation succeeds. A lost COMMIT response returns an uncertain outcome;
   reconnect and use `verify-restored-db`. Never drop or blindly retry a target.
6. Switch the application URL to the runtime role in staging. Verify real Render
   TLS, permissions, concurrency, connection budgets, outages and restoration
   using synthetic records. Verify the existing provider/payment workflow with
   operator-controlled evidence before enabling writes.
7. Take a consistent encrypted database snapshot:

   ```sh
   node scripts/state/transfer.mjs export-db --output backups/checkpoint.muvlk-state-backup
   node scripts/state/transfer.mjs verify --input backups/checkpoint.muvlk-state-backup
   ```

   Export uses a repeatable-read snapshot. Store encrypted backups outside the
   service filesystem with access controls, retention and a tested key-recovery
   process. Verify the chosen Render recovery coverage and recovery objectives;
   local backup tooling is not an automatically scheduled off-site backup service.

## Correctness and limits

`GET /api/healthz` reports only ready/unavailable (200/503, no-store). The bounded
pool verifies checkpoint, required rows, encryption and record shape. Concurrent
probes coalesce and cache for three seconds; this cache never authorizes a user.
Account handlers return sanitized `state_unavailable` 503 errors with Retry-After.
`state_commit_uncertain` deliberately has no automatic retry instruction: check
the durable operation status first. Legacy room API CORS remains on errors.

Transactions lock declared documents in sorted order, then update their revisions
conditionally. Key issuance locks billing and keys together. Payment approval,
subscription/audit changes and notification intent remain in one billing document.
Bot events, OTP issuance and payment commands commit with durable event results.
No callback performs a WhatsApp send and no callback is automatically replayed.

Outbox HTTP polling claims up to 20 records for five minutes and records attempts.
ACKs are idempotent and require the existing authenticated bridge. The bot's
durable delivery ledger remains essential after an uncertain send or expired
lease; a lease alone does not make WhatsApp delivery exactly once. Keep one bot.
Bot-event deduplication retains seven days with a 10,000-entry bound; reaching
capacity fails closed. Size/load/retention needs must be measured before scale.

The document model intentionally preserves existing data and rules. It serializes
hot billing and OTP documents and is not an unlimited-throughput database design.
Room metadata/limits are shared with TTL checks; standard chat message history
remains database-free by default. The filesystem backend remains only a compatible
single-process, persistent self-hosted path, not a multi-document crash-atomic DB.

## Rollback

Keep the source checkpoint, prior deployment IDs, encrypted source backup and
effective key identifiers. Pause writers/sends before rollback. Reconcile payments
and uncertain notifications since the backup cutoff; do not restore old invoices
over later payment approvals. Restore backups only into a new empty target, verify
them, and switch one writer set after approval. Database-backed source can roll
back to a prior compatible database checkpoint; old filesystem-only code cannot
read PostgreSQL. Never run both old and new bot instances during rollback.

Nitro isolation/retirement still requires a separate approved operational change.
Preserve source and unknown external consumers; see the final fix report.
