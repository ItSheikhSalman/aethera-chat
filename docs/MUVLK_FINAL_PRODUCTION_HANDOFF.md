# Muvlk final production handoff

## Current continuation: 2026-11-04

Use [the current execution handoff](FINAL_EXECUTION_HANDOFF.md) for the canonical
checkout, private worker/public-route changes and remaining release gates.
The owner has selected the existing `muvlk-production` Supabase project
(`eurbslkwzxlluwgmwtjs`). Preserve its records, roles and encryption roots.
Earlier instructions below proposing a second empty database or fresh university
initialization are historical and must not be executed for this continuation.
The old public `/bot` route proposal is also superseded: the combined service
now runs a private child without an HTTP control server. No main update,
production deployment, pairing, live message or provider setting change has
been performed by this continuation.

## Historical handoffs

> Archived provider observations: preview URLs, Nitro endpoints and recorded deployment hashes below are historical evidence, not current production configuration. Use [canonical production origins](PRODUCTION_ORIGINS.md). This record does not authorize enabling Nitro or changing services.

Date: 2026-11-02. **Release status: BLOCKED on external production evidence and approvals.**
Bounded bot recovery, backup operations, inventory tooling and compatible Nitro
dependency fixes are implemented and locally tested. Standard Muvlk message
history remains session-based and database-free. No production deployment,
main push, live bot connection, real payment or historical-state migration occurred.

**VERIFIED** = observed in the stated scope. **RESOLVED** = engineering change
implemented and tested. **INCOMPLETE** = required evidence is missing.
**BLOCKED** = the dependent production action must wait.

## 1. Release candidate and publication

### Latest GharWork and free-infrastructure preparation (2026-11-02)

**RESOLVED:** practical [GharWork integration guide](GHARWORK_MUVLK_INTEGRATION_GUIDE.md)
using the private SDK 0.2.0, actual seven-operation OpenAPI contract, backend
registration/device authorization, media/files, history, limits and event boundaries.
Console room API keys do not activate the advanced SDK control API. No generic
integration webhook feed or automatic SDK TURN retrieval is claimed. The local
customer/provider example is ready for GharWork development without live billing,
production Supabase or a TURN relay. Real GharWork authentication/origins and
operator application registration remain deployment inputs.

**VERIFIED:** source checkpoint recovered as `54ea6b1da1782519b2cce1d2cc792812068d307e`.
Main `ccd0cb7` remains its ancestor, so a fast-forward release is structurally
possible; final environment approval is still required. This publication adds
coturn preparation/tests and documentation only; personal/SDK/website/bot runtime
source is unchanged from the CI-tested `4924a6e` source. Resolve this handoff's
publication hash with `git log -1 --format=%H -- docs/MUVLK_FINAL_PRODUCTION_HANDOFF.md`
and compare the integration remote. No main/Phase 5/original-bot push occurred.

**VERIFIED fresh tests:** five SDK browser suites, totaling 72 checks, passed
text/ACKs, outsider denial, expiry/reconnect, Local/External/Hybrid storage,
encrypted media/files, recovery and cross-tab synchronization. Signaling integration
64/64 and compiled Next forwarding/public-room separation 4/4 passed. Billing/OTP
workflows, bot mocks 35/35, combined/startup 3/3, docs/OpenAPI 173 checks,
GharWork's seven operations/nine links/two code blocks, coturn preparation 3/3, scanner controls
6/6 and TURN configuration/security 25 assertions passed. Production Next.js build
passes. Local evidence: `artifacts/turn-release-20261102` and
`artifacts/phase4-browser-WL2ZHF`. Prior V3 315, PostgreSQL direct/transaction CI,
SDK/storage unit and large bot recovery results remain applicable to unchanged
runtime code; the hosted one-attempt Supabase workflow was not repeated.

**VERIFIED fresh dependency audits:** root/SDK/signaling/bot report zero findings;
Nitro retains three low entries, zero moderate/high/critical. Unknown Nitro
consumers and actual deployment triggers still need operator evidence; no service
was retired or access changed. GitHub-recorded rollback references below remain
distinct from a currently verified provider rollback configuration.

