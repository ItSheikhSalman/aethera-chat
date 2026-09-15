# MUVLK Authoritative Wire Format Registry

**Document Version:** 3.0.0  
**Status:** Authoritative  
**Date:** 2026-09-07  
**Compliance Directive:** Requirement #12 (MUVLK Final Master Roadmap)

---

## 1. Overview & Architectural Rules

Every data structure transmitted over the network (WebRTC data channels, WebSocket signaling, out-of-band bundles) or persisted to non-volatile storage (IndexedDB vault, backup archives, audit logs) must have an entry in this registry.

All formats must adhere to:
1. **Explicit Magic Bytes / Versioning:** Every binary frame begins with a 4-byte ASCII magic identifier.
2. **Deterministic Endianness:** All multi-byte numeric fields in binary headers are **Big-Endian** (Network Byte Order) unless explicitly noted.
3. **Bounded Buffers:** Every format specifies an immutable hard upper bound on size; parsers must reject oversized buffers prior to allocation.
4. **Fail-Closed Verification:** AEAD authentication tags or digital signatures must verify before state commitment.

---

## 2. Complete Wire Format Inventory

### 1. `MUVLK_V3_HELLO`
- **Magic / Version:** JSON `type: "handshake-hello"`, `protocol: "3"`
- **Producer:** Initiating Peer (`HandshakeStateMachine`)
- **Consumer:** Responding Peer (`HandshakeStateMachine`)
- **Scope:** Network (Signaling / WebRTC rendezvous)
- **Endianness:** N/A (Canonical UTF-8 JSON)
- **Maximum Size:** 4,096 bytes
- **Authentication:** Inherent in transcript hash binding
- **Encryption:** None (Public keys and ephemeral nonces)
- **Canonicalization Rules:** Strict key ordering: ProtocolVersion, SelectedSuiteID, SecurityFloor, OfferedSuites, RoomID, InitiatorPeerID, InitiatorNonce, InitiatorClassicalKey, InitiatorPQKey, InitiatorIdentityKeyHash
- **Parser Implementation:** `src/lib/crypto/production/handshakeStateMachine.js` (`processHello`)
- **Test Implementation:** `src/lib/crypto/production/test_security_v3.mjs`
- **Lifecycle Status:** **ACTIVE**

### 2. `MUVLK_V3_WELCOME`
- **Magic / Version:** JSON `type: "handshake-welcome"`
- **Producer:** Responding Peer (`HandshakeStateMachine`)
- **Consumer:** Initiating Peer (`HandshakeStateMachine`)
- **Scope:** Network (Signaling / WebRTC rendezvous)
- **Endianness:** N/A (Canonical UTF-8 JSON)
- **Maximum Size:** 4,096 bytes
- **Authentication:** HMAC-SHA3-512 Responder Auth Tag over transcript hash
- **Encryption:** Ephemeral KEM ciphertext + X25519 public key
- **Canonicalization Rules:** Canonical transcript serialization (`FIELD_ORDER_V3`)
- **Parser Implementation:** `src/lib/crypto/production/handshakeStateMachine.js` (`processWelcome`)
- **Test Implementation:** `src/lib/crypto/production/test_security_v3.mjs`
- **Lifecycle Status:** **ACTIVE**

### 3. `MUVLK_V3_CONFIRM`
- **Magic / Version:** JSON `type: "handshake-confirm"`
- **Producer:** Initiating Peer (`HandshakeStateMachine`)
- **Consumer:** Responding Peer (`HandshakeStateMachine`)
- **Scope:** Network (Signaling / WebRTC rendezvous)
- **Endianness:** N/A (Canonical UTF-8 JSON)
- **Maximum Size:** 1,024 bytes
- **Authentication:** Initiator Auth Tag + Explicit Key Confirmation Tag (HKDF-derived)
- **Encryption:** Authenticated Key Confirmation
- **Canonicalization Rules:** Canonical transcript binding
- **Parser Implementation:** `src/lib/crypto/production/handshakeStateMachine.js` (`processConfirm`)
- **Test Implementation:** `src/lib/crypto/production/test_security_v3.mjs`
- **Lifecycle Status:** **ACTIVE**

