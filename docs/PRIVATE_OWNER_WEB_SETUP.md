# Private owner website setup - implementation handoff

Current flow: [SIMPLE_WHATSAPP_BOT.md](SIMPLE_WHATSAPP_BOT.md). The November 6
owner request removes manual recovery receipts, extra pairing/runtime approvals
and repeated authentication for basic connection/settings actions. The older
handoff below is historical where it describes those steps.

This is an undeployed source candidate on `feature/private-admin-bot-activation`.
For the initial disabled website release, use
[PRIVATE_OWNER_WEBSITE_RELEASE.md](PRIVATE_OWNER_WEBSITE_RELEASE.md). Its disabled
release stage precedes every activation step below.
It adds `/owner/whatsapp` and authenticated `/api/owner/*` handlers. Neither route
is linked from the developer portal, SDK, public docs or sitemap. The owner
page now opens directly with a generic setup-status view when access is disabled;
when enabled it is a login shell until server authentication passes. Every response is
no-store; robots are denied indexing. Hidden navigation is not an auth boundary.

No existing private credential file, ACL, provider setting, database record or
deployment was changed. The old activation and ACL handoff artifacts remain
valid evidence; their unresolved ownership acceptance was not assumed complete.
Feature-branch publication is authorized. Live pairing, production credentials,
Render changes and activation remain outside this publication's scope.

## Implemented security boundary

- The owner's latest request selects RFC 6238 authenticator-only access for new
  website enrollments. This is single-factor authentication, not password-plus-MFA.
  Existing password/scrypt + TOTP credentials retain their original method;
  missing passwords or a request-supplied method cannot downgrade them. Developer
  sessions cannot authorize owner APIs. No fixed/default access code is shipped.
- Initial enrollment requires a privately installed random 256-bit token digest
  with at most 15 minutes remaining. Enrollment consumes the opportunity in the
  existing encrypted `bot_sessions.ownerControl` document. There is no public
  first-user-wins registration, phone-based owner selection or automatic reset.
- The browser generates its authenticator enrollment seed locally. It sends
  that seed once to the protected bootstrap endpoint. The server never returns
  a database password, state root, connection string, signing key or existing
  authenticator seed. QR enrollment is rendered locally without third parties.
- Owner sessions are random opaque tokens, stored by digest, expire in 30
  minutes and use a separate HttpOnly/Secure/SameSite=Strict `__Host-` cookie.
  Login invalidates previous owner sessions. Logout persists revocation by
  removing the session. Loss of the authenticator requires a separately
  reviewed offline recovery; this release has no bypass/reset endpoint.
- Strict configured Origin plus host-only double-submit preauth CSRF tokens;
  authenticated operations check a session-bound CSRF token. No permissive
  missing-Origin exception is used for browser writes.
- A fresh, previously unused authenticator code is required for every sensitive
  action; existing password/TOTP accounts must also supply their password.
  Its one-use 90-second ticket binds the exact action
  and normalized payload. Concurrent TOTP use is serialized in PostgreSQL.
- Authentication, bootstrap and operation budgets persist across instances.
  Authenticator-only authentication additionally allows at most 20 attempts/hour
  and 100/day, alongside the existing 8 attempts/five-minute budget. These limits
  include successful authentications and may temporarily refuse valid codes.
  Global owner authentication limits deliberately trade some availability for
  brute-force resistance. Sanitized audit history is bounded to 200 events.
- Existing billing review logic and transactions are reused. Website owner
  authorization happens before that logic; configured billing-admin membership
  remains an additional requirement. Developer WhatsApp OTP and shared billing
  are described in `WHATSAPP_DEVELOPER_WORKFLOW.md`; they do not grant owner access.

These decisions and the fail-closed cases have local security regression tests.
This is not a claim of an independent external security audit.

## One Render service, no new public management listener

`MUVLK_BOT_OWNER_CONTROL_ENABLED=1` selects a private IPC child in the existing
combined service. This replaces, rather than adds to, the legacy bot child.
The child has a 128 MiB heap and no TCP listener or forwarded stdout/stderr.
Render's signaling endpoints, authenticated WebSocket upgrades and public
`/healthz` are unchanged. The old generic local bot control server is not mounted.

