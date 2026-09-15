# MUVLK SecureVault Chat — A-to-Z Industry Comparison (Claim-Safe Edition)

**Document Version:** 3.0.0-CS (Claim-Safe)
**Date:** 2026-09-15
**Status:** Internal engineering assessment. Independent external security audit pending.
**Companion Documents:** `MUVLK_A_TO_Z_DEEP_AUDIT_REPORT.md`, `MUVLK_FINAL_RELEASE_GATE.md`, `MUVLK_CRYPTOGRAPHIC_INVENTORY.md`, `MUVLK_PROTOCOL_V3_SPEC.md`

> **Scope & Disclaimer:** This document compares MUVLK's current implementation against publicly documented capabilities of major messaging platforms. Competitor information is drawn from published documentation and public disclosures only — no internal competitor implementation details are asserted. MUVLK statuses reflect current source-confirmed implementation, not marketing targets.

---

## 1. Executive Scorecard

| Category | MUVLK | WhatsApp | Signal | Telegram | Discord | Zoom | Teams |
|---|---|---|---|---|---|---|---|
| **E2EE (Messages)** | VERIFIED | VERIFIED | VERIFIED | PARTIAL (Secret Chats) | NOT AVAILABLE | OPTIONAL | NOT AVAILABLE |
| **Post-Quantum Mechanisms** | VERIFIED (hybrid) | NOT EVALUATED | VERIFIED (PQXDH) | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE |
| **Privacy Architecture** | VERIFIED (P2P, no account DB) | PARTIAL | VERIFIED | PARTIAL | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE |
| **Messaging Breadth** | PARTIAL | VERIFIED | VERIFIED | VERIFIED | VERIFIED | PARTIAL | VERIFIED |
| **Calling Maturity** | VERIFIED (1:1, small group) | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED |
| **Platform Availability** | PARTIAL (web-only) | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED |
| **Offline Messaging** | NOT AVAILABLE | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED |
| **Deployment Maturity** | EXTERNAL VALIDATION PENDING | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED |

> **Status Key:**
> `VERIFIED` — Confirmed in current source/tests.
> `PARTIAL` — Implemented with known limitations or conditions.
> `OPTIONAL` — Available but not enabled by default.
> `BLOCKED` — Architecture exists; production use disabled pending resolution.
> `PLANNED` — Roadmap item; no current implementation.
> `NOT AVAILABLE` — Not implemented.
> `EXTERNAL VALIDATION PENDING` — Internal verification complete; independent audit or live infrastructure validation needed.
> `NOT EVALUATED` — Competitor capability not independently verified for this document.

---

## 2. Encryption & Security

### 2.1 Encryption Architecture

| Feature | MUVLK | WhatsApp | Signal | Telegram | Discord | Zoom |
|---|---|---|---|---|---|---|
| End-to-End Encryption (E2EE) | VERIFIED (all messages) | VERIFIED (all messages) | VERIFIED (all messages) | PARTIAL (Secret Chats only) | NOT AVAILABLE (E2EE) | OPTIONAL |
| Hybrid X25519 + ML-KEM KEM | VERIFIED | NOT EVALUATED | VERIFIED (PQXDH) | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE |
| ML-KEM-768 / ML-KEM-1024 | VERIFIED | NOT EVALUATED | Varies (see Signal docs) | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE |
| Triple Ratchet | VERIFIED | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE |
| Double Ratchet (or equivalent) | VERIFIED (part of Triple) | VERIFIED (Signal Protocol) | VERIFIED | Varies (MTProto) | NOT AVAILABLE | NOT AVAILABLE |
| SPQR (Sparse PQ Ratchet) | VERIFIED | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE |
| ML-KEM Braid | VERIFIED | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE |
| Multi-Pass AEAD Cascade (Extreme100) | OPTIONAL (defense-in-depth) | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE |
| XChaCha20-Poly1305 | VERIFIED | NOT EVALUATED | NOT EVALUATED | NOT EVALUATED | NOT EVALUATED | NOT EVALUATED |
| AES-256-GCM | VERIFIED | VERIFIED | NOT EVALUATED | NOT EVALUATED | NOT EVALUATED | NOT EVALUATED |
| Argon2id Password Hashing | VERIFIED (m=64 MiB, t=3, p=1) | NOT EVALUATED | VERIFIED | NOT EVALUATED | NOT EVALUATED | NOT EVALUATED |
| Perfect Forward Secrecy | VERIFIED (DH ratchet per turn) | VERIFIED | VERIFIED | PARTIAL (Secret Chats) | NOT AVAILABLE | NOT EVALUATED |
| Post-Quantum Forward Secrecy | VERIFIED (SPQR continuous) | NOT EVALUATED | PARTIAL (initial handshake) | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE |
| E2EE for Voice/Video Frames | VERIFIED (AES-GCM frame encryption) | VERIFIED | VERIFIED | NOT EVALUATED | NOT AVAILABLE | OPTIONAL |
| E2EE for File Transfers | VERIFIED (per-chunk AES-GCM DEK) | VERIFIED | VERIFIED | NOT EVALUATED | NOT AVAILABLE | NOT EVALUATED |

