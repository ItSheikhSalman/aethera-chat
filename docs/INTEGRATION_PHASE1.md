# Muvlk Developer Integration: Phase 1

Phase 1 implements an optional authenticated control plane in the existing
Node signaling process. It creates private integration sessions and authorizes
device-bound signaling access. It does not implement a developer messaging SDK,
message persistence, a new encryption protocol, or a GharWork application.

Standard room APIs, UI, V3 encryption, native WebRTC, file transfer and media
remain on their existing paths. Integration is disabled by default. There is no
new database service, account requirement, dependency, hosting or deployment.
Existing encrypted metadata files used by standard rooms and developer billing
are separate from the new RAM-only integration authority.

## Architecture and trust

```text
Application backend -- application credential --> Next forwarding route
                                                 |
                                                 v
                                    Existing Node signaling process
                                    RAM sessions, token hashes, registry
                                                 ^
                                                 |
Participant device -- scoped token + Ed25519 proof --> existing /v1 WebSocket
```

The backend may call the signaling control API directly, or use the website's
forwarding route. Next retains no integration registry, token state or session
authority. Its server-only forwarding target comes from configuration, never
from request input. Requests cannot redirect credentials to another endpoint.

The application backend authenticates its own users and checks business policy
(for example, an accepted booking). Muvlk trusts that backend to approve device
keys and membership. An Origin header is an additional constraint, never an
identity credential. CORS is not authentication.

Public device keys are metadata visible to the authority and the application's
authorized backend. Private device keys remain on devices. The Ed25519 proof
authenticates signaling access; enrollment of a 32-byte encryption public key
does not itself implement or prove an encryption protocol.

## Configuration and registration

The developer console now also provides authenticated application registration,
origin management, secret rotation and revocation. The signaling service can
load its registry through an authenticated, bounded HTTPS snapshot feed;
unchanged registrations preserve sessions and stale managed access is revoked.
See [SDK applications](SDK_APPLICATIONS.md) for the one-time bridge configuration.
The static operator registry below remains supported.

On the signaling process, set `MUVLK_INTEGRATION_ENABLED=1` and supply the
server-only JSON `MUVLK_INTEGRATION_APPLICATIONS` registry. Otherwise all
integration control operations return 404 and the reserved WebSocket namespace
is still unavailable to standard users. Malformed enabled registries fail
startup instead of disabling authorization.

Example registry, with placeholders that must be replaced before use:

```json
[
  {
    "appId": "gharwork",
    "secretHash": "<64_LOWERCASE_HEX_SHA256_OF_RANDOM_SECRET>",
    "origins": ["https://gharwork.example"],
    "enabled": true,
    "permissions": [
      "sessions:create", "sessions:read", "participants:authorize",
      "participants:revoke", "sessions:end"
    ],
    "rateLimitPerMinute": 240,
    "maxParticipants": 10
  }
]
```

Generate a cryptographically random 32-byte secret, encode it as unpadded
base64url (43 characters), and hash the UTF-8 encoded secret with SHA-256. Put
only the lowercase hexadecimal hash in the registry. Deliver the secret to the
application backend through a secure operator-controlled channel. Keep both
configuration and credentials out of frontend variables, source commits, URLs
and logs. Never name these variables with a `NEXT_PUBLIC_` prefix.

Applications have unique 1-64 character identifiers using letters, digits,
underscores and hyphens. Registry limits are 128 applications and 32 origins per
application. Origins must equal the URL's canonical origin exactly: no wildcard,
credentials, path or trailing slash. HTTPS is required; development permits HTTP
on loopback only. Production integration registry origins must use HTTPS.

`permissions` defaults to the five permissions in the example. The additional
`application:revoke` permission must be granted explicitly when whole-application
revocation is needed. `enabled` defaults to true. Rate limits default to 240
requests/minute per application; the HTTP handler also caps this at 240.

The website forwarding route separately needs:

