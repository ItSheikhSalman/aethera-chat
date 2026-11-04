# Private bot state on the existing Supabase Free project

Current production gate and reviewed SQL manifest:
[private bot production preflight](PRIVATE_BOT_PRODUCTION_PREFLIGHT.md). The
read-only legacy check authenticated one credential record with its existing
key, but that record is not registered and its inbox is absent. Production
import/activation remains blocked; no guard or historical data was changed.
The owner has since reported the production read-only preflight passed: existing
application schema present, bot schema/roles absent, database 11,015,859 bytes,
16 observed connections of 60 configured. Read the
[initialization procedure](PRIVATE_BOT_INITIALIZATION_PROCEDURE.md) for the
separately pinned empty-schema application and post-check. No DDL has run.

Status: **IMPLEMENTED and locally tested; NOT provisioned or activated.**
Target after approval: existing `muvlk-production` project,
`eurbslkwzxlluwgmwtjs`. Keep the existing single Render Free service `muvlk`,
Vercel website and production schemas/records/encryption roots unchanged.

## Architecture and limits

The opt-in `supabase-postgres-v1` backend stores bot authentication, settings,
inbox and delivery ledger in a new private PostgreSQL schema. It does not use
Supabase Storage, PostgREST, Realtime, a public API or a service-role key. No
second Supabase project or Render service is needed. The worker talks directly
to PostgreSQL/Supavisor with a dedicated restricted database login and verified
TLS. Its existing website bridge still owns OTP, accounts, billing and orders.

The last-known published Free allowances used for planning are **500 MB database
size**, **1 GB file Storage** and **5 GB uncached egress per month**. Database
usage is shared with the existing application; the unused Storage allowance
does not enlarge PostgreSQL. These are planning figures, not a current account
quota verification. Fetching https://supabase.com/pricing failed from this runner
on 2026-11-04 (`curl` exit 7). Before provisioning, verify the current pricing,
database size, headroom, egress and connection limits in the existing project.
Official references: https://supabase.com/pricing,
https://supabase.com/docs/guides/platform/billing-on-supabase,
https://supabase.com/docs/guides/database/connecting-to-postgres.

Free projects can pause and do not provide an independent downloadable managed
backup guarantee. Render Free can sleep/restart. This design tolerates filesystem
loss, not indefinite database outage or guaranteed 24/7 delivery. A database
failure stops the bot safely; it does not fall back to local storage. No artificial
keepalive service, paid resource or quota-bypass behavior is introduced.

Application bounds: 16,400 total records (including tombstones), at most 16,384
auth records, 2 MiB serialized plaintext per document, 3 MiB encoded envelope per
row and **16 MiB total encrypted envelope bytes**. Pages are capped at 64 rows
and 4 MiB. PostgreSQL indexes, WAL, TOAST and dead tuples consume additional
space; provision headroom and monitor actual usage. No automatic tombstone/inbox
pruning removes deduplication history. Capacity exhaustion requires reconciliation.
The remote worker checks the website outbox every 15 seconds instead of the
local worker's one second. One pooled database connection is used per worker.

The 12,302-auth-record synthetic recovery used 3,586,508 envelope bytes and passed
under `--max-old-space-size=128`. Local peak RSS was approximately 214 MiB,
including test machinery. This is not a paired Render account measurement or a
guarantee that the shared signaling/bot service fits every Free workload.

## Encryption and recovery contract

For recovery of an existing session, `WHATSAPP_STATE_SECRET` stays its exact
existing effective pairing root. A separately approved fresh identity/session
uses its own pinned root without changing any legacy root or backup; see
[fresh pairing](PRIVATE_BOT_FRESH_PAIRING.md). No
website `SESSION_SECRET`, database credential or application encryption root is
rotated or repurposed. Existing `muvlk-wa-auth-v1` HKDF/AES-256-GCM authentication
records are preserved. A separate HKDF purpose, `whatsapp-remote-state-v1`, derives
an outer AES-256-GCM key from that same established pairing root; another derived
HMAC key hides record names in the database. No new recovery secret is invented.

Every remote document is encrypted before the query is sent. The authenticated
data binds format, namespace, opaque record ID and revision. Nonces are random;
swapped rows, altered ciphertext, wrong roots and revision changes fail closed.
The database sees opaque IDs, revisions, ciphertext sizes, lease tokens and
timing, not phone numbers, pairing plaintext, OTPs or message bodies. Remote
settings exclude legacy session roots, bridge secrets and control passwords.
Database TLS verifies the certificate chain and hostname; URL SSL overrides,
non-Supabase production hosts and administrator/import-role runtime URLs are
rejected. Optional CA material must be a valid PEM certificate bundle.

Keys and records exist in worker memory after authenticated startup; **no local
files are needed or written by the remote adapter**. Each auth update, inbox
intent and delivery transition commits remotely before its caller proceeds.
Auth deletions become encrypted revisioned tombstones. There is no periodic
upload window in which an acknowledged local change is the only copy.