> [!NOTE]
> **Extreme100 description:** 100 authenticated encryption passes using distinct domain-separated per-layer keys. 50 XChaCha20-Poly1305 (odd layers) and 50 AES-256-GCM (even layers), applied sequentially atop the main protocol. This is an optional defense-in-depth mode providing algorithm diversity. All 100 layer keys derive from a single per-message `ExtremeRoot` via HKDF — compromise of that root compromises all layers. This mode does not provide 100x the security strength of a single AEAD pass; it provides defense-in-depth against a single-primitive cryptanalytic break.

### 2.2 Cryptographic Primitives

| Function | MUVLK | Notes |
|---|---|---|
| Key Exchange | X25519 + ML-KEM-768 / ML-KEM-1024 (hybrid) | FIPS 203 ML-KEM via `@noble/post-quantum` |
| Primary Digital Signature | ML-DSA-87 (FIPS 204) | Persistent identity certificates, audit checkpoints |
| Checkpoint Signature | SLH-DSA-SHA2-256s (FIPS 205) | Stateless hash-based; used for identity certificate checkpoint pins, not per-handshake |
| AEAD Ciphers | XChaCha20-Poly1305 + AES-256-GCM | Dual-cipher in Extreme100; XChaCha20-Poly1305 primary for messages |
| Hash Functions | SHA3-512, SHA3-256 | Audit chain, transcript binding, metadata digests |
| KDF | HKDF-SHA3-512, HKDF-SHA-256 | Domain-separated per `MUVLK_DOMAIN_SEPARATION_REGISTRY.md` |
| Password Hash | Argon2id (m=64 MiB, t=3, p=1, dkLen=32) | Vault, backup, and share wrapping; bounded ceiling 128 MiB |

> [!IMPORTANT]
> Competitor cryptographic primitives are not asserted in detail in this document because independent verification of their internal implementations was not performed. Comparisons at the primitive level are limited to publicly documented information.

### 2.3 Security Infrastructure

| Feature | MUVLK Status | Notes |
|---|---|---|
| Tamper-evident audit log | VERIFIED | SHA3-512 linear hash chain with ML-DSA-87 signed checkpoints (not a Merkle tree; not every event individually signed) |
| Encrypted local vault | VERIFIED | Argon2id-derived key -> XChaCha20-Poly1305 encrypted IndexedDB; KDF params bounded |
| Fail-closed security | VERIFIED | Handshake state machine, ratchet decrypt, and media encryption fail-closed on error |
| Replay protection | VERIFIED | MessageReplayGuard (512-packet sliding window) + monotonic counters |
| Memory sanitization (best-effort) | PARTIAL | Best-effort secret-buffer erasure implemented where practical, but JavaScript runtimes cannot guarantee complete zeroization or constant-time behavior |
| CSP (Content Security Policy) | VERIFIED | Per-request nonce-based `script-src 'self' 'nonce-...' 'strict-dynamic'`; no `unsafe-inline`/`unsafe-eval` in production; `frame-ancestors 'none'` |
| DOMPurify input sanitization | VERIFIED | Applied to user-generated content rendering |
| Anti-replay (signaling) | VERIFIED | Deterministic nonce guard + 1,024-entry sliding bitmask |
| Reassembly DoS limits | VERIFIED | 16 MiB max frame, 64 KiB chunks, 32 MiB/peer, 128 MiB global, 30s timeout |
| Crypto suite agility/registry | VERIFIED | Versioned suite negotiation with fail-closed downgrade rejection |
| SBOM (CycloneDX 1.5) | VERIFIED | Generated, SHA-256 pinned, validated; `test_sbom_validation.mjs` |
| OWASP ASVS alignment | PARTIAL | 26 selected ASVS 5.0 requirements mapped and internally verified; comprehensive Level 2 compliance is NOT claimed; OWASP does not certify applications |
| NIST SSDF alignment | PARTIAL | Engineering practices documented against selected NIST SSDF v1.1 guidance; no official NIST certification or formal government compliance approval |