### 4. `MUVLK_V3_CONFIRM_ACK`
- **Magic / Version:** JSON `type: "handshake-confirm-ack"`
- **Producer:** Responding Peer (`HandshakeStateMachine`)
- **Consumer:** Initiating Peer (`HandshakeStateMachine`)
- **Scope:** Network (Signaling / WebRTC rendezvous)
- **Endianness:** N/A (Canonical UTF-8 JSON)
- **Maximum Size:** 512 bytes
- **Authentication:** Responder Key Confirmation Tag (HKDF-derived)
- **Encryption:** Authenticated Key Confirmation
- **Canonicalization Rules:** Canonical transcript binding
- **Parser Implementation:** `src/lib/crypto/production/handshakeStateMachine.js` (`processConfirmAck`)
- **Test Implementation:** `src/lib/crypto/production/test_security_v3.mjs`
- **Lifecycle Status:** **ACTIVE**

### 5. `MUVLK_WIRE_ENVELOPE_V3`
- **Magic / Version:** Binary `MREC` (`0x4D524543`), Version `0x03`
- **Producer:** Message Transmitter (`serializeEnvelopeForWire`)
- **Consumer:** Message Receiver (`parseEnvelopeFromWire`)
- **Scope:** Network (WebRTC DataChannel)
- **Endianness:** Big-Endian (Counter, Epoch, Length fields)
- **Maximum Size:** 262,144 bytes (256 KiB)
- **Authentication:** XChaCha20-Poly1305 (16-byte Poly1305 tag over header as AAD)
- **Encryption:** XChaCha20-Poly1305 (Per-message ratchet key)
- **Canonicalization Rules:** 32-byte fixed binary header (Magic, Version, MsgType, Epoch, Counter, Nonce, Length)
- **Parser Implementation:** `src/lib/crypto/production/messageEnvelope.js` (`parseEnvelopeFromWire`)
- **Test Implementation:** `src/lib/crypto/production/test_adversarial_parsers_fuzz.mjs`
- **Lifecycle Status:** **ACTIVE**

### 6. `MUVLK_TRANSPORT_V2_FRAME`
- **Magic / Version:** Binary `MT2F` (`0x4D543246`), Version `0x02`
- **Producer:** Native WebRTC Transport Framer (`_createChunkedFrame`)
- **Consumer:** Native WebRTC Transport Deframer (`_reassembleChunkedFrame`)
- **Scope:** Network (WebRTC DataChannel transport chunking)
- **Endianness:** Big-Endian (FrameId, TotalChunks, ChunkIndex, PayloadLen)
- **Maximum Size:** 65,536 bytes (64 KiB chunk), 16 MiB logical frame max
- **Authentication:** Outer AEAD envelope / CRC32 transport integrity check
- **Encryption:** Inherited from payload (Triple Ratchet or FileDEK)
- **Canonicalization Rules:** 16-byte fixed header preceding raw chunk payload
- **Parser Implementation:** `src/lib/transport/nativeWebRTC.js`
- **Test Implementation:** `src/lib/transport/tests/test_native_webrtc.mjs`
- **Lifecycle Status:** **ACTIVE**

### 7. `MUVLK_EXTREME100_ENVELOPE`
- **Magic / Version:** Binary `EX10` (`0x45583130`), Version `0x02`
- **Producer:** Extreme100 Obfuscator (`wrapExtreme100`)
- **Consumer:** Extreme100 Deobfuscator (`unwrapExtreme100`)
- **Scope:** Network (High-entropy metadata-resistant transmission)
- **Endianness:** Big-Endian (Header length, padding length)
- **Maximum Size:** 524,288 bytes (512 KiB envelope)
- **Authentication:** Poly1305 / HMAC-SHA-256 over uniform random padding
- **Encryption:** Dual-layer ChaCha20 stream cipher with uniform padding
- **Canonicalization Rules:** Constant-size bucket normalization (1 KiB, 4 KiB, 16 KiB, 64 KiB)
- **Parser Implementation:** `src/lib/crypto/production/extreme100.js`
- **Test Implementation:** `src/lib/crypto/production/test_adversarial_parsers_fuzz.mjs`
- **Lifecycle Status:** **ACTIVE**

