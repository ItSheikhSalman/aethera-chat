# Supabase shared-state deployment

Supabase PostgreSQL is the user-approved preferred provider. This supersedes the
earlier Render-only database recommendation. Keep the existing Vercel `muvlk`
website and Render signaling service unchanged. No project, subscription,
production secret, real record or deployment has been created or modified.

The existing `pg` 8.16.3 adapter remains in use. Supabase Auth, Realtime, Data API,
service-role API keys and browser database connections are not used. The nine
encrypted application/control documents remain under `muvlk_state`, schema
version **1**. Standard chat history remains session-based and database-free;
optional SDK ciphertext history and Baileys pairing storage are separate.

Current evidence (2026-11-02): staging initialization, verified TLS/roles and all
34 approved hosted synthetic workflow steps are complete. Read
`MUVLK_HOSTED_WORKFLOW_RESULT.md` and `MUVLK_FINAL_PRODUCTION_HANDOFF.md`.
Do not repeat initialization or the one-attempt workflow. Production
availability, historical migration and independent recovery remain separate gates.

## Connection selection

| Purpose | Connection | Reason |
| --- | --- | --- |
| Vercel Node runtime | Shared Supavisor transaction pooler, port 6543 | Bounded short transactions; one application connection per warm Node instance by default |
| Migration, backup, restore | Direct, port 5432 | Dedicated operator session and credentials; recommended by Supabase for administration |
| Operator without IPv6 | Shared session pooler, port 5432 | IPv4 alternative; verify custom-role and TLS behavior in the disposable project |

Copy the exact host from the project's **Connect** dialog. Do not infer a region
hostname or replace it with an IP. A shared-pooler username is
`muvlk_runtime.PROJECT_REF` or `muvlk_migrator.PROJECT_REF`; direct connections use
the bare role name. Database is `postgres`. Percent-encode special password
characters. Keep the URL free of query parameters and fragments: even
`sslmode=require` is rejected, because URL SSL settings can override `pg`'s
explicit verification policy. Saved staging checks verify both role logins,
TLS and effective privileges. Node provider and bounded workflow validation
also passed; see `MUVLK_HOSTED_WORKFLOW_RESULT.md` for the result and its limits.

Source compatibility: each mutation checks out one client, sends sequential
`BEGIN`, transaction-local timeouts, sorted row locks, revision-conditional
updates and `COMMIT`. Reads also use short read-only transactions. No named
prepared statements, pipelining, session advisory locks, LISTEN, temporary tables
or session-persistent settings are used by the runtime. `pg` parameterized
queries are unnamed; do not copy Postgres.js-only `prepare: false` into `pg`.
Supavisor assigns a backend for a transaction, not one for the lifetime of a
client connection. `FOR UPDATE`/`FOR SHARE` are transaction-scoped, compatible in
design and verified by the bounded staging concurrency rehearsal. Production
capacity, availability and recovery require their own evidence.

`transaction` mode omits startup `statement_timeout`. Runtime operations set
`SET LOCAL statement_timeout='15s'`, `lock_timeout='5s'` and
`idle_in_transaction_session_timeout='30s'` after BEGIN. They do not leak settings
to the next pooler client. Client acquisition is limited to 5 seconds and query
responses to 20 seconds. Direct/session modes retain the prior startup timeout.
There is no automatic callback replay. Lost COMMIT acknowledgement remains
`STATE_COMMIT_UNCERTAIN`: reconcile durable operation status before retrying.

## Server-only environment

| Name | Configuration |
| --- | --- |
| `MUVLK_STATE_BACKEND` | `postgres` on Vercel; file fallback is refused |
| `MUVLK_STATE_DATABASE_URL` | Custom runtime-role shared transaction-pooler URL |
| `MUVLK_STATE_DATABASE_MODE` | `transaction`; alternatives `direct` and `session` |
| `MUVLK_STATE_POOL_MAX` | Default 1 for transaction, 4 otherwise; integer 1 through 4 only |
| `MUVLK_STATE_DATABASE_CA_FILE` | Optional absolute path to the trusted PEM CA chain |
| `MUVLK_STATE_DATABASE_CA_PEM_BASE64` | Alternative canonical base64 PEM chain, for hosts without a mounted CA file |
| `MUVLK_STORAGE_SECRET`, `SESSION_SECRET` | Preserve the exact existing effective encryption/session roots |
| `MUVLK_STATE_MIGRATION_DATABASE_URL` | Separate migration-role direct/session URL; operator machine only |
| `MUVLK_STATE_MIGRATION_DATABASE_MODE` | `direct` default, or `session`; transaction mode is refused |
| `MUVLK_STATE_MIGRATION_DATABASE_CA_FILE` | Operator connection's independently chosen trusted CA file |
| `MUVLK_STATE_MIGRATION_DATABASE_CA_PEM_BASE64` | Alternative operator CA chain representation |