```dotenv
MUVLK_INTEGRATION_ENABLED=1
MUVLK_INTEGRATION_CONTROL_ORIGIN=https://muvlk.onrender.com
```

The target must be an exact origin with no path, query or credentials. HTTPS is
required in production for both client requests and the authority target.
Development permits a loopback HTTP target. Configuring Next alone does not
enable the signaling authority.

### Credential rotation and operator changes

Use either `secretHash` or `credentials`, never both. `credentials` supports one
or two hash entries and optional expiration timestamps in Unix milliseconds:

```json
"credentials": [
  { "secretHash": "<OLD_SECRET_SHA256_HEX>", "expiresAt": 2000000000000 },
  { "secretHash": "<NEW_SECRET_SHA256_HEX>" }
]
```

1. Generate and securely distribute a fresh application secret.
2. Configure the old and new hashes with a short, explicit overlap window.
3. Restart the signaling process to load configuration; recreate sessions and
   enroll devices because its RAM authority is lost on every restart.
4. Switch the application's backend to the new secret before the old deadline.
5. Remove the old hash on the next configuration update and restart.

An expired credential is rejected on every request. Registry reload without a
restart is not implemented. Restart invalidates every application's sessions;
rotation is not a zero-downtime migration of active RAM sessions. Credential
expiration alone does not revoke already-issued participant grants. Use session,
participant or application revocation for immediate access removal. A restart
can also disable an application by setting `enabled=false`.

## HTTP control API

All endpoints use the `/api/v1/integration` prefix on both the signaling process
and the website. Every operation requires these server-to-server headers:

```http
Authorization: Bearer <APPLICATION_SECRET>
X-Muvlk-Application: gharwork
Content-Type: application/json
```

Authentication compares fixed-size digests using `timingSafeEqual`, including
dummy comparisons for missing applications. Permissions are enforced per
operation. A client cannot override its authenticated application with a JSON
field. Foreign session IDs return 404. Origin and browser fetch-site/destination
headers are rejected on this backend-only API. Responses are JSON and no-store.

| Method and suffix | Permission | Result |
| --- | --- | --- |
| `POST /sessions` | `sessions:create` | 201, create or replay a session request |
| `GET /sessions/{sessionId}` | `sessions:read` | 200, session and approved public device metadata |
| `POST /sessions/{sessionId}/participants` | `participants:authorize` | 201, enroll/refresh one device and issue its grant |
| `DELETE /sessions/{sessionId}/participants/{participantId}` | `participants:revoke` | 200, revoke all this participant's devices |
| `DELETE /sessions/{sessionId}/participants/{participantId}/devices/{deviceId}` | `participants:revoke` | 200, revoke one device |
| `DELETE /sessions/{sessionId}` | `sessions:end` | 200, end session; repeat deletion is safe during retention |
| `DELETE /application` | `application:revoke` | 200, disable caller's application and revoke all its sessions |

Whole-application revocation lasts for the current process lifetime. Subsequent
calls using that application's credentials return 401. To keep it disabled
after a restart, also update the operator registry. No endpoint lets an
application register itself, change permissions, or enable another application.

### Create a session

```http
POST /api/v1/integration/sessions
Authorization: Bearer <APPLICATION_SECRET>
X-Muvlk-Application: gharwork
Content-Type: application/json
Idempotency-Key: booking_123_request_01

{"ttlSeconds":3600,"maxParticipants":2}
```

The body accepts only `ttlSeconds` and `maxParticipants`; `{}` selects defaults.
Lifetime is 1-86400 seconds, default 3600. The participant limit counts devices,
including approved devices whose tokens have expired, rather than distinct
human users. It defaults to the application's configured limit and cannot
exceed it. Expired devices retain their approved keys and consume slots until
explicitly revoked or the session terminates; the same device can refresh.

