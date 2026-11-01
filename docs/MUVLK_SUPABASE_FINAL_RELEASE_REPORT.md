# Supabase staging and release checkpoint

Date: 2026-11-01. Branch: `integration/signaling-bot-monorepo`.
Verified starting local/remote commit: `49316c38ad0a8ecc3fa44badaab4309d2ac69d4f`.
The final source checkpoint is the commit introducing this report. Resolve it
with `git log -1 --format=%H -- docs/MUVLK_SUPABASE_FINAL_RELEASE_REPORT.md` and
compare the integration remote. The publishing response records its exact URL;
this avoids an impossible self-referential commit hash inside its own content.

**Classification: TESTED LOCALLY; hosted validation INCOMPLETE; production
release BLOCKED BY APPROVAL and EXTERNAL DEPENDENCY.** A feature-branch push is
authorized. No main update, deployment, production credential change, live
billing migration, role change or Supabase schema/record write was performed.

## Configuration and provider evidence

| Requirement | Classification | Evidence and boundary |
| --- | --- | --- |
| Runtime password login, TLS verify-full and restricted grants | TESTED ON SUPABASE STAGING | Saved psql proof at 2026-11-01T10:47:21.3116096Z; transaction pooler 6543 |
| Migrator password login, TLS verify-full and migration rights | TESTED ON SUPABASE STAGING | Saved psql proof at 2026-11-01T11:24:47.7954682Z; session pooler 5432 |
| Separate role restrictions | TESTED ON SUPABASE STAGING | Both CONNECT; runtime CREATE=false, migrator CREATE=true; zero unrelated relation grants, memberships and flagged security-definer functions in saved evidence |
| Secure input comparison | TESTED LOCALLY | Ten synthetic complete-value SecureString cases pass, including equal objects, same length, case, whitespace, Unicode and embedded NUL; prior rejection was actual identical helper inputs, not proof of identical DB passwords |
| Protected pending-file recovery | IMPLEMENTED / TESTED LOCALLY | Optional recovery preserves an existing protected empty file in place; rejects nonempty, directory, reparse and unsafe ACL cases; comparison precedes creation |
| Final ignored environment file | INCOMPLETE | No completed `.env.supabase-test.local` at inspection; one protected zero-byte pending file preserved; current credential difference requires local hidden input |
| Enhanced Node provider probe | IMPLEMENTED / TESTED LOCALLY | Real PostgreSQL TLS exercises metadata, unnamed parameters, one backend per transaction, local deadlines, effective access and bounded application pool |
| Node probe against Supabase | BLOCKED BY EXTERNAL DEPENDENCY | Waiting for secure local credential entry; psql success does not establish node-postgres/Supavisor compatibility |
| Staging schema initialization | BLOCKED BY APPROVAL | Saved checks show schema absent; exact manifest below is prepared, not executed |
| Hosted billing/OTP/outbox/control and recovery workflows | BLOCKED BY APPROVAL | Read-only Node probe must pass first; approve synthetic writes and scoped fault tests separately |

Local credential metadata inspection read only name, size, ownership, reparse
status and ACLs. The pending file is zero bytes, inheritance disabled, owned by
the current Windows account with FullControl only for that account and SYSTEM.
Its contents were not opened. No existing credential file was moved/replaced.
The administrator diagnostic records SCRAM configured, LOGIN enabled and no
expiry; a previous transient authentication failure's cause remains unproven.
No speculative password rotation or authentication retry was performed.

Use the new tracked helper documented in `SUPABASE_SHARED_STATE.md`. Original
ignored launchers are preserved. It reads actual verified local endpoint/CA
metadata, prompts secretly for existing custom-role passwords, percent-encodes
URLs and writes only after ACL verification. `-ProbeOnly` checks an existing
protected env without rewriting it. Node TLS verification is mandatory. The
probe reports role/backend limits separately from UNKNOWN Supavisor client
capacity; database `max_connections` is not a pooler subscription limit.

## Exact proposed staging mutation manifest

This section is a review artifact, **not authorization to run it**. First require
a successful timestamped Node read-only probe, exact authorized project identity,
confirmed absent schema and an explicit declaration that this staging target has
no historical authoritative records. Never apply a new-install fixture to production.

Source contracts: `scripts/state/schema.sql`, `scripts/state/transfer.mjs`,
`src/lib/server/stateSchema.js` and `src/lib/server/storeEnvelope.js`.

