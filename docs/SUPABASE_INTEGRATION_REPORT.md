# Supabase integration checkpoint

Date: 2026-11-01. Source base: `6a2b45b3576b1758eb51ac80726775e6d470778e`.
Branch: `integration/signaling-bot-monorepo` at
https://github.com/ItSheikhSalman/aethera-chat . The checkpoint is the commit
introducing this report; obtain its exact hash with
`git log -1 --format=%H -- docs/SUPABASE_INTEGRATION_REPORT.md` and verify the
remote integration ref. The publishing response records the final hash.

Classification: **IMPLEMENTED / TESTED locally; hosted Supabase validation and
production release BLOCKED BY EXTERNAL DEPENDENCY and approval.** No live
Supabase connection was supplied or authorized during this task. No provider
workflow test, schema setup, infrastructure mutation or production data access
was performed. The prepared probe is not a substitute for hosted workflow tests.

## Implemented source

| Capability | Classification | Evidence/boundary |
| --- | --- | --- |
| Existing encrypted PostgreSQL adapter | IMPLEMENTED / TESTED | Reused `pg` 8.16.3, schema v1, nine encrypted documents, deterministic locks and revision checks |
| Supabase transaction-mode configuration | IMPLEMENTED / TESTED locally | Default pool one, explicit range 1-4; unnamed sequential queries; no startup timeout GUC in transaction mode |
| Transaction timeouts | IMPLEMENTED / TESTED | Reads and writes set local deadlines in a checked-out transaction; no backend setting leakage or callback replay |
| TLS and CA configuration | IMPLEMENTED / TESTED locally | Certificate and hostname verification, malformed/ambiguous CA refusal, file or canonical base64 PEM; real local trusted/untrusted handshakes |
| Separate migration connection | IMPLEMENTED / TESTED | CLI requires operator-only URL and independent CA; rejects transaction mode and runtime fallback |
| Least-privilege roles | IMPLEMENTED guards / TESTED locally | Existing restore restrictions plus metadata probe; actual Supabase grants and role setup pending |
| Explicit migration and encrypted recovery | IMPLEMENTED / TESTED locally | Existing quiescence, historical completeness, envelope/revision reconciliation and empty-target restore preserved |
| Supabase read-only connection probe | IMPLEMENTED / TESTED locally | Target/project guards; actual probe SQL/TLS/role checks exercised on local PostgreSQL; no hosted execution |
| Supabase billing/OTP/outbox/room workflow and failure tests | BLOCKED BY EXTERNAL DEPENDENCY | Need authorized disposable project and scoped synthetic fixture; destructive loopback harness safeguards retained |
| CI direct/transaction matrix | IMPLEMENTED | Local tests pass; GitHub execution not claimed here |
| Production database and backup schedule | NOT IMPLEMENTED operationally | No resource, credentials, backup scheduler, deployment or live migration created |

Website remains on Vercel, signaling on Render `/v1` with `/healthz`. V3,
standard room messages/media/files, Phase 1-5, isolated text, SDK optional history
and the Baileys bot were not rewritten. Standard message history remains
database-free. No Supabase Auth, Realtime or client database access was added.
Baileys authentication/inbox/delivery files still require their own durable
protected storage; a website database does not resolve that operational gate.

Configuration and exact operator steps are in
[SUPABASE_SHARED_STATE.md](SUPABASE_SHARED_STATE.md). Public `/docs/deployment`,
`.env.example`, current migration/release checklists and continuity were updated.
Earlier Render-only recommendations are explicitly superseded, not silently
applied to Supabase. The Render deployment configuration was not changed.

## Executed checks

Environment: Windows, Node 24.16.0, local PostgreSQL 17.6 and desktop Chrome.
All account/payment/OTP data is synthetic; zero real WhatsApp messages sent.

| Command | Result |
| --- | --- |
| `node --test scripts/test-postgres-config.mjs` | PASS: 9 configuration/TLS/role-target tests |
| `node scripts/test-postgres-local.mjs`, transaction mode | PASS: 23 final core groups, including the actual read-only probe SQL/TLS/privilege checks |
| Same, transaction mode with HTTP/history/browser flags | PASS: 25 groups, including production Next HTTP, Chrome account lifecycle and seven optional ciphertext-driver groups |
| Same, direct mode | PASS: 23 groups; existing direct connection compatibility preserved |
| `node scripts/test-state-migration.mjs` | PASS: 22 offline migration/backup/reconciliation guards, nine preserved envelopes |
| `node scripts/test-monorepo.mjs billing` | PASS: billing and authentication workflows |
| `node scripts/test-monorepo.mjs unit` | PASS: bot 35, combined/startup 3, documentation 173 |
| `npm --prefix services/signaling-server test` | PASS: 67 tests |
| `npm run test:sdk` | PASS: 24 tests |
| `npm run test:storage-server` | PASS: 18 tests |
| `node scripts/test-integration-phase4.mjs core` | PASS: Phase 1, V3, admission, ratchet, privacy, security, file and media failure suites |
| `node scripts/generate-developer-docs.mjs` | PASS: 19 guides and generated API/SDK reference consistency |
| `node scripts/test-monorepo.mjs build` | PASS: optimized Next.js production build |
| `node scripts/test-monorepo.mjs browser` | PASS: developer/auth/billing/admin and 22-route docs browser checks, including accessibility/navigation/mobile/search/copy |
| Root, SDK, signaling, bot `npm audit --json` | PASS: zero advisories in each tree |
| Retained Nitro `npm audit --json` | FAIL at all severities: 8 moderate, 2 low; zero high/critical; unchanged legacy gate |