```json
{
  "success": true,
  "data": {
    "appId": "gharwork",
    "sessionId": "<43_CHARACTER_RANDOM_SESSION_ID>",
    "rendezvousId": "muvlk-integration:v1:<SESSION_ID>",
    "state": "active",
    "createdAt": 2000000000000,
    "expiresAt": 2000003600000,
    "maxParticipants": 2,
    "devices": []
  }
}
```

IDs have 256 bits of randomness. `Idempotency-Key` is optional, 16-128 characters
using letters, digits, underscore or hyphen, and scoped to the application. The
same normalized lifetime and participant count returns the original session;
changed parameters return 409. A retained ended session stays ended. Once the
session tombstone is cleaned, its key is also forgotten: this is bounded
process-local deduplication, not durable booking uniqueness. Other endpoints
reject this header. The backend must maintain its own booking/session mapping.

### Authorize a device

```http
POST /api/v1/integration/sessions/<SESSION_ID>/participants
Authorization: Bearer <APPLICATION_SECRET>
X-Muvlk-Application: gharwork
Content-Type: application/json

{
  "participantId": "ali",
  "deviceId": "phone",
  "origin": "https://gharwork.example",
  "authenticationPublicKey": "<RAW_32_BYTE_ED25519_KEY_BASE64URL>",
  "encryptionPublicKey": "<32_BYTE_PUBLIC_KEY_BASE64URL>",
  "ttlSeconds": 300,
  "operations": ["signaling:join", "signaling:send"]
}
```

The backend must first verify the logged-in user, booking membership and device
enrollment. Participant/device identifiers use the same 1-64 character rules as
application IDs. Keys must be canonical unpadded base64url, decode to 32 bytes,
and not be all-zero. Origins must be in this application's registry.

Allowed operations are `signaling:join`, `signaling:send`, and `turn:credentials`.
Join is mandatory; the default is join and send. TURN is opt-in and still needs
the existing TURN service configuration. Future SDK messaging/media/storage
operations are rejected rather than advertised prematurely.

```json
{
  "success": true,
  "data": {
    "appId": "gharwork",
    "sessionId": "<SESSION_ID>",
    "participantId": "ali",
    "deviceId": "phone",
    "peerId": "<32_HEX_CHARACTER_SERVER_ASSIGNED_PEER_ID>",
    "rendezvousId": "muvlk-integration:v1:<SESSION_ID>",
    "origin": "https://gharwork.example",
    "token": "<43_CHARACTER_RANDOM_PARTICIPANT_TOKEN>",
    "expiresAt": 2000000300000,
    "sessionExpiresAt": 2000003600000,
    "operations": ["signaling:join", "signaling:send"]
  }
}
```

Only the token hash is retained in authority state. Pass the grant to its
intended device using the application's authenticated HTTPS response. Tokens
are scoped to application, session, participant, device keys, origin, operations
and expiration. Lifetime is 1-600 seconds, default 300, capped by the session.

Refreshing the same device with identical approved keys/origin replaces its
token and immediately closes its previous signaling socket. Changed keys or
origin return 409: explicitly revoke and re-enroll after backend policy checks.
Only one socket may be attached to a device token. Retrieval returns public
device metadata, never token hashes or raw tokens.

### Errors and request limits

```json
{"success":false,"error":{"code":"invalid_credentials","message":"Invalid application credentials."}}
```

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `invalid_request` | Invalid fields/encoding, duplicate headers, JSON or query/body |
| 401 | `invalid_credentials` | Missing, malformed, expired or disabled application credential |
| 403 | `forbidden` | Permission/origin rejection or browser control request |
| 404 | `not_found` | Disabled integration, unknown endpoint or inaccessible session |
| 405 | `method_not_allowed` | Unsupported operation method |
| 408 | `request_timeout` | Body deadline exceeded |
| 409 | `conflict` | Ended session, changed device keys or idempotency conflict |
| 413 | `request_too_large` | Body exceeds 16 KiB |
| 415 | `unsupported_media_type` | POST is not application/json |
| 426 | `secure_transport_required` | HTTPS required |
| 429 | `rate_limited` | Request or resource capacity reached |
| 500 | `internal_error` | Sanitized authority failure |
| 502 | `unavailable` | Website could not safely obtain the authority response |
| 503 | `unavailable` | Website forwarding target missing/invalid |