### 8. `MUVLK_FILEDEK_HEADER`
- **Magic / Version:** Binary `FDEK` (`0x4644454B`), Version `0x01`
- **Producer:** File Encryption Engine (`encryptFileForTransfer`)
- **Consumer:** File Decryption Engine (`decryptReceivedFile`)
- **Scope:** Network & Persistent Local Blob
- **Endianness:** Big-Endian (File size 64-bit uint, chunk size 32-bit uint)
- **Maximum Size:** 2,048 bytes metadata header; payload streamed in 64 KiB chunks
- **Authentication:** AES-256-GCM / XChaCha20-Poly1305 per chunk tag
- **Encryption:** Ephemeral symmetric FileDEK
- **Canonicalization Rules:** 48-byte binary manifest (FileId, TotalSize, ChunkSize, Salt, MIME hash)
- **Parser Implementation:** `src/lib/crypto/production/fileTransfer.js`
- **Test Implementation:** `src/lib/crypto/production/test_adversarial_parsers_fuzz.mjs`
- **Lifecycle Status:** **ACTIVE**

### 9. `MUVLK_SIGNALING_V1_FRAME`
- **Magic / Version:** Binary `MSIG` (`0x4D534947`), Version `0x01`
- **Producer:** Signaling Client (`wrapSignalingFrame`)
- **Consumer:** Signaling Server / Peer (`unwrapSignalingFrame`)
- **Scope:** Network (WebSocket Signaling Daemon)
- **Endianness:** Big-Endian (Timestamp, Sequence, PayloadLen)
- **Maximum Size:** 65,536 bytes (64 KiB)
- **Authentication:** HMAC-SHA-256 / Poly1305 over 122-byte fixed binary header
- **Encryption:** AES-256-GCM or Ephemeral WSS Envelope
- **Canonicalization Rules:** Exactly 122 bytes fixed outer header
- **Parser Implementation:** `services/signaling-server/auth.js`
- **Test Implementation:** `src/lib/crypto/production/test_adversarial_parsers_fuzz.mjs`
- **Lifecycle Status:** **ACTIVE**

### 10. `MUVLK_SIGNALING_CONTROL_MSG`
- **Magic / Version:** JSON `type: "JOIN" | "OFFER" | "ANSWER" | "CANDIDATE" | "LEAVE"`
- **Producer:** Signaling Client / Signaling Server
- **Consumer:** Signaling Server / Signaling Client
- **Scope:** Network (WebSocket Signaling Daemon)
- **Endianness:** N/A (Canonical UTF-8 JSON)
- **Maximum Size:** 8,192 bytes
- **Authentication:** Per-connection WebSocket TLS 1.3 / Room Auth Token
- **Encryption:** TLS 1.3
- **Canonicalization Rules:** Strict JSON schema validation; rejects unknown fields
- **Parser Implementation:** `services/signaling-server/server.js`
- **Test Implementation:** `src/lib/transport/tests/test_signaling_protocol.mjs`
- **Lifecycle Status:** **ACTIVE**

### 11. `MUVLK_MANUAL_SIGNALING_BUNDLE`
- **Magic / Version:** ASCII / Base64 `MUV1` (`0x4D555631`) prefix
- **Producer:** Manual Connect Exporter (`exportManualConnectBundle`)
- **Consumer:** Manual Connect Importer (`importManualConnectBundle`)
- **Scope:** Network / User Out-of-Band (QR code / Clipboard text)
- **Endianness:** Big-Endian (Compressed payload lengths)
- **Maximum Size:** 16,384 bytes
- **Authentication:** Embedded HMAC-SHA256 digest
- **Encryption:** Optional password-derived AES-256-GCM (Argon2id)
- **Canonicalization Rules:** Base64URL-safe string serialization
- **Parser Implementation:** `src/lib/transport/manualSignaling.js`
- **Test Implementation:** `src/lib/transport/tests/test_manual_signaling.mjs`
- **Lifecycle Status:** **ACTIVE**

