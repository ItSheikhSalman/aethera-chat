# MUVLK PROTOCOL THREAT MODEL & SECURITY EVALUATION

**Specification**: MUVLK Protocol V3 — Phase 5 & 6 Security Model  
**Classification**: High-Assurance End-to-End Encrypted Communications & Sovereign Transport  
**Effective Date**: September 7, 2026  

---

## 1. Threat Environment & Adversary Capabilities

MUVLK assumes an active, state-level network and endpoint adversary operating under the following models:

1. **Active Network Adversary**: Can intercept, delay, reorder, inject, duplicate, and modify network packets. Controls intermediate signaling servers, STUN/TURN relays, and WebRTC peer connections.
2. **Harvest-Now-Decrypt-Later (HNDL) Adversary**: Captures and archives all encrypted network traffic indefinitely, anticipating future cryptanalysis or large-scale quantum computing capable of breaking RSA and discrete logarithms (Shor's algorithm).
3. **Endpoint Device Compromise (Post-Compromise Recovery)**: May temporarily gain access to volatile memory or persistent storage on an endpoint device.
4. **Offline Physical Storage Access**: Can inspect non-volatile browser storage (IndexedDB, LocalStorage, file system artifacts) on a locked or seized device.

---

## 2. Security Boundaries & Invariants

### 2.1 Forward Secrecy Boundary & Exclusions
- **Tested Model Guarantee**: Under the tested recovery and state-compromise model, recovered persistent material did not enable derivation of consumed historical Triple Ratchet message keys. Real-time ephemeral message keys are derived through the Triple Ratchet (classical X25519 DH + post-quantum ML-KEM Braid SCKA + symmetric ratchet). Once a message is received, its key is permanently zeroized.
- **Recovery Invariant**: RecoveryRoot restores **only** persistent identity and security material. Recovery **cannot** restore or re-derive historical message keys, consumed Triple Ratchet states, or expired ExtremeRoots.
- **Explicit Exclusions (Beyond Forward-Secrecy Protection)**:
  1. *Intentionally retained skipped message keys*: Messages arriving out-of-order require holding temporary skipped keys in volatile memory up to configured cache limits.
  2. *Persistent encrypted chat history*: If the user explicitly opts into storing chat history in the encrypted vault, past messages are accessible upon vault unlock.
  3. *Endpoint malware*: An adversary executing code on the client machine during an active session can inspect volatile memory.
  4. *Plaintext already captured*: Plaintext observed before encryption or after display.
  5. *Screenshots and display scrapers*.
  6. *Keyloggers and input sniffing*.
  7. *Full runtime process compromise*.

---

### 2.2 Post-Compromise Security (Break-In Recovery)
- Once the adversary loses access to the endpoint, the continuous ratchet processes fresh entropy:
  - Classical DH ratchet steps forward on every round-trip.
  - Post-quantum ML-KEM Braid performs SCKA continuous key exchange across epochs.
- Active communication self-heals to provide confidentiality and authenticity for subsequent messages.

---

## 3. Storage Security & Anti-Rollback Limitations

### 3.1 Vault Encryption at Rest & Memory Limitations
- Sensitive persistent material (identity seed, trust pins, rotation logs) is stored in encrypted vault containers.
- Encrypted using XChaCha20-Poly1305 with domain-separated keys derived from an independent 32-byte `VaultMasterKey`.
- Unlocked via Argon2id passphrase wrapping or independent `RecoveryRoot` wrapping.
- **Memory Cleanup & Forensic Limits**:
  - In application code, active secret buffers (`VaultMasterKey`, intermediate KEKs, record keys) are explicitly overwritten with zeros upon lock.
  - **Forensic Disclaimer**: *No intentional live secret buffers remained in application-owned references after cleanup in tested code paths.* However, JavaScript runtime engines (such as Google V8) utilize generational garbage collection, string interning, and internal heap reallocation. Pure software overwriting in JavaScript cannot guarantee forensically verifiable erasure from unmanaged physical memory.

### 3.2 Tamper-Evident Audit Log vs Anti-Rollback
- **Tamper-Evident Hash Chaining**: The local security audit log links every event via SHA3-512 into a hash chain and signs periodic checkpoints with a dedicated ML-DSA-87 keypair.
- **Modification Detection**: Any insertion, mutation, deletion, or reordering of audit events breaks the hash chain and is immediately flagged upon audit verification.
- **Honest Limitation on Anti-Rollback**:
  > [!WARNING]
  > Local audit logs and encrypted vaults cannot guarantee perfect rollback resistance against an attacker with total control over local persistent storage. An adversary who restores a complete, older, internally-consistent snapshot cannot be detected purely through local software mechanisms without an external trusted timestamping authority or hardware monotonic counter.
  > 
  > Therefore, the audit log is strictly documented as **tamper-evident**, never **tamper-proof**.

---

## 4. Cryptographic Claim Policy

MUVLK strictly enforces verifiable claim discipline across all documentation and user interfaces:

- **Approved Claims**:
  - "High-assurance encrypted recovery architecture compatible with MUVLK's post-quantum protocol stack."
  - "3-of-5 threshold recovery."
  - "Sensitive persistent material encrypted at rest."
  - "Tamper-evident hash-chained audit log with post-quantum digital signatures."
- **Prohibited Claims**:
  - Do NOT claim "Shamir is post-quantum encryption".
  - Do NOT claim "2 shares reveal mathematically zero information" unless proven under a verified defect-free polynomial implementation.
  - Do NOT claim "hardware secure" without verified WebAuthn PRF or hardware security module backing.
  - Do NOT claim "tamper-proof".
  - Do NOT claim "impossible to recover without 3 shares" in absolute terms.

---

## 5. Infrastructure & Network Transport Security (Phase 6)

### 5.1 Elimination of Third-Party Dependencies
* **Third-Party Deprecation**: All external communication infrastructure (`0.peerjs.com`, Google STUN, Cloudflare STUN, OpenRelay) has been permanently eliminated.
* **Sovereign Infrastructure**: Signaling is conducted via standalone self-hosted Node.js + `ws` daemons (`services/signaling-server`); NAT traversal and media relaying are conducted via sovereign `coturn` instances (`infra/coturn`).

### 5.2 Signaling Server Threat Model & Content-Blind Architecture
* **Content-Blind / Encrypted-Payload Architecture**: The signaling server processes only outer routing envelopes (`RendezvousID`, `SenderTransportID`, `RecipientTransportID`). All SDP offers, answers, and ICE candidates are encrypted end-to-end between peers using `SignalingSessionKey` (derived from `SignalingRoot` and ephemeral session parameters via HKDF-SHA256). Under this **CONTENT-BLIND / ENCRYPTED-PAYLOAD SIGNALING** model, the signaling server may observe client network IP, connection timing, RendezvousID, ephemeral transport IDs, frame lengths, routing frequency, and room activity, but must not be able to inspect encrypted SDP/ICE payload content.
* **AEAD Outer Header Binding**: The outer routing header is formatted as a fixed-width 122-byte canonical binary Authenticated Additional Data (AAD) block bound to XChaCha20-Poly1305. Any field tampering, sender/recipient spoofing, or cross-room splicing fails authentication immediately.
* **Deterministic Nonce & Replay Protection**: Nonces are strictly constructed as `sessionNoncePrefix (16B) || sequenceNumber (8B BE)` and verified bit-for-bit on decrypt. Replays and frame injection are prevented using 64-bit monotonic sequence numbers, 1,024-entry sliding bitmasks, 30-second timestamp windows, and session generation tracking.
* **Payload Isolation**: The signaling server strictly rejects application chat messages, files, or cryptographic handshakes, terminating offending sockets.

### 5.3 Network Privacy & IP Masking (`RELAY_ONLY`)
* **IP Address Disclosure Risk**: In standard WebRTC, host and server-reflexive (`srflx`) candidates expose the user's public IP address to the connected peer.
* **`RELAY_ONLY` Guarantee**: Forces `iceTransportPolicy: 'relay'`, suppressing all host/srflx candidates. Traffic routes exclusively through self-hosted TURN relays. The remote peer observes only the TURN server's IP address. However, the self-hosted TURN relay and signaling server observe the client's direct public IP unless the client routes traffic through Tor, WireGuard, or an external VPN.
* **Transport ID Decoupling**: Ephemeral 128-bit CSPRNG `TransportPeerID`s are generated per transport connection, maintaining complete independence from persistent identity keys (`ML-DSA-87`) and usernames.

### 5.4 Network Forensic Limits & Metadata Leakage
* **Traffic Analysis**: While payloads are encrypted under multiple layers (XChaCha20-Poly1305 / AES-256-GCM / Extreme100), an active observer on the TURN relay or intermediate network can inspect packet sizes, packet counts, and transmission timings.
* **Denial of Service**: A compromised signaling server cannot inspect or modify messages, but can refuse to route signaling frames or close connections, causing a denial of service.