| Object | Exact intended definition |
| --- | --- |
| Schema | `muvlk_state`, owner `muvlk_migrator`; schema version 1 |
| `checkpoint.id` | integer PRIMARY KEY, CHECK id=1 |
| `checkpoint.version` | integer NOT NULL, CHECK version=1 |
| `checkpoint.source_digest` | text NOT NULL, SHA-256 digest of the approved backup record array |
| `checkpoint.restored_at` | timestamptz NOT NULL DEFAULT now() |
| `records.name` | text PRIMARY KEY, CHECK `^[a-z][a-z0-9_]{0,40}$` |
| `records.revision` | bigint NOT NULL, CHECK revision>0 |
| `records.envelope` | jsonb NOT NULL, CHECK envelope format=`muvlk-store-v1` |
| `records.updated_at` | timestamptz NOT NULL DEFAULT now() |
| Indexes | Two primary-key unique B-tree indexes; no additional indexes, sequences, functions, triggers, extensions, publications or message tables |
| Runtime grants | Schema USAGE; SELECT on both tables; UPDATE(envelope, revision, updated_at) on records; UPDATE(restored_at) on checkpoint for FOR SHARE locking |
| Explicitly absent runtime grants | No schema CREATE, record INSERT/DELETE/TRUNCATE, record name UPDATE, checkpoint id/version/digest UPDATE, role administration or database ownership |
| Migrator rights | Existing CONNECT/CREATE; owns only the created application schema/tables; no additional elevated role grants |
| PUBLIC | REVOKE ALL on this schema and its tables; no broad revocation of Supabase-managed rights |

The importer runs one transaction. It inserts exactly nine revision-1 encrypted
default documents and one checkpoint row (id=1, version=1). Initial plaintext
shapes, shown here only because they contain no customer data:

```json
{
  "billing": {"orders": [], "subscriptions": {}, "audit": [], "whatsappNotifications": []},
  "api_keys": {"keys": []},
  "revoked_sessions": {"tokens": {}},
  "rooms": {"rooms": []},
  "otp": {"codes": {}, "issued": {}, "attempts": {}},
  "bot_events": {"events": {}, "limits": {}},
  "room_limits": {"attempts": {}, "limits": {}},
  "bot_sessions": {"sessions": {}},
  "bot_orders": {"links": {}}
}
```

Existing AES-256-GCM/HKDF/AAD and `muvlk-store-v1` remain unchanged. Fresh local
staging keys encrypt only this synthetic fixture. The backup uses an authenticated
encrypted outer envelope. Generate it locally from a new empty directory with
`export-files --new-install --quiesced`; record its digest and identifier before
approval. Then use `restore-empty-db --runtime-role muvlk_runtime --quiesced` and
`verify-restored-db` with the separately configured migration connection. Source
backup/output paths must be new and protected; no overwrite flag exists.

An existing schema makes restore fail. An ordinary failure rolls back the entire
transaction. Lost COMMIT acknowledgement requires reconnecting and exact
`verify-restored-db` reconciliation, never dropping/retrying blindly. After a
confirmed successful import, leave synthetic data intact; cleanup/drop would be
a separate approved action. Runtime cannot initialize missing records. Retest
runtime grants and readiness after import. Any later migrator CREATE revocation
requires its own approved operation and an updated operator-probe policy.

## Implemented application boundary

Billing, subscriptions, keys/quotas, revocation, OTP budgets and single-use
verification, bot event deduplication, notification claims/ACKs and room control
use `sharedStore.js` with the existing PostgreSQL transaction adapter. Deterministic
row locks and revision checks avoid lost updates. No automatic callback replay
occurs after an ambiguous commit. Corrupt/missing documents or wrong keys fail
closed. Hosted Vercel/Render flags prohibit file fallback; account failures return
sanitized 503 and explicit uncertain-operation status. Readiness `/api/healthz`
authenticates the required envelopes, caches only readiness for three seconds,
and returns no database details. Normal requests cannot initialize schema.

**IMPLEMENTED / TESTED LOCALLY:** standard session chat remains database-free;
V3 and wire protocols were not changed. SDK encrypted history remains optional.
No Supabase Auth, Realtime, Data API or browser database credentials were added.

## Fresh test evidence

All database/payment/OTP fixtures were synthetic. No real messages or payments.
Environment: Windows, Node 24.16.0, PostgreSQL 17.6 and desktop Chrome.

