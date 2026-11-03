# Canonical production origins

| Service | Origin or path |
| --- | --- |
| Website | https://muvlk.vercel.app |
| Developer documentation | https://muvlk.vercel.app/docs |
| Developer Portal | https://muvlk.vercel.app/developers |
| Developer login | /developer (same-origin authentication route) |
| Authenticated key/billing console | /console |
| Signaling HTTP | https://muvlk.onrender.com |
| Signaling WebSocket | wss://muvlk.onrender.com/v1 |
| Website readiness | https://muvlk.vercel.app/api/healthz |
| Signaling readiness | https://muvlk.onrender.com/healthz |

Use relative website API requests (`/api/v1/rooms`, `/api/auth/...`) in same-origin browser code. Node/backend examples use `MUVLK_API_ORIGIN`, defaulting to the website. External integration backends configure `MUVLK_CONTROL_ORIGIN` for their approved authority. Frontends configure the SDK signaling URL and registered application ID through public environment/configuration; application secrets, room API keys, host links and management tokens stay private.

The website's server-only forwarding setting is `MUVLK_INTEGRATION_CONTROL_ORIGIN`. It is distinct from the integrating application's configuration variable. The canonical Render HTTP and WebSocket origins must reach the same enabled authority. Endpoint identity does not establish advanced integration enablement or application registration. Do not change that configuration as part of a URL/documentation release.

Browser CSP uses `NEXT_PUBLIC_MUVLK_SIGNALING_ORIGIN=wss://muvlk.onrender.com`; the full client URL is `NEXT_PUBLIC_SIGNALING_URL=wss://muvlk.onrender.com/v1`. Existing environment overrides remain supported. No Render settings, Nitro service, TURN/STUN policy or Supabase configuration is changed by these URL corrections.

Use returned `roomUrl`/`embedUrl` for participants and the private returned `hostUrl` for the host. Preserve capability fragments. `/developers` is the public portal; `/developer` intentionally remains the OTP/login route. Checkout URLs and login redirects remain same-origin and account-authorized.

## Local Development

Explicit local examples may use `http://127.0.0.1:3000`, `http://localhost:3000`, the GharWork demo at `http://127.0.0.1:3042`, and local signaling on port 8080. Keep these inside labeled Local Development sections or dedicated test/example servers. Internal bind addresses, loopback security validation, private bot bridge addresses and synthetic test endpoints are intentional; they are not production navigation targets.

Never repoint destructive test harnesses at production. Read-only examples are safe defaults; room creation must run in an authorized backend workflow. Control mutation examples require `MUVLK_ALLOW_CONTROL_MUTATIONS=1` as an explicit opt-in for the selected environment, in addition to real server-side authorization.

## Historical and private configuration

Dated reports retain old hashes, preview deployment URLs and Nitro observations as archival evidence. They do not override this table. Supabase connection strings, operator env files, live bot settings and customer state are excluded from the URL inventory and must not be published. No old Supabase project origin is a frontend/SDK default.

## Verification

Run `node scripts/test-production-urls.mjs`, `npm.cmd run test:docs`, the production documentation browser suite and the standard encrypted room/call regressions. The inventory command `node scripts/audit-production-urls.mjs` writes classified tracked-text occurrences to `artifacts/url-release/url-audit.json`; package-manager lockfiles and private/untracked configuration are not public examples.
