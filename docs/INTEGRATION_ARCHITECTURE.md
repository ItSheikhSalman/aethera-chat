# Muvlk Developer Integration: architecture and implementation plan

Current continuation: see [Phase 4](INTEGRATION_PHASE4.md),
[final architecture](INTEGRATION_FINAL_ARCHITECTURE.md),
[implementation report](INTEGRATION_PHASE4_REPORT.md) and
[remaining gaps](INTEGRATION_REMAINING_GAPS.md). The phase summaries below are
historical; their Phase 3 omissions do not describe the current Phase 4 SDK.

Initial source inspection: 2026-10-30, baseline HEAD fb820c6. Phase 1/2 completion
review: 2026-11-01, current HEAD ccd0cb7 with uncommitted integration changes.
This report describes checked-out source, not a verified inventory of the
deployed Vercel site. Existing continuity/context files are preserved.

## Implemented Phase 1 status

The existing signaling service now owns an optional RAM-only integration
authority and namespaced HTTP control API. The website forwards server-to-server
requests without retaining authority state. Operator-configured hashed
application credentials, permission/origin checks, scoped participant grants,
socket-local Ed25519 device proof, private namespace isolation, expiration,
revocation and synchronous socket membership cleanup are implemented.

Read [INTEGRATION_PHASE1.md](INTEGRATION_PHASE1.md) for configuration, request
contracts, rotation, lifecycle and security boundaries, and
[INTEGRATION_PHASE1_REPORT.md](INTEGRATION_PHASE1_REPORT.md) for actual test
results and changed files. Standard room APIs, WebRTC, V3 crypto and UI use their
existing paths. Phase 1 introduced no deployment, dependency, persistent
integration database, developer SDK or new encryption protocol.

## Implemented Phase 2 status

**IMPLEMENTED / TESTED:** the private `packages/sdk` TypeScript package now
uses Phase 1 grants/Ed25519 proof, backend-approved device identities and pins,
the existing native RTCDataChannel engine and separate libsodium authenticated
boxes for ephemeral text/ACKs and SDP/ICE. Two real browser devices exchange
encrypted text. Explicit refresh/reconnect and grant/session/control-loss/
revocation cleanup close SDK-owned direct channels. No existing UI embed,
mandatory message database or V3 protocol change is required.

Read [INTEGRATION_PHASE2.md](INTEGRATION_PHASE2.md),
[INTEGRATION_PHASE2_REPORT.md](INTEGRATION_PHASE2_REPORT.md) and the
[SDK README](../packages/sdk/README.md) for source, APIs, local mock booking
example, exact test evidence and security limits. SDK crypto dependencies are
isolated from the main application. Integration remains disabled by default;
nothing was deployed, published or committed.

## Implemented Phase 3 status

**IMPLEMENTED / TESTED:** default ephemeral plus opt-in local IndexedDB, external
authenticated developer adapters and hybrid encrypted cache/outbox. Persistent
vaults restore device keys/pins; historical ciphertext uses the existing sodium
box primitive with separate retention/authorization, preserving live expiry/replay.
The developer-owned standalone JSON example demonstrates ciphertext-only storage,
authorized pagination, refresh/restart recovery and rejection of foreign access.

**PARTIALLY IMPLEMENTED:** offline storage-mediated messages for previously
enrolled devices. Hybrid provides durable bounded outage recovery; external
mode's failed-write ciphertext retries remain memory-only. No remote offline
retrieval/decryption receipt or guaranteed delivery is claimed.

**NOT IMPLEMENTED:** cross-device key recovery/migration, indefinite offline
authorization, durable/distributed Muvlk authority, SDK media/attachments or audit.
See [Phase 3 guide](INTEGRATION_PHASE3.md),
[report](INTEGRATION_PHASE3_REPORT.md) and
[SDK storage](../packages/sdk/docs/PHASE3_STORAGE.md).
**PARTIALLY IMPLEMENTED:** browser/network support demonstrated on desktop
Chrome loopback, with other browsers/mobile/public TURN networks unverified.
Static boxes provide no forward secrecy/post-compromise security. Revocation
cannot force noncompliant peers to forget prior content or erase delivered keys.

The design below mixes implemented stages with explicitly identified future
direction. All four storage modes are selectable; invalid options fail explicitly.

