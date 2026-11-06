# Render deployment preparation

Current final approval gates, both supported website hosting options and exact
rollback prerequisites are in `MUVLK_PRODUCTION_RELEASE_CHECKLIST.md`. Keep
existing Vercel hosting until an explicit cutover approval; the current task does
not automatically migrate the site. Use `/api/healthz` for website shared-state
readiness and `/healthz` for the separate Render signaling service.

Supabase is now the approved shared-state provider; see `SUPABASE_SHARED_STATE.md`.
`RENDER_SHARED_STATE_RELEASE.md` remains an optional alternative. Verified project/root/branch settings from the
user are recorded in `FINAL_PRODUCTION_DEPLOYMENT_AUDIT.md`; those facts supersede
the historical dashboard-unknown notes below. No production change was made.

No deployment, production environment change, DNS change, database migration or
paid resource provisioning is authorized by this source change.

## Current simple bot deployment

The November 6 owner request supersedes this guide's historical disabled-worker,
manual restore-receipt and separate-account setup below. The root Blueprint now
builds both service folders from the repository root and starts the combined
owner worker by default, without enable/disable flags. Bot and administrator may
use the same number. Follow [SIMPLE_WHATSAPP_BOT.md](SIMPLE_WHATSAPP_BOT.md) for
current commands and credentials; the older volume-based commands below are
historical and are not the Render Free setup. Provider changes are not implied
by a source edit, and a live WhatsApp connection is not established by a build.

## Existing service and verified paths

Public endpoint: `https://muvlk.onrender.com`.
Signaling: `wss://muvlk.onrender.com/v1`.
Health: `https://muvlk.onrender.com/healthz`.
The public health probe returned `status: ok` during this continuation. A
previous saved WebSocket probe opened `/v1` without joining a room. The proposed
combined `/health` alias is local implementation, not a claim that it is deployed.
The combined public listener does not expose `/bot`, `/botwa`, `/v1/bot`, pairing
or management routes. Consult the release report for actual live evidence.

The authenticated Render/Vercel dashboards could not be verified. A checked-in
Blueprint does not prove the live service's repository, root, branch, plan,
environment, auto-deploy setting or rollback availability. These are release
blockers. Keep `main`, the original bot repository and live services unchanged.

## Signaling-only Free fallback

The existing root `render.yaml` remains the default:

```text
Root directory: services/signaling-server
Runtime: Node.js 24
Build: npm ci
Start: npm start
Health: /healthz
Public listener: 0.0.0.0 and platform PORT
WebSocket: /v1
```

Preserve the exact existing ALLOWED_ORIGINS, TURN configuration, integration
registry and proxy trust settings. Do not copy local test credentials. Verify
the trusted proxy strips untrusted forwarded headers before enabling TRUST_PROXY.
Keep optional developer integration disabled unless the existing deployment
already has a reviewed registry. Standard rooms need no mandatory message DB.

## Optional combined configuration

Keep the existing single Free service and Auto-Deploy OFF. The historical
`render-combined.example.yaml` describes a paid persistent-disk configuration;
it is not the university project's deployment plan and must not be applied.
For the prepared combined command, build from the repository root so both
service folders are available. Changing the live root/build/start command still
requires separate approval:

```sh
npm --prefix services/signaling-server ci
npm --prefix services/whatsapp-bot ci --omit=dev
node --max-old-space-size=192 services/signaling-server/combined.mjs
```

Required server environment names (no secret values in source):

| Name | Purpose |
| --- | --- |
| PORT, NODE_ENV, NODE_VERSION, SIGNALING_HOST | Platform port, production, Node 24, 0.0.0.0 |
| ALLOWED_ORIGINS | Existing exact website/SDK origins |
| MUVLK_BOT_ENABLED | 0 by default; 1 only after all bot gates pass |
| MUVLK_BOT_STATE_DIR | Absolute persistent mount, e.g. /state |
| MUVLK_BOT_STORAGE_POLICY | persistent-volume |
| MUVLK_BILLING_DURABILITY_CONFIRMED | Operator assertion 1 only after website storage is verified |
| MUVLK_API_URL | HTTPS website origin; credentials and query parameters rejected |
| WHATSAPP_STATE_SECRET | Existing stable auth-encryption secret, at least 32 characters |
| WHATSAPP_BRIDGE_SECRET | Same stable private bridge secret as website, at least 32 characters |
| WHATSAPP_MONITOR_INTERVAL_MS | 300000 default |
| WHATSAPP_BOT_NUMBER, WHATSAPP_ADMIN_NUMBERS | Existing bot account and authorized payment reviewers |

