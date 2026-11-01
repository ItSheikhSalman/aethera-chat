# Monorepo and Render reliability report

Date: 2026-11-01. Classification: **IMPLEMENTED AND LOCALLY TESTED; PRODUCTION
RELEASE BLOCKED**. This is not an independent security certification or an
uptime guarantee.

## Repository and workspace evidence

Main repository: https://github.com/ItSheikhSalman/aethera-chat .
Integration branch: `integration/signaling-bot-monorepo`, based on
`3be0e4220618e2351e529badccbe49cbc2b8eb4e` (Phase 5).
Remote main was verified at `ccd0cb7678ac12d9a44fa7f6c0890a042e6d7e64`.
The Phase 5 branch remains a recovery reference. The integration branch had no
remote head at the final remote inspection; no main update is performed.
The integration commit containing this report is the local review artifact;
obtain its exact hash with `git log -1 --format=%H integration/signaling-bot-monorepo`.

Original bot: https://github.com/ItSheikhSalman/aethera-whatsapp-bot .
Its current verified main/head is
`1fd75c8c9e4b0729d9092c8dd78b105a8339001d`; original checkout and repository
remain unchanged. All 26 tracked original bot files are present in the
monorepo (listed in `artifacts/monorepo-source-audit.json`). Existing integration
work was reused; no new provider, duplicate bot or billing replacement was added.

Process inspection found the existing local website/signaling preview and Codex
processes. A repeat comparison of all 614 source-file hashes found no concurrent
source changes before editing. Existing changes were preserved in the verified
snapshot `artifacts/workspace-snapshots/monorepo-resume-20261101-101949-c3011071`,
including working/index patches and a hash manifest. Ignored runtime credentials,
session directories and data were left in place, not copied into release source.
Unrelated `.max/project-context.json` and `hpke-reference.tmp.md` are excluded
from the integration commit. The original bot backup checkout is ignored.

## Live inspection

At `2026-11-01T05:45:14.153Z` (UTC), a read-only public probe observed:

| URL/path | Observed result |
| --- | --- |
| https://muvlk.onrender.com/healthz | HTTP 200, status ok |
| wss://muvlk.onrender.com/v1 | WebSocket opened with the existing website origin; no room joined |
| https://muvlk.onrender.com/health | HTTP 404 |
| https://muvlk.onrender.com/bot/health | HTTP 404 |
| https://muvlk.onrender.com/bot/webhook | HTTP 404 |

Evidence: `artifacts/monorepo-live-verification.json`. This verifies public route
behavior, not the live source commit, bot health or payment reliability.
Computer Use stopped because it could not verify whether the current browser
URL was allowed. Dashboard interaction stopped; connected Render/Vercel projects,
branches, plan, quotas, auto-deployment and rollback deploy IDs remain UNKNOWN.
Publishing is held at this unresolved deployment-impact gate. No production
configuration, secrets, DNS, databases or resources were changed.

## Implementation

| Area | Classification | Result |
| --- | --- | --- |
| Complete bot consolidation | IMPLEMENTED / TESTED | All original source/config/test files retained; original repo untouched |
| Single-port modular server | IMPLEMENTED / TESTED | Same signaling authority and /v1 upgrade handler, explicit /bot routes |
| Bot health monitoring | IMPLEMENTED / TESTED | Separate token, no private health data, 300000 ms default, one timer |
| Reconnect handling | IMPLEMENTED / TESTED | Exponential bounded retries, no duplicate retries, expired auth blocked |
| Identity readiness | IMPLEMENTED / TESTED | No send/command handling until linked-account validation succeeds |
| Inbox/delivery durability | IMPLEMENTED / TESTED | Intent before side effect, durable IDs, ACK-only retry, uncertainty held |
| Website billing durability | IMPLEMENTED / TESTED locally | Existing atomic single-writer transitions, file/directory flush, corrupt-state rejection |
| Restoration/instance lease | IMPLEMENTED / TESTED with synthetic state | Wrong-key rejection, matching backup, duplicate-instance refusal, clean restart |
| Production state migration | NOT IMPLEMENTED | No real sessions/data copied, no restore drill on hosting platform |
| Crash recovery | PARTIALLY IMPLEMENTED | Stale lock and uncertain sends require manual reconciliation; no blind restart |
| Queue archival/reconciliation UI | NOT IMPLEMENTED | Bounded ledgers fail closed at capacity; operator runbook provided |
| Distributed transactions/replicas | NOT IMPLEMENTED | One authoritative website writer and one bot required |
| Combined Render deployment | NOT IMPLEMENTED | Review example only; bot disabled and durability assertion false by default |