## Existing application

- Next.js 15 App Router, React 18, JavaScript, with native browser Web Crypto.
  Pages are in `src/app`; `ChatRoom.js` owns the existing chat/call interface.
- Next route handlers manage the room directory, optional developer accounts,
  keys, billing and bot ingress. Middleware supplies CSP, HTTPS enforcement,
  privacy headers and best-effort instance-local rate limits.
- `PeerManager` uses `NativeWebRTCTransport`: native RTCPeerConnection and
  framed, bounded RTCDataChannels; there is no Socket.IO or runtime PeerJS
  dependency. Mesh connections have quadratic room cost. The signaling server
  defaults to ten peers per room; claims of unlimited room capacity are invalid.
- `services/signaling-server` is a long-running Node HTTP/`ws` service. Its `/v1`
  WebSocket supplies presence and encrypted SDP/ICE routing, heartbeat, origin
  checks, size/rate limits and optional short-lived coturn credentials. It
  rejects chat/file payloads. `services/vercel-signaling` is a separate Nitro
  experimental path with weaker/different routing, not equivalent production
  integration infrastructure.
- Standard room creation uses `/api/rooms` or existing `/api/v1/rooms`, random
  six-character codes, a random invite secret, host ECDSA P-256 authority and
  management capability. Passwords use salted scrypt. Join validates directory
  policy and releases the invite secret. The client derives opaque rendezvous
  material from that secret and the room identifier. A room code alone is not
  cryptographic authentication. Host approval, lock, kick and end use existing
  host/session mechanisms; directory deletion alone does not kill established
  peer connections.
- Existing V3 crypto combines X25519 and ML-KEM, room-secret-authenticated
  handshake, HKDF purpose keys, XChaCha20-Poly1305 messages and project-specific
  hybrid ratchets. Identity certificates/pins and safety numbers are optional.
  Attachments use authenticated AES-GCM chunks. Calls/screens use native media
  with additional per-frame encryption and capability checks. These project
  protocols are not Signal, and passing tests is not an independent audit.
- Existing messages live in browser memory. Browser storage retains preferences
  and transient room setup; optional identity vaults use IndexedDB. There is no
  required persistent message database. However `roomDirectory.js` already
  writes encrypted JSON metadata using `store.js`; optional accounts, API keys,
  billing and session revocations also use disk. Thus the current source is
  database-free in the sense of no database service, not free of all disk writes.
  This distinction must not be hidden or changed by a broad rewrite.
- `archiveEnvelope.js` and existing embed archive configuration encrypt a copy
  to a developer-owned static key. The developer can decrypt that copy. Static
  recipient-key compromise exposes historical archives; the existing comment
  claiming archive forward secrecy is inaccurate. This path is preserved but
  is not used for participant-only integration storage.
- Standard communication includes multi-peer text, emoji/stickers, typing,
  receipts, edits/deletes/reactions, encrypted file transfer, audio/video,
  screen sharing, media controls, hand raising, lobby approval, host moderation,
  QR/invite links, SDK iframe embeds, reconnection and explicit connectivity
  policies. Bot authentication/payments are optional ancillary services.
- Developer login uses WhatsApp OTP and encrypted HttpOnly cookies; key issuance
  checks entitlements. Standard communication has no mandatory account. The
  existing API SDK provisions rooms; `public/sdk.js` embeds the existing UI and
  validates iframe source/origin. Neither grants scoped third-party identities.

## Existing API inventory

`/api/rooms`, `/api/v1/rooms`, `/api/status`, `/api/v1/keys`,
`/api/keys/generate`, `/api/auth/session`, `/api/auth/logout`,
`/api/auth/wa/request-otp`, `/api/auth/wa/verify-otp`, `/api/wa/webhook`,
`/api/wa/outbox`, `/api/v1/billing/plans`, `/api/v1/billing/checkout`,
`/api/v1/billing/submit`, `/api/v1/billing/order`. Whop login/callback redirect
and Whop billing/webhook/activation legacy routes are disabled/removed. Signaling
has `/healthz` and `/v1`. Route contracts remain unchanged.

## Deployment findings

