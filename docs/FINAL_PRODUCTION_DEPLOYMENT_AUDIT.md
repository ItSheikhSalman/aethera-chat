# Final production deployment audit

> Archived provider observations: preview URLs, Nitro endpoints and recorded deployment hashes below are historical evidence, not current production configuration. Use [canonical production origins](PRODUCTION_ORIGINS.md). This record does not authorize enabling Nitro or changing services.

Date: 2026-11-01. **INFERRED release decision: a production main push is not
currently safe.** Git can fast-forward, and the local application regression
suites pass, but the deployed billing architecture needs durable shared state
and the legacy Nitro project needs an explicit production disposition.

Classification applies to findings, not confidence in marketing claims:

- **VERIFIED:** observed source, command/probe result, provider documentation,
  or the hosting settings explicitly verified and supplied by the user.
- **INFERRED:** a consequence or recommendation supported by that evidence.
- **UNKNOWN:** cannot be established from source or safe public probes.

## 1. Git checkpoint and preservation

| Classification | Finding |
| --- | --- |
| VERIFIED | Repository: https://github.com/ItSheikhSalman/aethera-chat |
| VERIFIED | Local and fetched remote integration branch: `integration/signaling-bot-monorepo` at `da21d9a17010e4398e4bb923ec1d27bca7753159` |
| VERIFIED | Remote main: `ccd0cb7678ac12d9a44fa7f6c0890a042e6d7e64`; it is an ancestor of the source checkpoint |
| VERIFIED | Phase 5 recovery branch: `3be0e4220618e2351e529badccbe49cbc2b8eb4e`; unchanged |
| VERIFIED | Original bot repository remains separate at its previously verified `1fd75c8c9e4b0729d9092c8dd78b105a8339001d`; no changes were made there |
| VERIFIED | Unrelated `.max/project-context.json` and `hpke-reference.tmp.md` were present initially and are preserved outside the intended changes |
| VERIFIED | Pre-edit snapshot: `artifacts/workspace-snapshots/production-audit-i9NkGy`, 634 source/local files, hashes and index/working patches; repeated hashes found no concurrent source changes |
| VERIFIED | This audit did not push, commit, deploy, alter hosting settings, purchase resources, change secrets, or read/write real billing records |

**VERIFIED:** the inspected/published source is the commit above. The new report,
continuation update and diagnostic safety fix described below are local audit
changes, not a new published release. The existing local website preview was
left running. No V3, SDK, isolated-interface, storage-adapter or billing
implementation was rewritten.

## 2. Accepted hosting configuration

**VERIFIED (user-supplied dashboard observations):** these facts supersede older
reports that marked project roots/branches unknown. They were not independently
re-read from dashboards during this audit, and no contradictory evidence was
observed. No repeated dashboard-access attempt or configuration question was made.

| Classification | Setting | Website Vercel | Legacy Vercel | Main signaling Render |
| --- | --- | --- | --- | --- |
| VERIFIED | Project/service | `muvlk` | `vercel-signaling` | `muvlk` |
| VERIFIED | Repository | `ItSheikhSalman/aethera-chat` | Same | Same |
| VERIFIED | Production/source branch | `main` | `main` | `main` |
| VERIFIED | Root | `./` | `services/vercel-signaling` | `services/signaling-server` |
| VERIFIED | Framework/runtime | Next.js, Node 24.x | Nitro, Node 24.x | Node service; source package entry is `server.js` |
| VERIFIED | Domain | `muvlk.vercel.app` | `muvlk-signaling.vercel.app` | `muvlk.onrender.com` |
| VERIFIED | Build settings supplied | Next.js defaults | Framework Nitro; custom command not supplied | Actual configured build: `npm install` |
| VERIFIED | Region supplied | Not specified | Not specified | Virginia / US East |

