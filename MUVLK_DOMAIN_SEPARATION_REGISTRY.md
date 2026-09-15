# MUVLK Authoritative Domain Separation Registry

**Document Version:** 3.0.0  
**Status:** Authoritative  
**Date:** 2026-09-07  
**Compliance Directive:** Requirement #13 (MUVLK Final Master Roadmap)

---

## 1. Architectural Principles

Cryptographic domain separation ensures that key material derived for one purpose (e.g., file encryption) can never be reused, confused, or substituted for another purpose (e.g., message encryption, audit signing, or session confirmation).

Every HKDF info label, HMAC domain prefix, signature context, AEAD associated data (AAD) context, and Argon2 profile identifier is globally unique within MUVLK Protocol V3.

---

## 2. Complete Domain Separation Inventory

### 2.1 Protocol V3 Session Key Schedule (HKDF-Expand)
All derived from `SessionRoot` using HKDF-SHA-512 in `src/lib/crypto/production/keySchedule.js`:

| Key Name | Exact Domain String | Key Size | Target Primitive / Usage |
|---|---|---|---|
| `ratchetRoot` | `muvlk-v3/ratchet-root` | 32 bytes | Triple Ratchet root key initialization |
| `messageKey` | `muvlk-v3/message-key` | 32 bytes | XChaCha20-Poly1305 symmetric message encryption |
| `fileKek` | `muvlk-v3/file-kek` | 32 bytes | File Key Encryption Key (AES-256-GCM) |
| `fileMetadataKey` | `muvlk-v3/file-metadata-key` | 32 bytes | File manifest / metadata encryption |
| `callRoot` | `muvlk-v3/call-root` | 32 bytes | Real-time audio/video DTLS-SRTP key derivation |
| `sasKey` | `muvlk-v3/sas-key` | 32 bytes | Short Authentication String (SAS) generation |
| `replayKey` | `muvlk-v3/replay-key` | 32 bytes | Sliding-window replay protection authenticator |
| `confirmRoot` | `muvlk-v3/confirm-root` | 64 bytes | Explicit key confirmation HMAC key |
| `exporter` | `muvlk-v3/exporter` | 32 bytes | External key derivation / channel binding |
| `rekeySecret` | `muvlk-v3/rekey-secret` | 32 bytes | Ephemeral epoch rekeying secret |

### 2.2 Handshake & Key Confirmation
Used in `src/lib/crypto/production/handshake.js` and `handshakeStateMachine.js`:

| Purpose | Exact Domain String | Target Primitive |
|---|---|---|
| Handshake Room Auth | `muvlk-v3/handshake-auth` | HKDF-Expand (64B) for HMAC-SHA3-512 |
| Session Root Derivation | `muvlk-v3/session-root\|` | HKDF-Expand Info Prefix (Transcript + Suite bound) |
| Initiator Key Confirmation | `muvlk-v3/key-confirm/initiator` | HKDF-Expand Confirmation Key label |
| Responder Key Confirmation | `muvlk-v3/key-confirm/responder` | HKDF-Expand Confirmation Key label |

### 2.3 Standalone Signaling Infrastructure
Used in `src/lib/transport/signalingCrypto.js` and `manualSignaling.js`:

| Purpose | Exact Domain String | Target Primitive |
|---|---|---|
| Rendezvous ID | `muvlk-v3/signaling/rendezvous-id/v1` | HMAC-SHA-256 / SHA3-256 |
| Signaling Root Key | `muvlk-v3/signaling/root/v1` | HKDF-Extract / Expand Info String |
| Signaling Session Key | `muvlk-v3/signaling/session-key/v1` | AES-256-GCM Session Key |
| Signaling Envelope Key | `muvlk-v3/signaling/envelope-key/v1` | Outer 122B binary envelope MAC / AEAD |
| Manual Signaling OOB | `muvlk-v3/manual-signal/v1` | Out-of-band QR/clipboard bundle encryption |

### 2.4 Triple Ratchet & SPQR (Post-Quantum Ratchets)
Used in `src/lib/crypto/production/tripleRatchet.js` and `sparsePQRatchet.js`:

| Purpose | Exact Domain String | Target Primitive |
|---|---|---|
| EC Chain A Step | `muvlk-v3/triple-ratchet/ec-chain-a` | Symmetric sending chain step |
| EC Chain B Step | `muvlk-v3/triple-ratchet/ec-chain-b` | Symmetric receiving chain step |
| EC Message Key | `muvlk-v3/triple-ratchet/ec-msg-key` | Per-message encryption key |
| EC Next Chain | `muvlk-v3/triple-ratchet/ec-next-chain` | Chain key advancement |
| EC Root Step | `muvlk-v3/triple-ratchet/ec-root-step` | DH ratchet root step |
| EC DH Chain | `muvlk-v3/triple-ratchet/ec-dh-chain` | DH ratchet chain key |
| SPQR KDF-OK | `muvlk-v3/spqr/kdf-ok` | ML-KEM post-quantum ratchet root update |
| SPQR KDF-AUTH | `muvlk-v3/spqr/kdf-auth` | Ratcheted packet authenticator |

### 2.5 Storage, Vault & Recovery
Used in `src/lib/crypto/production/secureVault.js`, `backupRestore.js`, `recovery.js`:

| Purpose | Exact Domain String | Target Primitive |
|---|---|---|
| Vault Passphrase Wrap | `muvlk-v3/vault/passphrase-wrap/v1` | AES-256-GCM DEK wrap |
| Vault Recovery Wrap | `muvlk-v3/vault/recovery-wrap/v1` | Social recovery DEK wrap |
| Vault Record Key | `muvlk-v3/vault/record-key/v1` | Per-record IndexedDB encryption |
| Vault History Root | `muvlk-v3/vault/history-root/v1` | Chat history search tree root |
| Backup Archive Wrap | `muvlk-v3/backup/archive-wrap/v1` | Encrypted archive packaging |
| Recovery Share Wrap | `muvlk-v3/recovery/share-wrap/v1` | Shamir share packaging |
| Recovery Verifier | `muvlk-v3/recovery/verifier/v1` | Social recovery checksum verification |

### 2.6 Digital Signatures & Audit Log
Used in `src/lib/crypto/production/securityAuditLog.js` and `identity.js`:

| Purpose | Exact Domain String | Target Primitive |
|---|---|---|
| Audit Log Signature | `muvlk-v3/audit-signing/v1` | ML-DSA-87 signature domain prefix |
| Identity Cert Binding | `muvlk-v3/identity-cert/v2` | Canonical certificate signature binding |

### 2.7 Argon2id Password Hashing Profiles
Used in `src/lib/crypto/production/secureVault.js` and `backupRestore.js`:

| Profile Identifier | Memory (m) | Iterations (t) | Parallelism (p) | Hash Length | Target Purpose |
|---|---|---|---|---|---|
| `MUVLK_ARGON2_PROFILE_VAULT` | 65,536 KiB (64 MiB) | 3 | 4 | 32 bytes | Local IndexedDB Vault KEK derivation |
| `MUVLK_ARGON2_PROFILE_BACKUP` | 65,536 KiB (64 MiB) | 4 | 4 | 32 bytes | Portable Backup Archive KEK derivation |

---

## 3. Uniqueness Invariant & Automated Verification

No two security purposes share an identical domain string. An automated test script validates:
1. Zero duplicate string literals across all categories.
2. Every domain label begins with `muvlk-v3/`.
3. All Argon2 profiles specify $m \ge 65,536$ KiB and $t \ge 3$.

Automated runner: `src/lib/crypto/production/test_domain_registry_check.mjs`