Vercel config exists for Next. Render config exists for the signaling service
and separate WhatsApp bot. Docker/Caddy/coturn deployment examples are present.
Encrypted file metadata requires a persistent, single Next process for reliable
existing developer/directory operation. A Vercel filesystem is not a durable or
shared store. No new hosting, cloud deployment, message database or SFU is part
of this implementation. Actual production configuration has not been inspected.

## Optional integration design

1. Keep standard UI, room APIs, V3 crypto and signaling behavior unchanged.
   Integration is disabled unless explicitly configured on the existing
   long-running signaling service.
2. Put authoritative, expiring integration sessions in that service's RAM,
   avoiding serverless per-instance session/revocation races. Add a namespaced
   `/api/v1/integration` control API and a Next forwarding route for the website
   URL. Do not put developer credentials in WebSocket URLs or browser bundles.
3. Register applications using operator-supplied server-only hashed secrets
   and exact browser origins. Backends create sessions and authorize named
   participants/devices. Short-lived opaque random bearer tokens are scoped to
   application, session, device key and origin; store only hashes in RAM.
   Revocation invalidates tokens and closes active integration sockets.
4. Extend the existing `/v1` join with optional integration credentials. Reserve
   an integration-only rendezvous namespace and reject public joins into it,
   including after session deletion. Reuse the existing NativeWebRTCTransport
   framing, negotiation and queues; SDK reconnect requires fresh authorization
   and is explicit, while standard reconnect behavior remains; never relay chat through
   signaling. Bind peer IDs to backend-approved public device keys.
5. Use a maintained implementation of established authenticated public-key
   encryption (NaCl authenticated boxes through libsodium), not a new KDF,
   ratchet or claimed Signal implementation. Encrypt on-device separately for
   each authorized recipient device and the sender device for history. Encrypt
   routing metadata inside the authenticated box and verify it on receipt.
   Keep long-term private keys on devices. Require key pinning against the
   app-approved registry; key changes require explicit backend enrollment.
6. Use strict, ciphertext-only envelopes and storage contracts. Ephemeral is
   the implemented default. IndexedDB stores ciphertext locally
   when selected. External
   adapters authenticate to the application's own backend, authorize every
   read/write, deduplicate by scoped envelope ID and paginate with opaque cursors.
   Muvlk never needs database credentials or calls arbitrary webhooks.
7. The separate browser/TypeScript SDK package and standalone GharWork-style
   sample now provide test-only login and accepted booking authorization.
   Encrypted file-backed sample storage, IndexedDB/vault restoration and hybrid
   synchronization are implemented. No real credentials or access to GharWork
   source. Keep media/attachments absent
   in this SDK until their complete integration paths are implemented/tested;
   existing standard media/files remain available.
8. Phase 2 verified regression, real HTTP/WebSocket authorization, browser P2P
   encrypted delivery, refresh/reconnect, revocation, concurrency, tampering and
   duplicates. Phase 3 adds storage failure/quota/auth/retention/sync tests. Document
   actual evidence and gaps without treating future plans as working options.

## Risks and release boundaries

- A developer controlling delivered JavaScript can read plaintext/keys; an
  application controlling identity enrollment can substitute approved keys.
  Device pinning detects unexpected changes but is not key transparency.
  Out-of-band key comparison is needed to challenge the identity authority.
- Authenticated boxes do not provide a Signal/MLS messaging ratchet, forward
  secrecy for archived static-key history, or post-compromise security. Do not
  infer those properties from encrypted payloads or existing V3 documentation.
- Cryptographic library review and application security review are different.
  Tests can verify this implementation's behavior but cannot establish a complete
  independent security audit. Production release requires external review.
- Offline previously authorized devices can retain old keys/history. Revocation
  cannot erase content already delivered. Honest SDKs close peer connections on
  control-plane loss/expiry; malicious former peers cannot be forced to forget.
- RAM sessions disappear on restart. Restart invalidates all old tokens. Multiple
  replicas need sticky routing/shared transient authority before enabling this
  mode; no silent stateless-token revocation claims.
- Full mesh/mobile capacity and TURN requirements remain. SDK media/attachment
  requests must fail explicitly until supported; no silent security downgrade.
- Existing encrypted JSON metadata behavior is preserved. Eliminating existing
  metadata writes would be a separate compatibility-sensitive migration.

Phase 1 proceeded under the user's implementation/continuation authorization.
No deployment, package publication or paid resource creation is authorized here.