The worker polls outward to the fixed website origin. A distinct 256-bit
`MUVLK_OWNER_CONTROL_SECRET` authenticates both directions with HMAC-SHA256,
direction/path/timestamp/request-nonce binding and persistent replay rejection.
The website worker API additionally requires `MUVLK_OWNER_CONTROL_ENABLED=1`;
enabling owner enrollment alone does not enable worker controls or wake requests.
Only fixed operations are accepted: verify, auth-only pair, cancel, disconnect,
and recover the already registered runtime. The website never offers arbitrary
execution, SQL, sends, state deletion, lease takeover or credential replacement.

Commands are durably marked delivered before returning them. A lost result is
ambiguous, not retried. An unresolved command requires operator reconciliation;
there is intentionally no browser button that resets it. Control-channel failure
stops the worker and drains it. A crash retains the existing nonexpiring writer
lease. Automatic child respawn is still disabled.

Idle/runtime polling is every 15 seconds; a pairing window polls every three
seconds. An authenticated, CSRF-protected Wake request can call only the fixed
public Render `/healthz`, at most once a minute, to wake the Free service. It does
not authenticate to the database or start a WhatsApp connection. Free-service
sleep/cold-start behavior is still a hosting limitation, not continuous uptime.

## Enrollment troubleshooting

The authenticated landing screen now shows one Connect WhatsApp action; technical
configuration, recovery receipts, billing and audit information are collapsed under
Advanced settings. Connect takes one action-bound fresh owner verification, checks
the database and encrypted recovery on the private worker, then opens pairing or
recovers registered state. All original release flags and recovery requirements
still apply. The 90-second command deadline covers both checks and pairing.

Owner setup now distinguishes an unregistered owner from a sign-in. An expired
or missing bootstrap shows setup guidance instead of accepting futile login
attempts. Check setup status refreshes the private CSRF cookie and reports the
remaining activation window and rate-limit cooldown without using an attempt.
Cooldowns persist in encrypted state; waiting, reloads and deployments do not
reset them. The page keeps its current QR during errors and status refreshes.
After a full page reload, a newly generated QR needs its matching Authenticator
entry. A scanned QR is not enrolled until Create owner access succeeds.

Enrollment distinguishes an invalid authenticator code only after the private
activation token has been verified. It accepts surrounding copy/paste whitespace
without changing token entropy or TOTP replay protection. An expired 15-minute
package must be replaced through the existing protected preparation procedure;
never extend its timestamp or remove an existing owner credential to retry.

## Host validation and private configuration

The earlier operator validator accepted only a lowercase, untrimmed
`label.pooler.supabase.com`. It rejects URLs and connection strings correctly,
but also rejects harmless surrounding whitespace and uppercase DNS spelling.
The actual submitted hostname is not known, so the owner's particular failure
cannot be attributed to casing or whitespace without evidence.

The web validator trims outer whitespace and normalizes DNS case, checks label
length/boundaries, and rejects schemes, credentials, ports, paths, queries,
fragments, extra suffixes and unrelated hosts. No pooler host is guessed.

The owner saves a private configuration proposal, not provider secrets. Verification
requires exact equality with the independently installed runtime hostname and
bot/admin pins, the canonical project reference, verified TLS/hostname and the
existing exact role grants. The bridge uses a nonce-bound proof of the existing
bridge secret and checks the website's existing account allowlist privately.
Saving an account proposal never mutates an imported identity or provider env.
Changing a live identity needs the existing controlled migration process.

## Fresh pairing and durable recovery

The normal remote runtime still rejects unregistered state. The separate setup
guard requires explicit owner-control mode. Unregistered state must contain only
fresh encrypted Baileys credentials, no prior `me` identity, empty inbox/ledger,
`autoConnect:false`, and `setupProfile:owner-web-fresh-v1`. It never synthesizes a
registered account, resets auth, archives a session or steals a lease.

Fresh initialization uses the existing four-record import functions, once, with
the existing import-only role. No SQL schema migration or role-grant change is
needed. A previously initialized namespace is never overwritten to force setup.
Import credentials remain offline, not on Render or Vercel.

An independent backup custodian holds the backup key and Ed25519 signing key.
Render receives only the public verification key. Recovery receipts bind the
project, namespace, account configuration, state-root commitment and every
encrypted record/revision. They expire within 24 hours. The owner can upload the
signed receipt through the dashboard with fresh owner verification; it is stored encrypted and
verified by the worker, never treated as a checkbox assertion.

