# Muvlk final production handoff

Date: 2026-11-02. **Release status: BLOCKED.** Reviewed source and local/staging
evidence are preserved; production recovery and cutover evidence remain missing.
Only integration publication is authorized. No main push, deployment, production
configuration change, real payment or WhatsApp send was performed.

Classification: **VERIFIED** means directly supported within the stated scope;
**INCOMPLETE** means evidence or an operator decision is missing; **BLOCKED**
means the dependent release/migration action must not proceed.

## 1. Verified source and publication

Repository: https://github.com/ItSheikhSalman/aethera-chat

Branch: `integration/signaling-bot-monorepo`.

The first remote check confirmed the previous session had already published
[3e04807f01490bf6796b3136ac1021be18004c64](https://github.com/ItSheikhSalman/aethera-chat/commit/3e04807f01490bf6796b3136ac1021be18004c64).
There was nothing intended left to commit from that session. Its only changes
relative to `69f08d3123d59dd7d372b4ec9f41e34fb4f2a7aa` are these ten documents:

- `CONTINUE_HERE.md`
- `docs/MUVLK_APPROVED_WORKFLOW_ATTEMPT.md`
- `docs/MUVLK_DATABASE_MIGRATION_RUNBOOK.md`
- `docs/MUVLK_FINAL_STAGING_VALIDATION.md`
- `docs/MUVLK_GITHUB_CHECKPOINT.md`
- `docs/MUVLK_HOSTED_SYNTHETIC_TEST_PLAN.md`
- `docs/MUVLK_HOSTED_WORKFLOW_RESULT.md`
- `docs/MUVLK_ROLLBACK_RUNBOOK.md`
- `docs/MUVLK_STAGING_INITIALIZATION_RESULT.md`
- `docs/MUVLK_STAGING_SCHEMA_PREFLIGHT.md`

This follow-up publishes only this handoff, `CONTINUE_HERE.md`,
`docs/MUVLK_PRODUCTION_RELEASE_CHECKLIST.md` and `docs/SUPABASE_SHARED_STATE.md`.
The latter two distinguish completed staging work from outstanding production
recovery. Application source, dependencies, V3 and Phase 1-5 remain unchanged.
The release candidate is the commit introducing this handoff, resolved by:

```text
git log -1 --format=%H -- docs/MUVLK_FINAL_PRODUCTION_HANDOFF.md
git ls-remote origin refs/heads/integration/signaling-bot-monorepo
```

Compare both hashes. The final publishing response and local
`artifacts/final-production-handoff-20261102/publication-result.json` record its
exact hash and GitHub URL; a file cannot embed its own commit hash.

Preserved references verified against GitHub:

| Reference | Commit |
| --- | --- |
| Website main | `ccd0cb7678ac12d9a44fa7f6c0890a042e6d7e64` |
| Phase 5 | `3be0e4220618e2351e529badccbe49cbc2b8eb4e` |
| Original bot repository main | `1fd75c8c9e4b0729d9092c8dd78b105a8339001d` |

The unrelated `.max/project-context.json` modification and untracked
`hpke-reference.tmp.md` remain local. Their initial hashes were recorded.
An additional source archive, preservation manifest, logs and sanitized evidence
are under `artifacts/final-production-handoff-20261102`. No environment file,
key, connection string, encrypted backup, journal or runtime state is published.

## 2. Actual verification

All fresh application checks use isolated synthetic state and no staging
credentials. No hosted workflow or schema initialization was repeated.

| Classification | Fresh check | Result |
| --- | --- | --- |
| VERIFIED | Git strict full object integrity, work/index/prior checkpoint whitespace | Pass; existing dangling objects retained |
| VERIFIED | Complete checkpoint source scan | 677 files; zero recognized findings; 24 ignore probes; 34 literal candidates identical to the prior reviewed scan |
| VERIFIED | Scanner detection/redaction/runtime guards | Four controls and 24 ignore probes pass |
| VERIFIED | PostgreSQL configuration/TLS/target guards | 10 tests pass |
| VERIFIED | Offline migration/backup/reconciliation | 22 checks pass; nine envelopes preserved |
| VERIFIED | Documentation/OpenAPI/compiled examples/control HTTP | 173 checks pass |
| VERIFIED | Bot mocks/recovery and combined/startup guards | 35 + 3 tests pass; no live bot |
| VERIFIED | V3 cryptographic regression | 315 pass, zero fail |
| VERIFIED | Historical/current billing envelope compatibility | Owner retry passes old/new format, restart, wrong key, missing/empty/corrupt state and failed flush |
| VERIFIED | Production Next build | Pass using a fresh isolated output directory |
| VERIFIED | Full lockfile audits: root/SDK/signaling/bot | Zero advisories in each |
| VERIFIED | Full lockfile audit: retained Nitro | Eight moderate, two low, zero high/critical; all-severity audit exits 1 |

Commands and timestamps are in `checks.json`, `billing-owner-checks.json`, the
individual logs and `audits-retry/audit-results.json` in the evidence directory.
The first aggregate remains failure-marked because Git rejected the sandbox
account's ownership during billing compatibility. The separate owner run passed;
no Git trust or security configuration was changed. The first audit wrapper
stopped on an npm update notice; its corrected read-only retry completed. Initial
network denials and tool failures are retained, not represented as passing tests.

Prior real PostgreSQL, SDK, browser, encrypted chat/file/call/screen and hosted
tests remain historical evidence for unchanged source; see
[final source](MUVLK_FINAL_COMPLETION_REPORT.md) and
[staging validation](MUVLK_FINAL_STAGING_VALIDATION.md). They were not freshly
repeated here. This is not an independent security audit or capacity guarantee.
The final index/publication scan is recorded separately from the 677-file scan.

## 3. Supabase staging and backup evidence

**VERIFIED, disposable staging only:** saved initialization/readiness/grant
evidence and protected hosted result were inspected. Verified TLS/hostname,
separate runtime/migrator roles, nine encrypted documents and application
read/reconnect/fail-closed checks passed in the completed session.

The completed hosted result records 34 steps, 43 workflow UPDATEs, four guarded
cleanup UPDATEs, 53 transaction attempts and 120.188 seconds. All original
envelopes and checkpoint fields were preserved/restored. Current recorded
revisions: billing 19, API keys 11, OTP 18, revocations 3; five others remain 1.
There were zero external sends and zero schema writes during that workflow.
The original Windows Time issue is resolved in saved successful synchronization
and independent UTC evidence; no timestamp rewriting is required.

Fresh read-only hashing confirmed the post-init, after-workflow and final
backup files and encrypted journal match the published hashes. The final backup
hash is `8fc313244e00e755612cc4cb0bb9617fed91b501c2cf6b205e3cdce4543a4513`.
Their ACLs permit the owner and SYSTEM; the post-init file inherits those grants.
The saved result verifies 422 authenticated journal entries and both backups.
This session did not load staging keys, decrypt these backups or contact the DB.

**Do not rerun the one-attempt workflow.** Its revision-1 precondition is false.
Do not compare the current target to a new backup using `verify-restored-db`:
the live checkpoint retains initialization provenance, while the final backup
has later revisions. That verifier is appropriate after a separately approved
restore into an empty target. See [hosted result](MUVLK_HOSTED_WORKFLOW_RESULT.md).

## 4. Production database and recovery readiness

| Classification | Requirement | Evidence still required |
| --- | --- | --- |
| INCOMPLETE | Production target and availability policy | Approved project/plan, pausing tolerance, monitoring and availability objective; staging is not production authorization |
| INCOMPLETE | Retention and off-machine encrypted backups | Retention duration, destination/access, completed scheduled exports, failure alerting and tested retrieval from outside this machine/project |
| INCOMPLETE | Independently recoverable keys | Existing effective storage/session roots recoverable under separate access; key identifiers and recovery verification, never values in reports |
| INCOMPLETE | RPO/RTO and restore | Agreed numeric objectives, measured restore into an approved empty target and reconciliation through the recovery cutoff |
| INCOMPLETE | Production roles/TLS/network | Least-privilege effective grants, verified certificate and hostname, network rules and independent migrator access on the actual target |
| INCOMPLETE | Production capacity | Peak instance count, per-instance pool cap, actual Supavisor client/backend limits and operator reserve |
| BLOCKED | Production migration/settings | All preceding evidence plus explicit approval for the concrete changes |

Supabase Free is not evidence of always-on availability or managed backup
coverage. A paid plan is not assumed or purchased. Local-only recovery was
accepted solely for the disposable staging fixture. Backup tooling does not
install scheduling, retention or off-machine copies. A production restore drill
must not overwrite staging, incident state or historical records.

Server-only requirements are implemented in source:

- `MUVLK_STATE_BACKEND=postgres`, runtime `MUVLK_STATE_DATABASE_URL`,
  `MUVLK_STATE_DATABASE_MODE=transaction`, normally `MUVLK_STATE_POOL_MAX=1`.
- Verified TLS uses system roots or exactly one appropriate trusted CA input:
  `MUVLK_STATE_DATABASE_CA_FILE` / `MUVLK_STATE_DATABASE_CA_PEM_BASE64`.
  Preserve verification; no URL SSL override or IP-host substitution.
- Preserve exact effective `MUVLK_STORAGE_SECRET` and `SESSION_SECRET`, including
  legacy configured derivation roots. Do not rotate them during migration.
- `MUVLK_STATE_MIGRATION_DATABASE_URL`, direct/session mode and corresponding
  migration CA inputs stay with the operator, never on the website or signaling.
- Preserve the existing private WhatsApp bridge/admin/control configuration,
  public Render signaling URL, allowed origins and TURN/integration settings.
  Do not enable optional integration flags or the combined bot incidentally.

See [Supabase configuration](SUPABASE_SHARED_STATE.md) and
[migration runbook](MUVLK_DATABASE_MIGRATION_RUNBOOK.md) for exact contracts.
Standard message history remains session-based and database-free. Supabase
holds developer/billing/OTP/key/revocation and required control state; optional
SDK ciphertext storage and bot pairing state remain separate.

## 5. Historical records

**VERIFIED:** local `data/billing.json`, `api_keys.json` and `rooms.json` exist,
are nonempty and declare `muvlk-store-v1`. Their byte sizes and hashes were
recorded without decrypting them. Six other required document files are absent
at this default local path. A missing file is not evidence of an empty record.

**INCOMPLETE:** the authoritative production writer, production data location,
record counts, account/order/key ownership, payment references, cutoff and full
history are not established. Local files may be development or historical data;
neither their presence nor disposable staging defaults establish production truth.

**BLOCKED:** real migration/reset/overwrite. Obtain a provenance-backed offline
source inventory, recover the matching keys and reconcile all nine documents,
orders/subscriptions, API-key hashes/revocations, sessions, audit/outbox IDs and
delivery ACKs. Approve every missing-store decision explicitly. Never apply
`--new-install` or synthetic staging defaults to an unknown production history.

## 6. WhatsApp recovery

**VERIFIED, source/mocks:** encrypted auth persistence, durable inbox/ledger,
exclusive persistent-volume lease, duplicate billing handling, bounded reconnect,
graceful drain and uncertain-delivery holds are implemented and tested. Website
transactions/ACKs do not guarantee exactly-once external WhatsApp delivery.

**VERIFIED, local metadata:** the existing auth directory has 12,301 regular
JSON files, all declaring `muvlk-wa-auth-v1`, including `creds.json`. No file is
invalid JSON and no entry was pruned/decrypted. Format inspection is not key
authentication or proof that WhatsApp still accepts the pairing. Its directory
inherits access for additional local groups, including Authenticated Users/Users;
it does not match the owner/SYSTEM-only backup policy. The local delivery file
exists, while no default inbox, restoration receipt or managed state volume was
established. Local process inspection found no explicitly identifiable bot or
combined Node command; this does not establish the number of hosted instances.

**BLOCKED, concrete restoration issue:** `services/whatsapp-bot/stateGuard.mjs`
rejects more than 10,000 auth entries, so this 12,301-entry candidate cannot pass
the current guarded restore as-is. Identify the authoritative bot source and
review a bounded compatibility/reconciliation solution before migration. Do not
delete Baileys records, raise limits blindly, weaken the guard or change ACLs
as an undocumented release step.

**INCOMPLETE:** approved protected durable destination, independently recoverable
state key, authenticated restored copy, inbox/delivery reconciliation and sole
live instance/lease evidence. Preserve the original bot repository. No live bot,
pairing, automatic reconnect or real send was started. Keep combined bot disabled
on Render Free; its monitor cannot prevent provider sleep.

## 7. Nitro and hosting evidence

Fresh verified-TLS public GETs on 2026-11-02 returned:

| Classification | Endpoint | Observation |
| --- | --- | --- |
| VERIFIED | Website `/chat` | 200; CSP permits Render, excludes Nitro |
| VERIFIED | Website `/api/healthz` | 404 on the current deployment; candidate readiness is not yet deployed/verified there |
| VERIFIED | Render `/healthz` | 200, status `ok` |
| VERIFIED | Nitro `/health` | 200, status `ok`; this is not socket/authorization verification |

Current source embeds `wss://muvlk.onrender.com/v1`; no current official website
dependency on Nitro was found. Nitro still trusts caller-supplied rendezvous
identifiers without supported Render admission/grant authority. Its unchanged
audit remains eight moderate/two low. No new live WebSocket probe or consumer
interruption was performed; prior 426 upgrade evidence is historical.

**INCOMPLETE:** aggregate logs over the supported client-retention window,
owned integration inventory and unknown external/cached consumers. **BLOCKED:**
retirement or isolation until consumers are resolved and the concrete action is
approved. Isolate both deployment triggers and public access when approved;
disabling builds alone leaves a deployment reachable. Preserve source/history,
configuration and rollback IDs. Follow [Nitro plan](NITRO_RETIREMENT_PLAN.md).

Previously user-verified dashboard settings are retained, not newly certified:

| Service | Recorded configuration |
| --- | --- |
| Vercel website `muvlk` | This repository, main, root `./`, Next.js defaults, Node 24, `muvlk.vercel.app` |
| Render `muvlk` | This repository, main, root `services/signaling-server`, Virginia, build `npm install`, health `/healthz`, socket `/v1` |
| Vercel `vercel-signaling` | This repository, main, root `services/vercel-signaling`, Nitro, Node 24 |

Source `render.yaml` recommends `npm ci` and signaling-only `npm start`; no live
build command was changed. Optional paid bot Blueprints are review artifacts.
Both Vercel projects and Render may react to a main push; effective auto-deploy,
ignore-build and promotion rules require a release-time check. Test workflows
use pull requests/manual dispatch, not an assumed integration-push execution.
Actual CI results on the selected release candidate must be reviewed.

Dashboard verification could not be completed: browser access host was absent,
then native Chrome inspection stopped because the URL safety check could not
verify the current URL. No further UI action was attempted. The installed Vercel
CLI launcher references a missing module. No provider login, credential entry,
CLI installation or permission change was attempted. Read-only project evidence
is still needed; do not ask for credential values in chat.

## 8. Controlled final main push and deployment

The following is a prepared procedure, **not executed or authorized now**:

1. Close the production target/availability/backup/key/RPO/RTO gates, reconcile
   authoritative history and complete the approved empty-target recovery drill.
   Record backup IDs, source digests, cutoff and role/TLS/capacity evidence.
2. Resolve the bot's actual source, count/ACL issues and recovery/sole-instance
   evidence; resolve Nitro consumers and approve its deployment/access disposition.
3. Record successful website, Render and Nitro deployment IDs with source commits
   and configuration. Select and rehearse a schema-v1-compatible database-backed
   application rollback deployment. Old main is not safe after new DB payments.
4. Freeze the exact integration release-candidate hash. Review local evidence,
   required CI results and current deployment triggers. Obtain explicit approval
   for that hash, the production environment/migration, outage window, bot/Nitro
   actions and the main push. Scope any test accounts/messages separately.
5. Drain old website/billing writers and bot sends only within the approved
   window. Take coordinated website and bot backups. Export/authenticate and
   reconcile the authoritative source; restore only to the approved empty target
   and verify exact records/revisions/grants before enabling production writers.
6. Configure the approved server-only environment with existing encryption roots.
   Prepare provider build/promotion sequencing so old and new incompatible writers
   cannot overlap. Preserve signaling-only Render and its origin/TURN policy.
7. Fetch refs, verify the frozen hash and ancestry, then make a normal main push
   using the exact reviewed hash. Example PowerShell after all approvals:

```powershell
git fetch origin
if ($LASTEXITCODE -ne 0) { throw 'Fetch failed' }
$releaseCommit = 'REPLACE_WITH_EXACT_APPROVED_40_CHARACTER_HASH'
$integrationCommit = git rev-parse origin/integration/signaling-bot-monorepo
if ($integrationCommit -ne $releaseCommit) { throw 'Candidate changed; review again' }
git merge-base --is-ancestor origin/main $releaseCommit
if ($LASTEXITCODE -ne 0) { throw 'Main diverged; prepare a reviewed merge candidate' }
git diff --check origin/main $releaseCommit
if ($LASTEXITCODE -ne 0) { throw 'Release diff failed' }
git push --dry-run origin "${releaseCommit}:refs/heads/main"
if ($LASTEXITCODE -ne 0) { throw 'Push preflight failed' }
git push origin "${releaseCommit}:refs/heads/main"
if ($LASTEXITCODE -ne 0) { throw 'Push failed; do not force' }
git ls-remote origin refs/heads/main
```

8. Verify remote main equals the approved hash, then inspect actual provider
   deployments, build logs, effective configuration and deployed commit/IDs.
   A successful Git push does not prove successful hosting. Respect branch
   protection: if a PR is required, review the resulting exact commit before
   promotion; never bypass protection or force-push. Keep all preserved branches.
9. Smoke-test `/api/healthz` authenticated-state readiness, public pages and
   Render `/healthz` and `/v1`; use approved isolated room clients for encrypted
   chat, exact file delivery, audio/video/screens, reconnect and cleanup. Verify
   OTP single-use, subscription/key quota/revocation, duplicate approval and
   outbox/ACK behavior with specifically approved synthetic identities and send
   controls. Do not make real payments or send real WhatsApp messages by default.
10. Observe DB pool/lock/error metrics, sanitized 503/uncertain outcomes, failed
    backup jobs and outbox uncertainty before resuming the approved writer set.
    Signaling restart drops sockets/RAM authority; clients may need fresh grants
    and sessions. Website instance replacement drains requests; preserve session
    roots and durable revocations. No zero-downtime or unlimited-capacity claim.

## 9. Rollback

Follow [rollback runbook](MUVLK_ROLLBACK_RUNBOOK.md). Before cutover, record actual
successful deployment IDs and a tested database-backed rollback candidate.
These identifiers are **INCOMPLETE**, not substitutes for Git branch names.

For an incident, stop/drain billing writers and bot sending, preserve incident
state and take a fresh consistent export. Prefer a schema-compatible application
rollback against the intact current DB. Never return the old file-only main
writer after new payments or blindly rewind data. If data restoration is needed,
use a new empty target, authenticate exact content and reconcile every transition
after the backup cutoff, including paid orders, key/session revocations and ACKs.
Investigate uncertain commits before retrying. Restore bot state independently;
hold uncertain sends and prove the prior lease holder stopped. Use the prior
approved Render deployment for signaling; never route users to Nitro as fallback.

## 10. Only remaining approvals and resources

- **BLOCKED:** approved production availability/capacity/retention policy,
  off-machine backup and independent key recovery resources, numeric RPO/RTO and
  measured restoration evidence on the approved target.
- **BLOCKED:** provenance and reconciliation of authoritative historical website
  and bot records, followed by explicit approval of any real migration.
- **BLOCKED:** bot recovery/count/ACL resolution, protected durable destination,
  sole active instance evidence and approval before reconnecting or sending.
- **BLOCKED:** Nitro consumer/log evidence and approved isolation/retirement or
  supported consumer migration; no unknown-client disconnection.
- **BLOCKED:** actual deployment/rollback IDs, current provider trigger/env
  evidence, release-candidate CI review and explicit controlled release approval.

No new staging credentials, schema initialization, clock repair or repetition of
the completed hosted workflow is required to satisfy these remaining gates.