> [!IMPORTANT]
> OWASP ASVS status represents internal self-assessment against 26 selected requirements — it is not a claim of comprehensive Level 2 compliance. NIST SSDF alignment is a self-assessment, not a certification. Using FIPS-standardized algorithms (ML-KEM, ML-DSA, SLH-DSA) does not constitute FIPS module validation — the implementations are JavaScript libraries (`@noble/*`), not FIPS-validated cryptographic modules.

---

## 3. Messaging Features

| Feature | MUVLK | WhatsApp | Signal | Telegram | Discord |
|---|---|---|---|---|---|
| Text Messages | VERIFIED | Yes | Yes | Yes | Yes |
| Emoji Picker | VERIFIED | Yes | Yes | Yes | Yes |
| Message Reactions | VERIFIED | Yes | Yes | Yes | Yes |
| Reply to Messages | VERIFIED | Yes | Yes | Yes | Yes |
| Edit Messages | VERIFIED | Yes | NOT EVALUATED | Yes | Yes |
| Delete Messages | VERIFIED | Yes | Yes | Yes | Yes |
| Typing Indicators | VERIFIED | Yes | Yes | Yes | Yes |
| Read Receipts | VERIFIED | Yes | OPTIONAL | Yes | NOT AVAILABLE |
| Disappearing / Burn Messages | VERIFIED (30s/1m/5m/1hr) | Yes | Yes | Yes | NOT AVAILABLE |
| Voice Messages | VERIFIED | Yes | Yes | Yes | Yes |
| File Sharing | VERIFIED | Yes | Yes | Yes | Yes |
| Image/Video Sharing | VERIFIED | Yes | Yes | Yes | Yes |
| Media Lightbox | VERIFIED | Yes | Yes | Yes | Yes |
| Transfer Progress | VERIFIED | Yes | NOT EVALUATED | Yes | NOT EVALUATED |
| Group Chats | VERIFIED (multi-peer P2P mesh) | Yes | Yes | Yes (up to 200K) | Yes |
| Channels / Broadcast | NOT AVAILABLE | Yes | NOT AVAILABLE | Yes | Yes |
| Message Search | NOT AVAILABLE | Yes | Yes | Yes | Yes |
| Message Forwarding | NOT AVAILABLE | Yes | Yes | Yes | NOT AVAILABLE |
| Pinned Messages | NOT AVAILABLE | Yes | NOT AVAILABLE | Yes | Yes |
| Polls | NOT AVAILABLE | Yes | NOT AVAILABLE | Yes | Yes |
| Location Sharing | NOT AVAILABLE | Yes | NOT AVAILABLE | Yes | NOT AVAILABLE |
| Stories / Status | NOT AVAILABLE | Yes | Yes | NOT AVAILABLE | NOT AVAILABLE |
| Cloud Chat History | NOT AVAILABLE (by design) | Yes | Yes | Yes | Yes |
| Bots / AI Assistants | NOT AVAILABLE | Yes | NOT AVAILABLE | Yes | Yes |
| Multi-Device Sync | NOT AVAILABLE | Yes | Yes | Yes | Yes |

> [!NOTE]
> MUVLK does not persist cloud chat history by design — messages are transient P2P payloads. This is a deliberate architectural choice that eliminates server-side message storage, but means conversation history is lost when the session ends. This is a privacy/usability trade-off, not a deficiency in implementation.

---

## 4. Voice & Video Calling