Before revealing a QR, the worker checks the receipt against the exact loaded
snapshot and claims the existing database lease. Pairing uses the existing Baileys
connection and encrypted auth adapter with no message handler or billing worker.
The QR is visible only to the approving session, for at most 90 seconds, and is
removed on tab hiding, expiry, disconnection or control failure. The connected
account must match the pinned separate bot number. Successful pairing stops,
drains and reopens encrypted credentials to verify durable registered identity.
It then requires a new backup/restore receipt before runtime recovery is allowed.

`MUVLK_BOT_ENABLED=1` is also required for the dashboard's recovery action to
start the existing private billing runtime. In owner-control mode there is no
automatic WhatsApp connection at process startup. After restart, verified state,
recovery evidence and fresh owner approval are required. Clean persistence and
crash/ambiguous-send protections reuse the existing implementation.

## Exact release prerequisites and operator sequence

Deployment and provider edits require separate owner approval. Nothing in this
handoff authorizes live connections. Keep both `MUVLK_BOT_ENABLED=0` and
`MUVLK_BOT_WEB_PAIRING_APPROVED=0` until their specific release gates pass.

1. Review this candidate and install the existing durable website database/key
   configuration. Set website-only `MUVLK_OWNER_WEB_ENABLED=1` and
   `MUVLK_OWNER_ORIGIN=https://muvlk.vercel.app`. Install a distinct, matching
   `MUVLK_OWNER_CONTROL_SECRET` on website and Render. No `NEXT_PUBLIC_` secret.
   Keep the existing role URLs, bridge secret, state root and account pins in
   their approved server locations; verify normal-owner ACL access separately.
2. Prepare a new private enrollment package in the owner's normal session:
   `node scripts/prepare-owner-bootstrap.mjs <new-private-directory>`.
   This writes a private activation token and a website bootstrap config file;
   it prints only status. Install the digest/expiry privately, never the token
   itself. Open `/owner/whatsapp`, choose first-visit activation, enroll an
   authenticator, then confirm the activation token and current six-digit code.
   New website enrollment selects authenticator-only access; no password field
   or public self-registration is introduced. Remove expired bootstrap
   configuration in the next approved settings update. No PowerShell prompts.
3. Save the bot number, personal admin number and hostname from the actual
   Supabase Connect dialog in the dashboard. Reconcile proposed/server pins by
   an approved settings update if needed; the website cannot silently do that.
4. For an empty, never-imported namespace only, use offline custodian environment
   variables `WHATSAPP_STATE_SECRET`, account pins, canonical project reference
   and `MUVLK_BOT_SUPAVISOR_HOST` to run:
   `node services/whatsapp-bot/owner-state-tool.mjs prepare <new-private-directory>`.
   The output `state-records.json` contains encrypted unregistered credentials.
   After a separately approved one-time import, use the import role URL and
   `MUVLK_BOT_REMOTE_IMPORT_APPROVED=1` with:
   `node services/whatsapp-bot/owner-state-tool.mjs import <state-records.json>`.
   Disable the temporary import login using the earlier approved procedure.
5. An authorized independent archive destination must supply a matching HTTPS
   presigned PUT/GET object pair. Configure it privately as
   `MUVLK_BOT_BACKUP_PUT_URL`, `MUVLK_BOT_BACKUP_GET_URL` and
   `MUVLK_BOT_BACKUP_AUTHORIZED_HOST`. The destination must be independent of
   Supabase/Render/Vercel and enforce conditional create (`If-None-Match:*`).
   Use a new object and preserve previous backups. The tool never prints URLs.
6. Prepare a disposable loopback PostgreSQL database named `muvlk_bot_test_*`
   using the existing isolated schema harness. It must have an untouched empty
   namespace and the existing runtime grants. Supply its private admin/runtime
   URLs as `MUVLK_BOT_RESTORE_ADMIN_URL` and `MUVLK_BOT_RESTORE_RUNTIME_URL`.
   Keep `MUVLK_BOT_BACKUP_KEY` independent and install the custodian's private
   `MUVLK_BOT_RECOVERY_SIGNING_KEY` only in the offline process. After explicit
   destination/restore approval set `MUVLK_BOT_OFF_MACHINE_BACKUP_APPROVED=1` and
   `MUVLK_BOT_ISOLATED_RESTORE_APPROVED=1`, then run:
   `node services/whatsapp-bot/owner-state-tool.mjs recovery <state-records.json> <new-private-output-directory>`.
   This authenticates the snapshot, encrypts and uploads it, verifies downloaded
   ciphertext, restores exact revisions/tombstones into the pristine isolated
   PostgreSQL target, authenticates the restored bot state, and only then signs
   `recovery-receipt.json`. It preserves the restore target as evidence.
