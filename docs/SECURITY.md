# MUVLK Security Model

This document describes what MUVLK protects, how, and — just as importantly — what it does **not**
protect against. It is written to be accurate rather than promotional. For implementation detail see
[ARCHITECTURE.md](ARCHITECTURE.md).

MUVLK's security has been exercised by the project's own internal test suites only. Statements here are
self-assessments. No independent third-party audit has been completed, and use of standardized
algorithms does not make the JavaScript implementation a FIPS-validated cryptographic module.

## What is protected

### End-to-end encryption of messages, files, and media

- **Messages** use XChaCha20-Poly1305 over a continuous hybrid ratchet, giving authenticated
  encryption, forward secrecy, and post-compromise security across a conversation. Sender, session,
  key epoch, and counter are bound into the AEAD, and a replay guard rejects duplicates.
- **Files** are encrypted with AES-256-GCM, chunked, with each chunk bound by a canonical AAD to its
  file, session, sender, recipient, and position — so chunks can't be reordered, swapped, or replayed.
- **Media** is protected by WebRTC's DTLS-SRTP and, where the browser supports Insertable Streams,
  an additional per-frame AES-256-GCM end-to-end layer with per-direction keying and a replay window.

Key establishment is a **hybrid post-quantum handshake**: X25519 (classical) combined with ML-KEM-768
(post-quantum, FIPS 203). Breaking either primitive alone does not compromise the session, so recorded
traffic is not trivially decryptable by a future quantum adversary that only defeats the classical part.

### Fail-closed behavior (no silent downgrade)

MUVLK is designed to fail closed rather than degrade silently:

- **Relay-Only** requires TURN credentials and refuses to fall back to a direct path — if the relay is
  unavailable, the connection fails. This prevents an IP-address leak that a silent downgrade would
  cause.
- **Media encryption** drops a frame it cannot encrypt/decrypt instead of emitting plaintext.
- **Room authentication** fails closed when there is no secret material; the old public
  "default room secret" has been removed, so a password-less room can no longer be authenticated with a
  globally known constant.
- **Handshake failures** drop the connection rather than continuing unauthenticated.

### No third-party STUN/TURN

MUVLK ships with no public STUN/TURN endpoints; ICE servers come only from your own configuration. An
`auditIceConfig()` guard throws if a known public provider string appears in an ICE configuration, and
`verifyConnectionType()` confirms the real (relayed vs direct) path from connection stats without ever
surfacing raw IP addresses.

### Content-blind signaling

The signaling server only brokers rendezvous and SDP/ICE. It rejects application message types, routes
encrypted binary envelopes to a single recipient by reading an authenticated cleartext header without
decrypting the payload, and enforces origin allow-listing, size limits, and rate limits. It does not
see plaintext, keys, or media.

### Host authority with anti-replay

Privileged host commands (kick, end-room, admission decisions) are signed with an ephemeral ECDSA P-256
key whose public half is bound into the invite. Verifiers reject commands that are unsigned, stale
(outside a 60-second freshness window), or carry a nonce that has already been seen — so a captured
signed command cannot be replayed, and peers cannot spoof host actions from local role state alone.

### Call verification (SAS)

A Short Authentication String derived from the call key lets participants confirm out of band that they
hold the same key, detecting a machine-in-the-middle on the call.

### Browser hardening

In production the app serves a strict, per-request **nonce-based CSP** (`strict-dynamic`, no
`unsafe-inline`, no `unsafe-eval`) plus `X-Content-Type-Options`, `Referrer-Policy`,
`X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy`, and a camera/microphone-scoped
`Permissions-Policy`.

## Threat model

### Protects against

- **Passive network eavesdropping** on message, file, and (frame-encrypted) media content — the signaling
  server, TURN relay, and network path see ciphertext and metadata, not plaintext.
- **A curious or compromised signaling server** reading conversation content — it is content-blind and
  cannot decrypt payloads or issue valid host commands.
- **First-contact machine-in-the-middle** on a properly invited room — the handshake is authenticated by
  the room secret, which is fail-closed and never a public default.
- **Harvest-now-decrypt-later** attacks on the classical layer — the hybrid ML-KEM component protects the
  session against a future quantum break of X25519 alone.
- **Replay** of protocol messages, media frames, and signed host commands — via counters, replay windows,
  freshness checks, and nonce tracking.
- **IP-address disclosure to the counterparty** — in Relay-Only mode, which fails closed.
- **Unauthorized room closure** via the REST API — `DELETE` requires the per-room management token.

### Does NOT protect against

- **A compromised endpoint.** If an attacker controls a participant's device or browser, they can read
  plaintext before/after encryption. E2EE cannot defend a compromised endpoint.
- **Metadata exposure.** Like any WebRTC system, IP addresses, connection timing, and traffic volume are
  visible to the signaling server, TURN relay, ISPs, and network observers. MUVLK does not claim to hide
  all metadata. In Direct mode, each peer's network address can be visible to the other participant.
- **The unauthenticated demo REST API.** `/api/v1/rooms` has no caller authentication (`authenticated`
  is always `false`), stores state in memory per-instance, and merely mints codes/links/QRs. It is not a
  security boundary — do not rely on it to gate access. See [API.md](API.md).
- **Malicious admitted participants.** Anyone the host admits can, of course, read and record what is
  shared with them; host approval limits *who* joins, not what an admitted peer does with the content.
- **Traffic analysis and endpoint identification** by a global passive adversary.
- **Screenshots, recordings, or shoulder-surfing.** Disappearing/burn messages reduce retention but a
  recipient can capture content while it is displayed.
- **Denial of service** beyond the built-in rate/size limits.
- **Weak room passwords.** A short human password mixes into the room secret but does not by itself
  provide high entropy; the CSPRNG invite secret is the strong source. Share the full invite link.
- **Loss of end-to-end frame media encryption on unsupported browsers.** If Insertable Streams are
  unavailable, media falls back to WebRTC transport encryption (DTLS-SRTP) without the extra per-frame
  E2EE layer.

## Reporting

Because this build has not completed an independent external security audit, treat it as
pre-production. The published security contact (`/.well-known/security.txt`) is an owner-provided value
set at deployment time and is intentionally not committed to the repository.
