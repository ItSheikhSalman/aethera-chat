# Private administrator bot activation handoff

Status on 2026-11-04: database initialization is **VERIFIED by the owner**;
activation preparation is **IMPLEMENTED**. No production connection, password
assignment, import, pairing, deployment or Render change was performed in this
preparation. Do not rerun initialization.

## Initialized database and preserved boundaries

The owner reports all 17 checks in
`services/whatsapp-bot/sql/002-production-initialization-verify.sql` passed on
`muvlk-production` (`eurbslkwzxlluwgmwtjs`): two tables, eight functions, three
restricted roles, zero records, one uninitialized namespace and no lease.
The existing `muvlk_state` catalog fingerprint remains
`4769559d42c0f2f064fd00d3c845c6e2`. Data API remains disabled. These are accepted
owner results, not a new live database inspection by the agent.

`node scripts/verify-bot-production-manifest.mjs` reconciles the unchanged source
manifest. Original migration SHA-256:
`793e7ead8b941ec5ca9daf136c8b7def34872b1e932f436d14e6392cf18f723d`.
Approved initialization SHA-256:
`b31ec1febd649f04d7721c6bd440d8a6107a35afe47c3c21ea598e97639e750e`.
The manifest's PENDING approval field is a historical review snapshot, not a
request to repeat the completed operation.

| Role | Exact authorized access |
| --- | --- |
| `muvlk_bot_owner` | NOLOGIN; owns only private bot schema/objects; no elevated attributes. |
| `muvlk_bot_runtime` | LOGIN, NOINHERIT, connection limit 2; schema USAGE; EXECUTE `claim`, `probe`, `read_page`, `put`, `release`. |
| `muvlk_bot_import` | LOGIN, NOINHERIT, connection limit 1; schema USAGE; EXECUTE `begin_import`, `import_record`, `finish_import`. Disable login after verified import. |

Runtime/import have no memberships, table access or application-schema access.
PUBLIC, anon, authenticated, authenticator, service_role and normal Muvlk roles
have no bot access. Functions retain fixed `pg_catalog` search paths and
session-user checks. Existing SQL, roles, application records and encryption
roots are unchanged by this source update.

## Restricted credentials and verified TLS

Four independent CSPRNG 32-byte values were generated and read back in the
owner/SYSTEM-only directory outside Git:
`D:\MuvlkSecrets\private-bot-activation-20261104`.

| File | Use |
| --- | --- |
| `runtime.password.txt` | Candidate password only for existing `muvlk_bot_runtime`. |
| `import.password.txt` | Different candidate password only for existing `muvlk_bot_import`. Never put on Render. |
| `fresh-session-root.txt` | `WHATSAPP_STATE_SECRET` for the separately approved fresh session only. |
| `backup-key.txt` | Independent `MUVLK_BOT_BACKUP_KEY` for complete offline archives; keep separate custody. |

These are prepared values, not installed credentials. No administrator/migrator
password or legacy pairing root was copied, replaced or rotated. Do not paste
values into chat, SQL Editor history, command arguments, logs or source files.

After scoped credential-assignment authorization, the authorized database owner
can use an existing TLS-verified private psql connection, with no logging or
screen capture, and run these interactive commands:

```text
\password muvlk_bot_runtime
\password muvlk_bot_import
```

Enter each corresponding private value only at its hidden prompts. Do not grant
new roles or privileges. Never send that operator connection to Render.

Copy the actual host/CA from the project's authenticated Connect settings. The
runtime source accepts either direct `db.<project-ref>.supabase.co:5432` with
username `muvlk_bot_runtime`, or the actual `*.pooler.supabase.com` host on
5432 (session) / 6543 (transaction), username
`muvlk_bot_runtime.eurbslkwzxlluwgmwtjs`. Substitute only the role for the
temporary import connection. Database is `postgres`. The host is not invented.
No URL query/SSL override parameters are allowed. Node verifies both certificate
chain and hostname; an optional trusted PEM bundle is supplied base64 encoded
as `MUVLK_BOT_DATABASE_CA_PEM_BASE64` if the provider requires it.

In separate private operator environments with the corresponding role URL in
`MUVLK_BOT_DATABASE_URL` and
`MUVLK_BOT_SUPABASE_PROJECT_REF=eurbslkwzxlluwgmwtjs`, run:

```text
node services/whatsapp-bot/verify-database-connection.mjs runtime
node services/whatsapp-bot/verify-database-connection.mjs import
```

Each probe checks encrypted/authorized TLS, exact current/session role, role
attributes and grants in a READ ONLY transaction. It never calls state
functions, claims a lease, reads auth or imports data. Errors are sanitized.
Local tests verify Supavisor session/transaction URL handling, project pins and
fail-closed metadata/TLS checks. Actual hosted TLS and custom-role authentication
remain **NOT TESTED** until these credentials are installed and connectivity is
available. Direct/pooler permission errors must not be bypassed.

Owner capacity evidence: Free plan, healthy project, dashboard usage 0.026 GB,
SQL database 11,015,859 bytes, 16 observed connections of 60. Dashboard usage and
SQL database size measure different scopes; no mismatch implies data loss.
Before activation, record the actual Supavisor pool size/client cap and current
headroom, egress allowance and usage. A single worker pool uses at most one
connection; a role's connection limit is not the Supavisor client limit.

## Fresh pairing without commands or public endpoints

The legacy tree/root and its backups remain preserved. Its previously inspected
credentials were unregistered and its inbox absent, so it is not an import
source. A fresh session uses a new directory and the new root above; never
invent an empty historical inbox or edit registered flags.