The previous self-HTTP anti-sleep loop is removed locally, and its GitHub cron is
manual-only. The required application PING/PONG mechanism and 30-second dead
socket sweep remain. No HTTP traffic is generated to defeat inactivity limits.
The live service/workflow is unchanged until a separately approved release.

## Tests executed

All successful results below are actual local runs. Browser tests use desktop
Chrome on loopback with synthetic media, mock accounts and no real payments or
WhatsApp sends. No new bot session was paired.

| Command | Result and evidence |
| --- | --- |
| `node scripts/test-monorepo.mjs unit` | Bot 28 tests; combined coexistence/isolation 2 tests plus production startup refusal; docs 173 checks. Latest run recorded in final evidence manifest |
| `node scripts/test-monorepo.mjs billing` | PASS; purchase/OTP/admin/key flow, fresh-process billing/outbox restore, duplicate approval, corrupt-store rejection. `artifacts/monorepo-billing-gRqQoi/result.json` |
| `node scripts/test-monorepo.mjs build` | PASS; Next production build. `artifacts/monorepo-build-A24xHd/result.json` |
| `node scripts/test-monorepo.mjs browser` | PASS; production developer billing/auth/key UI and docs navigation/search/copy/mobile/accessibility. `artifacts/monorepo-browser-un6ap3/result.json` |
| `node scripts/test-integration-phase4.mjs core` | PASS; Phase 1 64, V3 315, admission 33, ratchet 32, privacy, hardening, file and media-failure checks. `artifacts/phase4-core-pr4slZ/result.json` |
| `npm run sdk:build` and `npm run test:sdk` | PASS; SDK build and 24 unit tests. `artifacts/monorepo-sdk-build.log`, `artifacts/monorepo-sdk-unit.log` |
| `npm run test:storage-server` | PASS; 18 tests. `artifacts/monorepo-storage-unit.log` |
| `node scripts/test-integration-phase4.mjs browser` | PASS outside sandbox; Phase 2 16 groups, Phase 3 41, Phase 4 media/attachments 8, recovery 3, synchronization 4. `artifacts/phase4-browser-clj82o/result.json` |
| `node scripts/test-integration-phase4.mjs isolation` | PASS outside sandbox; 31 server tests and 17 browser groups. `artifacts/phase4-isolation-Q50Gm0/result.json` |
| `node scripts/test-integration-phase4.mjs regression` | PASS; transport 222 including real Chrome 27, Next API 4 groups, standard rooms/chat/exact 85000-byte file/video/screens/cleanup. `artifacts/phase4-regression-6FpqwK/result.json` |
| `npm --prefix services/whatsapp-bot audit --omit=dev --json` | 0 known vulnerabilities; `artifacts/monorepo-bot-dependency-audit.json` |
| `npm --prefix services/signaling-server audit --omit=dev --json` | 0 known vulnerabilities; `artifacts/monorepo-signaling-dependency-audit.json` |
| `node scripts/audit-monorepo-source.mjs` | All 26 original files present; no recognized credential patterns/private runtime files in scanned source |
| `node scripts/audit-publish-files.mjs` and `git diff --check` | Run before the local review commit; final results recorded in the release response/evidence |

Failures were retained, not reclassified: the first SDK/isolation browser runs
timed out under sandbox network restrictions; unrestricted reruns passed. An
older auth test omitted JSON Content-Type on two requests; fixing the fixture
preserved the security requirement and the full flow then passed. The initial
transport CDP connection hung, leaving test ports occupied; the first rerun hit
EADDRINUSE. Its harness now has bounded connection/command/run deadlines and
child cleanup. After stopping only the identified test processes, the complete
transport/room regression passed. A monitor negative test exposed an inconsistent
connected/recoverable state; an explicit connected-state guard fixed it.

## Security, resource and accessibility findings

Public health responses are intentionally separate from private admin status.
Existing origin/CSRF checks, hashed admin sessions, strict input sizes, rate
limits, HTTPS bridge enforcement and secret handling remain. Shared routes use
the same controls. New durable records and backups must be access-controlled;
the notification ledger contains recipient/message IDs but not message bodies.
No plaintext bot credentials or runtime state are added to Git.

