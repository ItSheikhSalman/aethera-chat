# MUVLK Website and Developer Platform

A Next.js 15 / React 18 communication website with its original public room
launcher, chat, calls, screen sharing, developer overview, documentation and
status pages. The developer account area at /developer uses email/password
signup and login, admin-managed plans and scoped API access. Administration
lives at /admin and uses a separate password and session. Portal styles are
contained within the account routes and do not replace the public website.

The entire site shares a graphite and warm-white color system, local Geist fonts,
the MUVLK mark, and consistent light/dark controls. Semantic colors are reserved
for success, errors and warnings. Room, account, admin, docs and status surfaces
keep their existing product flows.

Production target: https://muvlk.vercel.app. Local configuration does not update
Vercel automatically; production must use the same verified Supabase connection,
original storage secret and server-side admin hash before redeploying.

## Run

1. Set the Supabase connection and persistent storage secret in ignored .env.local, using .env.example as the reference. Preserve the original storage secret when connecting existing records.
2. Run npm run setup:admin to configure the admin password. The requested password is already hashed in this workspace's ignored .env.local.
3. Run npm run setup:supabase with the database schema owner's connection. It adds missing developer records, verifies existing encrypted records, and stores the initial administrator hash encrypted in Supabase. Rerunning it preserves configured admin credentials and existing account data. Then use a restricted runtime database login for the website.
4. Run npm run dev. For production, npm run build then npm start. Set the same server environment in your host.

On Windows PowerShell, use npm.cmd if the npm.ps1 shim is blocked by execution policy.

`npm.cmd run connect:supabase` connects using verified TLS, checks the configured
region's session poolers when appropriate, and initializes missing state and the
initial encrypted admin hash.
It creates and saves a persistent secret only when no encrypted records exist.
An existing database requires its original secret. Verified connection settings
are saved in ignored `.env.local`; administrator settings are preserved.

For the existing production website, `npm.cmd run finalize:production` can recover
the original storage key from Vercel, verify Supabase, persist initial admin
access, set server-only production variables, push the current commit to main
without force, and deploy that exact commit. It requires `VERCEL_TOKEN` in ignored
`.env.local` with access to the existing project (and `VERCEL_TEAM_ID` if needed).
The project is resolved from `muvlk.vercel.app` and its GitHub repository is checked
before settings are written. No credentials are printed. Database failure stops
the production update and push; missing encryption keys never trigger a reset.
The live alias must point to the READY deployment before completion is reported.
On initialized databases, setup preserves the checkpoint and existing grants,
and repairs only missing runtime permissions using existing owner membership or
grant authority. This includes UPDATE on the three record columns and UPDATE on
checkpoint.restored_at for the runtime's FOR SHARE lock. No role membership,
ownership or PUBLIC access is changed. Runtime row locks and UPDATE permissions
are checked in a transaction that rolls back without changing any records.
If the configured login lacks permissions, finalize first checks the existing
Vercel production runtime connection privately. It uses that connection only
when it targets the same database, opens the original encrypted records and has
the required permissions. Preview/branch and operator credentials are excluded.
When the current login cannot grant access, setup prints the required owner SQL
and stops. An existing owner's connection can be saved privately as
MUVLK_STATE_MIGRATION_DATABASE_URL with its mode and independently trusted CA;
it must address the same database and is never published to Vercel.
Setup performs only necessary record writes. Failures report a redacted
setup stage and PostgreSQL SQLSTATE, never server exception details or secrets.
Use `node scripts/finalize-production.mjs --check-config` for a local, read-only
configuration summary. A missing admin hash is a server configuration issue;
changing the public website or adding a default password does not fix it.
Run this in a terminal with database networking available. It also writes a
credential-free readiness result to `artifacts/supabase-finalize-result.json`.

## Features

- / and /chat: original public Create/Join room flow and participant access
- /developers, /docs and /status: original product and documentation navigation
- /signup and /login: name/email/password signup and email/password login
- /developer: assigned plan, expiry, API limits, scoped keys, plan requests and password change
- /admin: searchable users, assign/remove plans, suspend accounts, disable API access, set expiry, delete users, create/edit/disable/delete plans, approve/reject requests, issue/revoke user keys, activity log and admin password change
- /docs: account setup and API integration examples
- /api/v1/account and /api/v1/rooms: authenticated and permission-checked developer APIs

Prices, billing interval, key quotas, request limits and API permissions are editable in the admin panel. Plan requests require administrator approval; no automated payment collection is configured. Plan and permission changes, suspension, expiry and key revocation are checked on each API request. Plan rate limits are shared across all keys for an account. Reducing the key quota disables excess keys, starting with older keys; revoke unused keys or increase the limit to restore access.

## Supabase persistence

All account state (users, salted password hashes, plans, requests, API-key hashes, sessions, attempt budgets and admin audit entries) is durably encrypted in the Supabase PostgreSQL muvlk_state.records billing envelope under its portal field. Room state uses the existing rooms and room_limits records. Row locks serialize writes across website replicas; only committed changes are returned.

The schema is private to the backend. Never expose the storage secret, database URL or admin password hash through NEXT_PUBLIC variables or a browser Supabase client. Direct PostgreSQL TLS verifies the database hostname and certificate. Backend login needs USAGE on muvlk_state, SELECT on both tables, UPDATE(envelope, revision, updated_at) on records, and UPDATE(restored_at) on checkpoint for row locking. Creation of missing tables or records additionally requires owner creation/INSERT permissions.

There is no application fallback to local files. File storage is enabled only for isolated test fixtures. If Supabase is unavailable, the account API fails with 503. Existing encrypted legacy records and private backups are preserved; former phone-based identities and API keys are not silently imported into new email accounts.

The old WhatsApp service, pairing/owner setup, OTP endpoints, bot billing, bot scripts and their dependencies have been removed. The communication SDK, signaling service, cryptography, room UI and storage adapters remain available for actual developer integrations. Historical private activation notes are retained as existing user work.

## Checks

- npm run test:portal: isolated authentication, authorization, plan, quota, lifecycle, encrypted persistence and HTTP checks
- node --test scripts/test-supabase-connection.mjs: same-project connection selection and existing-secret/configuration protection
- node --test scripts/test-supabase-permissions.mjs: scoped grants, existing owner authority, refusal/rollback and runtime lock/UPDATE checks with isolated fixtures
- npm run build: production build
- npm run test:portal:browser: production browser signup/admin/approval/keys, persistence, responsive layouts, keyboard focus and accessibility checks; uses dummy data only
- npm run test:integration: retained signaling integration checks

Browser tests require the production build and an installed Edge or Chromium browser. Live Supabase verification requires an accessible configured database connection; local fixtures do not establish a production database connection.
