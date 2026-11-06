# Private owner dashboard: disabled website release

Current OTP/plan-only owner flow is documented in
[SIMPLE_WHATSAPP_BOT.md](SIMPLE_WHATSAPP_BOT.md). It supersedes this historical
handoff's manual recovery and repeated connection-approval requirements.

Scope: publish reviewed source to `feature/private-admin-bot-activation`, then
prepare a website-only release. No main push/merge, production deployment,
credential installation/rotation, Render update, database mutation or WhatsApp
pairing is performed by this preparation.

## Review result

The owner boundary uses separate opaque sessions and replay-protected TOTP.
New website enrollments use authenticator-only access at the owner's request;
existing password+scrypt/TOTP records retain both factors. Mutating operations
enforce exact Origin and session-bound CSRF; sensitive operations consume a
fresh-verification ticket bound to the exact normalized payload.
Persistent counters limit bootstrap/login and authenticated requests. All private
responses are no-store and audit output contains only action names and outcomes.

Publication review fixed these gaps:

- The direct owner URL returns 200 with a generic setup-status view when disabled.
  No private management controls or authenticated state are exposed by that view.
- Website worker-control/wake APIs require a separate explicit enable flag.
  Disabling that flag also suppresses previously reported QR/status capabilities.
- Hosted owner sessions require HTTPS and Secure host-only cookies even under
  an accidentally nonproduction NODE_ENV.
- An in-flight status poll cannot put a QR back into a hidden browser tab.
- A registered remote identity remains required on subsequent auth reloads.
- Generated enrollment tokens, bootstrap files, snapshots, receipts and owner
  archives are ignored by Git and rejected by both publication scanners, even
  if force-staged. No real generated package is published.

These changes preserve the normal website/developer authentication, billing
rules, SQL schema and grants. Existing Render signaling and public `/healthz`
have passing local startup/regression checks. The existing Render blueprint is
unchanged. No new dependency or lockfile is required.

## Initial deployment state

The website can ship while the owner feature remains unavailable. No new owner
bootstrap token, bot credentials, account identifiers or backup keys are needed
for this disabled release. Retain all existing application credentials/settings.

| Scope | Variable | Required state |
| --- | --- | --- |
| Website build/runtime | `MUVLK_OWNER_WEB_ENABLED` | unset or `0` |
| Website build/runtime | `MUVLK_OWNER_CONTROL_ENABLED` | unset or `0` |
| Bot worker (unchanged) | `MUVLK_BOT_OWNER_CONTROL_ENABLED` | unset or `0` |
| Bot worker (unchanged) | `MUVLK_BOT_ENABLED` | unset or `0` |
| Bot pairing (unchanged) | `MUVLK_BOT_WEB_PAIRING_APPROVED` | unset or `0` |

The deployable source defaults to off. A provider override of `1` is an explicit
enablement, so a deployment operator must check the two website flag values
privately. This document is not evidence of current provider environment values.
Do not modify Render to enforce this table as part of the website release.

## Minimum website deployment sequence

1. Obtain the exact feature commit from `git rev-parse HEAD` and confirm the
   same SHA on GitHub after publication. The owner now requires no GitHub Actions.
   Follow [local release checks](LOCAL_RELEASE_CHECKS.md) for owner/security,
   source scanning, documentation, build, disabled production HTTP and synthetic
   browser/accessibility checks. Retain local evidence for the reviewed source;
   do not report it as hosted CI success. Reuse unaffected verified evidence.
2. Refresh `origin/main` and run
   `git merge-base --is-ancestor origin/main <feature-commit>`.
   Exit zero proves main can fast-forward to that exact candidate. If main has
   advanced independently, reconcile on a feature branch and rerun affected local checks.
   Never treat a cached tracking reference as proof of current remote main.
3. After separate website deployment approval, deploy the exact clean feature
   checkout to the existing Muvlk Vercel project with both website flags set to
   `0` for build/runtime. Use the existing website root and configuration; do not
   update the Render service or install bot/import credentials on Vercel.
   A merge/main push is not required to deploy an exact feature commit through
   the existing authorized Vercel deployment process. Verify provider project
   identity and retain its current deployment as rollback before promoting.
4. On the resulting website, verify `/owner/whatsapp` returns the generic setup
   view with status 200 while disabled, without management controls, and
   `/api/owner/session`, `/api/owner/status`, and `/api/owner/worker` refuse access
   with 503/no-store and no session cookie. Check the normal website/developer
   pages and existing signaling `/healthz`. Do not submit credentials, payment
   changes, or pairing operations as release smoke tests.

The former workflows are archived outside `.github/workflows` and do not run on
this revision. Disable Actions in repository settings to stop older branches too.
Automatic preview behavior of GitHub/Vercel integrations still depends on their
existing settings; archiving Actions does not change provider deployment settings.

## Configuration needed only for later activation

After authenticator-only enrollment, a password-only older release cannot sign
in that new identity. Keep a release supporting the stored method available.
To close access, disable owner web and redeploy; preserve the encrypted owner
record. Never delete credentials or turn a failed rollback into re-enrollment.

Owner enrollment needs separately approved `MUVLK_OWNER_WEB_ENABLED=1`, the
exact HTTPS owner origin, existing healthy encrypted PostgreSQL website state,
and a privately prepared one-use bootstrap digest/expiry. Enroll the owner with
an authenticator and the private single-use activation token; verify normal
developers are denied. Existing owner records are not reset or downgraded.
Keep website worker controls off during this stage.

Worker-control activation additionally requires separate approval for its
website flag and Render owner-worker flag, a distinct shared control secret,
verified dedicated bot role/TLS/hostname/project configuration, matching bot/admin
and billing-bridge identities, and a trusted recovery public key. Import and
recovery signing credentials stay offline. Live pairing and bot activation each
require their separate approval and the real independent restore evidence in
[PRIVATE_OWNER_WEB_SETUP.md](PRIVATE_OWNER_WEB_SETUP.md).

## Evidence and publication limits

Local review has 40 passing owner/security/runtime tests, 175 passing documentation
checks, 37 ignore probes with forced-stage refusal tests, and a passing production
build and disabled-production HTTP check. Browser/accessibility results are
retained locally under `artifacts/owner-browser-*`; no browser trace, MFA seed,
QR or private state is uploaded by CI.

GitHub fetch/publication and current-main status must be recorded from actual
remote results. The owner has replaced hosted CI with the documented local
release checks; a local success is not a GitHub CI success.
The preceding private ACL/preflight notes remain separate local work and are not
part of this owner-dashboard publication commit.