| Feature | MUVLK | WhatsApp | Signal | Telegram | Discord | Zoom | Teams |
|---|---|---|---|---|---|---|---|
| Voice Calls (1:1) | VERIFIED | Yes | Yes | Yes | Yes | Yes | Yes |
| Video Calls (1:1) | VERIFIED | Yes | Yes | Yes | Yes | Yes | Yes |
| Group Voice Calls | VERIFIED (P2P mesh, ~10 peers) | Yes (32) | Yes (40) | Yes | Yes | Yes (1000) | Yes (1000) |
| Group Video Calls | VERIFIED (P2P mesh, ~10 peers) | Yes (8) | Yes (40) | Yes (30) | Yes (25) | Yes (1000) | Yes (300) |
| E2EE Audio/Video | VERIFIED (frame-level AES-GCM) | Yes | Yes | NOT EVALUATED | NOT AVAILABLE | OPTIONAL | NOT AVAILABLE |
| Call SAS Verification | VERIFIED | NOT AVAILABLE | Yes | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE |
| Screen Sharing | VERIFIED (E2EE) | Yes | Yes | Yes | Yes | Yes | Yes |
| Mute/Unmute | VERIFIED | Yes | Yes | Yes | Yes | Yes | Yes |
| Camera Toggle | VERIFIED | Yes | Yes | Yes | Yes | Yes | Yes |
| Call Duration Timer | VERIFIED | Yes | Yes | Yes | Yes | Yes | Yes |
| Ringtone | VERIFIED | Yes | Yes | Yes | Yes | Yes | Yes |
| Video Quality Selection | VERIFIED | NOT EVALUATED | NOT EVALUATED | NOT EVALUATED | Yes | Yes | Yes |
| Grid / Speaker View | VERIFIED | Yes | NOT EVALUATED | Yes | Yes | Yes | Yes |
| PiP Swap | VERIFIED | Yes | Yes | Yes | Yes | NOT EVALUATED | NOT EVALUATED |
| Call Hold/Resume | NOT AVAILABLE | Yes | NOT AVAILABLE | Yes | NOT AVAILABLE | Yes | Yes |
| Call Recording | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | Yes | Yes |
| Virtual Backgrounds | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | Yes | Yes |
| Live Captions | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | Yes | Yes |
| Noise Suppression (AI) | PARTIAL (browser-native only) | Yes | NOT AVAILABLE | Yes | Yes | Yes | Yes |
| Max Participants | ~10 (P2P mesh) | 32 | 40 | 1000 | 25 | 1000 | 1000 |

> [!NOTE]
> MUVLK's P2P mesh architecture limits practical group call sizes to approximately 10 participants. Centralized platforms can scale to hundreds or thousands by routing through SFU/MCU servers. This is an inherent trade-off of P2P architecture vs. centralized relay infrastructure.

---

## 5. Architecture & Privacy

| Feature | MUVLK | WhatsApp | Signal | Telegram | Discord |
|---|---|---|---|---|---|
| Native WebRTC P2P | VERIFIED | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE |
| No message server / no account database | VERIFIED (by design) | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE |
| No phone number required | VERIFIED | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | Yes |
| No registration / account required | VERIFIED | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE |
| Server-side message content exposure | Designed to minimize (signaling sees encrypted blobs only) | Varies / not directly comparable | Varies / not directly comparable | NOT EVALUATED | NOT EVALUATED |
| Self-hosted signaling server | VERIFIED | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE |
| Self-hosted TURN relay | VERIFIED (coturn) | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE |
| Open source client | VERIFIED | NOT AVAILABLE | Yes | PARTIAL (client only) | NOT AVAILABLE |
| Manual signaling (QR / clipboard) | VERIFIED | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE |
| Connection modes | VERIFIED (DIRECT / RELAY_ONLY / MANUAL / LAN_ONLY) | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE |

> [!IMPORTANT]
> **Privacy model clarifications (per `MUVLK_NETWORK_PRIVACY_MODEL.md`):**
> - **DIRECT mode** exposes peer IPs to each other via ICE candidates.
> - **RELAY_ONLY mode** can hide the direct peer IP from the counterparty (traffic routes through the TURN relay), but the TURN server, signaling server, ISP, and network observers still see connection metadata (IP addresses, connection timing, data volumes).
> - **MANUAL mode** removes the signaling-server dependency for connection establishment, but subsequent WebRTC traffic still traverses network infrastructure unless used in a LAN/airgapped scenario.
> - Normal MUVLK operation is **not "serverless"** — it requires a signaling server for rendezvous and typically a TURN relay for NAT traversal. Only MANUAL mode with appropriate local infrastructure approaches an infrastructure-minimized configuration.
> - **MUVLK does not claim zero metadata.** Signaling servers, TURN relays, ISPs, and network observers can observe connection metadata. Signaling payloads are encrypted/content-blind, but the fact and timing of connections are visible to infrastructure operators.

---

## 6. Identity & Trust