Database groups cover concurrent Node processes, atomic OTP consumption and
attempt budgets, payment ownership/reference uniqueness/duplicate approvals,
subscription and key quotas, revocation, outbox claims and acknowledged delivery,
deduplication, room metadata/expiry, pool exhaustion, lock deadlines, rollback,
database restart, connection loss, wrong keys/corruption/missing rows, uncertain
COMMIT/restore, fail-closed behavior and encrypted restoration. Local transaction
mode config against PostgreSQL is not execution through Supavisor.

Initial sandbox PostgreSQL startup and npm audit network attempts were blocked;
the approved runs outside the sandbox passed. A guessed old Supabase SSL docs
URL returned 404; current official connection/TLS documentation was retrieved.
No implementation test failure was hidden by weakening integrity or authorization.

Local ignored evidence:

- `artifacts/postgres-state-EfDJP2/result.json`: 25-group transaction run,
  production HTTP, Chrome and optional ciphertext adapter.
- `artifacts/postgres-state-dYSJB3/result.json`: direct-mode 23 groups.
- `artifacts/postgres-state-3DnxNT/result.json`: final transaction-mode 23 groups,
  including provider-probe SQL exercised locally.
- `artifacts/state-migration-laZX5F/result.json`.
- `artifacts/monorepo-billing-U98CUM/result.json`.
- `artifacts/monorepo-unit-eglKsA/result.json`.
- `artifacts/phase4-core-12Jsjk/result.json`.
- `artifacts/monorepo-build-pHy64X/result.json`.
- `artifacts/monorepo-browser-88RcXU/result.json`.
- `artifacts/supabase-reference/`: sanitized test logs, dependency audits and
  downloaded official provider documentation; not staged or published.

Extended transaction-mode local measurements: one application DB connection,
median read 1.87 ms, p95 3.89 ms, 24 contended transactions 196.16 ms, production
Next startup 1758 ms. Extra transaction-local settings add round trips. These
small loopback measurements do not predict Vercel-to-Supabase latency/capacity.
Current provider runtime load, mobile, Safari, Firefox, public TURN and real
WhatsApp tests were not executed. Prior broader Phase 1-5 evidence remains in
the preserved completion report, not relabeled as fresh Supabase validation.

## Publishing and preservation

Preflight fetched the remote integration checkpoint and preserved main
`ccd0cb7678ac12d9a44fa7f6c0890a042e6d7e64` and Phase 5
`3be0e4220618e2351e529badccbe49cbc2b8eb4e`. Original WhatsApp repository remains
untouched. Snapshot: `artifacts/workspace-snapshots/supabase-EfftPt` with source
archive, work/index patches and 661 source hashes. Rechecking those hashes before
editing found no concurrent changes; previous subagents were completed.
Existing dev processes were preserved. Unrelated `.max/project-context.json`
and `hpke-reference.tmp.md` are excluded from the commit and unchanged.

Only 16 intended source/configuration/guide files are staged. The staged scan
passed across 665 files with zero recognized secret findings and 22 ignore
probes. Literal candidates are unchanged from the previously reviewed checkpoint.
Whitespace and main-to-index release-range checks pass; `git fsck --full
--no-reflogs` passes (pre-existing dangling objects retained). A fresh fetch still
matched the source base before staging. The final publishing response records
the exact verified remote hash; no empty commit or force push.
No main update, manual deployment, plan change, credential change, billing edit
or bot pairing operation is part of this checkpoint.

## Exact remaining release gates

1. Authorize a disposable Supabase project connection via a protected local
   environment file. Verify actual runtime pooler/direct or session operator
   endpoints, certificate chains, separate custom roles, effective grants,
   connection limits and the complete synthetic workflow/recovery matrix.
2. Approve production availability/pausing policy and off-site encrypted backup
   retention/restoration. Free may pause after low activity and does not provide
   downloadable managed backups; no production durability claim follows from
   choosing the provider. No paid resource is implicitly approved.
3. Supply an operator-approved authoritative historical source, drain writers,
   rehearse and reconcile encrypted migration under the preserved keys, and
   record backup/checkpoint IDs before approving real migration.
4. Verify protected bot pairing/inbox/ledger restoration and one active lease;
   reconcile uncertain notifications. Do not enable the combined bot on Free.
5. Resolve the retained Nitro public deployment/unknown consumers and legacy
   authorization gaps with an approved isolation or migration decision.
6. Verify hosted staging, health, rollback deployment IDs and schema-compatible
   release procedure; obtain final approval for main and automatic deployments.

Rollback never restores old payments over newer confirmations or enables the
old filesystem writer. Use a compatible application version with the same
database, or stop/drain and reconcile a current backup before an approved database
switch. Exact steps remain in `MUVLK_ROLLBACK_RUNBOOK.md`. Integration-branch
publication is source backup, not evidence of production readiness.
