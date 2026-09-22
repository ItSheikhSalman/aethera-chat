# MUVLK Architecture

This document explains how MUVLK moves messages, files, and media between browsers, and how the
Protocol V3 cryptography works. Claims here are tied to the source; where a browser capability or
external factor matters, it is called out rather than glossed over.

## High-level picture

```
   Browser A                         Browser B
  ┌─────────┐                       ┌─────────┐
  │  MUVLK  │                       │  MUVLK  │
  │ web app │                       │ web app │
  └────┬────┘                       └────┬────┘
       │  1. rendezvous + SDP/ICE        │
       │        (opaque envelopes)       │
       ▼                                 ▼
   ┌───────────────────────────────────────┐
   │      Signaling server (WebSocket)      │   content-blind: no plaintext,
   │      services/signaling-server         │   no keys, no media
   └───────────────────────────────────────┘
       │                                 │
       │  2. NAT traversal if needed     │
       ▼                                 ▼
   ┌───────────────────────────────────────┐
   │        coturn STUN / TURN relay        │   sees network metadata only
   └───────────────────────────────────────┘

       3. Direct encrypted WebRTC data channel + media  (A ⇄ B)
          — messages, files, and calls flow here, E2E encrypted
```

The signaling server and TURN relay are required infrastructure, but conversation content never
flows through them in plaintext. Once a WebRTC connection is established, chat, files, and media
travel directly peer-to-peer.

## Transport layer

The transport lives in `src/lib/transport/` and is driven from `src/lib/peer.js` (the `PeerManager`).

- **Native WebRTC** (`nativeWebRTC.js`) manages `RTCPeerConnection`s, data channels, and media tracks.
- **Signaling client** (`signalingClient.js`) speaks to the WebSocket signaling server.
- **ICE configuration** (`iceConfig.js`) builds the `RTCConfiguration` for each connection mode.
- **Type/constants** (`transportTypes.js`) define connection modes, signaling message types, size
  limits, and the binary transport frame format.

### Connection modes and ICE policy

`getIceConfig(mode, turnCredentials)` in `iceConfig.js` returns a different policy per mode:

| Mode | `iceTransportPolicy` | ICE servers | Behavior |
|------|----------------------|-------------|----------|
| `DIRECT` | `all` | STUN (+ TURN as fallback) | Prefers a direct path; can traverse NAT via STUN, falls back to TURN for symmetric NAT. |
| `RELAY_ONLY` | `relay` | TURN only | **Requires** TURN credentials — `buildRelayOnlyConfig` throws if none are present. Fails closed: no direct fallback. |
| `LAN_ONLY` | `all` | none | No STUN/TURN at all; local-network candidates only. |
| `MANUAL` | `all` | STUN (+ TURN) | Out-of-band signaling exchange. |

There is **no third-party STUN/TURN**. STUN/TURN URLs are derived from your own `NEXT_PUBLIC_TURN_HOST`
(or explicit overrides). `iceConfig.js` includes an `auditIceConfig()` guard that throws if a known
public STUN/TURN provider string ever appears in a configuration, and `verifyConnectionType()` inspects
the selected candidate pair after connection to confirm whether the path is actually relayed (rather
than trusting the policy alone) — without ever exposing raw IP addresses.

### Signaling: content-blind rendezvous

The signaling server (`services/signaling-server/server.js`) does only what WebRTC rendezvous requires:

- Room join/leave and peer presence.
- Forwarding `OFFER` / `ANSWER` / `ICE_CANDIDATE` (and renegotiation/ICE-restart) between peers.
- Issuing short-lived TURN credentials from a server-side shared secret.
- Heartbeat, rate limiting, size limits, and origin allow-listing.

It explicitly **rejects** application message types (chat, files, ratchet control) — see
`REJECTED_APP_MESSAGE_TYPES` in `transportTypes.js` — so it cannot be used as a message relay after the
data channel is up. Encrypted binary signaling envelopes are routed by reading a small
**authenticated-but-cleartext** outer header (sender/recipient/type fields that are AEAD AAD), so the
server can forward an envelope to the correct single recipient **without decrypting** it, and it rejects
any envelope whose header sender does not match the socket's joined identity.

### Rendezvous derived from the room secret

Peers find each other by a **rendezvous ID derived from the room auth secret**, not from the visible
6-character code. In `peer.js`, the room auth secret is resolved by `resolveRoomAuthSecret()`
(`crypto/production/roomAuth.js`), then the rendezvous/signaling key is
`SHA-256("muvlk-v3/signaling-secret:" + roomId + ":" + secretHex)`. Consequences:

- Two people with the same code but different secrets never meet on the same rendezvous.
- `resolveRoomAuthSecret()` **fails closed**: with no invite secret and no password it throws. The old
  public "default room secret" constant has been removed, closing a first-contact MITM where a
  password-less room authenticated with a globally known value. The secret is SHA3-512 over a
  domain-separated, room-id-bound composition of the invite secret (canonical) and optional password
  (mix-in).

## Protocol V3 end-to-end cryptography

The crypto lives in `src/lib/crypto/production/`. V3 is the default; a legacy V2 suite exists only when
a room explicitly opts into a legacy policy (no silent downgrade).

### Handshake: hybrid post-quantum key establishment