Unknown fields, non-object bodies and invalid UTF-8 are rejected. GET/DELETE
accept no body. The authority detects duplicate sensitive raw headers; the
website preserves forwarded header values for authority validation. Body
reading and forwarding have ten-second deadlines. Website responses are bounded
to 64 KiB; redirects, malformed JSON and inconsistent success status fail closed.

Authority HTTP budgets are 1200 requests/minute globally, 120 per observed IP,
and min(configured rate, 240) per application. Global/IP budgets include invalid
authentication attempts. At most 5000 rate buckets are retained. The website
adds a separate best-effort middleware integration budget (120/minute), isolated
from normal room requests. Behind the forwarder, the authority normally observes
the Next backend's IP, so backends share that IP/global budget; these limits do
not imply arbitrary API capacity or distributed rate coordination.

RAM capacity defaults are 1024 sessions total, 128 per application and 8192
active token hashes. A session allows at most min(`MAX_ROOM_PEERS`, 64) devices;
the standard default is ten. Ended/expired sessions occupy capacity for their
60-second tombstone retention. Existing room/IP/connection/negotiation limits
also apply. The HTTP server caps connections at 2048 and existing WebSockets
default to 50 connections per IP. These are bounds, not load-test certification.

## WebSocket authentication contract

Use the existing `/v1` endpoint over WSS in production. Credentials belong in
WebSocket messages, never URL parameters. The server rejects token/secret URL
parameters and existing long-lived developer-key URL use. Normal standard
clients use their existing join protocol unchanged.

First send:

```json
{
  "type": "ROOM_JOIN",
  "rendezvousId": "muvlk-integration:v1:<SESSION_ID>",
  "peerId": "<SERVER_ASSIGNED_PEER_ID>",
  "integration": {"token":"<PARTICIPANT_TOKEN>"}
}
```

The server validates scope, exact socket origin, TLS and expiration, then sends:

```json
{"type":"INTEGRATION_CHALLENGE","proof":"<BASE64URL_PROOF_BYTES>","expiresAt":2000000010000}
```

Decode `proof` as base64url and sign those exact bytes with the device's enrolled
Ed25519 private key. Do not parse and reserialize them. Repeat the join with:

```json
"integration": {"token":"<PARTICIPANT_TOKEN>","signature":"<64_BYTE_ED25519_SIGNATURE_BASE64URL>"}
```

The proof contains a domain label, random challenge, application/session/device
scope, peer ID, origin, token hash and expiry. It is socket-local, single-use
(including failed attempts), valid for at most ten seconds and capped by grant
and session expiration. Token theft without the approved signing key cannot
complete the proof. A fresh connection needs a fresh challenge.

Only after proof verification does the server attach membership and send the
existing `PEER_LIST` response. The peer ID is derived by the server from the
approved keys and application/session/device scope; clients cannot impersonate
another enrolled device by choosing an ID. Invalid access receives a generic
`ERROR`, without credentials or identity details.

Existing JSON and binary signaling framing, sender checks, size/rate limits,
heartbeat and encrypted SDP/ICE routing remain in place. Every integration send
checks sender access and operation permission; expired recipients are removed
before forwarding. Signaling does not carry chat/file payloads or act as a
persistent message relay. Optional TURN credentials cannot outlive the grant or
session, but issuing them does not add integration voice/video support.

Every `muvlk-integration:` namespace is permanently reserved, including after
cleanup/restart and while integration is disabled. Standard room APIs reject
integration identifiers through their existing six-character room validation.
Session IDs, room links and guessing rendezvous IDs cannot substitute for a
token and device proof. Integration-only origins cannot join standard signaling
rooms unless also explicitly configured as standard origins.