Choose only one CA source per connection. Download the trusted database CA from
the project's Database settings over an authenticated channel. Verify the trust
chain for the **actual endpoint**: the shared pooler may use a public CA chain
different from the direct database. Leaving the CA unset uses Node's system
roots with verification enabled; it never means accepting self-signed servers.
Do not substitute the direct hostname when verifying a pooler certificate.
Both certificate chain and configured hostname must match. Never use
`rejectUnauthorized: false`, `NODE_TLS_REJECT_UNAUTHORIZED=0` or an insecure SSL
mode. Invalid CA input fails with a sanitized storage-unavailable error.

For a fileless Vercel configuration, encode the downloaded PEM offline into
canonical base64 and store that value as `MUVLK_STATE_DATABASE_CA_PEM_BASE64` in
an approved server environment. A CA is public trust material; database URLs
and encryption roots are secrets. Never put any of these under `NEXT_PUBLIC_*`.
Do not install migration credentials on Vercel, Render signaling or the bot.
For local authorized test work, use an ignored `.env.supabase-test.local` with
restricted OS ACLs and Node 24's `--env-file`; never paste passwords into chat,
command arguments, screenshots or source. This task does not set live variables.

Pool caps apply per Node instance, not globally. Budget peak instances times
`MUVLK_STATE_POOL_MAX`, pooler client limits, backend pool size, operator reserve
and Supabase's own connections. Multiple custom roles can consume separate
backend pools. Measure contention before increasing the cap; document limits
from the actual project. No fixed plan capacity or unlimited concurrency is
assumed. Stale sockets fail safely; subsequent requests can establish a new
connection. Readiness `/api/healthz` stays sanitized and returns 503 on failure.

## Roles and explicit initialization

Use a dedicated test project first. An approved database operator creates
`muvlk_migrator` and `muvlk_runtime` as separate LOGIN roles with strong unique
passwords; no SUPERUSER, CREATEDB, CREATEROLE, REPLICATION, BYPASSRLS, database
ownership or role membership. Prefer NOINHERIT. Do not use `postgres`,
`service_role`, `authenticated` or `anon` for the application. Keep
`muvlk_state` out of exposed Data API schemas and Realtime publications.

The following is a reviewed operator template, not an automatic deployment
script. Use a protected interactive psql session to the authorized project;
`\password` prompts without putting secrets into SQL text or shell history.
Commands intentionally fail when a role already exists: inspect rather than
resetting existing roles. No global Supabase-managed grants are removed.

```sql
CREATE ROLE muvlk_runtime LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE muvlk_migrator LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
\password muvlk_runtime
\password muvlk_migrator
GRANT CONNECT ON DATABASE postgres TO muvlk_runtime, muvlk_migrator;
GRANT CREATE ON DATABASE postgres TO muvlk_migrator;
ALTER ROLE muvlk_runtime SET statement_timeout = '15s';
ALTER ROLE muvlk_runtime SET lock_timeout = '5s';
ALTER ROLE muvlk_runtime SET idle_in_transaction_session_timeout = '30s';
```

Verify custom-role pooler login and effective privileges. PUBLIC grants can add
rights even with NOINHERIT. Runtime must not be able to create schema/objects or
access unrelated data. Review project defaults instead of broadly revoking
Supabase service permissions. The migration owner creates `muvlk_state`; the
existing importer revokes PUBLIC schema/table grants and grants runtime only
USAGE, SELECT and required UPDATE columns. Runtime cannot insert/delete required
documents or change the schema/checkpoint version. Revoke the migrator's database
CREATE grant after import if no further schema creation is approved; retain
operator credentials offline. Review effective role access again after restore.

Use [the migration runbook](MUVLK_DATABASE_MIGRATION_RUNBOOK.md). Stop all old
writers and bot sends, approve the authoritative historical cutoff, and preserve
the encryption roots. The production installation is not a new empty install.
Missing historical data never authorizes empty initialization. Export preserves
all nine encrypted envelopes, keys, payment references, subscriptions, revocations,
audits and notification intent. Authenticate and reconcile the offline backup.

```sh
node scripts/state/transfer.mjs export-files --input /secure/offline-copy --output backups/pre-migration.muvlk-state-backup --quiesced
node scripts/state/transfer.mjs verify --input backups/pre-migration.muvlk-state-backup
node --env-file=.env.supabase-test.local scripts/state/transfer.mjs restore-empty-db --input backups/pre-migration.muvlk-state-backup --runtime-role muvlk_runtime --quiesced
node --env-file=.env.supabase-test.local scripts/state/transfer.mjs verify-restored-db --input backups/pre-migration.muvlk-state-backup
```

The test env file must reference only the authorized disposable project; synthetic
backups only for that rehearsal. A production migration requires a separately
approved operator environment and authoritative backup. The transfer CLI now
requires `MUVLK_STATE_MIGRATION_DATABASE_URL`; it never falls back to runtime
credentials. Do not supply the old runtime URL name for administration.
Restore is transactional and refuses an existing schema. If acknowledgement is
lost, reconnect and verify the exact records, revisions and checkpoint digest;
never drop the target and retry. No initialization occurs during web requests.