Runtime boot requires all four core documents: approved pinned settings,
registered encrypted credentials, the real inbox and the real delivery ledger.
Every imported authentication record is authenticated. Missing/corrupt state,
unregistered credentials, account mismatch or legacy local path overrides refuse
startup. Remote mode cannot bootstrap, relink, archive a session locally or show
a QR. First pairing remains a separately approved private local operation.

The database's durable lease has **no automatic expiry or takeover**. Every read
page, write, probe and release checks the token inside a short SQL transaction;
revision compare-and-swap prevents stale updates. The lease survives a crashed
process or complete Render filesystem loss. Only a clean drained shutdown
releases it. An uncertain database result poisons the worker; it stops processing,
retains the lease and never retries the ambiguous write automatically.

Inbox processing is committed before forwarding a command. Delivery intent is
committed before WhatsApp send; a returned message ID is committed before website
ACK. Lost ACK retries acknowledge the recorded ID without resending. An uncertain
send remains held after restart. This is conservative duplicate suppression, not
a claim of exactly-once delivery across WhatsApp and PostgreSQL. A database-wide
rollback by an administrator cannot be detected without an independent trusted
checkpoint; disaster recovery requires offline reconciliation and no live writer.

## Exact resources and permissions requiring approval

Review `services/whatsapp-bot/sql/001-private-state.sql` before running it. It is
a new transactional, one-time provisioning script. It fails if names already
exist; do not drop/replace existing resources to force it through.

| Resource | Scope |
| --- | --- |
| Schema `muvlk_bot_state` | New private schema; do not expose through Data API/PostgREST or Realtime. |
| Tables `namespace`, `records` | One fixed bot namespace/lease/quota row and bounded encrypted documents. RLS enabled with no public policies; no client/runtime direct table grants. |
| Role `muvlk_bot_owner` | NOLOGIN, nonsuperuser, no role/database creation, replication or RLS bypass. Owns only the new objects. |
| Role `muvlk_bot_runtime` | Dedicated LOGIN with connection limit 2, NOINHERIT and no elevated privileges. USAGE on the private schema; EXECUTE only on `claim`, `probe`, `read_page`, `put`, `release`. |
| Role `muvlk_bot_import` | Separate temporary LOGIN, connection limit 1. EXECUTE only on the three one-time transactional import functions. Cannot claim/read/write as a runtime; disable login after successful import. |
| Eight private functions | Fixed `pg_catalog` search path, qualified object names, explicit `session_user` checks, parameterized inputs, PUBLIC execution revoked. No lease-steal or arbitrary SQL API. |

The provisioning operator needs authority to create these roles/schema and set
their ownership/grants. This one-time operator is **not** a runtime credential.
Set independent runtime/import passwords privately through approved database
administration; no passwords are present in SQL or examples. Never copy existing
Supabase `postgres`, service-role, administrator or website migrator credentials
to Render. Do not grant bot roles membership in website/database owner roles.

Verify the new runtime has no privileges on existing application tables/schemas.
Roles still receive PostgreSQL PUBLIC privileges; review existing project grants
and RLS without changing production permissions automatically. If PUBLIC grants
expose unrelated sensitive objects, stop provisioning for a scoped review. Do
not change existing production schema or global PUBLIC permissions to make a
test pass. The migration changes defaults only for the newly created bot owner.

Supavisor transaction/session pooling is supported with unnamed queries and
transaction-local timeouts; no advisory/session lock is relied upon. Use the
actual custom-role connection string from the existing project's connection
settings, including its project suffix for pooler usernames. Verify that
`session_user` is `muvlk_bot_runtime`/`muvlk_bot_import` as appropriate. Direct
database networking/IPv6 and pooler availability must be checked from Render.

## Environment and disabled configuration

The previous protected `render.disabled.env` remains unchanged and disabled.
It describes the older persistent-mount backend and is not an activation file
for this new source. Do not upload it as a completed remote configuration.

Remote worker requirements:

| Variable | Value or source |
| --- | --- |
| `MUVLK_BOT_ENABLED` | Keep `0` until provisioning, recovery verification and separate activation approval. |
| `MUVLK_BOT_STORAGE_POLICY` | `supabase-postgres-v1` selects this opt-in backend. Existing `persistent-volume` behavior remains available. |
| `MUVLK_BOT_DATABASE_URL` | Dedicated runtime role URL for existing Supabase project; server-only. No query/SSL override parameters. |
| `MUVLK_BOT_DATABASE_CA_PEM_BASE64` | Optional verified CA bundle if needed for the provider's certificate chain. Never disable verification. |
| `WHATSAPP_STATE_SECRET` | The verified unchanged pairing root, at least 32 characters. |
| `WHATSAPP_BRIDGE_SECRET` | Existing website-matching bridge secret, at least 32 characters. |
| `WHATSAPP_BOT_NUMBER`, `WHATSAPP_ADMIN_NUMBERS` | Required normalized identity and comma-separated allowlist; must exactly match the imported settings. |
| `MUVLK_API_URL` | `https://muvlk.vercel.app` and existing authenticated website bridge. |
| `MUVLK_BILLING_DURABILITY_CONFIRMED` | `1` only after actual website durability verification. |
| `PORT`, `NODE_ENV`, `NODE_VERSION`, `ALLOWED_ORIGINS` | Preserve existing signaling settings; production Node 24. |