7. Under separately approved settings, enable `MUVLK_OWNER_CONTROL_ENABLED=1`
   on the website, install only the matching
   `MUVLK_BOT_RECOVERY_PUBLIC_KEY` on Render and enable owner-control mode. Upload
   the receipt under Advanced settings. The Connect action performs runtime-role
   TLS/grant and durable-state checks automatically before opening a connection.
8. After separate live-pairing approval, enable
   `MUVLK_BOT_WEB_PAIRING_APPROVED=1`. Choose
   Connect WhatsApp. Reauthenticate with a new code, then scan from the
   dedicated phone's WhatsApp Linked Devices. Never share or screenshot this QR.
9. Once pairing has stopped, capture its current remote encrypted state using
   runtime credentials and `MUVLK_BOT_REMOTE_VERIFY_APPROVED=1`:
   `node services/whatsapp-bot/owner-state-tool.mjs capture <new-private-directory>`.
   Repeat the independent recovery check into a new empty isolated database,
   upload the resulting receipt. Only after separate activation approval may
   `MUVLK_BOT_ENABLED=1` and a fresh Connect/Reconnect approval verify and
   start the bot. Developers can request login codes and manage their own plan
   orders through WhatsApp or the website; owner management stays private.
   See `WHATSAPP_DEVELOPER_WORKFLOW.md` for the current command boundary.

Do not rerun schema initialization against the existing Supabase project. Never
point the isolated restore admin URL at a hosted database; the tool refuses that.
The signing tool establishes an authenticated state-data restore using the
existing versioned schema, not a provider-wide disaster recovery claim. Schedule
ongoing consistent captures when the writer is stopped and choose retention/RPO
with the authorized backup custodian before production activation.

## Remaining genuine external blockers

- Separate approval to deploy this candidate and install owner/control settings.
- Existing normal-owner private-file access completion and actual installed role
  credentials/TLS/grants/capacity remain unverified; this work did not authenticate.
- Actual Connect-dialog hostname and matching bot/admin/bridge configuration.
- Authorized independent backup destination, custodian verification key and real
  isolated PostgreSQL restore evidence for the actual state.
- Approval for fresh namespace import if still empty, then live pairing and,
  separately, runtime activation. No such approval was inferred from source work.

Local synthetic results do not satisfy those production gates.

## Local verification evidence

`npm.cmd run test:owner` covers owner authentication, persistent rate limits,
CSRF, exact-action MFA grants, worker signatures/replay, QR session isolation,
billing reuse, fresh encrypted state, shutdown races, recovery receipt tampering,
remote restart/ambiguous commits, and real local combined-service startup.
`npm.cmd run test:owner:browser` covers browser enrollment/login/logout, private
setup controls, identical-account rejection, the reauthentication dialog,
responsive layouts, and light/dark WCAG A/AA checks.
The initial owner/security/runtime suite passed all 38 tests. Publication review
added production-default tests; the updated suite passes 40 tests. The actual
production build was also served on loopback: originally disabled owner page 404, owner APIs
503 before private storage, and existing public/developer/documentation pages 200.

The final local browser run passed with no accessibility violations. Screenshots
and its sanitized result are in `artifacts/owner-browser-zer4BW/`. Only generated
synthetic identities were used. Real QR pairing was never attempted.
The production build passed with all bot/owner flags disabled; output lives in
`artifacts/owner-web-build/`. No dependency or lockfile change was needed.

The later direct-entry change supersedes that historical 404 behavior. The owner
entry returns 200 with a generic setup-status view while disabled, exposes no
management controls and leaves every owner API disabled before private storage.
New authenticator-only enrollment, code replay, legacy-password preservation,
rate limits and browser login/logout have dedicated regression coverage.

The initial browser harness exposed Next's development-only canonicalization of
127.0.0.1 to localhost. Matching loopback aliases/ports are now permitted only in
nonproduction; production still enforces the configured HTTPS origin exactly.
The initial dark-theme contrast finding was fixed and the browser suite rerun.
Earlier failed harness artifacts are retained rather than erased.
