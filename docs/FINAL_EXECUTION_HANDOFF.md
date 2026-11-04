# Muvlk execution handoff

## Current private bot activation preparation

The owner verified private Supabase initialization and all 17 post-checks. Do
not rerun its SQL. The [current activation handoff](PRIVATE_BOT_ACTIVATION.md) supersedes earlier bot
provisioning, local pairing-server and developer-OTP transport descriptions.
Restricted credentials are prepared outside Git but not installed. Auth-only
pairing, whole-state encrypted backup, project-pinned Supavisor configuration
and admin-only policy are implemented and synthetically tested. No real pairing,
import, credential assignment, Render update, deployment or main push occurred.


Latest local continuation: `feature/private-bot-production-preflight` implements
the opt-in encrypted Supabase bot-state backend and the reviewed read-only
production preflight. Read `PRIVATE_BOT_PRODUCTION_PREFLIGHT.md` and its SQL
manifest before older storage-blocker notes below. The owner has completed the
read-only production catalog preflight successfully (11,015,859 database bytes,
16/60 connections, no new-resource conflicts). Empty-schema initialization and
fresh private pairing procedures are prepared in
`PRIVATE_BOT_INITIALIZATION_PROCEDURE.md` and `PRIVATE_BOT_FRESH_PAIRING.md`;
production application approval remains PENDING. The agent has not connected to
the production database or executed DDL. The legacy candidate key authenticates one encrypted
credential record, but that record is unregistered and its inbox is missing;
import/activation remains blocked. No production schema, live bot, deployment or
main update is approved. Exact current commit and sanitized results are recorded
in `artifacts/bot-production-preflight-20261104/FINAL_REPORT.md`.

Updated 2026-11-04. Canonical source is
`D:\MuvlkSecrets\muvlk-call-ui`; release work is on
`release/final-readiness`, descended from consolidation `b6fb495`.
Resolve the final candidate with `git rev-parse release/final-readiness`.
The local evidence and exact final commit are recorded in
`artifacts/final-readiness-20261104/FINAL_REPORT.md`.

## Implemented in this continuation

- The combined public listener exposes the existing `/healthz` and WebSocket
  `/v1`, plus a generic `/health` alias. It never forwards the bot dashboard,
  pairing, management or send routes. `/bot`, `/bot/*`, `/botwa`, `/v1/bot` and
  `/api/send` return 404 even with credentials.
- The existing Baileys runtime runs in one private child with no HTTP server.
  Worker errors cannot throw into signaling's JavaScript event loop. Startup
  refusal leaves signaling running. No automatic respawn clears crash leases
  or repeats uncertain sends. Graceful shutdown drains the existing stores;
  a ten-second deadline stops only the owned child and retains any unreleased
  lease. Shared service memory exhaustion remains a provider-level risk.
- Administrator `done` commands are rejected locally unless the verified
  sender is allowlisted. The website independently enforces the allowlist and
  exact payment-review context. The existing developer login/OTP flow remains
  unchanged; no new login or billing protocol was invented.
- The child needs the existing state and bridge secrets, not public control or
  health credentials. Encrypted restoration, persistent-mount validation,
  inbox, delivery ledger, outbox ACK and exclusive lease checks remain active.
  Standalone local pairing and the original bot repository remain preserved.
- Release and shared-state CI include the release branch; worker isolation,
  public-route exclusion and real command startup tests are included.

## Canonical checkout and approved cleanup

All required website, signaling, SDK, history adapters, bot, tests, assets,
documentation and deployment scripts are in the canonical monorepo. The call UI
commit `fde7846` and URL release `6c66cb6` remain ancestors. No active source copy
was recreated or erased.

Only `D:\Project\Chatting Website` and `D:\Project\Chat Website` are approved
for retirement. The owner helper at
`artifacts/project-consolidation/OWNER_CLEANUP.ps1` has default verification-only
mode and a pinned full-file manifest, independent backup/Git checks, process/
service/task checks, reparse/hardlink/stream rejection and handle-based deletion.
See its adjacent `OWNER_CLEANUP_REVIEW.md` before invoking its deletion switch.
No deletion ran in the restricted agent session. Only an owner audit reporting
both exact paths absent establishes cleanup completion.

`D:\Chatting Website` remains excluded. Its launcher PID 3408 still supervises
local signaling PID 14116 and the Next CLI/worker PIDs 17868/12660 through the
existing npm/cmd chain. These are local development services, not evidence of
an unused or stopped project. Their original start times and working directories
were read again. No process was stopped.