| Feature | MUVLK Status | Notes |
|---|---|---|
| ML-DSA-87 identity certificates | VERIFIED | Post-quantum persistent identity; CSPRNG-generated key pairs |
| SLH-DSA-SHA2-256s checkpoint signatures | VERIFIED | Applied at certificate creation/rotation for archival checkpoint; not used per-handshake |
| Multi-level trust model | VERIFIED (4 levels) | See below |
| SAS verification (emoji) | VERIFIED | Out-of-band fingerprint confirmation |
| Certificate fingerprint verification | VERIFIED | ML-DSA-87 public key fingerprints |
| Pinned identity tracking | VERIFIED | Identity mismatch detection with audit logging |
| Identity rotation | VERIFIED | Strict generation chain; creates fresh SLH-DSA checkpoint |
| Anonymous usage | VERIFIED | No email, phone, or account required |

**MUVLK Trust Levels:**
1. **Anonymous Secret-Verified** — Room secret authenticated; no persistent identity
2. **Verified Persistent Identity** — ML-DSA-87 certificate verified and pinned
3. **Manually SAS Verified** — Out-of-band emoji fingerprint confirmation
4. **Unverified / Legacy** — V2 fallback connections (V3 floor policy rejects these by default)

---

## 7. Recovery & Backup

| Feature | MUVLK Status | Notes |
|---|---|---|
| Encrypted backup (MBAK format) | VERIFIED | XChaCha20-Poly1305, independent Argon2id key schedule, 80-byte binary header |
| Transactional restore pipeline | VERIFIED | 10-step pipeline with snapshot -> try -> rollback on failure |
| Recovery root isolation | VERIFIED | 32 CSPRNG bytes independent of messaging/session keys |
| Shamir 3-of-5 social recovery | **BLOCKED** | Threshold social recovery architecture exists, but production Shamir generation remains disabled pending dependency verification. The candidate dependency (`shamir-secret-sharing@0.0.4`) was rejected due to a reproduced threshold-collapse defect (~0.47% of splits). Production code paths fail-closed with `RecoveryDependencyUnavailableError`. The dependency has been moved to `devDependencies` and is confirmed absent from the production bundle. |
| Erasure coding | VERIFIED (architecture) | Forward error correction for data integrity |
| Cloud backup | NOT AVAILABLE (by design) | No server-side storage |

> [!WARNING]
> **Shamir social recovery is NOT production-enabled.** The `assertRecoveryShamirAvailable()` gate strictly blocks production invocation. Do not rely on social recovery as an available feature.

---

## 8. Platform & UX

| Feature | MUVLK | WhatsApp | Signal | Telegram | Discord | Zoom |
|---|---|---|---|---|---|---|
| Web App | VERIFIED (primary platform) | Yes (companion) | Yes (companion) | Yes | Yes | Yes |
| Installable PWA | VERIFIED (cached shell) | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE |
| iOS App | NOT AVAILABLE | Yes | Yes | Yes | Yes | Yes |
| Android App | NOT AVAILABLE | Yes | Yes | Yes | Yes | Yes |
| Desktop App (native) | NOT AVAILABLE | Yes | Yes | Yes | Yes | Yes |
| macOS App | NOT AVAILABLE | Yes | Yes | Yes | Yes | Yes |
| QR Code Room Invite | VERIFIED | Yes | NOT AVAILABLE | Yes | NOT AVAILABLE | NOT AVAILABLE |
| Room Code Sharing | VERIFIED | NOT AVAILABLE | NOT AVAILABLE | Yes | Yes | Yes |
| Dark Mode | VERIFIED | Yes | Yes | Yes | Yes | Yes |
| Responsive Layout | VERIFIED | Yes | Yes | Yes | Yes | Yes |
| Sound/Toast Notifications | VERIFIED | Yes | Yes | Yes | Yes | Yes |
| Latency Indicator | VERIFIED | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | Yes | NOT AVAILABLE |
| Security Dashboard | VERIFIED | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE |
| Profile Photos | NOT AVAILABLE (initials only) | Yes | Yes | Yes | Yes | Yes |

> [!NOTE]
> **PWA does not equal offline messaging.** MUVLK's PWA installation caches the application shell for faster startup, but does not enable offline messaging. Both peers must be online simultaneously for P2P communication. Offline messaging is NOT AVAILABLE.

---

## 9. Room / Admin Controls

