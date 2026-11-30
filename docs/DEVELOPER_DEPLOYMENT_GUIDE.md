# Deployment prerequisites

Use the hosted Muvlk service with the App ID and API key from your developer
console. Your application does not need a Muvlk checkout, website database,
registry secret, or its own Muvlk signaling deployment. Follow the
[hosted quickstart](/docs/quickstart); authenticate users and authorize each
conversation on your backend.

The infrastructure guidance below is for operators choosing to host Muvlk
themselves. It is not a prerequisite for a hosted developer integration.

## Components and ownership

Canonical website: https://muvlk.vercel.app. Developer Portal: https://muvlk.vercel.app/developers. Documentation: https://muvlk.vercel.app/docs. Signaling HTTP: https://muvlk.onrender.com; WebSocket: wss://muvlk.onrender.com/v1. Use relative paths for same-origin browser API requests. External backends configure MUVLK_API_ORIGIN (room API) or MUVLK_CONTROL_ORIGIN (registered integration authority). These are application configuration names; the website forwarder uses server-only MUVLK_INTEGRATION_CONTROL_ORIGIN. Never place application secrets in public configuration.

Run Next.js for the website and HTTP forwarder, plus the existing long-running Node signaling service for `/v1` WebSockets and optional integration authority. Standard rooms do not need a message database. Hosted room/account/billing metadata uses encrypted PostgreSQL shared state; local single-process development retains a file backend. Serverless ephemeral filesystems do not provide durable shared account storage.

## Website shared state

The encrypted PostgreSQL adapter stores billing, subscriptions, API-key metadata,
OTP budgets, revocations, bot-event deduplication, notification intent and
room/control metadata. It does not store standard chat messages. Hosted
Vercel/Render requests refuse local-file fallback and never create missing records.
Set server-only `MUVLK_STATE_BACKEND=postgres` and `MUVLK_STATE_DATABASE_URL`,
preserve `MUVLK_STORAGE_SECRET` and `SESSION_SECRET`, and verify database
certificate/hostname, roles, backups and authoritative historical migration.

For the preferred Supabase provider, use the server-side transaction pooler with
`MUVLK_STATE_DATABASE_MODE=transaction` and default `MUVLK_STATE_POOL_MAX=1`.
Choose a verified CA file or `MUVLK_STATE_DATABASE_CA_PEM_BASE64`; never disable
certificate or hostname verification. The operator transfer CLI requires a
separate `MUVLK_STATE_MIGRATION_DATABASE_URL` using direct/session mode and its
own CA configuration. Migration credentials must not be installed in the website.
No Supabase Auth, Realtime, browser database client or automatic schema setup is
used. Free projects may pause and require independently managed off-site backup
and restoration controls. Provider workflow tests and production approval remain
release gates; local PostgreSQL tests do not establish hosted pooler behavior.

`/api/healthz` reports ready/unavailable without database details. A
`state_unavailable` 503 is recoverable when storage returns; a
`state_commit_uncertain` response requires checking durable operation status
before retrying. Do not blindly retry payment approval or key issuance.
Render signaling remains separately hosted at `/v1`; no combined bot is enabled
by selecting the database adapter. Production provisioning is not complete.

Control requests and participant WebSockets must reach the same signaling authority. Sessions, token hashes, launches and views are bounded RAM state; restarts invalidate them. Distributed authority, transparent failover and multi-replica coordination are NOT IMPLEMENTED.

## Enable optional developer integration

On signaling, set `MUVLK_INTEGRATION_ENABLED=1` and configure `MUVLK_INTEGRATION_APPLICATIONS` with operator-approved application IDs, SHA-256 credential hashes, exact HTTPS origins, permissions and device limits. On Next, set `MUVLK_INTEGRATION_ENABLED=1` and `MUVLK_INTEGRATION_CONTROL_ORIGIN` to the exact HTTPS authority origin. These are server-only settings, never `NEXT_PUBLIC_` variables.

Generate a random 32-byte secret encoded as canonical base64url and hash its UTF-8 bytes. Registry entries support either `secretHash` or up to two `credentials` with optional Unix-millisecond expiries. Rotation requires a short overlap, backend switch and signaling restart; that restart loses active sessions. Credential expiry alone does not revoke previously issued grants. Use explicit revocation as needed.

## Browser, CSP and media

Use HTTPS/WSS, exact origins and an explicit STUN/TURN policy. The SDK defaults to no ICE servers. Relay-only requires authenticated TURN; there is no silent direct fallback. Public-network and mobile testing are still required.

Build the private SDK with this source checkout. Serve `dist/media-worker.js` adjacent to the final SDK bundle, preserving its `new URL('./media-worker.js', import.meta.url)` reference. Permit the trusted worker origin in CSP and verify the bundler's output path. Grant camera/microphone/display permissions only to the direct communication page. Both peers need supported encoded frame transforms; missing support rejects calls.

Keep the website's nonce-based dynamic CSP. Do not add `unsafe-inline` scripts to make documentation hydration work. Serve only explicitly selected public documentation and bundle artifacts; never expose repository directories, environment files, logs or credentials.

## Database adapters

Build the SDK first and retain the private sibling package layout for `@muvlk/storage-server`. Inject maintained PostgreSQL or MongoDB drivers into the server package. Use TLS verification, least privilege, bounded pools and timeouts, and operator-owned migrations. MongoDB requires a replica set or sharded transactions.

Persist and rotate the cursor MAC keys server-side. Authenticate all history requests and derive scope, account, device, permissions and retention from trusted policy. Schedule retention maintenance and test backup/restore. The reference adapters have injected-driver tests, not live engine certification. Earlier `packages/sdk/adapters` are unintegrated prototypes with incompatible schemas/cursors and are not the recommended path.

## Independent interface origin

Isolated text UI needs a separately controlled HTTPS hostname, independent login, verified device enrollment and exact allowed parent origins. The frame origin belongs in the signaling grant registry. A different port on the same hostname is insufficient for cookie separation.

Use the required host-only `__Host-` cookie with Secure, HttpOnly, SameSite=None, Path=/ and no Domain. Test third-party cookie restrictions and partitioned IndexedDB in the intended browsers. Failure must block access; do not forward login secrets through the parent. Preserve CSP, Trusted Types, HTTP sandbox and denied camera/microphone/worker policies. See [the complete deployment requirements](/docs/isolated-interface#deployment-prerequisites).

## Release checklist

1. Pin dependencies, build the SDK and interface, and record source/artifact hashes.
2. Supply real backend authentication, business authorization, enrollment and recovery approval.
3. Verify TLS/proxy headers, exact origins, secret rotation, rate limits and sanitized monitoring.
4. Run browser/WebRTC, authorization, storage failure and standard room/billing regressions.
5. Test real database transactions/failover, public TURN/NAT and physical target devices.
6. Obtain operational and security review before a production release decision.

The [status page](/status) only measures the responding application endpoint and local browser capabilities. It is not a distributed monitoring service, historical uptime report or proof of signaling/TURN readiness.