| Command | Actual result / evidence |
| --- | --- |
| `powershell.exe -NoProfile -File scripts/test-supabase-setup.ps1` | PASS: 10 SecureString cases, 9 preservation/ACL/redaction checks; no actual credentials read |
| `node --test scripts/test-postgres-config.mjs` | PASS: 10 configuration, TLS, pooling, target and sanitized failure-category tests |
| `node scripts/test-state-migration.mjs` | PASS: 22 offline guards, nine envelopes; `artifacts/state-migration-nJpxbW` |
| `node scripts/test-postgres-local.mjs` with transaction/HTTP/history/browser flags | PASS: 25 groups; `artifacts/postgres-state-kibm2P/result.json` |
| `node scripts/test-monorepo.mjs unit` | PASS: bot 35, combined/startup 3, docs 173; `artifacts/monorepo-unit-H8DMbz` |
| `node scripts/test-monorepo.mjs billing` | PASS: billing/authentication; `artifacts/monorepo-billing-ep3csU` |
| `npm --prefix services/signaling-server test` | PASS: 67; `artifacts/supabase-final-signaling.log` |
| `npm run test:sdk` / `npm run test:storage-server` | PASS: 24 / 18; `artifacts/supabase-final-sdk.log`, `artifacts/supabase-final-storage.log` |
| `node scripts/test-integration-phase4.mjs core` | PASS: Phase 1, V3, admission, ratchet, privacy, hardening, files and media fail-closed; `artifacts/phase4-core-qG8ELN` |
| `node scripts/test-integration-phase4.mjs browser` | PASS with normal local network permissions; Phase 2/3 and Phase 4 media/recovery/sync; `artifacts/phase4-browser-LTO0CS` |
| `node scripts/test-monorepo.mjs build` | PASS: optimized production Next build; `artifacts/monorepo-build-YVnchv` |
| `node scripts/test-monorepo.mjs browser` | PASS: developer/billing/admin and documentation routes; `artifacts/monorepo-browser-wuBKXz` |
| `npm --prefix services/vercel-signaling test` | PASS: local build/health/WebSocket lifecycle; `artifacts/supabase-final-nitro.log`; not production compatibility or authorization parity |
| Root, SDK, signaling, bot `npm audit --json` | PASS: zero findings; `artifacts/supabase-final-audit-results.json` |
| Nitro `npm audit --json` | FAIL at all-severity threshold: eight moderate/two low, zero high/critical |

Additional final isolated-interface, standard-room, scanner and Git results are
recorded in the final verification section below. Hosted workflow tests were
**NOT RUN**. The local destructive harness retains its loopback guard and was
not repointed at Supabase. Browser Safari/Firefox/mobile/public TURN and provider
failover remain unexecuted. CI workflow source is prepared; remote CI success
is not inferred from local results.

Initial execution limitations are preserved: sandbox PowerShell blocked npm;
sandbox PostgreSQL startup failed; SDK peer connection timed out inside the
network sandbox (`artifacts/phase4-browser-NSx6Be`). Normal-permission reruns
passed without product/security changes. An isolated-interface sandbox timeout
is likewise retained. No failed run is presented as a pass.

Measured locally: shared-state reads median 0.52 ms / p95 0.93 ms; 24 contended
transactions 31.14 ms; one application connection; production Next startup
1148 ms. Shared first-load JS 103 kB, middleware 35.7 kB. These are bounded
loopback observations, not hosted capacity, availability or load certification.

## Bot, Nitro and backup disposition

| Requirement | Classification | Remaining operational work |
| --- | --- | --- |
| Baileys pairing protection, encrypted auth, inbox/ledger, sole lease, bounded reconnect, five-minute diagnostics, shutdown | IMPLEMENTED / TESTED LOCALLY | Approve durable bot volume/key recovery; perform restored-session/lease and delivery reconciliation before enabling it |
| Notification delivery certainty | INCOMPLETE | Acknowledged tombstones survive restart; uncertain sends are held for reconciliation. Exactly-once external delivery is not promised; an ACK never approves a payment |
| Nitro dependency remediation | TESTED LOCALLY | Ten lower-severity affected entries remain. Source lock has no high/critical findings; live deployment is not thereby patched |
| Nitro retirement/isolation | BLOCKED BY APPROVAL / EXTERNAL DEPENDENCY | Aggregate logs over the supported retention window, external-consumer decision, then approved access AND auto-deploy isolation or supported migration |
| Encrypted backup/restore tooling | IMPLEMENTED / TESTED LOCALLY | Authenticate/export/empty-target restore/reconciliation tested; real hosted restore, scheduler and off-site retention not installed or verified |
| Historical billing migration | BLOCKED BY APPROVAL / EXTERNAL DEPENDENCY | Approved authoritative offline records and exact original encryption roots; reconcile payment references, subscriptions, keys, revocations, audit and delivery state |

Supabase Free may pause after low activity and lacks downloadable managed backups.
Accepting a Free staging project does not establish production availability.
Approve actual RPO/RTO, encrypted off-site backup schedule/retention and restore
measurements; keep recovery keys separately protected. No invented recovery
time/zero-loss guarantee is supplied. Baileys backup is separate from the nine
website documents. No artificial pings or combined bot on Render Free are enabled.

## Production configuration and release checklist