**VERIFIED source/configuration difference:** `render.yaml` recommends `npm ci`,
`npm start`, Node 24, `/healthz`, and a signaling-only Free service. The dashboard
build command supplied by the user is `npm install`. The Blueprint does not
override that observed fact. **INFERRED recommendation:** switch to `npm ci` in
a separately approved configuration change after staging validation, to use the
checked-in service lockfile reproducibly. No setting was changed here.

**UNKNOWN:** actual Render start command, instance plan/resource allocation and
auto-deploy/ignore-build toggles were not supplied. The public service responds
on the expected paths. These omissions do not require re-confirming the known
repository, branch, region or root.

### Source deployment entry points and environment contracts

| Classification | Component | Verified source contract; production values were not inspected |
| --- | --- | --- |
| VERIFIED | Website signaling | `NEXT_PUBLIC_SIGNALING_URL` chooses the socket; `NEXT_PUBLIC_MUVLK_SIGNALING_ORIGIN` supplies the CSP fallback origin |
| VERIFIED | Render listener | `npm start` runs `node server.js`; `PORT` takes precedence over `SIGNALING_PORT`; production defaults bind `0.0.0.0` unless `SIGNALING_HOST` overrides it |
| VERIFIED | Render admission | `ALLOWED_ORIGINS`, `TRUST_PROXY`, `MUVLK_INTEGRATION_ENABLED`, `MUVLK_INTEGRATION_APPLICATIONS`; the registry is server-only and integration is optional |
| VERIFIED | Relay credentials | `TURN_HOST`, `TURN_SHARED_SECRET`, `TURN_CREDENTIAL_TTL_SECONDS`, `TURN_REALM`; the shared secret is server-only |
| VERIFIED | Optional combined entry | `npm run start:combined` runs `combined.mjs`; bot startup requires `MUVLK_BOT_ENABLED=1` plus persistent-state validation; normal `npm start` does not load it |
| VERIFIED | Combined bot state | `MUVLK_BOT_STATE_DIR`, `MUVLK_BOT_STORAGE_POLICY`, `MUVLK_BILLING_DURABILITY_CONFIRMED`, `WHATSAPP_STATE_SECRET`, `WHATSAPP_HEALTH_TOKEN`; flags alone are not evidence of actual durable storage |

**VERIFIED:** combined source adds `/health` and token-protected `/bot/health`
with an allowlist of sanitized fields. Existing bot administration/bridge paths
are mounted under `/bot` with their authentication retained. There is no
`/bot/webhook` Cloud API endpoint; the bot uses Baileys. These optional routes
are not enabled by the signaling-only Render start command.

**VERIFIED:** the signaling server removes connections with stale application
heartbeats after 60 seconds, checking every 30 seconds. This is socket liveness,
not an external self-ping. `.github/workflows/keep-alive.yml` now has only manual
`workflow_dispatch` diagnostics, no scheduled anti-sleep traffic. The optional
bot monitor defaults to 300000 ms and cannot wake a sleeping instance.
**INFERRED:** the release must preserve those distinctions; it does not promise
continuous Free-plan availability.

## 3. Actual website signaling dependency

| Classification | Evidence | Result |
| --- | --- | --- |
| VERIFIED | Current public chat-route JavaScript | Embeds `wss://muvlk.onrender.com/v1` as its signaling URL |
| VERIFIED | Public website CSP on `/` and `/chat` | `connect-src` allows the Render WSS origin and the website's own WSS origin; it does not allow the Nitro hostname |
| VERIFIED | Source `src/lib/peer.js` | Uses `NEXT_PUBLIC_SIGNALING_URL`; fallback is local `:8080/v1` or same-host `/v1`, not the Nitro domain |
| VERIFIED | `.env.production` | Public endpoint variables select Render; these two entries are public configuration, not secret credentials |
| VERIFIED | `src/middleware.js` | Derives the CSP signaling origin from `NEXT_PUBLIC_SIGNALING_URL`, otherwise `NEXT_PUBLIC_MUVLK_SIGNALING_ORIGIN`/Render default |
| VERIFIED | `vercel.json` and `next.config.mjs` | No signaling rewrite/proxy to Nitro is configured; existing headers remain |
| INFERRED | Combined source, compiled bundle and CSP evidence | Fresh official website clients use Render; Nitro is not required by the inspected current website path |
| UNKNOWN | Older cached clients, external integrations and historical consumers | Public bundles and a single handshake cannot establish that nobody uses Nitro |

