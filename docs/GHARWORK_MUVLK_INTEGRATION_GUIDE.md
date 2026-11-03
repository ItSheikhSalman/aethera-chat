# GharWork integration with Muvlk

Status, 2026-11-02: **VERIFIED locally; hosted activation INCOMPLETE.** GharWork
can develop against the included customer/provider backend and real SDK now.
Production application registration, exact browser origins and deployment are
still required. TURN absence does not prevent local SDK/text development or a
working DIRECT path; it limits connectivity on networks that require a relay.

## 1. Install the actual private SDK

Use Node.js 24 and an authorized checkout of this private repository. The package
is `@muvlk/sdk` **0.2.0**, with additive Phase 4 APIs. It is not published on npm:
`npm install @muvlk/sdk` from the public registry is not the installation path.
Pin the reviewed integration commit and record it alongside the package version;
version 0.2.0 alone does not identify the source revision.

```powershell
git clone --branch main https://github.com/ItSheikhSalman/aethera-chat.git
Set-Location aethera-chat
git rev-parse HEAD
npm.cmd ci
npm.cmd --prefix services/signaling-server ci
npm.cmd --prefix packages/sdk ci
npm.cmd run sdk:build
npm.cmd run test:sdk
npm.cmd run sdk:example
```

### Local Development

Open `http://127.0.0.1:3042` in two browser profiles. Choose customer/provider,
have the provider accept the booking, then connect both clients and send text.
The mock role selector is test authentication and must not be deployed.
The example uses random synthetic backend credentials and local signaling.

For a separate GharWork frontend, install the already built package from the
authorized checkout: `npm install /absolute/path/to/aethera-chat/packages/sdk`.
Keep the checkout intact when rebuilding: SDK build inputs include sibling native
transport code. Public export is the ESM package root plus TypeScript declarations.
For a no-bundler prototype serve `packages/sdk/dist/browser.js` as `/sdk.js`.
Serve `dist/media-worker.js` adjacent to the final SDK bundle and verify its
`new URL('./media-worker.js', import.meta.url)` resolution after bundling.
Never serve the repository, environment files or test fixtures as a public folder.

## 2. Authentication and ownership

There are two different credentials:

| Credential | Purpose | Owner |
| --- | --- | --- |
| Console-issued `muvlk_sk_...` API key | Existing public-room API and its subscription/quota rules | GharWork backend only |
| Registered application secret, canonical 43-character base64url | Advanced `/api/v1/integration` control API used by this SDK | GharWork backend only; Muvlk registry stores its SHA-256 hash |

A console subscription/API key does not register an integration application or
authorize the advanced control API. Registration is currently operator-controlled;
there is no self-service application registration endpoint. GharWork users sign
in to **GharWork**, whose backend enforces customer/provider booking membership.
Muvlk's developer WhatsApp login, billing, subscriptions and key quotas remain
separate supported website features; do not substitute its bridge secret for an
application credential or give it to GharWork clients.

For a real GharWork application, the operator needs the chosen `appId`, exact
HTTPS frontend origin(s), allowed device count and permissions. No real GharWork
registration or application secret has been provisioned by this handoff.

## 3. Booking/session/device flow

1. Authenticate the GharWork user server-side. Resolve booking and participant IDs
   from trusted records; do not accept client-supplied account ownership.
2. After the provider accepts, create a Muvlk integration session. Persist the
   `bookingId -> sessionId` mapping in GharWork and serialize concurrent creation.
   Use a stable random `Idempotency-Key` for retries within the authority lifetime.
3. Each browser generates or unlocks its own `DeviceIdentity`. The backend checks
   booking membership, exact origin, participant identity and device enrollment
   policy before authorizing the two public keys. A changed key requires explicit
   revoke/re-enrollment approval; do not auto-approve it as a refresh.
4. Backend returns `{grant, session}` to that authenticated device, unwrapping
   Muvlk's `{success:true,data:...}` envelopes. Never return the application secret.
