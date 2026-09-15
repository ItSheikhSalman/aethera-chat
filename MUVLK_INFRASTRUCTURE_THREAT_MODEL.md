# MUVLK Infrastructure & Transport Threat Model

## 1. System Scope & Boundaries

Phase 6 replaces all external network dependencies (PeerJS cloud, Google STUN, Cloudflare STUN, OpenRelay) with self-hosted, sovereign components. This document evaluates the threat landscape for:
1. The WebSocket Signaling Service (`services/signaling-server`)
2. The Self-Hosted STUN/TURN Relays (`infra/coturn`)
3. The Native WebRTC Transport Pipeline (`src/lib/transport`)

---

## 2. Adversary Models

### Adversary A: Malicious / Compromised Signaling Server
* **Capabilities:** Full read/write access to WebSocket traffic; ability to drop, delay, modify, replay, or inject signaling messages. Under the **CONTENT-BLIND / ENCRYPTED-PAYLOAD SIGNALING** model, the signaling server may observe:
    - client network IP
    - connection timing
    - RendezvousID
    - ephemeral transport IDs
    - frame lengths
    - routing frequency
    - room activity
    but must not be able to inspect encrypted SDP/ICE payload content.
* **Mitigations:**
  * All SDP offers, answers, and ICE candidates are encrypted end-to-end using `SignalingSessionKey` (derived from `SignalingRoot` and session parameters via HKDF-SHA256).
  * Payloads are authenticated with XChaCha20-Poly1305 with fixed-width 122-byte canonical binary outer-header AAD binding; tampering causes AEAD authentication failure.
  * Replays are blocked by deterministic nonces (`sessionNoncePrefix || sequenceNumber`), monotonic sequence numbers, and a 1,024-slot sliding window.
  * Application payloads (chat, files, handshakes) are never transmitted over signaling.
* **Residual Risk:** Server can cause Denial of Service (dropping connections) or metadata inference regarding observable transport attributes. Plaintext SDP/ICE contents remain protected.

### Adversary B: Malicious / Compromised TURN Relay
* **Capabilities:** Full visibility into relayed IP packets; ability to observe peer IP addresses and transport payload sizes.
* **Mitigations:**
  * Data channel frames carry post-quantum encrypted payloads (Triple Ratchet, XChaCha20-Poly1305 / AES-256-GCM). Media packets are SRTP encrypted with optional insertable streams. The relay cannot decrypt chat or media.
  * Ephemeral REST credentials (RFC 8656) prevent unauthorized relay usage and cross-session tracking.
  * Internal network anti-abuse rules (`denied-peer-ip`) block SSRF into internal infrastructure.
* **Residual Risk:** Relay operator observes connection duration, bandwidth volume, and client IP addresses.

### Adversary C: Network Eavesdropper / ISP / Passive Tap
* **Capabilities:** Packet inspection between client and signaling server or between client and TURN relay.
* **Mitigations:**
  * WSS (TLS 1.3) encrypts signaling in transit.
  * TURNS (TLS/DTLS) encrypts relay traffic in transit.
  * Underlying payloads are double-encrypted (transport envelope + application ratchet).
* **Residual Risk:** Traffic volume and timing correlation.

### Adversary D: Malicious Peer in Room
* **Capabilities:** Possesses room password; connects via WebRTC to legitimate users.
* **Mitigations:**
  * ML-DSA-87 persistent identity certificates detect impersonation and unauthorized key rotations.
  * Out-of-band SAS verification prevents active MITM.
  * Host moderation controls (kick, mute, room lock) enforce room boundaries.
  * Flow control watermarks prevent buffer exhaustion attacks.
* **Residual Risk:** Malicious peer can record decrypted plaintext of messages sent to them.

---

## 3. Threat Mitigation Matrix

| Threat | Target | Mitigation | Severity | Status |
| :--- | :--- | :--- | :--- | :--- |
| Cloud Signaling Metadata Harvesting | Signaling | Completely eliminated: replaced with self-hosted content-blind WebSocket service | High | **MITIGATED** |
| Google/Cloudflare STUN IP Leak | STUN | Completely eliminated: replaced with sovereign coturn STUN | High | **MITIGATED** |
| WebRTC Public IP Disclosure | DataChannel | `RELAY_ONLY` mode masks IP behind self-hosted TURN; no host candidates exposed to counterparty | Critical | **MITIGATED** |
| Signaling Replay & Splicing Attack | Signaling | Monotonic sequence counters, deterministic nonces, 1,024-bit window, 122-byte canonical binary AAD | High | **MITIGATED** |
| TURN Credential Theft / Abuse | Coturn | Ephemeral REST credentials (RFC 8656, HMAC-SHA1); per-socket and per-IP rate limits | Medium | **MITIGATED** |
| SSRF via Open Relay | Coturn | Strict RFC 1918 / loopback / link-local / multicast IP blocks in `turnserver.conf` | High | **MITIGATED** |
| Signaling Frame Flooding | DataChannel | Flow control with 1 MiB high watermark, 256 KiB low watermark, V2 chunking | Medium | **MITIGATED** |
| Identity Correlation Across Rooms | Transport | Ephemeral 128-bit CSPRNG `TransportPeerID` decoupled from persistent identity | High | **MITIGATED** |