The handshake (`handshakeStateMachine.js`, driven from `peer.js`) is a strict state machine —
HELLO → WELCOME → CONFIRM → CONFIRM-ACK — authenticated by the room auth secret. It establishes a
**hybrid** shared secret so that breaking either primitive alone is not enough:

- **X25519** ephemeral ECDH (`x25519.js`) — classical key agreement. V3 requires it and fails closed on
  invalid/low-order keys; there is no silent P-256 fallback.
- **ML-KEM-768** (`postQuantum.js`, via `@noble/post-quantum`) — post-quantum key encapsulation
  (FIPS 203). The initiator sends an ML-KEM public key; the responder encapsulates to it.
- The classical and post-quantum secrets are combined (`combineHybridIKM`) into the handshake input
  keying material. Ciphertext lengths are validated at the parser boundary.

Any handshake that cannot complete or authenticate results in the connection being dropped (fail
closed) rather than proceeding unauthenticated.

### Key schedule

Once the handshake reaches an established session root, `deriveV3KeyTree()` (`keySchedule.js`) derives an
independent subkey per purpose using HKDF (HMAC-SHA-512, RFC 5869), each with a distinct
domain-separated label (`muvlk-v3/message-key`, `muvlk-v3/file-kek`, `muvlk-v3/call-root`,
`muvlk-v3/sas-key`, `muvlk-v3/ratchet-root`, and others). Because each subkey is an independent
HKDF-Expand output, compromising one does not reveal its siblings.

### Message layer

- **Ratchet** (`ratchet.js`): a continuous hybrid ratchet combining a classical X25519 double ratchet
  with a sparse post-quantum ratchet, deriving a fresh per-message key. This gives forward secrecy and
  post-compromise security over the life of a conversation. Encryption/decryption per peer is queued so
  ratchet state is processed strictly in order.
- **Message AEAD** (`messageEncryption.js`): **XChaCha20-Poly1305** is the sole message AEAD for V3
  (192-bit random nonces; no additional AES-GCM wrap). The authenticated data is the canonical envelope
  header, so sender ID, session ID, key epoch, and message counter are all bound into the tag.
- A message replay guard and per-session counters reject duplicate or out-of-order protocol traffic.

### Files

File transfer (`fileTransfer.js`) uses **AES-256-GCM** with a file key derived from the session key
tree. Files are chunked; each chunk uses a 96-bit nonce (64-bit prefix + 32-bit chunk index) and a
length-prefixed canonical AAD binding protocol version, session ID, file ID, sender, recipient, chunk
index, and total chunks — so chunks cannot be reordered, swapped between files, or replayed.

### Media: per-frame E2EE via Insertable Streams

`mediaEncryption.js` adds an application-layer encryption pass on top of WebRTC's own DTLS-SRTP, using
the **Insertable Streams / Encoded Transform** API when the browser supports it
(`isInsertableStreamsSupported()`):

- Each media frame is encrypted with **AES-256-GCM**. The key and nonce salt are derived from
  `(callRoot, callId, senderId, keyEpoch)`; outbound frames bind the **local** peer id and inbound the
  **remote** peer id, and `callId` is unique per call, to guarantee no key/nonce reuse across
  directions or calls.
- Each frame carries a small header (protocol, epoch, counter); the receiver enforces an epoch/counter
  replay window.
- **Fail closed:** if frame encryption fails, the frame is dropped rather than emitted as plaintext; the
  receiver likewise drops undecryptable frames. If the browser lacks Insertable Streams, media still has
  WebRTC's transport-level DTLS-SRTP encryption, but not this additional end-to-end frame layer.
- A **Short Authentication String (SAS)** (`generateCallSAS`) is derived from the call key so
  participants can verify out of band that they share the same key (see [SECURITY.md](SECURITY.md)).

### Host authority

Room creation generates an ephemeral **ECDSA P-256** key pair (`hostAuth.js`). The private key stays
host-only; the public key is carried in the invite so guests can verify that privileged commands
(kick, room-ended, admission approve/reject) genuinely come from the host. Signed commands use a
canonical, key-order-independent serialization and include a per-command nonce plus timestamp; verifiers
reject stale (outside a 60-second window) or previously seen nonces, preventing replay of captured
commands.

### Admission control

Completing the handshake proves possession of the room secret, which is authentication, not human
admission. When a host enables approval mode, a handshaked guest is parked in a lobby (removed from the
broadcast set, not counted in the roster, no connect callbacks) until the host admits them. This gate is
enforced on **both** handshake-completion paths so it cannot be bypassed depending on which peer's random
ID happened to initiate. Pending requests expire after 60 seconds; rejection tears the session down.

## Content-Security-Policy

`src/middleware.js` issues a fresh per-request nonce and, in production, emits a strict nonce-based
`script-src` (`'self' 'nonce-…' 'strict-dynamic'`) with no `unsafe-inline`/`unsafe-eval`. `connect-src`
is scoped to `'self'`, the configured signaling origin, and the app's own host over `ws:`/`wss:` so the
signaling socket, Web Workers, and blob media keep working. Additional hardening headers are set
(`X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy`,
`Permissions-Policy`). Development keeps `unsafe-eval`/`unsafe-inline` for React Refresh/HMR only.