Keep the verified existing topology: Vercel `muvlk`, root `./`, main, Next defaults,
Node 24, `muvlk.vercel.app`; Render `muvlk`, main, root
`services/signaling-server`, current build `npm install`, start `npm start`,
`/healthz`, `wss://muvlk.onrender.com/v1`. Nitro remains Vercel
`vercel-signaling`, root `services/vercel-signaling`, main, Node 24. Official
website source uses Render. No infrastructure setting was changed or re-requested.

Vercel server-only variables after explicit production approval:
`MUVLK_STATE_BACKEND=postgres`, `MUVLK_STATE_DATABASE_MODE=transaction`,
`MUVLK_STATE_POOL_MAX=1`, `MUVLK_STATE_DATABASE_URL`, exactly one verified CA
source (`MUVLK_STATE_DATABASE_CA_FILE` or `MUVLK_STATE_DATABASE_CA_PEM_BASE64`),
and the preserved effective `MUVLK_STORAGE_SECRET` / `SESSION_SECRET`. Retain
existing bridge/admin/payment/origin settings. No migration credentials on the
website, bot or signaling server; no database secrets under `NEXT_PUBLIC_*`.

1. Complete hidden local credential setup and inspect the read-only Node probe.
2. Approve the exact staging manifest and synthetic baseline; initialize and verify.
3. Execute scoped hosted workflows/row locks/timeout/recovery tests and protected
   backup restore into a separately approved empty target. Do not inject shared
   provider outages or kill unrelated sessions. A scoped hosted workflow harness
   is still required; the destructive local harness is not a substitute.
4. Approve production availability/pooling limits, backup retention and measured
   RPO/RTO; reconcile authoritative historical records/keys and the bot restore.
5. Obtain aggregate Nitro usage evidence and approve its safe disposition.
6. Record source commit, actual prior deployment IDs, migration checkpoint/backup
   IDs, runtime role policy and rollback target before requesting main approval.
7. After explicit release approval only, quiesce old billing writers/sends,
   migrate/verify, configure the approved environment and fast-forward main.
8. Verify actual Vercel/Render deployments, website readiness, room join/chat/files/
   calls, authenticated account workflows, outbox and grants. Signaling restart
   invalidates in-memory authority and can interrupt active sessions; no zero
   downtime promise. Feature-branch backup is not production success.

## Rollback

Follow `MUVLK_DATABASE_MIGRATION_RUNBOOK.md` and `MUVLK_ROLLBACK_RUNBOOK.md`.
Use a schema-compatible application rollback with the same database and key roots.
Never roll back to an old file-only billing writer or replay an old snapshot over
newer confirmed payments. For a database switch, stop/drain writers and bot sends,
export the latest encrypted state, reconcile paid references/subscriptions/keys/
revocations/outbox, then verify the new target before resuming one writer set.
Preserve uncertain notification entries until delivery reconciliation. Record
actual old/new deployment IDs and tested recovery timings; these are not available
from source. No production deployment/backup identifier has been fabricated.

## Final verification

`node scripts/test-integration-phase4.mjs isolation` passes the build/server and
17 browser groups with normal local network permissions; evidence
`artifacts/phase4-isolation-Zi8db8`. The sandbox attempt remains recorded in
`artifacts/phase4-isolation-lpeHr9`. No security gate or timeout was weakened.

`node scripts/test-integration-phase4.mjs regression` passes transport, Next API,
standard room creation/join, encrypted chat, 85,000-byte file integrity, two-way
video, screen sharing, repeated calls, camera upgrades and failed-answer cleanup;
evidence `artifacts/phase4-regression-40cZW2`.

`node scripts/test-source-checkpoint.mjs` passes its four scanner controls and
24 ignore probes, including the Supabase environment and pending paths;
evidence `artifacts/checkpoint-scanner-test-ELGK6A`. Final staging is restricted
to helper/probe/tests/CI/docs. No deployment workflow was added. The new Windows
CI job uses synthetic data only and runs on pull requests or manual invocation.

`git fsck --full --no-reflogs` and `git diff --check` pass. Main is an ancestor
of the integration checkpoint. The staged source scan covers 670 files with zero
recognized secret/runtime-path findings and 24 passing ignore probes. Existing
literal candidates are unchanged test fixtures, documentation placeholders and
crypto labels; the scanner is not a complete historical-secret certification.
No credential/pending file or runtime state is staged.

The recoverable source archive and unrelated-file hashes are under
`artifacts/workspace-snapshots/supabase-final-d29968f2544e44e0b25337ce6bd16a11`.
Existing `.max/project-context.json`, `hpke-reference.tmp.md`, credential/pending
files, main, Phase 5 and the original bot repository are preserved. The Nitro
build changed tracked generated output locally; only those test-generated
changes were restored to their pre-test committed content, preserving prototypes.
Production remains blocked by the explicit gates above regardless of local passes.