**RESOLVED key selection, BLOCKED target:** the user selected the existing local
application root for a fresh university deployment. Fingerprint comparison showed
staging has different storage/session roots; local storage falls back to the
existing application session root with purpose-separated HKDF keys. No key was
rotated or real record decrypted. A second protected import draft at
`D:/Muvlk-Vercel-Fresh-University-20261102-01/` contains the selected existing roots
and deliberately omits the staging database URL/CA. The original import is unchanged.
The new file is incomplete until a separate approved empty target supplies runtime
credentials and verified TLS. See the fresh-target section of the
[database runbook](MUVLK_DATABASE_MIGRATION_RUNBOOK.md): Supabase documents two
active Free projects, but the account's free slot and second target are unverified.
No paid infrastructure, new project, schema initialization or production change
was performed. Existing historical records and the staging fixture are preserved.

**RESOLVED coturn preparation, INCOMPLETE relay:** the
[free-host setup guide](MUVLK_FREE_TURN_SETUP.md) and `scripts/turn/prepare.mjs`
prepare protected matching coturn/Render files, a public-only Vercel variable,
finite relay ports/quotas and explicit new-secret opt-in. No real TURN secret
or hostname was generated. The one missing relay resource is an approved free
Linux host with public UDP reachability. Oracle Always Free capacity/reclamation
and Cloudflare's billed overage make neither a verified available free relay here.
Live Render answered `TURN credential service not configured`. A local Chrome
host/host data/audio/video test passed; website STUN and relay-port probes did not.
DIRECT remains unchanged; STUN/public-NAT traversal, authenticated TURN allocation,
expiry at a real daemon and two-network relay media remain unverified. No protocol
or cipher fallback was introduced. TURN does not block local GharWork integration.

**VERIFIED bot source / BLOCKED live startup:** bounded auth recovery, missing-inbox
refusal, durable ledgers, uncertain-send holds and exclusive lease are preserved.
Fresh identity pairing instructions are added to the existing bot recovery guide;
pairing and sending still require explicit approval. No new identity bypasses
production durability/restoration guards, and no combined bot is enabled on Free.

**Exact next release inputs:** a second approved empty Free database target;
GharWork's exact frontend origins and operator-approved application registration;
an approved durable bot destination/history or separately approved fresh pairing;
the free UDP relay host for relay-dependent networks; current hosting settings and
compatible rollback evidence. Follow section 8 only after those inputs are verified,
freeze the exact integration hash and obtain approval for migration/main/deployment.

### Latest full-platform continuation (2026-11-02)