| Feature | MUVLK | WhatsApp | Signal | Telegram | Discord | Zoom | Teams |
|---|---|---|---|---|---|---|---|
| Room Creation (code-based) | VERIFIED | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | Yes | Yes | Yes |
| Password-Protected Rooms | VERIFIED | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | Yes | Yes |
| Private Rooms | VERIFIED | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | Yes | Yes |
| Host Approval (Lobby) | VERIFIED | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | Yes | Yes |
| Kick Users | VERIFIED | Yes | Yes | Yes | Yes | Yes | Yes |
| Room Lock | VERIFIED | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | Yes | NOT AVAILABLE |
| Host-Only End Call | VERIFIED | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | Yes | Yes |
| Members List | VERIFIED | Yes | Yes | Yes | Yes | Yes | Yes |
| Roles | PARTIAL (Host/Guest) | Yes | Yes | Yes | Yes | Yes | Yes |
| Channel Permissions | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | NOT AVAILABLE | Yes | NOT AVAILABLE | Yes |

---

## 10. API & Developer Features

| Feature | MUVLK Status | Notes |
|---|---|---|
| Embeddable Chat SDK (iframe) | **EXPERIMENTAL / DISABLED BY CURRENT HARDENED FRAMING POLICY** | `public/sdk.js` exists, but `frame-ancestors 'none'` (CSP) and `X-Frame-Options: DENY` (Vercel) block cross-origin iframe embedding. The anti-clickjacking deny posture is retained deliberately. SDK embedding is unsupported pending a future scoped opt-in embed-origin allowlist. |
| REST API | PARTIAL (status endpoint only) | The `/api/v1/rooms` endpoint is a demo/status API with `authenticated: false`, `credentialTier: 'Community (unauthenticated / self-hosted demo)'`. No production authentication backend exists. |
| Enterprise Trial Keys | **DEMO / UI-ONLY** | Previously generated fabricated `mvlk_live_...` strings via `Math.random()`. These have been removed. No production API key validation system exists. |
| Webhook Support | NOT AVAILABLE | — |
| Bot Framework | NOT AVAILABLE | — |
| Documentation Page | VERIFIED (`/docs`) | Self-hosted documentation route |
| Pricing / Enterprise Contact | PARTIAL (UI pages exist) | Not backed by production billing or CRM infrastructure |

> [!IMPORTANT]
> The API and enterprise features presented in the MUVLK UI are informational/demo surfaces. They are not backed by production server-side authentication, key validation, or billing systems. Do not treat them as a production auth system.

---

## 11. Differentiating Features

MUVLK architecturally differentiates itself by combining several experimental mechanisms in a single browser-based messenger. These features are unusual in the messaging landscape but should be evaluated in context of the platform's overall maturity.

| # | Feature | Description | Status |
|---|---|---|---|
| 1 | Hybrid post-quantum handshake | X25519 + ML-KEM-768/1024 with transcript-bound HKDF derivation | VERIFIED |
| 2 | Triple Ratchet Protocol | DH Ratchet + Symmetric Chain + SPQR running in parallel | VERIFIED |
| 3 | ML-KEM Braid | Interlocking ML-KEM key encapsulations for continuous PQ key material injection | VERIFIED |
| 4 | Extreme100 AEAD cascade | 100 authenticated encryption passes (50 XChaCha20-Poly1305 + 50 AES-256-GCM) with domain-separated per-layer keys; optional defense-in-depth mode | OPTIONAL |
| 5 | No account database | No server-side user registration, account storage, or message persistence | VERIFIED |
| 6 | No registration required | Instant anonymous rooms with a chosen display name | VERIFIED |
| 7 | Self-hosted signaling + TURN | Deploy your own infrastructure; signaling sees encrypted blobs only | VERIFIED (local); EXTERNAL VALIDATION PENDING (live deployment) |
| 8 | Manual signaling | Connect P2P via QR code or clipboard without a signaling server | VERIFIED |
| 9 | 4-level trust system | Anonymous -> Verified Identity -> SAS Verified -> Legacy | VERIFIED |
| 10 | ML-DSA-87 + SLH-DSA dual signatures | Two independent post-quantum signature schemes; ML-DSA-87 for identity/audit, SLH-DSA for checkpoint pins | VERIFIED |
| 11 | Tamper-evident audit hash chain | SHA3-512 linear hash chain with periodic ML-DSA-87 checkpoint signatures | VERIFIED |
| 12 | Encrypted local vault | Argon2id + XChaCha20-Poly1305 encrypted IndexedDB with bounded KDF params | VERIFIED |
| 13 | Security dashboard | Real-time display of active encryption suite and layer status | VERIFIED |
| 14 | Best-effort memory sanitization | `secureMemoryWipe` on cryptographic material at session end; JS runtime limitations apply | PARTIAL |
| 15 | 17 active wire formats | Full binary protocol with magic bytes, versioning, bounded parsers | VERIFIED |
| 16 | Shamir 3-of-5 recovery architecture | Threshold secret sharing for key recovery | **BLOCKED** (dependency verification pending) |
| 17 | Crypto migration engine | Versioned upgrade path for cryptographic primitives | VERIFIED |
| 18 | Connection privacy modes | DIRECT / RELAY_ONLY / MANUAL / LAN_ONLY with configurable ICE policy | VERIFIED |