5. SDK proves possession, validates the registry and connects WebRTC. Wait for a
   `participant` event with `state: 'connected'` or `connectedPeerIds`; `connect()`
   alone proves signaling admission, not a ready data/media channel.
6. Refresh by authorizing the same approved device again and calling the SDK's
   `refresh()`. Revoking a participant/device or ending a session closes access.
   `reconnect()` requires fresh authorization; there is no automatic reconnect loop.

Integration sessions are not public six-character rooms and cannot be joined
through public room links. The separate `/api/v1/rooms` API retains the existing
personal/embed flow; see [its contract](API.md). Use integration sessions for
booking-controlled SDK access rather than mixing the two namespaces.

## 4. Exact backend API

Base prefix: `/api/v1/integration`, on the configured signaling authority or
Next.js forwarder. The canonical website origin is `https://muvlk.vercel.app` and
`wss://muvlk.onrender.com/v1`; advanced API enablement there is **not verified**.
The signaling HTTP origin is `https://muvlk.onrender.com`; configure `MUVLK_CONTROL_ORIGIN` on the GharWork backend and its public SDK signaling URL through the GharWork frontend environment. The Developer Portal is `https://muvlk.vercel.app/developers` and docs are `https://muvlk.vercel.app/docs`. Control HTTP and WebSockets must use the same authority instance.

Every operation needs `Authorization: Bearer APPLICATION_SECRET` and
`X-Muvlk-Application: APP_ID`. POST needs JSON. Send from the backend with no
browser `Origin`/`Sec-Fetch-*` headers; do not forward those headers blindly.
No query parameters; GET/DELETE have no body. Responses are `no-store`.

| Method/path below prefix | Result |
| --- | --- |
| `POST /sessions` | Create session: optional `ttlSeconds`, `maxParticipants` (device slots) |
| `GET /sessions/{sessionId}` | Active registry/snapshot, no grant tokens |
| `POST /sessions/{sessionId}/participants` | Authorize/refresh device; returns grant |
| `DELETE /sessions/{sessionId}/participants/{participantId}/devices/{deviceId}` | Revoke one device |
| `DELETE /sessions/{sessionId}/participants/{participantId}` | Revoke participant |
| `DELETE /sessions/{sessionId}` | End session |
| `DELETE /application` | Revoke current application's authority; requires explicit permission |

Backend request example (environment names here are GharWork configuration,
not browser variables or extra variables to add to the Muvlk Vercel import):

```js
// Set this flag only for your authorized booking workflow, never a production test.
if (process.env.MUVLK_ALLOW_CONTROL_MUTATIONS !== '1') throw new Error('Operation not authorized');
const origin = process.env.MUVLK_CONTROL_ORIGIN || 'https://muvlk.vercel.app';
const response = await fetch(new URL('/api/v1/integration/sessions', origin), {
  method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
  headers: {
    Authorization: 'Bearer ' + process.env.MUVLK_APPLICATION_SECRET,
    'X-Muvlk-Application': process.env.MUVLK_APP_ID,
    'Content-Type': 'application/json',
    'Idempotency-Key': bookingOperationId, // persisted random 16-128 character ID
  },
  body: JSON.stringify({ ttlSeconds: 3600, maxParticipants: 2 }),
});
const result = await response.json();
if (!response.ok || result.success !== true) throw new Error('Muvlk control request rejected');
const session = result.data; // Save mapping under the authorized booking.
```

For participant authorization send `participantId`, `deviceId`, `origin`,
`authenticationPublicKey`, `encryptionPublicKey`, and optionally `ttlSeconds`
and `operations`. IDs are 1-64 alphanumeric/underscore/hyphen characters. Keys
are canonical unpadded base64url, exactly 32 decoded nonzero bytes; use
`identity.enrollment`, not hand-built key material. Grant defaults are
`signaling:join` and `signaling:send`; `turn:credentials` must be explicitly
granted when needed. See [OpenAPI](../public/docs/openapi.json) and
[the complete reference](DEVELOPER_API_REFERENCE.md).

