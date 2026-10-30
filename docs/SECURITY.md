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
  file, session, sender, recipient, and position. Each recipient gets an independent random file key
  and nonce prefix, even for the same file, avoiding cross-recipient GCM key/nonce reuse.
- **Media** is protected by WebRTC's DTLS-SRTP and, where the browser supports Insertable Streams,
  an additional per-frame AES-256-GCM end-to-end layer with per-direction keying and a replay window.
  The extra layer defaults ON for supported browsers unless a saved preference explicitly disables it.
  When enabled, transforms attach before media is exposed, including while the peer's authenticated
  preference is pending. A one-sided setting mismatch blocks the call rather than disabling the layer.
  Replacement RTP senders share a counter allocator within their call worker to avoid nonce reuse.
  Failed worker/context replacement leaves blocking transforms in place; it cannot resume as plaintext.

Key establishment is a **hybrid post-quantum handshake**: X25519 (classical) combined with ML-KEM-768/1024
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
see SDP/ICE plaintext, secret encryption keys, or media. The public rendezvous routing ID and private
signaling root have separate domain-separated derivations. Each sender/session derives a separate
payload key from that root. Knowing the routing ID alone cannot decrypt SDP/ICE. Clients reject
plaintext OFFER/ANSWER/ICE injection and refuse a plaintext fallback when encryption keys are absent.
Remote signaling requires WSS; unencrypted WS is allowed only on loopback for local development.
The relay can still see routing/presence metadata and disrupt connections. The website's room directory
is a separate trusted component and holds room capabilities, as described in the threat model.

### Host authority with anti-replay

Privileged host commands (kick, end-room, admission decisions) are signed with an ephemeral ECDSA P-256
key whose public half is bound into the invite. Verifiers reject commands that are unsigned, stale
(outside a 60-second freshness window), or carry a nonce that has already been seen — so a captured
signed command cannot be replayed, and peers cannot spoof host actions from local role state alone.

### Call verification (SAS)

A Short Authentication String derived from the call key lets participants confirm out of band that they
hold the same key, detecting a machine-in-the-middle on the call.

### Browser hardening

The developer session cookie uses AES-256-GCM with a domain-separated key and fresh
nonce. Identity is not readable from the cookie. Older signed-only cookies require
signing in again. Cookies are HttpOnly, SameSite Strict and Secure in production. Logout persists
only the credential's SHA-256 hash and expiry in an encrypted revocation ledger, so a captured cookie
cannot authenticate after logout or a server restart. Browser mutations require same-origin checks;
bounded JSON parsing rejects oversized requests. Developer, checkout and API responses use no-store/no-referrer
policies. Remote bot bridges require HTTPS; local loopback HTTP is allowed. Bridge
fetches reject redirects so credentials and OTP responses cannot follow a redirect.

The live chat path requires a fresh-key hybrid ratchet. Ratchet initialization
failure cannot select a static-key message fallback. Chat, edits, reactions, typing
and receipts use authenticated ratchet protection with randomized 512-byte padding
buckets. Padding hides exact content length, not every traffic pattern. A forged
delayed packet does not consume its legitimate skipped-message key. Conversation
logs are disabled and real developer keys never enter signaling URLs.

Unauthenticated ratchet packets do not advance receive state. Message parsers bound identifiers,
ciphertext and counters and reject malformed or noncanonical base64 before decryption. Developer keys
are hashed at rest and validated against current subscriptions and revocations. Invalid credentials
do not trigger account-store rewrites. Private production HTTP routes and remote SDK embeds require
HTTPS. Behind TLS termination, set `TRUST_PROXY=1` only when the proxy sanitizes forwarded headers and
the application cannot be reached directly.

Account and room-directory files and the bot's WhatsApp authentication files use
authenticated AES-256-GCM encryption at rest. Legacy plaintext records migrate
without retaining plaintext backups. Persistent secrets are required after restart;
changing them requires a migration. This does not protect against an attacker who
also steals the secrets or controls the running server. Bot settings/passwords remain
private deployment credentials.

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
- **Public room creation.** Community room creation is intentionally available without an API key. A supplied developer key must be active and valid. Room management requires its private token, password-protected joins check the password, and host approval remains a separate signed gate. See [API.md](API.md).
- **A compromised website host.** Directory joins receive the room capability from the trusted website after its access checks. The server holds that capability and receives room passwords over HTTPS. Client cryptography cannot defend against malicious JavaScript delivered by the website or hide directory metadata from its operator.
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
  E2EE layer when both participants use the OFF setting. An ON/OFF mismatch blocks the call.

## Reproducible internal checks

Run from the project directory:

```sh
node scripts/test-security-hardening.mjs
node scripts/test-key-change-proof.mjs --mitm
node scripts/test-call-encryption-proof.mjs
npm run test:security
```

The key-change and MITM tests use production cryptography with simulated transport. The call proof
uses production frame transforms with simulated RTP/Worker endpoints. Neither is a live internet
penetration test. Reports are written under `artifacts/` without production credentials.

After building with `NEXT_DIST_DIR=.next-build-check`, `node scripts/test-developer-browser.mjs` checks
the production website using isolated account storage, headless Chrome and mocked WhatsApp delivery.
It covers OTP login, admin payment review, key issuance/use/revocation, request bounds and captured-cookie
rejection after logout. `node scripts/test-room-privacy-browser.mjs` checks room access and encrypted
chat using isolated local services and real browser WebRTC. External audit and deployment checks remain
necessary before public use; these checks do not establish that compromise is impossible.

## Reporting

Because this build has not completed an independent external security audit, treat it as
pre-production. The published security contact (`/.well-known/security.txt`) is an owner-provided value
set at deployment time and is intentionally not committed to the repository.