After separate approval, use the original terminal's normal Ctrl+C lifecycle
to stop that launcher, and close/change old Codex tooling working directories.
Confirm ports 3000/8080 are free before running `npm.cmd run dev` from canonical.
Do not kill just the Next worker: the old launcher may stop its other children.
Retiring `D:\Chatting Website` requires another exact deletion approval after
its dependencies are released and preservation is checked again.

## Production identities and developer integration

Preserve `https://muvlk.vercel.app`, `https://muvlk.onrender.com` and
`wss://muvlk.onrender.com/v1`. Browser APIs use relative URLs; backend SDK
integrations use configured origins. The corrected room examples, 19 public
guides, OpenAPI and SDK contracts remain in source. Local development URLs and
historical provider observations remain clearly distinguished.

The existing Supabase project is `muvlk-production`, ID `eurbslkwzxlluwgmwtjs`.
Do not recreate it, replay initialization, rotate encryption roots or import an
older database. Normal personal chat/media/files remain database-free. Developer
OTP, sessions, API keys, billing/quota and control-state persistence use the
existing server-side contracts. Local synthetic tests do not prove current
production database readiness or configured provider environment names.

GharWork can use [the integration guide](GHARWORK_MUVLK_INTEGRATION_GUIDE.md)
and the compiled customer/provider example immediately. The SDK is the private
checkout package, not a published npm package. Its seven application-control
operations require a server-held application secret, distinct from a console
API key. Booking membership and device enrollment stay on GharWork's backend.
Frontend code receives only device grants and public configuration. Text/media/
screen/file/history APIs and events are documented; there is no generic
integration webhook subscription endpoint. Hosted activation still needs the
exact GharWork HTTPS origins and an approved application registration. Optional
encrypted history uses its own adapter and authorization, not the website's
Supabase control documents.

## One Render Free service and remaining bot gates

Preserve the existing `muvlk` Free service and keep Auto-Deploy OFF. Do not apply
the historical paid combined-service Blueprint or create another service.
Prepared command, from the repository root after its existing service dependency
installs:

```sh
node --max-old-space-size=192 services/signaling-server/combined.mjs
```

The worker has a separate 128 MiB V8 heap cap. These limits exclude native memory
and are not a measured paired-account CPU/RSS guarantee. Signaling-only and
combined-with-refused-worker startup are exercised locally. Real paired startup
and Free resource loading remain untested without pairing/storage approval.

Keep `MUVLK_BOT_ENABLED=0`. The exact missing resource is protected durable bot
state compatible with the current mount/lease contract. Render Free's ephemeral
filesystem does not provide it. Website Supabase state or a periodic backup is
not a substitute for durable pairing/inbox/ledger writes before acknowledgments.
No speculative replacement storage adapter or paid service is added.

The old real pairing candidate also needs authoritative inbox/ledger recovery
and proof its prior writer has stopped. A separately approved fresh identity
must not silently invent an empty history for the old one. Do not pair, connect,
send WhatsApp messages or enable the worker without those separate approvals.

There is one unresolved product decision: the existing website sign-in asks
developers to obtain an OTP through WhatsApp. Making *all* WhatsApp contact
admin-only requires selecting a replacement developer login method. This
continuation removes public management and enforces administrator commands,
while preserving the current OTP flow pending that decision.

## Verification and release gates

The local report distinguishes the new bot/security/contract/build/browser runs
from unchanged-source V3, SDK, call UI and room regression evidence. The large
recovery suite uses synthetic encrypted records and the exact reviewed Windows
ACL helper inline, only for known temporary fixtures. It does not change ACL
validation or execution policy. Initial test-runner failures are retained with
the successful targeted retries.

GitHub fetch currently fails before authentication with a connection failure on
port 443. The cached `origin/main` and last reported production commit are
`773f0da`; neither is a freshly verified remote/live commit. Public website and
Render HTTPS probes also failed from this runner. Browser-host access was
unavailable, and native Computer Use stopped because it could not verify whether
the current URL was allowed. No provider settings, deployment logs or live
authentication/media flows are claimed verified.

Restore normal GitHub access using the existing owner authentication, fetch,
push the reviewed release branch, and inspect its required CI/branch protection.
Preserve any newer main changes. The two CI workflows must pass on the final
candidate before a main update/deployment is presented for approval. Never
force-push, bypass protection or merge based only on cached ancestry.

After separate website approval, verify Vercel's repository, production branch,
root/build configuration, variable names, domain, deployment commit and rollback
identifier. Verify the live room documentation and approved synthetic account/
room/media flows. Render bot activation remains a separate gate. No production
mutation is authorized by this handoff document.

DIRECT calls retain existing behavior and the owner's inter-city success report.
A selected TURN relay path is not verified; no free public-UDP host/credentials
were supplied. RELAY_ONLY continues to fail closed. Relay availability is a
network limitation, not a reason to remove working direct communication.
