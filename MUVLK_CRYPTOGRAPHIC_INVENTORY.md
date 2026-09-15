# MUVLK CRYPTOGRAPHIC INVENTORY & ALGORITHM REGISTRY

**Specification**: MUVLK Protocol V3 (Phases 1, 2A, 2B, 3, 3.5, 4, 5, 6)  
**Security Paradigm**: Hybrid Post-Quantum + High-Assurance Vault & Sovereign Transport  
**Effective Date**: September 7, 2026  

---

## 1. Asymmetric & Post-Quantum Key Encapsulation (KEM)

| Primitive | Parameter Set | Implementation | Purpose | Key / Ciphertext Sizes |
| :--- | :--- | :--- | :--- | :--- |
| **X25519** | Curve25519 / Montgomery | `@noble/curves/ed25519` | Classical Diffie-Hellman Ratchet | PK: 32 B, SK: 32 B, Shared Secret: 32 B |
| **ML-KEM-768** | NIST FIPS 203 | `@noble/post-quantum/ml-kem` | Post-Quantum Continuous Braid SCKA (Standard) | EK: 1,152 B, DK: 2,400 B, CT: 1,088 B, SS: 32 B |
| **ML-KEM-1024**| NIST FIPS 203 | `@noble/post-quantum/ml-kem` | Post-Quantum Continuous Braid SCKA (Maximum PQ)| EK: 1,536 B, DK: 3,168 B, CT: 1,568 B, SS: 32 B |

---

## 2. Digital Signatures & Checkpoints

| Primitive | Parameter Set | Implementation | Purpose | Key / Signature Sizes |
| :--- | :--- | :--- | :--- | :--- |
| **ML-DSA-87** | NIST FIPS 204 | `@noble/post-quantum/ml-dsa` | Primary Post-Quantum Identity & Audit Checkpoints | PK: 2,592 B, SK: 4,896 B, Sig: 4,627 B |
| **SLH-DSA** | SHA2-256s (FIPS 205)| `@noble/post-quantum/slh-dsa`| Stateless Archival Checkpoints & High-Assurance Pins| PK: 64 B, SK: 128 B, Sig: 29,792 B |

---

## 3. Symmetric Ciphers & Authenticated Encryption (AEAD)

| Cipher | Key Size | Nonce Size | Tag Size | Usage Domain |
| :--- | :--- | :--- | :--- | :--- |
| **XChaCha20-Poly1305** | 256 bits | 192 bits (24 B) | 128 bits (16 B) | Real-time messaging, vault records, recovery shares, backups |
| **AES-256-GCM** | 256 bits | 96 bits (12 B) | 128 bits (16 B) | Alternating cascade in Extreme100 v2 |
| **Extreme100 v2 Cascade** | 100 x 256 bits | Dual-algorithm cascade | 100 x 16 B tags | Optional 100-layer defense-in-depth mode |

---

## 4. Key Derivation Functions & Password Hashing (KDF)

| Function | Hash / Mode | Domain Separation String | Parameters |
| :--- | :--- | :--- | :--- |
| **HKDF-SHA3-512** | SHA3-512 | `muvlk-v3/triple-ratchet/...` | $L=32$ or $L=64$, cryptographic domain separation |
| **HKDF-SHA256** | SHA-256 | `muvlk-v3/recovery/verifier/v1` | Derivation of 32-byte RecoveryVerifierKey |
| **Argon2id (Vault)** | Argon2id | `muvlk-v3/vault/passphrase-wrap/v1` | $m=64\text{ MiB}, t=3, p=1, \text{dkLen}=32$ (ceiling: 128 MiB) |
| **Argon2id (Share)** | Argon2id | `muvlk-v3/recovery/share-wrap/v1` | $m=64\text{ MiB}, t=3, p=1, \text{dkLen}=32$ (ceiling: 128 MiB) |
| **Argon2id (Backup)**| Argon2id | `muvlk-v3/backup/passphrase-wrap/v1`| $m=64\text{ MiB}, t=3, p=1, \text{dkLen}=32$ (ceiling: 128 MiB) |

---

## 5. Phase 5 High-Assurance Recovery Architecture & Candidate Status

| Component | Technical Specification |
| :--- | :--- |
| **`RecoveryRoot`** | 32 CSPRNG bytes independent of messaging, identity, or session keys |
| **Intended Scheme** | Shamir 3-of-5 ($t=3, n=5$) over Galois Field $GF(2^8)$ |
| **Shamir Candidate** | `shamir-secret-sharing@0.0.4` |
| **Candidate Status** | **REJECTED FOR PRODUCTION / BLOCKED** (Not an active primitive) |
| **Rejection Reason** | **PVY-01-002 threshold-collapse defect reproduced empirically.** Highest polynomial coefficient $a_{k-1}=0$ was observed in 7 threshold collapses across 1,500 test splits (~0.47%), allowing 2 shares to reconstruct the secret. |
| **Coordinate Separation** | `ShareNumber` ($1..5$) separated from `ShamirX` ($1..255, \neq 0$) |
| **Envelope Format** | Canonical `MREC` envelope: 41-byte header, SHA3-256 integrity checksum (`ACTIVE`) |
| **AEAD AAD Binding** | Header fields bound into XChaCha20-Poly1305 AAD |
| **Candidate Verifier** | Constant-time `HMAC-SHA256(RecoveryVerifierKey, verifierContext)` |
| **Production Gate** | `assertRecoveryShamirAvailable()` strictly fails closed with `RecoveryDependencyUnavailableError`. Unsafe split/combine cannot be invoked from production paths. |

