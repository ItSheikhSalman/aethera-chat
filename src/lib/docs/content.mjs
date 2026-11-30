// Explicit public allowlist. Never index the workspace, environment or reports.
export const guideSources = {
  quickstart: ['docs/SDK_APPLICATIONS.md', 'docs/DEVELOPER_QUICKSTART.md'],
  sdk: ['packages/sdk/docs/API.md'],
  storage: ['packages/sdk/docs/PHASE3_STORAGE.md', 'packages/sdk/docs/HYBRID_SYNC.md', 'packages/sdk/docs/STORAGE_ADAPTER.md', 'packages/storage-server/README.md'],
  recovery: ['packages/sdk/docs/DEVICE_VAULT.md', 'packages/sdk/docs/KEY_RECOVERY.md'],
  'isolated-interface': ['packages/isolated-interface/README.md', 'packages/isolated-interface/docs/SECURITY.md', 'packages/isolated-interface/docs/DEPLOYMENT.md'],
  security: ['docs/DEVELOPER_SECURITY_GUIDE.md'],
  deployment: ['docs/DEVELOPER_DEPLOYMENT_GUIDE.md'],
};
export const introductions = {
  overview: `## Build conversations into your product

Start with a ready-made room, bring your own interface with the SDK, or choose an independently controlled text interface. These options have different authentication and privacy boundaries.

| Path | Choose it when | Start here |
| --- | --- | --- |
| Standard rooms | You want Muvlk's chat, files, calls and host controls | [Rooms and embeds](/docs/rooms) |
| Direct SDK | You own the interface and trust your application JavaScript with plaintext | [Run the quickstart](/docs/quickstart) |
| Isolated interface | Plaintext and vault input should stay outside ordinary parent scripts | [Isolated-origin text](/docs/isolated-interface) |

## What is available

The private SDK 0.2.0 implements encrypted text, delivery acknowledgments, live interactions, voice/video, screen sharing, approved attachments and four storage modes. The isolated package 0.1.0 exposes encrypted text with Ephemeral/Local only. The production build prepares versioned SDK/storage npm tarballs and checksums at /downloads/sdk.json. Verify your selected deployment before installing them; bare public npm package names are not the installation path.

## Connect with your App ID and API key

1. Open the [developer console](/developer) with an active assigned plan. Create an API key with rooms:create and rooms:read, and enter your exact website origins.
2. Copy the App ID and API key into your backend. The console creates the SDK application with the key; Muvlk synchronizes its registration automatically.
3. Follow the [hosted SDK quickstart](/docs/quickstart), or use [rooms and embeds](/docs/rooms) for Muvlk's ready-made chat interface.

The backend SDK defaults to the hosted Muvlk authority. Your credentials are the App ID and API key; an independent application secret is optional. Keep the API key server-side. Your backend still authenticates users and authorizes each conversation.

Muvlk operates the shared website-to-signaling registry. Developers do not import Muvlk's environment files, receive its registry secret, or request a Render redeploy for each application. If the console reports Service setup pending, contact the Muvlk operator. [Authentication](/docs/authentication) explains credential and device policy.

## Read before integrating

- [Getting started](/docs/getting-started): architecture and backend responsibilities.
- [Security and privacy](/docs/security): V3, static SDK boxes and origin isolation.
- [REST API](/docs/api): all seven control operations, schemas and errors.
- [SDK reference](/docs/sdk): public exports and generated TypeScript declarations.
- [Deployment](/docs/deployment): operational gates and infrastructure prerequisites.

## Implementation status

IMPLEMENTED means callable source exists. TESTED means the named local automated checks passed, not that every network or device is supported. PARTIALLY IMPLEMENTED marks a narrower feature or open acceptance gate. NOT IMPLEMENTED means absent.

Local PostgreSQL 17.6 tests now cover website shared state and the optional ciphertext adapter. Hosted database failover/backup validation, MongoDB replica-set testing, physical mobile/public TURN coverage, independent security review and distributed authority remain gaps. Local tests do not certify production readiness.
`,
  'getting-started': `## A communication layer with explicit boundaries

Muvlk is a session-based Next.js and native WebRTC application with a separate signaling service. Standard participants need no developer account. Developer Integration is optional; no mandatory message database is added to standard rooms.

## Control plane and data plane

Your backend authenticates people and authorizes business membership. The REST control API creates scoped sessions and grants, while the browser SDK proves possession of approved device keys. WebRTC carries encrypted text, attachments and calls; signaling routes discovery and encrypted negotiation, not chat/file payloads.

\`\`\`text
Application login -> backend authorization -> integration control API
Browser device -> scoped grant + Ed25519 proof -> signaling /v1
Browser device <-> encrypted WebRTC (direct or TURN) <-> approved device
Optional history -> authenticated developer ciphertext store
\`\`\`

## Choose a trust model

The direct SDK runs in your application's origin. Its JavaScript can read plaintext and use unlocked keys. An isolated interface puts the entire text UI, independent login and vault on a separately controlled hostname. The parent receives lifecycle only; it cannot keep a parent-owned text composer while hiding that text from itself.

Standard Muvlk V3 uses hybrid post-quantum primitives. The direct SDK and isolated interface use static libsodium boxes and do not inherit V3 forward secrecy, post-compromise or post-quantum claims.

## Prepare the backend

Create an API key in the console with rooms:create and rooms:read and exact HTTPS public origins or HTTP loopback development origins. The console automatically registers the linked SDK application. Keep the API key server-side. Implement authenticated user/booking checks, durable approved-device enrollment, a booking-to-session mapping, grant refresh, session reads and revocation. Muvlk handles the shared application registry. Browser account IDs and Origin headers are not identity proof.

For storage, implement separate history authorization and select Ephemeral, Local, External or Hybrid. Local needs an unlocked vault; External/Hybrid need a developer-owned authenticated adapter. Persisting ciphertext alone cannot restore lost device keys.

## Network and deployment prerequisites

Use HTTPS/WSS and one long-running signaling authority. The SDK has no default STUN/TURN servers; provide an explicit network policy. Direct connections may reveal peer IP addresses; relay-only requires working authenticated TURN. Full mesh has quadratic connection cost and a configured device limit, normally ten.

The [quickstart](/docs/quickstart) supplies a loopback mock backend to demonstrate the complete first-message flow. Production login, independent origin hosting, real database operation and browser/network coverage are your deployment responsibilities.
`,
  authentication: `## Backend credentials and device grants

| Credential | Holder | Use |
| --- | --- | --- |
| Console API key | Developer backend | Standard rooms; also SDK control when explicitly registered for an application |
| Independent application secret | Authorized application backend | Optional separate credential for /api/v1/integration |
| Participant grant | Intended browser device | Short-lived signaling admission plus Ed25519 possession proof |

Never put application secrets, database passwords or cursor keys in frontend bundles, URLs, logs or public environment variables. Grant tokens are still sensitive; return them only to the authenticated authorized device.

## Accounts and billing

Create a [developer account](/signup) with email and password, then [log in](/login). Passwords are salted scrypt hashes. Opaque HttpOnly session cookies use server-side session records. The [console](/developer) manages API keys and plan requests. Administrators assign or approve plans in /admin; requests alone never grant access. Keys are shown once, listed masked, and can be revoked.

An active assigned plan enables credential creation under its quota. Creating a key with rooms:create, rooms:read and exact browser origins registers its SDK application in the same transaction. In API keys, choose Website origins to add or edit the development and production URLs. Active keys with fewer permissions can save origins. Chat requires both permissions on the key and its plan.

The console can save the key, App ID and origins while service activation is pending. Muvlk's operator configures the shared registry once; developers do not configure hosting for their registrations. Keep credentials out of documentation search, browser bundles and logs.

## Console application enrollment

The authenticated console creates appId, credential hashes and exact origins. A backend-only HTTPS registry feed synchronizes eligible applications to signaling. Registration requires an active authorized account; no unauthenticated registration endpoint exists. The five ordinary permissions are sessions:create, sessions:read, participants:authorize, participants:revoke and sessions:end. Whole-application revocation requires application:revoke explicitly.

Use Authorization: Bearer plus X-Muvlk-Application from your backend. Browser control requests are rejected even if they have a secret. The backend must derive participant/account identity from login and reject unapproved device replacements.

## Grant and proof lifecycle

Create a session, authorize a device, then return the grant and current session registry to the SDK. Grants default to 300 seconds, maximum 600, capped by session expiry. Session TTL defaults to 3600 seconds, maximum 86400. The SDK signs the exact socket-local challenge; tokens alone are insufficient. The proof lasts at most ten seconds and is single-use.

Refresh of the same device replaces its token and closes the old socket. client.refresh() and client.reconnect() obtain fresh backend authorization. They are explicit, not automatic retry loops. A changed key or origin fails until approved revocation/re-enrollment and pin replacement occur.

## Rotation and revocation

In API keys, choose Rotate key to replace a backend credential while keeping its App ID, origins and scopes. Update the key on your backend. Independent application secrets rotate in Applications. Managed registry changes revoke affected sessions, normally within 15 seconds. Static operator credentials retain their configured rotation policy. Restart invalidates all RAM sessions. Use device, participant, session or application revocation to invalidate outstanding grants.

Revocation closes cooperating clients but cannot erase copies. History access must be independently rechecked. Isolated mode additionally requires an independent frame-origin login; the parent launch is not login authority.
`,
  rooms: `## Standard room API

This API provisions the existing Muvlk UI and V3 rooms. It does not issue scoped SDK participant grants. Use a console room API key from your backend in Authorization: Bearer or x-api-key. Every standard room API request requires an active developer key and the relevant rooms:create, rooms:read or rooms:delete permission. Missing or inactive keys fail with 401.

## Create a room

POST /api/v1/rooms accepts JSON up to 8 KiB. Supply title (up to 100 characters), password (optional, at most 128 characters), requiresApproval (boolean), expiresInMinutes (5-1440, default 240), and optionally a valid six-character customCode. The implementation normalizes room inputs; custom codes must be unoccupied. The host authority is generated by this endpoint.

\`\`\`javascript
// Node.js backend only. Call this after authorizing your application's user.
// Defining this function does not create a live room.
export async function createRoom(title) {
  const origin = process.env.MUVLK_API_ORIGIN || 'https://muvlk.vercel.app';
  const headers = { 'Content-Type': 'application/json' };
  if (process.env.MUVLK_API_KEY) headers.Authorization = 'Bearer ' + process.env.MUVLK_API_KEY;
  const response = await fetch(new URL('/api/v1/rooms', origin), {
    method: 'POST', headers, redirect: 'error', signal: AbortSignal.timeout(10000),
    body: JSON.stringify({ title, requiresApproval: true }),
  });
  if (!response.ok) throw new Error('Room creation failed');
  const room = await response.json();
  // Deliver room.roomUrl to participants; keep hostUrl and manageToken private.
  return room;
}
\`\`\`

201 returns success, roomId, title, hostUrl, roomUrl, embedUrl, iframeSnippet, qrCode, manageToken, hasPassword, requiresApproval, authenticated, tier, createdAt, expiresAt and expiresInMinutes. Timestamps are ISO strings here, unlike integration Unix-millisecond timestamps. Host links contain private host setup in the fragment, consumed on room load. Never put host links in public logs.

## Retrieve and close

Same-origin browser lookup is read-only and needs no API key. ABC234 is a placeholder; use your actual room code. A 404 means the room is absent or expired.

\`\`\`javascript
const roomId = 'ABC234';
const response = await fetch('/api/v1/rooms?roomId=' + encodeURIComponent(roomId));
if (!response.ok && response.status !== 404) throw new Error('Room lookup failed');
const metadata = await response.json();
\`\`\`

For a Node.js backend, configure MUVLK_API_ORIGIN; the canonical default is the website. This TypeScript example only reads public metadata.

\`\`\`typescript
export async function lookupRoom(roomId: string) {
  const origin = process.env.MUVLK_API_ORIGIN || 'https://muvlk.vercel.app';
  const url = new URL('/api/v1/rooms', origin);
  url.searchParams.set('roomId', roomId);
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(10000) });
  if (!response.ok && response.status !== 404) throw new Error('Room lookup failed');
  return response.json();
}
\`\`\`

GET /api/v1/rooms?roomId=ABC234 needs no key and returns {exists:true,roomId,metadata} or 404 {exists:false,error}. Metadata includes room access settings, not passwords or management credentials.

DELETE /api/v1/rooms?roomId=ABC234 requires x-manage-token. Success is {success:true,message:"Room closed to new participants."}; invalid management access returns 403. Directory deletion blocks new joins; it does not forcibly terminate all existing peer connections.

OPTIONS returns 204 for the supported room API methods. Request limits are assigned by the administrator through the plan and shared across every key on the account, plus platform middleware limits. Errors use {error:string}: 400 invalid input, 401 invalid key, 403 management denial, 404 absent room, 429 rate limit. Do not assume a Retry-After header is always present on legacy room errors.

## Existing UI room endpoints

The standard UI uses GET/POST /api/rooms. GET reads room metadata; POST creates a room with a caller-supplied hostPub, performs action:join using roomId/password, or action:manage using roomId/token. Management changes password, approval, lock or end:true to close new admission. These use existing room/session authorization, not SDK grants. Prefer /api/v1/rooms for backend provisioning and the standard UI for host moderation.

## Embedding

Use the returned participant embedUrl or iframeSnippet. Participants still follow the room's password/admission flow. HTTPS and an appropriate camera/microphone/display Permissions Policy are required. The public /sdk.js helper is a legacy room embed, not @muvlk/sdk and not the isolated interface.

\`\`\`html
<iframe src="https://muvlk.vercel.app/chat/ABC234?embed=true"
  title="Muvlk room" allow="camera; microphone; display-capture; autoplay"
  style="width:100%;height:650px;border:0"></iframe>
\`\`\`

ABC234 is a placeholder. Use your actual returned URL. Validate event.origin and event.source for any supported embed events; use an exact parentOrigin configuration.

## Archives

Legacy room creation can accept persistence.publicKey (base64 X25519, 32 bytes) and an HTTPS persistence.webhookUrl. The developer holding that archive private key can decrypt archived copies. This is separate from participant-only SDK ciphertext storage and isolated Local mode. Static archive keys do not provide forward secrecy. Retention, delivery and secure webhook operation belong to that integration.

## Limits

Room capacity defaults to ten peers on signaling and is configurable; full mesh is not unlimited capacity. Standard file transfer validates a 100 MiB absolute maximum in securityConstants.js; memory/network constraints can impose smaller practical limits. SDK attachments are separately capped at 8 MiB. Neither is a tested unlimited-size transfer promise. Calls require encoded frame support on both peers and fail closed without it.

## Local Development

For a deliberately isolated local server, set MUVLK_API_ORIGIN=http://127.0.0.1:3000 in your backend environment. Do not use this origin in deployed examples. Use synthetic room data and local credentials for creation/deletion tests; never repoint destructive test harnesses at production.
`,
  messaging: `## Text and delivery

Use client.sendText(peerId, text) for one approved device. Select a connectedPeerIds entry for live sending. Listen for message and delivery before connect/send. Text is nonempty, at most 16 KiB UTF-8; serialized envelopes are capped at 32 KiB, so JSON expansion can reject smaller text. Pending texts are bounded to 128 and 1 MiB of ciphertext.

Queued means encrypted locally; sent means handed to RTCDataChannel; delivered means an authenticated device decrypted and acknowledged the ID. This is not a read receipt or durable storage result. Completion resolves delivered or failed. The ACK deadline is 15 seconds from enqueue; a failure does not prove non-receipt. No automatic live resend or global multi-device ordering is provided.

## Presence and connection

participant events report joined, connected and left. participants is an approved registry, not an online roster. connectedPeerIds identifies established data channels. connect resolves at signaling admission. Refresh/reconnect is explicit and requires fresh backend approval. Grant expiry, revocation, detected control loss and vault lock close the SDK's resources.

## Live interactions

Use client.interactions.typing, read, react, edit and delete. Chat events are authenticated to the sending peer. Edits/deletes enforce sender ownership and monotonic revisions; references are bounded to 4096. Typing expires after five seconds and active sends are limited to one/second.

These controls are live-only: they do not rewrite retained text history and are not replayed on reconnect. Read is an explicit user/application action. Do not equate presence with delivery or typing with human identity verification. See [generated signatures](/docs/sdk#generated-signatures).
`,
  media: `## One encrypted call per client

Voice, video, microphone/camera controls, device replacement and screen replacement are IMPLEMENTED with local Chrome synthetic-media tests. Public-network/mobile and other browser validation remain partial. No system-audio screen sharing is implemented.
`,
  attachments: `## Recipient-approved live files

Attachments are encrypted live transfers, not persistent objects. They are not stored with text history, delivered offline or resumed after reconnect. The limit is 8 MiB per nonempty file; recipients approve before data transfer.
`,
  examples: `## Runnable applications

| Example | Run from repository root | Boundary |
| --- | --- | --- |
| Vanilla JavaScript / Node booking chat | npm.cmd run sdk:example | Loopback mock customer/provider login, accepted booking, authorized text, four history modes |
| Isolated-origin text UI | npm.cmd --prefix packages/isolated-interface run example | Build SDK and isolated package first; separate hostnames and independent mock login |
| SDK media and attachments | npm.cmd run test:phase4:browser | Automated Chrome fixture with synthetic media and exact file-byte verification |

The first application includes Ephemeral, Local, External and Hybrid selection. Its external adapter uses a reference ciphertext file backend. The storage-server guide shows PostgreSQL/MongoDB driver injection. The PostgreSQL driver has local 17.6 engine tests; MongoDB replica-set and hosted operational validation remain required. These examples are local test applications and must not be deployed as production authentication.

## Checked recipes

examples/developer-portal/client.ts is the quickstart module. features.ts demonstrates media, attachments, storage and recovery with actual SDK types. BookingChat.tsx demonstrates React/Next client lifecycle cleanup, including unmount during asynchronous connection. Backend control requests are documented with literal placeholders and no browser master secret.

Run npm.cmd run test:docs for declaration/example compilation and route/contract checks. The SDK package must be built first. React and Next use the same browser SDK; there is no separate native or Python SDK. Only available JavaScript/TypeScript examples are shown.

## Production substitutions

Replace role-choice login with real authentication, derive membership from trusted records, approve device keys, protect cookie-backed routes from CSRF, and use HTTPS/WSS with an explicit network policy. Keep credentials in backend configuration. The demo's APIs are application examples, not additional public Muvlk control routes.
`,
  playground: `## Prepare a test request

This request builder does not send HTTP requests. It accepts no credentials and cannot mutate production. Select a control endpoint and edit its bounded test JSON. The output is a Node.js backend request using environment variables. Supply credentials only in your own test backend and do not log grants or response bodies containing tokens.

For the hosted onboarding flow, use the [SDK quickstart](/docs/quickstart). It also includes an optional local example. The [REST reference](/docs/api) supplies exact schemas and permissions. Create an API key with rooms:create, rooms:read and exact browser origins to register its application automatically; ordinary unregistered room API keys cannot authorize SDK control.
`,
  troubleshooting: `## Authorization fails

If your account API accepts the key but SDK setup reports Service setup pending or the internal registry returns 503, contact the Muvlk operator. The operator must activate the shared registry on the existing Muvlk deployments once. Developers should not change their keys or configure per-application hosting to repair this service issue.

404 on integration: check that signaling and forwarding are enabled, that both point to the same authority, and that the session belongs to this application. 401: check the application credential, expiry and revocation. 403: check permission, exact origin and backend-only use. 409: the session ended, keys changed, or an idempotency key conflicts. Do not bypass pinning to clear an error.

## Joined but no connected peer

connect resolves on signaling admission. Wait for participant connected. Confirm both users belong to the accepted session and both grants are current. Configure STUN/TURN for non-loopback networks. Relay-only fails when TURN is unavailable; it must not silently reveal the peer address via direct fallback.

## Calls or screen sharing fail

Check secure context, camera/microphone permissions, RTCRtpScriptTransform and Worker on both peers, the emitted worker URL and CSP. Screen capture needs a user gesture and replaces the video sender; system audio is not supported. Only one call/client is available. Surface permission rejection without retrying capture automatically.

## History is missing or cannot decrypt

Check the unlocked vault, exact account/device/origin/conversation scope, valid history authorization, retention and per-record failures. A new device key cannot decrypt old ciphertext without a usable same-scope backup. Do not reset keys on unlock failure. In Hybrid, inspect pendingCount and sync results; synced means storage accepted data, not recipient delivery. Cursor retirement should reset only the checkpoint, never discard the outbox.

## Isolated frame is blocked

Authenticate independently on the controlled origin. Launches are one-use and expire in at most 30 seconds; request a fresh authorized launch after failure. Verify distinct hostnames, cookie availability, allowed parent origin, CSP and enrollment. Never substitute parent claims or launch tokens for missing frame authentication.

## Frequently asked questions

### Is a database required?

No message database is mandatory for standard or Ephemeral messaging. Hosted billing, authentication and room/control metadata use the encrypted PostgreSQL shared-state adapter; production provisioning and historical migration require operator approval. Local single-process development retains its file backend. Persistent SDK history is separate and opt-in.

### Is the SDK post-quantum?

No. The static libsodium box protocol is different from standard V3's hybrid cryptography. The isolated wrapper does not change it.

### Does a paid plan register an SDK application?

An active assigned plan permits SDK registration. Create an API key with rooms:create, rooms:read and exact browser origins to register the application and credential together. The operator connects the shared registry once; developers can then register their own products without per-application Render settings.

### Can I recover messages after losing my keys?

Only with the supported usable encrypted backup and its secret under the exact scope, plus backend approval. Ciphertext alone and password resets cannot restore missing keys.

### Are all browsers and networks supported?

No universal support is claimed. Desktop Chrome loopback is tested; encoded frame support, third-party cookies, mobile suspension and real NAT/TURN need target-environment testing.

## Reporting a problem safely

Collect the SDK error code, page/version, browser, operation and sanitized timing. Do not attach plaintext, credentials, host links, private keys or vault secrets. No public incident submission service or SLA is implemented by this portal.
`,
  changelog: `## Hosted developer registration

Developers can register development and production origins from API keys, rotate a backend key while keeping its App ID, or revoke the linked registration. Existing apps can add a site from Website origins. Check [the existing-app walkthrough](/docs/quickstart#add-another-website-to-an-existing-app) before editing an active integration.

The [room cryptography guide](/docs/security#reading-the-room-test-results) links the V3 and Extreme100 test commands, pinned versions and observed results. The [integration record](/verification/484f62b.json) covers two independent developer accounts and websites.

## Local Phase 5 portal

Public documentation, generated SDK declarations, control API OpenAPI, searchable navigation, safe request builder and tested local integration recipes. This documents checked-out source; it is not a deployment announcement.

## SDK 0.2.0 with Phase 4 additions

client.interactions, client.media and client.attachments are additive to existing text/history APIs. Recovery adds encrypted backup import with a fresh signing key and exact logical scope. Storage-server adds reference transactional adapters and durable cursors. Rich controls and attachments remain live-only. Advanced peers must support the corresponding controls.

## Earlier phases

Phase 1 introduced optional scoped control authority and device proof. Phase 2 introduced the private direct SDK and encrypted live text. Phase 3 added the vault and four history modes. Phase 4 completed local advanced-feature paths while retaining database-engine, browser-network and production security gates.

The isolated interface remains private 0.1.0 with text/Ephemeral/Local only. Packages are unpublished. Standard V3 and the existing room/account/billing APIs retain their separate contracts.
`,
};