## 5. Frontend messaging, media and files

Use the compiled [client example](../examples/developer-portal/client.ts) and
[React lifecycle example](../examples/developer-portal/BookingChat.tsx).
Their `/api/authorize` and `/api/session` callbacks are **GharWork-owned routes**,
implemented by the mock example; they are not extra Muvlk hosted endpoints.
`authorize` returns `Authorization`; `fetchSession` returns `SessionSnapshot`.

```ts
client.on('message', message => displayText(message.text));
client.on('delivery', event => updateDelivery(event.id, event.status));
const peerId = client.connectedPeerIds[0];
if (!peerId) throw new Error('Wait for an authorized connected peer');
const receipt = client.sendText(peerId, 'Hello');
const delivered = await receipt.completion; // delivered OR failed; inspect status

client.on('media', event => showCallState(event));
const callId = await client.media.call(peerId, { video: true });
// Receiver explicitly accepts: await client.media.accept(incomingCallId)
await client.media.shareScreen(callId); // User gesture and browser permission
await client.media.stopScreen(callId);
client.media.end(callId);

client.on('attachment', event => showTransfer(event));
const transfer = await client.attachments.send(peerId, selectedFile);
// Receiver approves: client.attachments.accept(offer.id)
await transfer.completion;
// Receiver after completion: client.attachments.createDownload(transferId)
```

Calls require a connected data peer and `RTCRtpScriptTransform`/Worker support;
unsupported browsers fail before capture. Voice uses `call(peerId)`; screen
sharing replaces video and does not capture system audio. One call/client.
Attachments: maximum 8 MiB, four transfers, 16 MiB declared total, explicit
receiver acceptance, integrity verification, no offline/resume/persistence.
Revoke download URLs and release transfers; destroy the client and identity on
logout/unmount, and lock any vault. See [media/file API](../packages/sdk/docs/PHASE4.md).

DIRECT and relay paths retain encryption. Direct SDK JavaScript is trusted with
plaintext and unlocked keys: XSS or malicious GharWork frontend code can access
them. Servers/relays see metadata and ciphertext. SDK text uses its documented
device-key crypto_box protocol; do not describe it as the personal-chat V3 ratchet.
SDK media reuses Muvlk's encrypted-frame worker. The separate isolated-interface
package is text/Ephemeral/Local UI only, not the complete media/file SDK surface.

## 6. Optional history and events

Default is Ephemeral. Local uses an explicit encrypted IndexedDB vault; External
stores ciphertext through a developer adapter; Hybrid adds encrypted local cache
and an outbox. Use `StorageConfiguration`, `DeviceVault`, and adapter **version 2**.
Scope by application/account/conversation/device and enforce membership, retention
and device proof on every backend request. Do not store live envelopes as history
envelopes. Never reset a vault on wrong passphrase or discard pending data on an
invalid cursor. See [history](../packages/sdk/docs/PHASE3_STORAGE.md) and
[the working backend](../packages/sdk/examples/gharwork/storage-backend.mjs).

`@muvlk/storage-server` supplies PostgreSQL/MongoDB adapters with injected drivers;
retain its sibling SDK checkout layout. MongoDB requires replica-set transactions.
Keep database credentials/cursor MAC keys on GharWork's server, independently
recoverable. The Muvlk website's nine Supabase control documents do not contain
SDK history. Local history needs no external storage service.

There is **no advanced integration webhook subscription or server-side message
event feed**. Actual events are SDK `status`, `participant`, `message`, `delivery`,
`error`, `envelope`, `persistence`, `chat`, `media`, and `attachment`. Their exact
types are in [types.ts](../packages/sdk/src/types.ts). Delivery is an encrypted
device ACK, not a human read receipt or durable storage acknowledgment.
The legacy public-room archive option is a separate opt-in mechanism, not this
SDK's webhook contract. `/api/wa/webhook` and `/api/wa/outbox` are the private
WhatsApp bridge, not GharWork callbacks; never poll/ack them as a developer client.
GharWork owns durable business notifications and deduplication for its own events.