The unchanged direct SDK, V3, ciphertext adapters and isolated interface remain
separate trust models. This work does not grant SDK post-quantum properties or
extend isolated text into unsupported media/storage features.

Docs browser verification covered 22 public routes with no detected violations
in the selected axe WCAG checks; this is not a full manual accessibility audit.
Local navigation durations were 374 ms for /docs, 298 ms for /docs/sdk and
238 ms for /developers in this run. They are loopback measurements, not public
latency promises. The production build reports 103 kB shared first-load JS.

Bot memory/CPU under a real paired-account sync, maximum concurrency, public
TURN/NAT/mobile networks, provider outages, real persistent-disk behavior and
forced-crash restoration are NOT TESTED. Filesystem probes are synchronous
durability gates; a hung volume/send requires operator attention. Per-IP bot
limits behind a shared proxy may group users; do not trust forwarded headers
without verified proxy sanitization.

## Hosting decision and remaining release blockers

**Combined billing bot on Render Free: unsuitable.** Official policy documents
15-minute inactivity spin-down, ephemeral filesystem, no persistent disk and
750 workspace instance hours/month. Five-minute timers cannot wake stopped
instances. Use the unchanged signaling-only Free configuration and an existing
approved durable bot host; a paid persistent example needs separate approval.

Before a release: verify both hosting dashboards and branch/preview triggers;
identify deploy IDs for rollback; prove single-writer durable website billing;
restore a consistent protected bot snapshot; stop the legacy instance; reconcile
uncertain deliveries; profile resources; test real reconnect/shutdown/rollback;
then obtain final deployment/main approval. Do not force-push or overwrite remote
changes. A deploy clears RAM signaling authority and pauses bot work; exact
downtime is unknown until measured.

Detailed commands, variables, routes, migration and rollback are in
[RENDER_DEPLOYMENT_GUIDE.md](RENDER_DEPLOYMENT_GUIDE.md) and
[WHATSAPP_BOT_INTEGRATION.md](WHATSAPP_BOT_INTEGRATION.md).

## Intended changed files

- `.github/workflows/keep-alive.yml`
- `.github/workflows/monorepo-tests.yml`
- `CONTINUE_HERE.md`
- `docs/MUVLK_MONOREPO_ARCHITECTURE.md`
- `docs/RENDER_DEPLOYMENT_GUIDE.md`
- `docs/RENDER_RELIABILITY_REPORT.md`
- `docs/SELF_HOSTING.md`
- `docs/SIGNALING_HOSTING.md`
- `docs/WHATSAPP_BOT_INTEGRATION.md`
- `package.json`
- `render-bot.yaml`
- `render-combined.example.yaml`
- `scripts/audit-monorepo-source.mjs`
- `scripts/test-monorepo.mjs`
- `scripts/test-wa-auth-flow.mjs`
- `scripts/verify-bot-restore.mjs`
- `services/signaling-server/botRoutes.mjs`
- `services/signaling-server/combined.mjs`
- `services/signaling-server/combined.test.mjs`
- `services/signaling-server/package.json`
- `services/signaling-server/server.js`
- `services/signaling-server/startup.test.mjs`
- `services/whatsapp-bot/.dockerignore`
- `services/whatsapp-bot/.env.example`
- `services/whatsapp-bot/.gitignore`
- `services/whatsapp-bot/Dockerfile`
- `services/whatsapp-bot/README.md`
- `services/whatsapp-bot/authState.mjs`
- `services/whatsapp-bot/connection.mjs`
- `services/whatsapp-bot/connection.test.mjs`
- `services/whatsapp-bot/control.mjs`
- `services/whatsapp-bot/delivery.mjs`
- `services/whatsapp-bot/durableFiles.mjs`
- `services/whatsapp-bot/inbox.mjs`
- `services/whatsapp-bot/monitor.mjs`
- `services/whatsapp-bot/package.json`
- `services/whatsapp-bot/public/control.js`
- `services/whatsapp-bot/public/index.html`
- `services/whatsapp-bot/reliability.test.mjs`
- `services/whatsapp-bot/render.yaml`
- `services/whatsapp-bot/runtime.mjs`
- `services/whatsapp-bot/runtime.test.mjs`
- `services/whatsapp-bot/server.mjs`
- `services/whatsapp-bot/settings.mjs`
- `services/whatsapp-bot/stateGuard.mjs`
- `src/lib/server/store.js`
- `src/lib/transport/tests/test_phase6_browser_e2e.mjs`