Confirm the intended bot phone and normalized administrator allowlist privately.
In an isolated local operator environment, set only the approved
`WHATSAPP_BOT_NUMBER`, `WHATSAPP_ADMIN_NUMBERS`, and fresh `WHATSAPP_STATE_SECRET`.
Do not inherit Render/Vercel, production NODE_ENV, database URL or runtime path
overrides. Use new owner-protected state and QR directories outside every Git
checkout, with neither directory nested inside the other.

Preparation, without WhatsApp traffic:

```text
node services/whatsapp-bot/pair-private.mjs prepare <new-private-state-directory>
```

This creates `autoConnect:false`, empty fresh history and an empty encrypted-auth
destination, refusing existing paths. Separately create a new empty private QR
directory using the existing protected-files helper under normal owner policy;
do not weaken execution policy or change permissions on legacy directories.

Only after explicit live pairing approval, set
`MUVLK_BOT_PAIRING_APPROVED=1` in that operator process and run:

```text
node services/whatsapp-bot/pair-private.mjs connect <state-directory> <private-qr-directory>
```

Open the current PNG privately and scan from the pinned account's Linked devices.
Never share/capture the QR. This auth-only tool has no HTTP listener, website
bridge, command handler, outbox or application send method. It ignores incoming
commands, verifies the connected phone, then disconnects, drains auth writes
and checks registered state. QR files are removed on normal cleanup. A timeout
or failure preserves the private state for review; do not delete/relink it to
force success. Abrupt process termination can leave a lock/QR for owner review.
Do not use the general `server.mjs` control panel for auth-only pairing.

## Encrypted backup, import and recovery

With the fresh session stopped, no writer/lock, and the original new root and
independent backup key supplied privately:

```text
node services/whatsapp-bot/backup-state.mjs create <offline-state> <private-archive.muvlk-bot-backup>
node services/whatsapp-bot/backup-state.mjs restore <private-archive.muvlk-bot-backup> <new-private-restore-directory>
```

The archive authenticates/encrypts settings, all encrypted auth records, inbox
and ledger with HKDF/AES-256-GCM. Creation verifies stable source hashes and
archive read-back; restoration verifies every state file and the source digest.
Wrong keys, tampering, incomplete/unsafe paths and overwrite fail closed.
Synthetic restoration passed; no real session was backed up or restored.
Retain the archive off this D drive and outside Render, with the backup key and
pairing root in separate private custody. That independent destination is an
operator input still required.

Preserve the initial pairing source. In a separate reviewed OFFLINE import
snapshot only, explicitly approve/set `autoConnect:true`; do not launch a local
bot on it. Back up and restore-check that complete snapshot as well. Then:

```text
node services/whatsapp-bot/remote-state-tool.mjs prepare --source <offline-import-snapshot>
```

After separate import authorization, use the import URL and
`MUVLK_BOT_REMOTE_IMPORT_APPROVED=1` for `import --source <offline-import-snapshot>`.
Switch to runtime credentials and the complete remote configuration, set
`MUVLK_BOT_REMOTE_VERIFY_APPROVED=1`, and run `remote-state-tool.mjs verify`.
Verification claims/releases a lease and authenticates the complete remote
state without WhatsApp. If a commit/result is uncertain, stop and inspect; never
retry, replace state or steal a lease automatically. Once verified, the owner
disables the import role with `ALTER ROLE muvlk_bot_import NOLOGIN;` under that
scoped approval. Import credentials/approval flags never belong on Render.

Supabase becomes authoritative after import. Pre-import local archives become
stale as remote auth/inbox/ledger revisions change. Before activation establish
an independent encrypted consistent backup of BOTH bot tables plus schema,
including revisions/tombstones, and a matching code/key checkpoint. Use an
authorized private database backup session, not additional privileges for the
bot. Verify restoration in an isolated disposable database, choose backup
frequency/acceptable loss window, and keep checkpoints off-machine. Ongoing
remote backup/export automation and a real off-machine restore drill are not
implemented or verified by the offline archive tool.

A clean shutdown permits fresh-process recovery after complete Render filesystem
loss. A crash retains its durable non-expiring lease. An operator must prove the
old writer is gone and reconcile uncertain sends/website ACKs before any scoped
lease recovery or restore. Do not replay stale inbox/ledger snapshots.

## Developer service, private administration and one Render service

The owner's November 6 requirement supersedes the earlier admin-only transport:
verified direct senders can request `otp`/`login`, plans, their own orders and
payment review. The website remains the login verifier and API-key workspace.
Payment decisions still require an allowlisted sender replying to that sender's
recorded review message. `done` approves; `reject <reason>` rejects. Neither
developer authentication nor a phone number in a message grants owner access.

See [developer bot commands](WHATSAPP_DEVELOPER_WORKFLOW.md). The worker uses
the authenticated `developer-service` outbox scope for login-success and payment
outcome notifications as well as allowlisted reviews. OTP replies are never
queued in the outbox or retained in the website event-response cache. Unverified
LIDs, group commands, OTP recipient arguments and invalid admin configuration
fail closed. Historical customer payment-detail notifications remain excluded.
The old `admin-only` outbox scope remains compatible with older workers.

See [Render configuration](RENDER_PRIVATE_BOT_CONFIGURATION.md) for the exact
variables and commands. Keep bot disabled and Auto-Deploy OFF. Required remaining
operator actions are credential assignment/TLS probes, confirmed private account
and bridge/allowlist equality, separately approved auth-only pairing, independent
backup/restore custody, approved import/read-back/import-login disablement, then
separately approved website/bot release and Render activation. No schema reset,
new service, paid resource, public pairing endpoint or main push is required by
this preparation.

Sanitized execution evidence:
`artifacts/private-admin-bot-activation-20261104/FINAL_REPORT.md`.