---

## 12. Missing Features & Honest Limitations

> This section documents features that competing platforms offer and that MUVLK currently lacks, as well as inherent architectural limitations.

### 12.1 Feature Gaps

| # | Missing Feature | Available In | Impact |
|---|---|---|---|
| 1 | **Native mobile apps** (iOS/Android) | WhatsApp, Signal, Telegram, Discord, Zoom, Teams | Critical |
| 2 | **Offline messaging** | WhatsApp, Signal, Telegram, Discord | Critical |
| 3 | **Push notifications** (mobile) | All native apps | Critical |
| 4 | **Cloud chat history / sync** | WhatsApp, Telegram, Discord | Medium (by-design trade-off) |
| 5 | **Multi-device sync** | WhatsApp, Telegram, Discord | Medium |
| 6 | **Contact list / address book** | WhatsApp, Signal, Telegram | Medium |
| 7 | **Message search** | WhatsApp, Telegram, Discord | Medium |
| 8 | **Channels / broadcast** | Telegram, WhatsApp, Discord | Medium |
| 9 | **Bots / AI assistants** | Telegram, Discord, Teams | Medium |
| 10 | **Large-group calls (100+)** | Zoom (1000), Teams (1000) | Medium |
| 11 | **Threaded conversations** | Discord, Teams, Slack | Medium |
| 12 | **Message forwarding** | WhatsApp, Telegram | Low |
| 13 | **Pinned messages** | Telegram, Discord | Low |
| 14 | **Polls** | WhatsApp, Telegram, Zoom | Low |
| 15 | **Location sharing** | WhatsApp, Messenger | Low |
| 16 | **Virtual backgrounds** | Zoom, Teams | Low |
| 17 | **Live captions / subtitles** | Zoom, Teams | Low |
| 18 | **Call recording** | Zoom, Teams | Low |
| 19 | **User profiles (photos, bio)** | WhatsApp, Telegram, Discord | Low |
| 20 | **Stories / Status** | WhatsApp, Instagram, Signal | Low |
| 21 | **GIF support** | WhatsApp, Telegram, Discord | Low |
| 22 | **Payment / money transfer** | WhatsApp Pay, WeChat Pay | Low |

### 12.2 Architectural & Maturity Limitations

| Limitation | Description |
|---|---|
| **Web-first / no native mobile apps** | MUVLK runs in the browser only. No iOS, Android, or native desktop apps exist. |
| **No offline messaging** | P2P architecture requires both peers to be online simultaneously. PWA caching does not enable offline message exchange. |
| **P2P mesh scaling limits** | Group calls are limited to approximately 10 participants due to full-mesh WebRTC topology. Centralized platforms use SFU/MCU servers to scale to hundreds/thousands. |
| **No large-group centralized delivery** | No server-side message queuing or fan-out for large groups. |
| **No cloud history sync** | By design, no server stores messages. Conversation history is lost when the session ends. |
| **No mature contact ecosystem** | No contact discovery, phone-number-based lookup, or social graph. |
| **No broad bot/channel ecosystem** | No bot API, marketplace, or channel infrastructure. |
| **Independent security audit pending** | All internal engineering verification is complete and executed green. Independent third-party security audit has NOT been performed. |
| **Live infrastructure validation pending** | Public WSS signaling deployment, public coturn TURN deployment, and cross-ISP/real-NAT relay testing have not been performed. |
| **Safari / cross-platform validation pending** | Native WebRTC testing on Safari and comprehensive cross-browser validation remain pending. |
| **Next.js supply-chain advisory (resolved)** | The prior critical upstream advisory on `next@14.2.35` was resolved by upgrading to `next@15.5.25`; `npm audit` now reports Critical 0 / High 0 / 0 total. |
| **JavaScript runtime constraints** | Cannot guarantee constant-time operations or complete memory zeroization due to JS engine behavior (GC, JIT optimization). |