**VERIFIED:** latest tested integration source is
[`4924a6eee8342e4e4e1bfa5af4a42a212972ecc4`](https://github.com/ItSheikhSalman/aethera-chat/commit/4924a6eee8342e4e4e1bfa5af4a42a212972ecc4).
The starting publication was `589f3a2819eea311ce1b589ead17da22021b8670`.
Commit `d13d84a9bc82dfabcbe61862efd83385fcff5e54` added integration-push
triggers to both test workflows; `4924a6e` fixes a migration-test assumption
that the ignored artifacts directory exists on a clean checkout. Its isolated
clean-directory retry passes all 22 checks. No application behavior changed.

**VERIFIED:** GitHub
[release CI](https://github.com/ItSheikhSalman/aethera-chat/actions/runs/41473702969)
and [shared-state CI](https://github.com/ItSheikhSalman/aethera-chat/actions/runs/41473702749)
both completed successfully on `4924a6e`: source, legacy compatibility,
PostgreSQL direct and PostgreSQL transaction jobs all passed. This includes
SDK/storage/docs, V3/admission, billing compatibility, bot recovery, encrypted
backups, inventory, source scanning, package audit thresholds and Next.js build.
The database jobs use disposable local CI containers, not Supabase staging.
The earlier failed CI run is retained: migration stopped at missing artifacts
parent creation; the transaction job was cancelled. Prior green Vercel statuses
at `589f3a2` were previews, not test runs. Evidence is local under
`artifacts/full-production-launch-20261102/`.

**VERIFIED, GitHub-recorded deployment references only:**

| Scope | GitHub deployment ID | Commit | Deployment URL |
| --- | --- | --- | --- |
| Website production record | 7437361554 | ccd0cb7 | https://muvlk-minudykql-salman25.vercel.app |
| Nitro production record | 7437352141 | ccd0cb7 | https://vercel-signaling-l8c32iis3-salman25.vercel.app |
| Website preview record | 7494563482 | 589f3a2 | https://muvlk-knemzvm9f-salman25.vercel.app |
| Nitro preview record | 7494556051 | 589f3a2 | https://vercel-signaling-yuasevqhk-salman25.vercel.app |

All four records report success. **INCOMPLETE:** current production aliases,
environment scopes, actual provider plans, Render deployment IDs and compatible
rollback configuration. GitHub metadata does not verify these. The old website
production record is file-backed and is not a safe post-migration billing
rollback. The preview contains database-compatible source but has not been
certified as a production rollback. Browser dashboard inspection was stopped
because the computer-use safety check could not verify the browser URL.
GitHub's main-protection query returned 404; protection status is undetermined.

**INCOMPLETE, full-feature configuration:** the release includes all existing
chat/temporary-room/file/call/screen features, developer portal, SDK, subscriptions,
billing and the separate bot. No feature disablement closes a release gate.
Both website and signaling need `MUVLK_INTEGRATION_ENABLED=1`; the website needs
the exact HTTPS `MUVLK_INTEGRATION_CONTROL_ORIGIN`, and signaling needs its
reviewed application registry. Optional persistent SDK ciphertext history uses
developer-owned PostgreSQL/MongoDB adapters, separate from the nine shared-state
documents; confirm its actual backend, authorization, retention and cursor-key
recovery. Standard chat remains database-free. Verify authenticated TURN and
public-NAT media before full release; no production TURN hostname was found in
the available local website configuration.

**BLOCKED, existing-key selection:** the locally verified Supabase configuration
was created for synthetic staging and has its own storage/session roots. The
local application's bot-settings session root differs. An import must not
silently substitute either root or imply historical records were migrated.
The requested private Vercel import was prepared outside Git with owner/SYSTEM
permissions, runtime credentials and portable verified-CA configuration. Its
sanitized validation marks key-source selection and production TURN as missing;
it is not yet a complete deployment configuration. No database connection,
real-record decryption, credential rotation or Vercel change was performed.

**INCOMPLETE, resource selection:** no actual production destination or durable
bot/backup host has been identified. Published pricing checked on 2026-11-02:
[Supabase Pro](https://supabase.com/pricing) starts at USD 25/month and includes
seven-day daily backups; extra project compute can add cost. It does not replace
independent encrypted backups and key recovery. [Vercel Pro](https://vercel.com/docs/plans/pro-plan)
lists USD 20/month platform pricing; [Hobby](https://vercel.com/docs/plans/hobby)
is limited to personal non-commercial use. The user's university project needs
its actual use/plan assessed, not an assumed paid upgrade. [R2](https://developers.cloudflare.com/r2/pricing/)
is one storage option (standard USD 0.015/GB-month plus requests, free allowances
apply), but the backup worker's generic HTTPS contract requires a reviewed
adapter/gateway for S3-compatible storage. Render durable-host pricing was not
verified. No resource was provisioned and no paid choice is approved.

The exact next production step remains selection of the existing project,
durable destination and independent key custodians, followed by approval of
the concrete backup/empty-target rehearsal. Historical source authority and
missing bot inbox must then be reconciled. Section 8 remains the single cutover
sequence; substitute the final reviewed hash only after those gates close.
Do not request unconditional main/deployment approval against unresolved targets.

Repository: https://github.com/ItSheikhSalman/aethera-chat

Branch: `integration/signaling-bot-monorepo`.

**VERIFIED engineering RC:**
[`0cd28fec2513052cec44a17a98203c31b5df571a`](https://github.com/ItSheikhSalman/aethera-chat/commit/0cd28fec2513052cec44a17a98203c31b5df571a).
It follows the recovered and remotely verified
[`8b78b78098a857a0031c3d8c7b4ad587b5ed1df9`](https://github.com/ItSheikhSalman/aethera-chat/commit/8b78b78098a857a0031c3d8c7b4ad587b5ed1df9).
The original subsequent publication commit changes only this handoff and
`CONTINUE_HERE.md`; application/source behavior is exactly the engineering RC.

The exact final publication hash and GitHub URL are recorded in the publishing
response and local `artifacts/blocker-resolution-resumed-20261102/publication-result.json`.
Resolve this document's own commit and compare it with the remote branch:

```text
git log -1 --format=%H -- docs/MUVLK_FINAL_PRODUCTION_HANDOFF.md
git ls-remote origin refs/heads/integration/signaling-bot-monorepo
git diff --name-only 8b78b78098a857a0031c3d8c7b4ad587b5ed1df9 HEAD
```

The 36-file engineering commit contains the following intended changes; the
last command provides the exact publication manifest including the two handoff files.

| Files | Change |
| --- | --- |
| Bot stateGuard/stateRecovery/protectedFiles/recover-state and recovery/reliability tests | Bounded authenticated offline recovery, strict private copies, preserved ledger/inbox, large-session profile |
| `scripts/state/backup-job.mjs`, `transfer.mjs`, backup tests and `infra/backup/` | Encrypted verified read-back, bounded snapshots, policy/identity checks, scheduling/retention/monitor templates |
| `scripts/state/inventory.mjs` and inventory tests | Read-only historical candidates and explicitly gated synthetic authentication/reconciliation |
| Consumer audit/test scripts and Nitro package/lock files | Private aggregate consumer checks; compatible glob/minimatch fixes |
| SDK build script and standalone bot Blueprints | Root-directory build fix; require existing bot encryption root |
| `.gitignore`, source scanner/tests and release CI | Exclude backups/receipts/locks; run the new recovery checks |
| Three operating guides, Nitro plan and release checklist | Exact recovery/history/consumer procedures and evidence limits |

Preserve these remote references, verified before work and checked again at publication:

| Reference | Expected unchanged commit |
| --- | --- |
| Website main | `ccd0cb7678ac12d9a44fa7f6c0890a042e6d7e64` |
| Phase 5 | `3be0e4220618e2351e529badccbe49cbc2b8eb4e` |
| Original bot repository main | `1fd75c8c9e4b0729d9092c8dd78b105a8339001d` |

The unrelated `.max/project-context.json` and `hpke-reference.tmp.md` remain
local and retain their recorded hashes. Original private state, backups, keys,
sessions and journals are excluded. Source snapshots exist under
`artifacts/blocker-resolution-20261102` and
`artifacts/blocker-resolution-resumed-20261102`. Only test-generated tracked
Nitro output that was clean before testing was restored to its prior contents.

## 2. Actual test evidence

All new tests use isolated synthetic state. Evidence is under
`artifacts/blocker-resolution-resumed-20261102`, with linked child-suite directories.

| Classification | Actual result |
| --- | --- |
| VERIFIED | Final bot recovery: 14/14, including 12,302 encrypted fixture records, 16,385-entry refusal, byte/path/link/tamper bounds, private ACLs, two-process lease, restart and missing-inbox refusal |
| VERIFIED | Bot/runtime/combined/startup checks: 30/30; final changed-guard retry passes |
| VERIFIED | Backup worker: 6/6, encrypted upload/read-back, corruption/missing-key refusal, retention, worker lock and database identity pinning |
| VERIFIED | Inventory: 10 assertions; default no decryption, explicit authentication gate and missing/corrupt-state reconciliation |
| VERIFIED | PostgreSQL configuration: 10/10; offline transfer/reconciliation: 22 checks |
| VERIFIED | Real local PostgreSQL: 24 checks plus seven history checks, including TLS, grants, empty-target restore, OTP/payment races, revocation, restart and uncertain commit |
| VERIFIED | V3 cryptography: 315 passed, zero failed; all eight Phase 1-4 core suites and transport regression pass |
| VERIFIED | SDK builds from root and package directory; 24 SDK unit tests and 18 storage-server tests pass |
| VERIFIED | Billing/OTP end-to-end mocks, historical billing compatibility and website API forwarding pass |
| VERIFIED | Browser standard rooms: encrypted chat, exact 85,000-byte file, two-way video, screen replacement, repeated calls, audio-only upgrade, mismatch rejection and cleanup |
| VERIFIED | SDK browser encryption/storage/media/recovery/synchronization suites and developer/docs browser suites pass |
| VERIFIED | Documentation/OpenAPI/compiled examples: 173 checks; isolated production Next.js build passes |
| VERIFIED | Nitro offline install, node-server and Vercel preset builds, loopback HTTP/WebSocket lifecycle pass |
| VERIFIED | Final root/SDK/signaling/bot audits: zero advisories; Nitro: three low entries, zero moderate/high/critical |
| VERIFIED | Git strict full integrity and whitespace checks; source scan: 700 files, zero recognized secrets; 28 ignore probes; five scanner controls |
| VERIFIED | Remote release/shared-state CI on 4924a6e; see the latest continuation above |
| INCOMPLETE | Linux service installation, physical-device/public TURN/NAT and production capacity/recovery evidence; review any later final-commit CI |

Initial interrupted recovery attempts timed out and are retained as failures.
The resumed 12,302-record workflow passes without relaxing production bounds;
its synthetic test deadline allows the complete multi-phase verification run.
The SDK's root invocation initially failed because esbuild captured the wrong
working directory; explicit working-directory configuration fixed it and both
invocation paths passed. Earlier npm HTTPS transfer/audit failures are retained;
verified cached tarballs and a successful advisory retry resolved them without
disabling certificate validation. The all-severity Nitro audit exits nonzero
because of its three documented low entries, not a clean-audit claim.

The scan's 35 literal candidates comprise the prior reviewed 34 and one new
literal path to the default administrator-password file; no credential value is
present. This is pattern scanning and regression evidence, not an independent
security audit or a production capacity guarantee.

## 3. Supabase staging remains complete

**VERIFIED, historical disposable-staging evidence:** initialization, nine
encrypted documents, separate runtime/migrator grants, verified TLS/hostname,
Windows Time correction and the approved 34-step hosted workflow succeeded.
It performed exactly 43 workflow UPDATEs and four guarded cleanup UPDATEs,
with no real payment/message. The original encrypted state was restored and
protected final backups/journal were verified in the prior checkpoint.

Current recorded revisions are billing 19, keys 11, OTP 18 and revocations 3;
the other five documents remain 1. Final backup hash remains recorded as
`8fc313244e00e755612cc4cb0bb9617fed91b501c2cf6b205e3cdce4543a4513`.
No staging key was loaded, no staging connection/write occurred, and neither
initialization nor the one-attempt hosted workflow was repeated here. The old
revision-1 precondition is false. See `MUVLK_HOSTED_WORKFLOW_RESULT.md`.

## 4. Production backup and recovery

**RESOLVED:** bounded encrypted snapshots, authenticated verification,
off-machine transport contract/read-back, policy validation, pinned database
identity, local retention, exclusive jobs and sanitized failure reporting.
Read [production recovery operations](MUVLK_PRODUCTION_RECOVERY_OPERATIONS.md).

**INCOMPLETE:** approved production availability/pausing policy, actual protected
off-machine destination, independent existing-key recovery, restricted backup
reader/runtime/migrator roles, verified production TLS/capacity, installed
schedule, remote retention, delivered on-call alerts, numeric accepted RPO/RTO
and measured empty-target recovery/reconciliation. Proposed 15-minute cadence,
60-minute RPO, 240-minute RTO and 30-day retention are unapproved examples.
Local backups and systemd templates do not establish production durability.

**BLOCKED:** installing jobs, uploading real data, provisioning paid resources,
changing provider settings or restoring production until the concrete resources
and actions are approved. No new staging setup or credentials are needed.

## 5. Historical billing/account state

**VERIFIED:** three local nonempty `muvlk-store-v1` documents:
`api_keys`, `billing`, `rooms`. Six required stores are absent locally:
`bot_events`, `bot_orders`, `bot_sessions`, `otp`, `revoked_sessions`,
`room_limits`. Envelope hashes/metadata were inventoried without decryption.
The old main and current local source both use `MUVLK_DATA_DIR` or working
directory `data/`; hosted current code refuses filesystem fallback.

**INCOMPLETE:** authoritative writer/location, record counts/ownership,
payment cutoff, missing-store decisions and migration necessity. Local files
cannot be classified as fixtures or production merely from their presence.
Read [historical inventory](MUVLK_HISTORICAL_STATE_INVENTORY.md) for exact
Vercel/Render deployment, working-directory, volume, env-provenance and writer
evidence required. **BLOCKED:** decrypting/migrating/resetting real records until
the authoritative offline source and that access/action are explicitly approved.

## 6. WhatsApp recovery

**RESOLVED:** an explicit 16,384-entry profile with independent byte/path/time
bounds, authenticated existing-format recovery, protected new destinations,
source preservation, required ledger/inbox, uncertain holds and exclusive lease.
Read [bounded bot recovery](MUVLK_BOT_BOUNDED_RECOVERY.md).

**VERIFIED, metadata only:** 12,301 auth files, 1,920,709 bytes total, maximum
42,489 bytes, credentials file present, zero unsafe/linked/duplicate paths.
The real auth portion fits the profile. Its original directory still inherits
11 ACL entries; no ACL, auth file or key was changed, read as plaintext or copied.
The default event inbox is absent; the new guard refuses to silently initialize it.

**INCOMPLETE:** actual cryptographic/pairing validity, authoritative inbox/ledger
history, approved protected durable destination, independently recoverable bot
backup and proof the prior bot instance has stopped. File leases protect one
shared volume, not separate cloned volumes. **BLOCKED:** certifying the whole
real candidate, reconnecting, pairing or sending. Resolve the missing-inbox
history and authorize an offline authenticated copy before a controlled restore.
The standalone Blueprints now require the existing auth root rather than a newly
generated secret; the bot remains separate from Render Free signaling.

## 7. Nitro and hosting disposition

**RESOLVED:** glob/minimatch overrides remove the moderate dependency entries;
builds and local legacy compatibility pass. **INCOMPLETE:** three low affected
packages from one deepmerge build-time advisory (no compatible upstream patch
found). The inspected call uses static build defaults. This does not fix Nitro's
caller-supplied rendezvous authority or certify it as supported signaling.

**VERIFIED:** official website source uses Render `wss://muvlk.onrender.com/v1`,
with no active Nitro reference. Fresh public checks at 13:50 UTC on 2026-11-02:
website `/chat` 200, Render `/healthz` 200/ok, Nitro `/health` 200/ok.
Website CSP permits Render and excludes Nitro. Website `/api/healthz` is still
404 on the old deployment; the candidate route is built/tested locally.

**INCOMPLETE:** complete consumer/log window and owned integration inventory.
The new aggregate consumer checker never treats empty logs as proof of absence.
**BLOCKED:** disabling access/builds or retiring Nitro until consumers and the
reversible action are approved. See [Nitro plan](NITRO_RETIREMENT_PLAN.md).

**VERIFIED, source only:** Vercel website configuration builds Next.js; Render
Blueprint remains signaling-only with `npm ci`, `npm start`, health `/healthz`
and socket `/v1`. Existing origins/TURN, SDK grants, subscriptions, API-key
quotas, revocations and V3 behavior are preserved and regression-tested.
Database URL, storage/session roots and bridge secrets are server-only. Use
transaction pooler mode and a reviewed per-instance pool cap, normally one.
Keep operator migration/backup credentials off the website. Preserve the actual
existing roots, production origins and authenticated TURN policy at cutover.

**INCOMPLETE, provider settings:** previously recorded projects track main:
Vercel website root `./`, Render root `services/signaling-server`, legacy
Vercel root `services/vercel-signaling`. Effective production branch, build
overrides, auto-deploy/preview/promotion rules, env scopes, deployment/rollback
IDs and release CI require current authenticated evidence. This session's
computer-use inventory returned no browser access host, so no dashboard setting
was newly verified. Public health cannot establish those provider settings.

## 8. Controlled final main push and deployment

The following is a prepared procedure, **not executed or authorized now**:

1. Close the production target/availability/backup/key/RPO/RTO gates, reconcile
   authoritative history and complete the approved empty-target recovery drill.
   Record backup IDs, source digests, cutoff and role/TLS/capacity evidence.
2. Authenticate the bot's authoritative source and resolve missing-inbox history, durable recovery and sole-instance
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

## 10. Only remaining external resources and approvals

- **BLOCKED:** approved production availability/capacity/retention/RPO/RTO,
  off-machine storage and independent key recovery; actual grants/TLS, installed
  schedule, delivered alerts and measured empty-target recovery.
- **BLOCKED:** authoritative historical website/bot source and missing-store
  decisions, including the absent inbox; approval to authenticate/reconcile an
  offline copy and then migrate the exact reviewed source digest.
- **BLOCKED:** durable protected bot destination, independent recovery and proof
  of one writer; separate approval before any reconnect, pairing or real send.
- **BLOCKED:** Nitro consumer/alias/log evidence and approved reversible
  retirement/isolation or separately scoped supported-consumer migration. Its
  remaining low advisory and unsupported admission model are explicit risks.
- **BLOCKED:** current hosting/env/trigger evidence, actual compatible deployment
  and rollback IDs, final-commit CI review, and explicit approval of the exact
  main push, migration/writer freeze and production rollout.

The source work is checkpointed for that controlled release. No repetition of
staging initialization, the completed hosted workflow, clock repair or Phase 1-5
development is required to close these external gates.