## Authorized hosted validation

### Windows secure setup recovery

The reproducible helper is `scripts/state/supabase-staging-configure.ps1`.
It uses the previously verified endpoint/CA metadata and sanitized role-check
proofs in ignored `artifacts/`; it never guesses hosts or accepts administrator
credentials. Existing artifact launchers remain preserved for continuity.

Run in a local PowerShell terminal, never with passwords in arguments or chat:

```powershell
& .\scripts\state\supabase-staging-configure.ps1 -PreserveEmptyPending
```

The switch leaves protected zero-byte pending files exactly where they are.
It refuses nonempty files, directories, reparse points, unexpected ACLs and an
existing destination. Complete SecureString values are compared ordinally before
creating a new unique candidate; equal inputs remain prohibited. ACLs allow
only the current user and SYSTEM before any credentials are written. Candidate
publication refuses an existing destination. No old file is moved or replaced.
Fresh encryption roots are generated for synthetic staging only, never history.

The helper runs the read-only probe once and preserves every file on failure.
To retry only the probe after reviewing a reported cause, use `-ProbeOnly`:

```powershell
& .\scripts\state\supabase-staging-configure.ps1 -ProbeOnly
```

This checks the existing env file's ACLs, invokes Node with its ignored file path,
and removes conflicting inherited PostgreSQL/Node settings. It does not rewrite
credentials or prompt again. Timestamped evidence contains sanitized status and
connection limits; fixed failure categories never include server exception text.
Never remove TLS verification to resolve a CA mismatch. A passed psql check is
not a passed Node probe. First schema/record mutation still requires approval.

The following probe only reads connection and role metadata. It requires an
explicit disposable project reference, verifies URLs/roles before connecting,
checks TLS on the Node socket, unnamed parameters, transaction-local settings,
one backend within the transaction, and runtime grants when the schema exists.
It never creates tables, reads billing documents or sends messages.

```sh
node --env-file=.env.supabase-test.local scripts/state/probe-supabase.mjs --authorized-disposable-project PROJECT_REF --runtime-role muvlk_runtime --migration-role muvlk_migrator
```

A successful probe is **not** a completed workflow or Supabase certification.
After access is authorized, use a clean synthetic state fixture, preserve a
baseline encrypted backup, and verify OTP issuance/attempt/single-use races,
duplicate payment approval, subscription/key quotas, session revocation, bot
event deduplication, outbox claims/ACKs and room control from separate Node
processes. Exercise row locks, bounded pool exhaustion, connection loss,
uncertain outcomes, restart/reconnect, wrong keys and fail-closed readiness.
Reconcile a restore into a second empty test target. Test database outages only
on the explicitly approved disposable project. Record actual provider latency,
limits and results without credentials. Do not repoint the destructive loopback
`test-postgres-state.mjs` harness at Supabase or remove its localhost safeguards.
Hosted workflow/fault tests remain pending authorized access and a scoped test
fixture; the read-only probe does not implement those destructive tests.

## Free-plan and backup gates

Supabase's official documentation says Free projects with low activity over a
7-day period may be paused, and downloadable managed backups are not available
on Free. Paid plans have documented daily-backup retention; PITR is a separate
capability. Do not assume either is enabled or purchase a plan implicitly.
Free is suitable for the disposable validation project, but is not by itself
evidence of the required billing availability and recovery guarantees. No timer
or synthetic traffic will be added to defeat pausing.

Before production, approve an actual service/backup policy meeting the required
availability and recovery objectives. If Free is chosen, its pausing risk and
off-site backup/restore operations require explicit acceptance; production stays
blocked until the requirements are satisfied. Keep encrypted backups outside
the database project with restricted access and verified retention. Run the
existing `export-db` and `verify` commands using the operator environment, then
rehearse empty-target restore. The CLI is not an installed scheduler. Supabase
backups do not preserve custom-role passwords; recreate protected credentials
and verify roles after provider restore. Never store encryption roots alongside
the only backup. Website backups do not contain Baileys session/inbox/ledger.

Rollback must preserve newer confirmed payments. Use schema-compatible code,
stop/drain writers for a database switch, export and reconcile the latest state,
and verify outbox delivery uncertainty. Never deploy the old file-only writer
or replay an old backup over current billing. Follow
[the rollback runbook](MUVLK_ROLLBACK_RUNBOOK.md).

## Provider references

Official pages retrieved 2026-11-01; recheck project-specific settings at release:

- https://supabase.com/docs/guides/database/connecting-to-postgres
- https://supabase.com/docs/guides/database/connecting-to-postgres/pooling-and-limits
- https://supabase.com/docs/guides/database/postgres/roles
- https://supabase.com/docs/guides/database/postgres/timeouts
- https://supabase.com/docs/guides/platform/backups
- https://supabase.com/docs/guides/platform/going-into-prod