---

## 13. Final Competitive Positioning

### What MUVLK Demonstrably Does Today

- Implements an unusually broad experimental cryptographic stack combining hybrid post-quantum key exchange (X25519 + ML-KEM-768/1024), a Triple Ratchet protocol (classical DH + symmetric chain + Sparse PQ Ratchet), ML-KEM Braid for continuous PQ material injection, and ML-DSA-87/SLH-DSA dual post-quantum signatures.
- Includes optional 100-pass authenticated-encryption defense-in-depth (Extreme100) using alternating XChaCha20-Poly1305 and AES-256-GCM layers with domain-separated keys.
- Operates as a browser-based P2P messenger with native WebRTC, no message server, no account database, and no cloud conversation history by design.
- Provides configurable connection privacy modes (DIRECT, RELAY_ONLY, MANUAL, LAN_ONLY) with self-hostable signaling and TURN infrastructure.
- Uses encrypted/content-blind signaling payloads with per-session fresh keys, replay protection, and deterministic nonce guards.
- Encrypts local storage via Argon2id + XChaCha20-Poly1305 vault with bounded KDF parameters.
- Maintains a tamper-evident SHA3-512 linear hash chain audit log with periodic ML-DSA-87 checkpoint signatures.
- Internal engineering verification is extensive: 1,800 Category-A security assertions, 210 transport assertions, 121 browser E2E checks, 18-target adversarial fuzzer — all executed green (2026-09-14 closure).

### What Remains Experimental or Blocked

- **Shamir social recovery:** Architecture exists; production generation BLOCKED pending dependency verification.
- **Iframe SDK embedding:** Code exists; DISABLED by current `frame-ancestors 'none'` CSP policy.
- **Enterprise API/auth:** UI surfaces exist; NOT backed by production server-side validation.
- **Next.js supply-chain (resolved):** The prior critical `next@14.2.35` advisory was eliminated by the `next@14.2.35 → next@15.5.25` upgrade; `npm audit` Critical 0 / High 0 / 0 total.
- **JavaScript memory guarantees:** Best-effort zeroization; cannot guarantee completeness.

### What Needs External Validation

- Independent third-party security audit
- Live WSS signaling + coturn TURN deployment and verification
- Cross-ISP / real-NAT relay testing
- Safari native WebRTC testing
- `security.txt` owner contact finalization

### Where Competitors Are Stronger

- **Platform availability:** WhatsApp, Signal, Telegram, Discord, Zoom, and Teams all offer native iOS, Android, and desktop applications. MUVLK is web-only.
- **Offline messaging:** All major competitors support store-and-forward messaging when recipients are offline. MUVLK requires both peers online.
- **Scale:** Centralized platforms support groups of hundreds to thousands. MUVLK's P2P mesh limits groups to approximately 10.
- **Feature breadth:** Competitors offer rich ecosystems including bots, channels, stories, payments, contact discovery, search, and cloud history.
- **Deployment maturity:** Competitors have years/decades of production operation, external security audits, bug bounty programs, and global infrastructure. MUVLK has not undergone independent external audit or large-scale production deployment.
- **Contact ecosystem:** Competitors integrate with phone contacts, social graphs, and discovery mechanisms. MUVLK has no contact ecosystem.

### Positioning Statement

> MUVLK is an experimental, privacy-focused browser messenger implementing a hybrid post-quantum protocol stack, ratcheting, optional multi-pass AEAD defense-in-depth, native WebRTC, encrypted signaling, and self-hostable infrastructure. Local engineering verification is extensive, but independent external security review, real-world infrastructure validation, and broader platform maturity remain pending. MUVLK architecturally differentiates itself by combining several cryptographic mechanisms — including hybrid PQ key exchange, Triple Ratchet, SPQR, ML-KEM Braid, and Extreme100 — in a single browser-based platform with no account database and no message server. These design choices prioritize privacy and cryptographic depth over the convenience features, platform reach, and scale that centralized messengers provide.

---

*End of MUVLK A-to-Z Industry Comparison (Claim-Safe Edition).*