### 12. `MUVLK_VAULT_CONTAINER`
- **Magic / Version:** Binary `MVAU` (`0x4D564155`), Version `0x02`
- **Producer:** Vault Storage Engine (`writeVaultRecord`)
- **Consumer:** Vault Storage Engine (`readVaultRecord`)
- **Scope:** Persistent Local (Browser IndexedDB)
- **Endianness:** Big-Endian (Salt length, Iterations, PayloadLen)
- **Maximum Size:** 67,108,864 bytes (64 MiB maximum vault partition)
- **Authentication:** AES-256-GCM / XChaCha20-Poly1305 16-byte AEAD tag
- **Encryption:** Master Vault DEK derived via Argon2id
- **Canonicalization Rules:** 64-byte container prefix (Magic, Salt, Nonce, Argon2Params)
- **Parser Implementation:** `src/lib/crypto/production/secureVault.js`
- **Test Implementation:** `src/lib/crypto/production/test_secure_vault.mjs`
- **Lifecycle Status:** **ACTIVE**

### 13. `MUVLK_BACKUP_CONTAINER`
- **Magic / Version:** Binary `MBAK` (`0x4D42414B`), Version `0x02`
- **Producer:** Encrypted Backup Engine (`exportEncryptedBackup`)
- **Consumer:** Encrypted Restore Engine (`importEncryptedBackup`)
- **Scope:** Persistent File Export / Archive
- **Endianness:** Big-Endian (Version, SaltLen, NonceLen, KdfProfile)
- **Maximum Size:** 134,217,728 bytes (128 MiB archive max)
- **Authentication:** AES-256-GCM 16-byte authentication tag
- **Encryption:** Passphrase-derived KEK via Argon2id
- **Canonicalization Rules:** Fixed 80-byte header with embedded SHA-256 manifest hash
- **Parser Implementation:** `src/lib/crypto/production/backupRestore.js`
- **Test Implementation:** `src/lib/crypto/production/test_adversarial_parsers_fuzz.mjs`
- **Lifecycle Status:** **ACTIVE**

### 14. `MUVLK_AUDIT_LOG_ENTRY`
- **Magic / Version:** Binary / JSON `MAUD` (`0x4D415544`), Version `0x01`
- **Producer:** Tamper-Evident Audit Engine (`appendAuditRecord`)
- **Consumer:** Audit Verifier (`verifyAuditLogIntegrity`)
- **Scope:** Persistent Local & Exported Audit Stream
- **Endianness:** Big-Endian (Sequence uint64, Timestamp uint64)
- **Maximum Size:** 4,096 bytes per log entry
- **Authentication:** ML-DSA-87 digital signature + SHA3-512 hash chain link
- **Encryption:** Optional field-level encryption for sensitive metadata
- **Canonicalization Rules:** Canonical RFC 8785 JSON representation before hashing
- **Parser Implementation:** `src/lib/crypto/production/securityAuditLog.js`
- **Test Implementation:** `src/lib/crypto/production/test_security_audit_log.mjs`
- **Lifecycle Status:** **ACTIVE**

### 15. `MUVLK_IDENTITY_CERT`
- **Magic / Version:** Binary / JSON `MCER` (`0x4D434552`), Version `0x02`
- **Producer:** Identity Generator (`createIdentityCertificate`)
- **Consumer:** Peer Identity Verifier (`verifyIdentityCertificate`)
- **Scope:** Network & Persistent Local Keystore
- **Endianness:** Big-Endian (Validity timestamps, key length descriptors)
- **Maximum Size:** 8,192 bytes
- **Authentication:** ML-DSA-87 Identity signature + SLH-DSA-SHA2-256s checkpoint signature
- **Encryption:** None (Public identity key certificate)
- **Canonicalization Rules:** Strict canonical JSON serialization (`canonicalizeCertFields`)
- **Parser Implementation:** `src/lib/crypto/production/identity.js`
- **Test Implementation:** `src/lib/crypto/production/test_adversarial_parsers_fuzz.mjs`
- **Lifecycle Status:** **ACTIVE**