## 7. Limits and failure handling

- Sessions: 1-86400 seconds, default 3600; grants: 1-600 seconds, default 300,
  capped by session expiry. Device slots, not people, consume capacity.
- Control body: 16 KiB; forwarding response: 64 KiB; deadline: ten seconds.
  Authority budgets/minute: 1200 global, 120 observed IP, up to 240/app; Next
  adds 120/minute. Respect 429/Retry-After rather than hammering retries.
- HTTP errors: 400 validation, 401 credentials, 403 policy, 404 missing/disabled,
  409 device/session/idempotency conflict, 413 size, 415 media type, 426 HTTPS,
  429 limit, 502/503 unavailable. Error shape is `{success:false,error:{code,message}}`.
- Text ACK timeout: 15 seconds. Failure can mean uncertain delivery; do not
  automatically resend. Queue is bounded at 128 messages/1 MiB/client.
- Signaling authority and create-session idempotency are RAM-backed. A restart
  loses sessions/grants. Keep durable booking mappings, reconcile expired/missing
  authority, and create fresh sessions/devices under backend policy. Run one
  authority; multi-replica coordination is not implemented.

## 8. Deployment configuration and tests

| Component | Required configuration (values stay private) |
| --- | --- |
| GharWork backend | `MUVLK_CONTROL_ORIGIN`, `MUVLK_APP_ID`, `MUVLK_APPLICATION_SECRET`; real auth/booking/device policy |
| GharWork browser | appId, exact WSS `/v1` URL, authenticated backend callbacks, media-worker asset; explicit ICE configuration |
| Render authority | `MUVLK_INTEGRATION_ENABLED=1`, reviewed `MUVLK_INTEGRATION_APPLICATIONS`, exact origins, trusted-proxy policy; signaling-only startup |
| Next forwarder | `MUVLK_INTEGRATION_ENABLED=1`, `MUVLK_INTEGRATION_CONTROL_ORIGIN`; website DB/secret configuration remains server-only |
| Optional GharWork history | private database/driver configuration, cursor-key ring, authenticated adapter routes, retention/backup policy |
| Optional reliable relay | real coturn host, short-lived credentials; shared root only on coturn/Render, never NEXT_PUBLIC |

The SDK defaults to `iceServers: []`. Unlike personal chat, it does not automatically
retrieve integration TURN credentials. Supply fresh, policy-authorized temporary
credentials through GharWork's backend and SDK `iceServers`; its
`iceTransportPolicy: 'relay'` requires explicit TURN. This is an integration task,
not a shipped generic HTTP TURN endpoint. Do not expose the coturn shared secret.

Supported automated commands from this checkout:

```powershell
npm.cmd run test:sdk
npm.cmd run test:storage-server
node --test services/signaling-server/integration.test.mjs
node scripts/test-integration-http.mjs
node scripts/test-integration-phase4.mjs browser
npm.cmd run test:docs
```

The browser group runs real local WebRTC text/ACKs, outsider denial, revocation,
expiry/reconnect, Local/External/Hybrid history, encrypted media/files, recovery
and cross-tab synchronization. These five suites passed again on 2026-11-02;
evidence is `artifacts/phase4-browser-WL2ZHF`. Production build also passed.
They use synthetic accounts and do not contact GharWork or production billing.

For deployed acceptance use two approved GharWork test accounts on an accepted
booking and one outsider. Verify deny-before-accept, exact device enrollment,
encrypted text/ACK, revocation/expiry, restart reconciliation, storage recovery,
audio/video/screen/file integrity, and cleanup. Test DIRECT on the actual networks
first, then verify a selected **relay** candidate on two independent networks.
Do not log tokens/SDP/IP addresses or send real payments/WhatsApp messages.

The user's reported successful inter-city DIRECT calls are preserved; their
networks/candidate types were not independently measured here. Current observed
live Render TURN issuance says unconfigured. This limits relay-dependent access,
not GharWork's ability to implement and test the existing SDK now.