---

## 6. Secure Local Vault Data Model

| Component | Technical Specification |
| :--- | :--- |
| **`VaultMasterKey` (VMK)** | 32 CSPRNG bytes (never derived directly from user password) |
| **Passphrase Wrapper** | Argon2id + XChaCha20-Poly1305 with canonical binary AAD |
| **Recovery Wrapper** | HKDF-SHA3-512(`RecoveryRoot`) + XChaCha20-Poly1305 |
| **Device Wrapper** | Explicit platform check; defaults to `UNAVAILABLE` without hardware backing |
| **Per-Record Keys** | $\text{HKDF-SHA3-512}(\text{VMK}, \text{salt} = \text{RecordSalt}, \text{info} = \text{CanonicalAAD})$ |
| **Lock / Auto-Lock** | Memory zeroization of VMK/keys; fail-closed operations when locked |
| **Chat History Policy** | Chat plaintext history is strictly **OFF** by default |

---

## 7. Tamper-Evident Local Audit Log

| Component | Technical Specification |
| :--- | :--- |
| **Entry Hash Chain** | $\text{CurrentEntryHash} = \text{SHA3-512}(\text{AuditVersion} \parallel \text{Seq} \parallel \text{Timestamp} \parallel \text{Type} \parallel \text{SafeMetaDigest} \parallel \text{PrevHash})$ |
| **Checkpoint Signatures**| Signed with dedicated ML-DSA-87 keypair (`muvlk-v3/audit-signing/v1`) |
| **Privacy Boundaries** | Zero secrets, private keys, plaintext, or passwords logged |
| **Tamper Detection** | Detects mutation, insertion, deletion, reordering, and truncated logs |
| **Limitation** | Tamper-evident, not tamper-proof against total hardware replacement |

---

## 8. Backup & Restore Architecture

| Component | Technical Specification |
| :--- | :--- |
| **Package Format** | `MBAK` (Magic: `0x4d42414b`, Version 1, 80-byte header) |
| **`BackupKEK`** | Independent Argon2id key schedule (isolated from vault passphrase KEK) |
| **Encryption** | XChaCha20-Poly1305 with random 24-byte nonce and canonical header AAD |
| **Restore Pipeline** | 10-step transactional verification pipeline (all-or-nothing guarantee) |
| **DoS Boundaries** | 16 MiB maximum package size, 128 MiB Argon2 memory ceiling |

---

## 9. Phase 6 Sovereign Transport & Signaling Cryptography

| Component | Technical Specification | Primitive / Standard | Purpose / Security Guarantee |
| :--- | :--- | :--- | :--- |
| **`RendezvousID`** | 32 bytes (256 bits) | `HMAC-SHA256` (`muvlk-v3/rendezvous/v1`) | Ephemeral room routing identifier; zero leakage of room secret |
| **`SignalingRoot`** | 32 bytes (256 bits) | `HKDF-SHA256` (`muvlk-v3/signaling/root/v1`) | Sovereign signaling root key derived from roomAuthSecret + roomInstanceId |
| **`SignalingSessionKey`** | 32 bytes (256 bits) | `HKDF-SHA256` (`muvlk-v3/signaling/session-key/v1`) | Per-reconnect ephemeral signaling key; forward-secure signaling sessions |
| **Signaling Envelope AEAD** | 24-byte deterministic nonce, 16-byte tag | `XChaCha20-Poly1305` | E2EE envelope encryption for SDP offers, answers, and ICE candidates |
| **Signaling Canonical AAD** | Fixed-width 122-byte binary struct | Canonical Binary AAD | Binds protocol/signaling version, rendezvousId, sender/recipient transport IDs, messageTypeCode, signalSessionId, nonce prefix, seq, expiry, cipher len |
| **Deterministic Nonce Guard** | 16-byte session prefix + 8-byte uint64 BE | Exact bitwise verification | Eliminates arbitrary nonce injection; enforces sequence monotonicity |
| **Replay & Sequence Guard** | 64-bit monotonic seq + window | 1,024-entry sliding bitmask | Enforces sequence ordering; drops duplicate or replayed frames |
| **TURN REST Authentication** | Ephemeral username + HMAC | `HMAC-SHA1` (RFC 8656 / RFC 8489) | Short-lived (30 min / 1 hr) credentials for self-hosted coturn relay |
| **`TransportPeerID`** | 16 bytes (128 bits hex) | CSPRNG (`crypto.getRandomValues`) | Decoupled ephemeral transport identifier; zero link to persistent identity |
| **Manual Signal Bundles** | Encrypted JSON + 61-byte binary AAD | `XChaCha20-Poly1305` (`muvlk-v3/manual-signal/v1`) | Out-of-band QR/text signaling with AEAD encryption, replay rejection, and $\le 2500$ char optical threshold |
| **Transport Framing V2** | 34-byte binary frame header | BigEndian uint64 FrameID + SessionID | In-order reassembly, frame deduplication, SCTP maxMessageSize bounds, and DoS quotas |