**VERIFIED:** the exact public bundle inspected was
`https://muvlk.vercel.app/_next/static/chunks/app/chat/%5BroomId%5D/page-7e224e089bbb9191.js`,
SHA-256 `b71a67c1d3ee25e8a83aa37713240b24a2c5fe0eefc39662741ddaa7662c99f4`.
It contains the direct assignment of the Render URL before constructing the
signaling client. The source adds a fixed public demo query marker; it does
not put a developer secret in this URL.

**VERIFIED:** HTML and linked JavaScript were fetched without executing the
page. The synthetic route path was used only to obtain the shared public chat
bundle; no room was created/joined and no user account was accessed.
Evidence: `artifacts/production-room-bundle-Zsfii1/result.json` and
`artifacts/production-public-audit-NX9cFp/result.json`.

### Public read-only probes

**VERIFIED at the recorded probe time, 2026-11-01:** these are reachability
observations, not room authorization, uptime or loaded-capacity certification.

| Classification | Endpoint | Observed result |
| --- | --- | --- |
| VERIFIED | `https://muvlk.vercel.app/` and `/chat` | HTTP 200 |
| VERIFIED | `https://muvlk.onrender.com/healthz` | HTTP 200, `status: ok` |
| VERIFIED | `wss://muvlk.onrender.com/v1` | Upgrade opened; closed without sending application messages |
| VERIFIED | `https://muvlk.onrender.com/health` | HTTP 404; combined alias is not present in this probe |
| VERIFIED | `https://muvlk-signaling.vercel.app/health` | HTTP 200, `service: muvlk-nitro-signaling` |
| VERIFIED | Nitro `/api/signal`, ordinary HTTP GET | HTTP 426 |
| VERIFIED | `wss://muvlk-signaling.vercel.app/api/signal`, Upgrade with website origin | HTTP 426; WebSocket did not open |

**INFERRED:** Nitro is publicly deployed but did not provide a working socket
for this handshake. HTTP health success does not prove signaling success.
**UNKNOWN:** the precise cause of its rejected upgrade requires deployment logs
and effective runtime configuration; no probing of unauthorized rooms was done.

## 4. Nitro vulnerability, compatibility and retirement assessment

**VERIFIED:** fresh `npm --prefix services/vercel-signaling audit --json` exits
1 with 13 affected packages: 2 high, 8 moderate, 3 low. High-severity packages
are `node-forge` and `source-map-js`. Other findings involve glob/minimatch,
deepmerge and dependent packages. Counts are affected package entries, not
unique advisories. Evidence:
`artifacts/final-checkpoint-audit-fnNW60/services-vercel-signaling.log`.

**VERIFIED:** published versions queried during the audit were `node-forge`
1.4.2, `source-map-js` 1.2.2, `glob` 14.0.3, `minimatch` 11.0.3, `nitropack`
2.13.5, and `nitro` 3.0.261029-rc. The latest queried `deepmerge` remained 4.3.1.
**INFERRED:** these are candidate remediation inputs, not a tested compatible
lockfile. Root overrides do not fix this separate package. A force-fix or
major transitive override could break Nitro tooling and is not approved here.

**VERIFIED source findings:** `services/vercel-signaling/routes/api/signal.js`
accepts supplied peer/rendezvous IDs, subscribes without the supported room/grant
authority, and can publish a supplied rendezvous without checking joined
membership. It lacks the verified `/v1` admission, application/device grant,
revocation and namespace behavior. Its JSON interface is not interchangeable
with the authenticated signaling protocol merely by changing an endpoint URL.