Keep existing TURN_* and MUVLK_INTEGRATION_* settings when applicable. The guard
forces all bot state paths onto the approved volume. The worker opens no public
HTTP server and polls the existing authenticated website outbox. Do not configure
`WHATSAPP_BRIDGE_URL` to a removed `/bot/api/send` route. Existing standalone
control/health secrets remain preserved but are not required by the background
worker. Website deployment retains its existing Supabase configuration,
`SESSION_SECRET`, storage root, payment configuration and server-only credentials.
No database initialization or live setting changes are part of this preparation.

## Free-plan decision

Render's published Free policy, fetched 2026-11-01, documents spin-down after
15 minutes without inbound traffic (HTTP requests or existing WebSocket
messages), ephemeral files, no persistent disks and 750 workspace instance
hours per month. Outbound SMTP ports 25/465/587 are unavailable on Free; WhatsApp
uses outbound HTTPS/WebSockets, but actual account connectivity is NOT TESTED.
Provider bandwidth/build limits and restart behavior still apply.

The live service's CPU/memory allocation, quota usage, plan and auto-deploy
configuration are UNKNOWN. No loaded/paired combined memory or CPU measurement
has been performed. Baileys avoids Chromium but sync bursts, key caches and
crypto still need staging profiling. A small Node process is not evidence that
a Free instance can safely host both workloads.

**Keep the bot disabled on the existing Render Free service.** The exact missing
resource is durable bot state compatible with the existing protected-mount and
exclusive-lease contract. A Free service has no persistent disk. A website
Supabase database, source backup or storage-policy flag alone does not satisfy
that contract. No second Render service, paid host or replacement storage
architecture is introduced. Signaling remains usable while this resource and
separate pairing/activation approval are unavailable.

The combined source now isolates the bot in a child process (128 MiB V8 heap),
leaves signaling alive on bot startup failure/crash, and retains bounded retry,
inbox/outbox and lease behavior. Heap limits exclude native memory and do not
prove a paired account fits Free memory/CPU limits. Actual loaded resource use
and provider deployment remain unverified.

References: https://render.com/docs/free , https://render.com/docs/disks ,
https://render.com/docs/websocket , https://render.com/docs/deploy-hooks .

## Release and rollback sequence

1. Confirm in both hosting dashboards the connected repositories, production
   branches, Render root/build/start/health/plan/disk, Vercel production branch,
   preview behavior, auto-deploy settings and currently successful deploy IDs.
   Verify that pushing the dedicated integration branch cannot trigger production.
2. Review the local integration commit and tests, scan staged files, fetch both
   repositories again, and push only `integration/signaling-bot-monorepo` with
   a normal push after the deployment risk is resolved. Never force-push.
3. Keep Phase 5 and the original bot repository as recovery references. Validate
   room creation/joining, standard and grant-authenticated signaling, OTP,
   billing, encrypted messaging/media/files and health in isolated staging.
4. Verify durable website billing storage and a consistent restored bot volume.
   Reconcile pending/uncertain sends. Stop the old bot before starting the new
   runtime; verify there is exactly one bot and one billing writer.
5. Profile paired idle/sync/traffic memory and CPU, test outbound connectivity,
   disconnect/reconnect, SIGTERM, forced-crash lock handling and actual restoration.
   Rehearse rollback to the recorded successful deploy with protected state.
6. Report exact impact and request final approval before any main update,
   deployment or production environment change. If main diverged, stop; do not
   silently merge or force-push.

A release restarts signaling and clears RAM room/integration authority; active
clients must reconnect and integration sessions/grants may need reauthorization.
Bot notifications pause during migration. Zero downtime is not promised, and
an exact outage duration is UNKNOWN until the target is measured.

Rollback means selecting the recorded known-good deployment and its matching
configuration, stopping the new bot, draining/reconciling pending work, and
restoring a consistent billing/bot checkpoint if state changed. Do not run old
and new writers together or blindly roll billing data back after payments.
The old bot does not understand new uncertainty semantics; reconcile before
using its source against a new delivery ledger. No destructive rollback or
infrastructure command is executed by these instructions.