### 16. `MUVLK_SPQR_KEY_EXCHANGE`
- **Magic / Version:** Binary `SPQR` (`0x53505152`), Version `0x01`
- **Producer:** SPQR Post-Quantum Ratchet (`spqrStepOutbound`)
- **Consumer:** SPQR Post-Quantum Ratchet (`spqrStepInbound`)
- **Scope:** Network (WebRTC DataChannel)
- **Endianness:** Big-Endian (Epoch uint32, Sequence uint32)
- **Maximum Size:** 2,048 bytes (ML-KEM-768 ciphertext + ratcheted auth tag)
- **Authentication:** Ratcheted Authenticator (HMAC-SHA3-256 over epoch and KEM ciphertext)
- **Encryption:** ML-KEM encapsulation (Post-Quantum forward secrecy)
- **Canonicalization Rules:** Fixed 16-byte SPQR header + KEM ciphertext + 32-byte auth tag
- **Parser Implementation:** `src/lib/crypto/production/sparsePQRatchet.js`
- **Test Implementation:** `src/lib/crypto/production/test_spqr_triple_ratchet.mjs`
- **Lifecycle Status:** **ACTIVE**

### 17. `MUVLK_BRAID_CT1_CT2`
- **Magic / Version:** Binary `MBRD` (`0x4D425244`), Version `0x01`
- **Producer:** ML-KEM Braid Protocol (`braidEncaps1` / `braidEncaps2`)
- **Consumer:** ML-KEM Braid Protocol (`braidDecaps`)
- **Scope:** Network (WebRTC DataChannel)
- **Endianness:** Big-Endian (Stage indicator, vector length)
- **Maximum Size:** 4,096 bytes
- **Authentication:** SHA3-256 HEK binding (`hek = SHA3-256(ek_vector || ek_seed)`)
- **Encryption:** ML-KEM Braid split encapsulation
- **Canonicalization Rules:** Strict size verification (`p.EK_SIZE` = 1152 for 768, 1536 for 1024)
- **Parser Implementation:** `src/lib/crypto/production/mlkemBraid.js`
- **Test Implementation:** `src/lib/crypto/production/test_adversarial_parsers_fuzz.mjs`
- **Lifecycle Status:** **ACTIVE**

### 18. `MUVLK_RECOVERY_BUNDLE`
- **Magic / Version:** Binary `MSSS` (`0x4D535353`), Version `0x01`
- **Producer:** Recovery Key Engine (`splitRecoveryRoot`)
- **Consumer:** Recovery Key Engine (`combineRecoveryShares`)
- **Scope:** Local & Out-of-Band Physical Share Cards
- **Endianness:** Big-Endian (Threshold byte, TotalShares byte, ShareNumber byte)
- **Maximum Size:** 256 bytes per share
- **Authentication:** SHA-256 checksum per share
- **Encryption:** Shamir Secret Sharing over GF($2^8$)
- **Canonicalization Rules:** Fixed share prefix: Version (1B), ShareNumber (1B), ShamirX (1B), Threshold (1B), Checksum (4B)
- **Parser Implementation:** `src/lib/crypto/production/recovery.js`
- **Test Implementation:** `src/lib/crypto/production/test_shamir_deep_evaluation.mjs`
- **Lifecycle Status:** **BLOCKED_PENDING_DEPENDENCY_VERIFICATION** (Gated against production execution; evaluated test-only)

---

## 3. Automated Registry Completeness Verification

Every ACTIVE format in this registry is tested for:
1. Valid well-formed structure parsing.
2. Boundary rejection of malformed or truncated payloads.
3. Deterministic rejection of corrupt magic bytes or tampered auth tags.
4. Specification alignment in `MUVLK_PROTOCOL_V3_SPEC.md`.

Automated runner: `src/lib/crypto/production/test_wire_format_completeness.mjs`