Do not set `MUVLK_BOT_STATE_DIR` or any old settings/auth/password/inbox/ledger
file override in remote mode. `MUVLK_BOT_REMOTE_IMPORT_APPROVED` and
`MUVLK_BOT_REMOTE_VERIFY_APPROVED` are operator-tool gates only; never configure
import credentials or the import approval variable in the live worker.

The combined build and start remain:

```sh
npm --prefix services/signaling-server ci && npm --prefix services/whatsapp-bot ci --omit=dev
node --max-old-space-size=192 services/signaling-server/combined.mjs
```

Repository root must contain both service folders. `pg` is pinned to 8.16.3,
already used by this monorepo. `/healthz`, `/v1`, signaling negotiation and the
generic `/health` response are unchanged. A refused or failed bot leaves
signaling running. No public pairing, bot management or storage endpoints exist.
Shared host-level OOM is still a service-level risk. Keep Auto-Deploy OFF.

## Offline import and complete-loss recovery (not executed on production)

1. Privately establish the exact pairing root, authoritative stopped source and
   complete inbox/ledger. Historical evidence reports a missing legacy inbox;
   a fresh empty inbox must not silently replace that history. Obtain separate
   approval for any fresh identity/pairing. Stop earlier writers only after
   explicit approval, and reconcile uncertain sends before moving the account.
2. Create an independent protected offline state-only snapshot using the existing
   bounded recovery procedure. Keep the original and its hash-verified backup.
   Settings must contain the normalized pinned number/allowlist and explicitly
   approved `autoConnect: true`. No source is edited by the new import tool.
3. With only the original pairing root in the private process environment, run
   the offline, non-network preparation check:

   ```text
   node services/whatsapp-bot/remote-state-tool.mjs prepare --source <protected-offline-state-directory>
   ```

   It checks all original encrypted auth, limits and private permissions, rechecks
   source hashes, strips legacy secrets from remote settings and reports counts.
   It does not create remote resources or output encrypted/private records.
4. After schema/import approval, use the dedicated import-only connection and
   `MUVLK_BOT_REMOTE_IMPORT_APPROVED=1` in that one private operator process:

   ```text
   node services/whatsapp-bot/remote-state-tool.mjs import --source <protected-offline-state-directory>
   ```

   All ciphertext rows and initialized status commit in one transaction. Partial
   or repeated imports fail. An ambiguous commit is investigated, never blindly
   retried or overwritten. Do not run against another project or live namespace.
5. Using the runtime role and complete remote configuration, set the one-shot
   `MUVLK_BOT_REMOTE_VERIFY_APPROVED=1` and run:

   ```text
   node services/whatsapp-bot/remote-state-tool.mjs verify
   ```

   This claims a lease, reads/authenticates all state, checks registered identity
   and the inbox/ledger, then releases it. It does not connect to WhatsApp. A
   failure may deliberately retain a lease; no automatic reset is performed.
   Disable the import role login after a successful import and read-back drill.
6. Record a compatible source commit, independently protected backup, key source,
   role permissions and rollback identifier. Separately approve reviewed Render
   configuration/source deployment and live bot connection before enabling `1`.
7. After a clean shutdown and total Render filesystem loss, start the same
   reviewed code with the runtime URL and original keys. It restores entirely
   from PostgreSQL. After a crash, first prove the prior process/account writer
   is gone and reconcile the authoritative inbox, ledger and website outbox.
   Only the authorized database operator may clear the specific stale lease;
   the runtime role has no forced takeover operation. Never run two copies.

Remote persistence is not an independent backup. Retain protected offline bot
state and the exact pairing root separately; plan database backup/restore with
the owner because Free managed backup access is limited. No automatic remote
export, tombstone archival or destructive reconciliation is implemented here.
Never restore a database checkpoint while an old bot can still write/send.

## Verification and boundaries

Current evidence: `artifacts/remote-bot-state-20261104/FINAL_REPORT.md`.
Synthetic coverage includes real PostgreSQL role/function restrictions and
transactions, unchanged unrelated canary data, encrypted local-source import,
complete filesystem-independent recovery, 12,302 auth records, wrong roots,
tampering, CAS conflicts, duplicate leases, uncertain commits/sends and ACK retry.

The owner-reported absent-resource catalog and size/connection results are now
accepted production evidence; post-creation grants still require verification.
Current Free quotas/pooler TLS, Render connectivity, real-history
authority, real pairing validity and paired resource use remain unverified.
No production SQL, credentials, bot connection, setting, deployment, Git push
or production data change was performed. Existing developer WhatsApp OTP is
preserved; payment administration remains allowlisted. This is not a replacement
developer authentication implementation.