**VERIFIED runtime evidence:** the retained generated build declares
`node-server`; that runtime attaches an HTTP server upgrade handler. The installed
Nitro 2.13.4 Vercel entry exports an HTTP request/response listener without the
same upgrade attachment. **INFERRED:** this is a relevant adapter/version concern,
but does not by itself prove the remote build's exact configuration.

**VERIFIED provider correction:** current
[Vercel WebSocket documentation](https://vercel.com/docs/functions/websockets)
supports WebSockets with Fluid compute and documents Nitro integration. This
audit does **not** claim Vercel categorically cannot host WebSockets. The docs
also explain that individual connections are pinned to instances and shared
state is needed across instances. **UNKNOWN:** effective Fluid-compute settings
and remote Nitro adapter behavior. Source and the HTTP 426 probe still do not
establish compatibility for this deployed legacy package.

### Recommended isolation/retirement plan if unused

**INFERRED recommendation; no step below was executed:**

1. Keep the code, lockfile, domain and known-good deployment reference while
   reviewing aggregate Nitro request/upgrade logs for a representative supported
   client-retention period. Confirm owned integrations as well as the current
   website; do not export messages, customer identities or credentials.
2. Record the previous deployment ID and effective settings. After explicit
   operational approval and no dependent clients are identified, disable its
   automatic production deployments or disconnect its Git integration.
3. Separately restrict public access to the unused deployment using suitable
   deployment protection, then retire the alias when safe. Disabling Git builds
   alone leaves an already-public vulnerable deployment reachable.
4. Preserve source/history and rollback instructions. Do not silently redirect
   legacy WebSocket clients to `/v1`; their protocol/authentication must be migrated.

### Minimum work if it has active consumers

**INFERRED recommendation:** prefer migrating owned consumers to the existing
verified Render `/v1` service with its actual authentication/protocol. If Nitro
must remain, update the independent dependency tree to patched compatible
resolutions, address remaining deepmerge/upstream findings, verify the supported
Vercel upgrade adapter, and implement equivalent admission/authorization and
revocation before treating it as production-compatible.

**INFERRED required acceptance tests:** Origin/authentication failures, host and
room authority, cross-room/application/device isolation, revoked/expired grants,
size/rate limits, JSON/binary routing as required by each client, real Vercel
upgrade/reconnect, cross-instance discovery and state, concurrent load, and
shutdown/redeployment. Passing npm audit alone would not resolve these gaps.

## 5. Billing, accounts, OTP and bot state

### What is actually persisted

| Classification | State | Current implementation and consequence |
| --- | --- | --- |
| VERIFIED | Orders, manual payment references, subscriptions, audit entries, website WhatsApp outbox | `billing.json`, encrypted through `store.js`; related approval/subscription/outbox changes share one local document mutation |
| VERIFIED | API keys | `api_keys.json`; stores key hashes, status and metadata inside the encrypted store |
| VERIFIED | Account identity | No separate mandatory user table in the current flow; authenticated WhatsApp identity is carried in an encrypted seven-day session cookie |
| VERIFIED | Logout/session revocation | `revoked_sessions.json`; persistent token hashes/expiry are required for revocation to survive restarts |
| VERIFIED | OTPs and OTP attempt/issuance limits | Process-local maps in `whatsappAuth.js`, ten-minute expiry; not a shared durable backend |
| VERIFIED | Website bot-event deduplication and per-sender counters | Process-local maps in `/api/wa/webhook`; not cross-instance deduplication |
| VERIFIED | Room directory/control records | Encrypted `rooms.json` plus process-local cache; room expiry remains session based and this is not persistent message history |
| VERIFIED | Retained old bot modules | `bot_sessions`/`bot_orders` helpers exist, but the active current command engine handles OTP and review commands through `engine.js`; unused helpers must not be mistaken for a replacement backend |
| VERIFIED | Standalone bot | Baileys WhatsApp Web, local encrypted pairing/auth state, settings, durable inbox and notification-delivery ledger; no Cloud API webhook was introduced |

**VERIFIED:** the storage root is `MUVLK_DATA_DIR` or `<cwd>/data`. Records use
the existing `muvlk-store-v1` AES-256-GCM envelope, store-name AAD and derived
storage key. `MUVLK_STORAGE_SECRET` takes precedence; otherwise the existing
session-secret setting supplies the root. No value was inspected or printed.

**VERIFIED:** new file writes use exclusive UUID temporary files, file fsync,
rename, and non-Windows directory fsync. Empty/corrupt/authentication-failed
records are rejected. Locks are process-local. Unique temporary names do not
make multiple processes' read-modify-write transactions safe.

### Vercel durability decision

**VERIFIED provider fact:** [Vercel runtimes documentation](https://vercel.com/docs/functions/runtimes)
states: "Read-only filesystem with writable /tmp scratch space up to 500 MB."
Fetched evidence: `artifacts/vercel-runtimes.html` and
`artifacts/vercel-platform-evidence.json`. The verified website configuration
deploys Next.js handlers to Vercel; no external storage adapter or proxy is
present in the reviewed application paths.

**INFERRED, critical:** the current file-based billing architecture is not a
durable Vercel deployment. Default project-directory writes may fail; changing
the path to `/tmp` would provide scratch storage, not durable shared records.
Fsync, larger instances and warm-process caching cannot turn that scratch space
into a transactional shared store. This is an architectural finding, not another
request to re-confirm the supplied website hosting settings.

**VERIFIED synthetic failure evidence:** a code issued and consumed in one
process succeeds; a second process cannot validate another code issued by the
first. `artifacts/otp-boundary-3ePETk/result.json` records that boundary without
real messages. **INFERRED:** scaling, separate function instances or a restart
can break OTP verification and reset local rate/deduplication state.

**VERIFIED compatibility tests:** `test-billing-store-compatibility.mjs` passes
old-write/new-read, new-write/old-read, fresh-process reading, wrong-key rejection,
missing/empty/corrupt files and injected pre-rename flush failure. Evidence:
`artifacts/billing-store-compatibility-gZvTFS/result.json`. **UNKNOWN:** Linux
directory-fsync behavior on a future chosen mount; no real production filesystem
was written to test it. A failure after rename can leave an uncertain committed
write and must be reconciled rather than blindly retried.

**UNKNOWN:** whether real historical records currently exist in backups or
transient deployed instances, their completeness, and the bot's actual durable
host/state volume. No customer/payment records were accessed. No data loss is
asserted solely from the incompatible architecture.

## 6. Smallest safe durable replacement and migration

**INFERRED recommendation keeping the verified Vercel website:** use one approved
durable PostgreSQL backend for the website's shared state. Start with encrypted
documents keyed by store name rather than redesigning all billing entities.
This preserves the existing payloads and encryption format while moving
concurrency/commit durability to the database. No database was provisioned and
this adapter is **not implemented** by this audit.

**INFERRED minimal implementation contract:**

1. A table with unique store name, revision, encrypted envelope and update time;
   retain nonce/tag/ciphertext and the existing effective storage key/AAD. Use
   TLS, a least-privileged server-side role and bounded connection pooling.
2. Async reads and transactions replacing synchronous `readStore`/`updateStore`.
   Initialize missing rows safely, lock the row before reading/mutating it, and
   commit the updated encrypted envelope atomically. Failed/ambiguous commits
   require idempotency checks before retry. No network sends inside retryable
   database callbacks.
3. Keep payment approval, subscription, audit and notification intent in the
   same billing transaction. Enforce unique payment/event IDs. Make outbox
   claiming/leases/ACK tracking transactional; external delivery remains
   potentially uncertain, not magically exactly once.
4. Move OTP verifier/expiry, atomic one-use consumption, issuance/attempt budgets,
   bot-event deduplication and revocations to shared state. Use a server-keyed
   verifier for short OTPs; do not store plaintext codes in logs or backups.
5. Update and await all synchronous callers: billing/manual billing, API keys,
   session/developer-session helpers, outbox, active API handlers and the room
   directory. Entitlement/key-quota checks spanning stores need one transaction
   with deterministic locking; separate document locks are insufficient.
6. Retain room TTL and optional integration storage semantics. This is shared
   authorization/control state, not a mandatory message-history database for
   standard Muvlk. The SDK ciphertext adapters are not a drop-in billing adapter.

**INFERRED alternative with less application refactoring:** move the whole
stateful Next.js runtime to an already-approved, single-process Node host with
a protected persistent volume, keeping exactly one billing writer and bot.
That changes the verified hosting architecture and requires approval; do not
assume Render Free can provide the required disk or availability. No host move,
purchase or paid recommendation was silently applied.

### Exact backup/migration requirements

**INFERRED release procedure; not executed:**

1. Agree a maintenance/cutover window and inventory every authoritative store,
   effective key identifier, provider payment reference and bot ledger. Preserve
   secrets through the existing secret manager, not a repository export.
2. Stop/drain billing and bot writers before taking a consistent protected
   snapshot. Export records only through an approved operator path. Record file
   hashes, schema/envelope versions, record counts and a cutoff timestamp.
3. Restore to separate staging storage. Validate hashes and authenticated
   decryption on the copy; preserve valid encrypted envelopes. Legacy plaintext
   auto-upgrade must operate on the copy, not the original evidence.
4. Import transactionally with explicit conflict/duplicate handling. Reconcile
   orders/subscriptions, API-key state, revocations, payment review IDs, inbox
   uncertainty and pending/ACKed notifications. Do not infer payment from chat
   delivery or restore fabricated empty defaults over missing records.
5. Run multi-process concurrency, OTP cross-instance consume/replay, duplicate
   approval, lost-response/unknown-commit, outbox restart, network/database
   outage, permissions, backup restoration and provider-supported failover tests.
6. Require encrypted backups, documented key recovery, retention, monitored
   backup jobs and a tested restore. Set recovery-point/time objectives and
   confirm the selected service meets them; no free/paid plan is assumed.
7. Cut over one writer set only after approval. Keep sends paused until uncertain
   deliveries are reconciled. Verify account, billing, key, OTP, room and bot
   behavior before resuming normal activity. Reissue OTPs instead of migrating
   ephemeral active codes as long-lived credentials.

## 7. Fresh release preflight results

**VERIFIED:** tests ran against source `da21d9a...` with Node 24.16.0/npm 11.13.0,
Windows and loopback Chrome/Chromium, synthetic capture and test-only billing/
bot state. No real payment or WhatsApp notification was triggered. The sole
source-code change during this audit affects an unused diagnostic and was
checked separately after the application suites.

| Classification | Command | Actual result |
| --- | --- | --- |
| VERIFIED | `git fetch origin`; remote refs; `git merge-base --is-ancestor origin/main HEAD` | PASS; exact integration head confirmed; clean fast-forward ancestry |
| VERIFIED | `git fsck --full --no-reflogs` | PASS; existing dangling objects preserved |
| VERIFIED | `git diff --check origin/main HEAD` and working-tree release diff | PASS |
| VERIFIED | `node scripts/audit-source-checkpoint.mjs` | PASS; 633 committed files, no unresolved recognized credential findings; 31 existing literal candidates previously reviewed |
| VERIFIED | Final local-change pattern scan, whitespace checks and snapshot comparison | PASS; three intended files scanned, no recognized secret findings, all other 634-file snapshot entries unchanged |
| VERIFIED | `npm run sdk:build`; `npm run test:sdk` | PASS; build and 24 unit tests |
| VERIFIED | `npm run test:storage-server` | PASS; 18 reference-adapter tests |
| VERIFIED | `npm --prefix services/signaling-server test` | PASS; 67 tests |
| VERIFIED | `node scripts/test-monorepo.mjs unit` | PASS; bot 28, combined/startup 3, documentation 173 checks |
| VERIFIED | `node scripts/test-monorepo.mjs billing` | PASS; billing/authentication flows, restart/idempotency/corrupt-state checks |
| VERIFIED | `node scripts/test-monorepo.mjs build` | PASS; Next.js production build |
| VERIFIED | `node scripts/test-integration-phase4.mjs core` | PASS; Phase 1 64, V3 315, admission 33, ratchet 32, privacy/security/file/media-failure suites |
| VERIFIED | `node scripts/test-integration-phase4.mjs browser` | PASS; Phase 2 16 groups, storage 41, media/attachments 8, recovery 3, sync 4 |
| VERIFIED | `node scripts/test-integration-phase4.mjs isolation` | PASS; build, server 31, browser 17 groups |
| VERIFIED | `node scripts/test-integration-phase4.mjs regression` | PASS; transport 222, Next API 4, standard rooms/chat/exact 85,000-byte file/video/screens/cleanup |
| VERIFIED | `node scripts/test-monorepo.mjs browser` | PASS; account/billing/key UI and 22 public portal routes, selected accessibility/search/mobile/copy/status checks |
| VERIFIED | `node scripts/test-billing-store-compatibility.mjs` | PASS; synthetic version/failure compatibility only |
| VERIFIED | `node artifacts/test-otp-process-boundary.mjs` | PASS as a negative-boundary test; confirms independent-process OTP failure, not production readiness |
| VERIFIED | `node artifacts/test-legacy-diagnostic-guard.mjs`; `node --check scripts/test_prod_rendezvous.mjs` | PASS; missing target opens zero sockets, invalid credential/query targets reject |
| VERIFIED | Root, SDK, signaling and bot `npm audit --json` | PASS; each reports zero known advisories |
| VERIFIED | Nitro `npm audit --json` | FAIL, exit 1; 13 affected packages, including 2 high |

**VERIFIED evidence manifests:**

- `artifacts/final-checkpoint-verification-wXGDQw/result.json`
- `artifacts/final-checkpoint-build-wiaQZ5/result.json`
- `artifacts/final-checkpoint-audit-fnNW60/result.json`
- `artifacts/phase5-browser-KjiAjk/result.json`
- `artifacts/production-diagnostic-guard-test.json`
- `artifacts/production-audit-local-final.json`

**VERIFIED scan limitation:** these pattern scans cover the current committed
tree and intended local changes, not every historical Git object or every possible
credential format. They are not proof that no secret has ever entered the repository.

**VERIFIED harness correction:** the first new diagnostic-guard test used a
synchronous exception assertion for an async function and failed. It was
corrected to await rejection, then passed. No application security check was
weakened. Missing local Python tooling was bypassed by parsing already-fetched
public docs in Node; this was not a product-test failure.

**VERIFIED performance/accessibility scope:** the build reports 103 kB shared
first-load JavaScript. Portal checks found no violations in the selected axe
rules across 22 routes. Local navigation timings were 301 ms `/docs`, 350 ms
`/docs/sdk`, 198 ms `/developers`. **UNKNOWN:** public load/capacity, physical
mobile and other-browser behavior, real database failover and paired-bot resource
usage; local tests are not independent certification.

## 8. Safe source-only change made

**VERIFIED:** `scripts/test_prod_rendezvous.mjs` previously defaulted to
`wss://muvlk.vercel.app/api/signal` and sent legacy room/signaling frames. The
default was stale and could cause accidental production traffic when run.
It now requires an explicit `SIGNAL_URL`, validates ws/wss syntax, rejects
credentials/query/fragment components, and sanitizes invalid-URL errors.
Comments identify it as a legacy diagnostic, not `/v1` acceptance evidence.
No live rendezvous attempt was run. Explicit targets still require an authorized
isolated test service; the validator does not establish permission by itself.

**VERIFIED:** documentation records the supplied hosting settings so future
continuations do not ask for them again. No dependency lockfile, runtime billing
behavior, production environment, deployment configuration or V3 implementation
was changed.

## 9. Exact release gates and recommended order

| Classification | Gate | Exact required resolution |
| --- | --- | --- |
| INFERRED: BLOCKING | Vercel-local billing/control files and process-local OTP state | Implement and test the shared durable backend above, or approve an appropriate stateful host; no `/tmp` workaround |
| INFERRED: BLOCKING | Legacy Nitro public deployment and same-main deployment eligibility | Determine residual consumers from aggregate evidence, then explicitly isolate/retire it or remediate its dependencies, authorization and runtime before release |
| INFERRED: BLOCKING for bot migration | Existing WhatsApp/billing state recovery | Verify protected durable state, one bot/writer, backup restore and reconciliation; keep the combined bot disabled on Free |
| INFERRED: operational release gate | Cutover/rollback readiness | Record actual successful deployment IDs, backup cutoff and recovery steps; verify staging before authorizing production |

**INFERRED main-push decision:** Git integrity/ancestry permit a normal
fast-forward, but the current production release gates do not. Do not force-push,
merge around blockers or push main during this audit. Preserve both feature
branches and the original bot repository. Prioritize durable state and the
Nitro isolation decision; do not restart Phase 1-5 implementation.

## 10. Expected deployment impact and rollback

**INFERRED from verified branch configuration:** a later main push is eligible
to update both Vercel projects and Render under their existing automatic triggers.
Nitro source need not change for a repository update to be considered for a
deployment; exact ignore-build rules/toggles are **UNKNOWN**. Render restart
disconnects signaling sockets and clears its RAM authority; reconnect and
reauthorization may interrupt active sessions. No downtime duration or complete
session continuity is claimed.

**INFERRED:** website deployment can replace function instances and invalidate
in-memory OTP/event state. Under the current architecture, filesystem state is
not a safe carry-over mechanism. The default Render entry starts signaling only;
it does not enable the optional combined bot. The old bot must remain the sole
active instance until an explicitly approved migration.

**INFERRED rollback procedure; not executed:**

1. Record successful deployment IDs for website, Nitro and Render, their source
   commits/settings and consistent protected billing/bot backup manifests.
2. Stop/drain new billing and bot workers before rollback. Keep the existing
   effective encryption secrets; do not rotate during emergency restoration.
3. Reconcile payments and notifications since the backup cutoff, including
   uncertain sends and unknown commits. Retain current validated records when
   possible; never blindly rewind invoices to pre-payment state.
4. Restore the matching code/configuration and exactly one writer. The tested
   envelope is backward readable, but a future database-backed release needs
   its own backward-compatible data/backend rollback plan. Old filesystem-only
   code cannot read a PostgreSQL table automatically.
5. Verify room creation/joining, signaling, OTP, logout revocation, subscriptions,
   API keys and outbox behavior before resuming writes/sends. Reissue expired
   OTPs; do not replay all notifications. No concurrent old/new bot instances.

## 11. Genuinely inaccessible facts

**UNKNOWN, not repeated hosting questions:**

- Aggregate Nitro consumers/traffic history, effective Fluid-compute/upgrade
  settings, auto-deploy/ignore-build rules and successful rollback deploy IDs.
- Whether a suitable approved durable database/host already exists, and the
  required recovery objectives; no resource was purchased or selected blindly.
- Location/completeness of recoverable historical billing records and keys,
  and the standalone bot's actual protected state volume/restore evidence.
- Effective production allowlist/proxy/TURN settings, Render start command and
  available resources; public health and socket opening do not reveal all of them.

**VERIFIED scope limit:** this audit deliberately avoided unavailable dashboard
tools, production secrets, customer records, real room mutations, notifications,
payments and deployment changes. These remaining facts need operator-controlled
configuration/log/backup evidence at the relevant release step; the verified
project/root/branch/domain settings above do not need to be supplied again.