## Lifecycle, cleanup and revocation

Sessions transition from `active` to `expired`, `ended`, or `revoked`. Expiration
is checked during authorization, session access and forwarding without relying
on the timer. A one-second sweep revokes expired grants/sessions, closes sockets
and removes expired pending challenges. Terminated sessions retain a 60-second
tombstone; cleanup also removes their idempotency entries.

Participant revocation deletes matching devices and their token hashes. Session
termination revokes all device tokens. Application revocation disables the app
and revokes all its sessions. Membership is removed synchronously before the
closing handshake, preventing further signaling delivery to that socket. Other
members receive the existing `ROOM_LEAVE` event. The removed socket receives
`INTEGRATION_REVOKED`, closes with code 4403, and is forcibly terminated after
one second if needed. Old tokens cannot reconnect.

Remaining honest transports already handle `ROOM_LEAVE` by destroying that
peer's connection. However, the current standard `SignalingClient` does not
implement integration grants, challenge signing or integration-specific
control-loss behavior. A complete browser integration client is a future phase.
Phase 1 cannot guarantee termination of every already-established direct
WebRTC channel: a former participant and a noncompliant peer can ignore control
events, and a peer disconnected from signaling may miss removal events. Future
integration clients must close all P2P channels on grant expiry, revocation or
control-plane loss and require fresh authorization before reconnecting.

Revocation cannot erase delivered plaintext, keys or history, or retract access
from a malicious device that already retained them. No new V3 key rotation or
cryptographic group revocation mechanism is claimed here.

## Operation prerequisites and security limits

- Run one existing long-lived signaling process as the authoritative RAM owner.
  All forwarding calls and associated WebSockets must reach that same process.
  A Vercel-only/serverless deployment cannot supply this authority.
- Restart loses every session, token and revocation entry. Old credentials for
  participants fail closed; the authenticated backend must recreate sessions.
  Multiple replicas need coordinated transient state/sticky routing. Horizontal
  scaling and durable session recovery are not implemented.
- Production requires HTTPS/WSS termination by the existing deployment. Set
  `TRUST_PROXY=1` only behind a trusted proxy that overwrites forwarding headers
  and prevents direct public access to the Node process. Otherwise spoofed
  proxy headers cannot establish HTTPS. Use exact production origins for both
  standard and integration configuration, and keep application credentials
  out of proxy access logs.
- Real P2P connectivity still depends on network/NAT conditions and configured
  STUN/TURN policy. Mesh cost is quadratic. No unlimited-user or zero-glitch
  promise, SFU, new hosting or paid resource is part of Phase 1.
- A developer controlling delivered JavaScript can read plaintext/private keys.
  An enrollment authority can approve substituted keys. Device proof establishes
  possession of an approved key, not independent trust in that authority.
- Tests are implementation/regression evidence, not independent security
  certification, Signal compatibility, forward secrecy for future archives,
  post-compromise security or a complete E2EE integration SDK audit.

## Verification and Phase 2 boundary

See [INTEGRATION_PHASE1_REPORT.md](INTEGRATION_PHASE1_REPORT.md) for actual run
results, changed files, observed gaps and the final implementation review.

Phase 2 should first provide the minimal device-aware browser connection client
with key enrollment/pinning, challenge signing, safe refresh, fail-closed grant
deadlines, and revocation/control-loss cleanup. Reuse native WebRTC without
altering standard client behavior. Verify real two-device delivery and cleanup
before exposing any SDK communication capabilities.

Then evaluate established, maintained authenticated client encryption and its
identity/history threat model. Keep transport separate from persistence.
Possible later modes are ephemeral, encrypted IndexedDB local history,
application-owned encrypted external storage, and hybrid local/external sync.
None of those storage adapters/options is implemented by Phase 1. Do not pass
storage options to this API. Voice/video/screens/attachments and a GharWork
sample require separate complete integration paths and tests before release.
