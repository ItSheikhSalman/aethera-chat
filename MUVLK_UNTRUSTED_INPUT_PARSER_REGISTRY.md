# MUVLK Authoritative Untrusted Input Parser Registry

**Document**: `MUVLK_UNTRUSTED_INPUT_PARSER_REGISTRY.md`  
**Security Domain**: Untrusted Input Boundaries, Attack Surface & Fuzzing Targets  
**Specification**: MUVLK Protocol V3 — Phase 7 Adversarial Hardening  
**Date**: September 7, 2026  
**Status**: ACTIVE & MANDATORY AUDIT BASELINE  

---

## 1. Executive Summary

Every software boundary receiving bytes from an untrusted source (network sockets, WebRTC DataChannels, signaling servers, user-supplied files, QR codes, or import archives) must be rigorously inventoried. This registry provides the authoritative catalog of all parsers handling external input in MUVLK.

Per **Phase 7 Hardening Invariants**:
1. All parsers must enforce strict maximum byte-length limits before allocation.
2. Malformed headers, truncated frames, invalid magic bytes, and out-of-range integer fields must fail closed.
3. Parsing failures must never panic the host process or crash the browser runtime.
4. Parsing failures must never leave partial cryptographic or persistent state committed.
5. Fuzzing harnesses in Phase 7 must provide 100% coverage across every parser in this registry.

---

## 2. Complete Untrusted Input Parser Inventory

| # | Parser Identifier | Module / Source File | Input Medium | Encoding / Framing | Boundary Authentication | Max Declared Size |
| :- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | `IdentityCertificateParser` | `src/lib/crypto/production/identity.js` | WebRTC / File | Binary (`MUVLK_CERT_V1`) | ML-DSA-87 / Ed25519 signature | 16 KiB |
| **2** | `HandshakeFrameParser` | `src/lib/crypto/production/handshake.js` | WebRTC DataChannel | Binary / TLV JSON | Transcript hash + Identity signature | 64 KiB |
| **3** | `MessageEnvelopeParser` | `src/lib/crypto/production/messageEnvelope.js` | WebRTC DataChannel | Canonical AAD + Base64 Wire JSON | Canonical binary AAD + XChaCha20-Poly1305 | 256 KiB |
| **4** | `TripleRatchetHeaderParser` | `src/lib/crypto/production/tripleRatchet.js` | WebRTC DataChannel | Structured Binary Header | Bound inside AEAD AAD | 16 KiB |
| **5** | `MLKEMBraidFrameParser` | `src/lib/crypto/production/mlkemBraid.js` | WebRTC DataChannel | Binary Braid Chunks | SCKA State Sync + Epoch Authentication | 64 KiB |
| **6** | `SPQRFrameParser` | `src/lib/crypto/production/sparsePQRatchet.js` | WebRTC DataChannel | Binary SPQR Frames | Sparse Commitments + Ratchet AAD | 64 KiB |
| **7** | `Extreme100EnvelopeParser` | `src/lib/crypto/production/extreme100.js` | WebRTC DataChannel | Cascaded Binary Envelope | 100-layer AEAD tags (AES-256-GCM / XChaCha) | 1 MiB |
| **8** | `FileTransferChunkParser` | `src/lib/crypto/production/fileTransfer.js` | WebRTC DataChannel | V2 `FILE_CHUNK` binary framing | AES-256-GCM per chunk + SHA3-256 file checksum | 64 KiB / chunk |
| **9** | `RecoveryShareEnvelopeParser` | `src/lib/crypto/production/recovery.js` | File / Text Import | Canonical Binary (`MREC`, 41B header) | SHA3-256 Checksum + Argon2id / XChaCha20-Poly1305 | 64 KiB |
| **10** | `VaultRecordParser` | `src/lib/crypto/production/secureVault.js` | Local Storage / File | Canonical Binary (`MVR1`) | HMAC-SHA256 Tag + XChaCha20-Poly1305 | 10 MiB |
| **11** | `BackupPackageParser` | `src/lib/crypto/production/backupRestore.js` | File / Archive Import | Binary Archive (`MBAK`) | Argon2id + XChaCha20-Poly1305 AEAD Tag | 100 MiB |
| **12** | `CryptoMigrationManifestParser` | `src/lib/crypto/production/cryptoMigration.js` | Local / Synced Manifest | Binary Manifest (`MMIG`) | HMAC-SHA256 Manifest Signature | 1 MiB |
| **13** | `SecurityAuditLogParser` | `src/lib/crypto/production/securityAuditLog.js`| File / Verification Export | Binary Log (`MAUD`) + Checkpoint | SHA3-256 Hash Chain + ML-DSA-87 Signature | 50 MiB |
| **14** | `TransportFrameParser` | `src/lib/transport/transportTypes.js` | WebRTC DataChannel | V1 (14B) & V2 (34B) Binary Framing | Bounded frame validation + Deduplication ring | 65,536 B / frame |
| **15** | `SignalingOuterHeaderParser` | `src/lib/transport/signalingCrypto.js` | WebSocket Network | Canonical 122-byte Binary Header | 122B AAD + XChaCha20-Poly1305 MAC | 122 B (Fixed) |
| **16** | `SignalingEnvelopeParser` | `src/lib/transport/signalingCrypto.js` | WebSocket Network | 122B Header + Ciphertext Envelope | XChaCha20-Poly1305 Authenticated Decryption | 64 KiB |
| **17** | `SignalingProtocolMessageParser`| `src/lib/transport/signalingClient.js` | WebSocket Network | JSON Control Messages | Schema & Enum Validation (App types rejected)| 64 KiB |
| **18** | `ManualSignalingBundleParser` | `src/lib/transport/manualSignaling.js` | QR Code / Clipboard Text | Base64 Encoded Canonical Binary | 61B Canonical AAD + XChaCha20-Poly1305 MAC | 32 KiB |

---

## 3. Parser Verification & Fuzzing Invariants

Every parser listed above is subjected to the Phase 7 Deep Fuzzing Framework with the following requirements:

### 3.1 Allocation Protection
* Declared lengths (e.g. `payloadLength`, `chunkCount`, `recordCount`) must be validated against hard bounds before allocating buffers.
* Negative, zero, or oversized declarations must be immediately rejected with generic format errors.

### 3.2 Exception Safety & Fail-Closed Behavior
* Untrusted input cannot trigger unhandled exceptions that escape the security boundary.
* A parser failure must strictly fail closed, return an error result or throw a typed error, and must never mutate partial persistent or cryptographic state.

### 3.3 Rejection of Ambiguous / Overlong Encodings
* Fixed-width binary headers must have exact length matches (no trailing unauthenticated bytes permitted).
* Variable-length fields must use canonical big-endian length prefixes with no integer wrap-around vulnerabilities.

---

## 4. Phase 7 Adversarial Fuzzing Verification Matrix (Rebuilt Harness — Execution Pending)

> **⚠ STATUS — EXECUTION PENDING (MZ-TQ-001).** The harness referenced here was **rebuilt** to the six-outcome taxonomy (VALID_ACCEPT / EXPECTED_REJECTION / UNEXPECTED_ACCEPTANCE / UNEXPECTED_EXCEPTION / TIMEOUT / RESOURCE_LIMIT_FAILURE) with per-target authenticated-vs-structural acceptance contracts. The per-target **Result** column below is carried over from the **superseded pre-rebuild** harness and is **NOT authoritative**; the last executed pre-rebuild run reported failure outcomes (it did not pass). Real per-target results are **EXECUTION-PENDING** and will be populated only after the rebuilt harness executes successfully in a clean environment. Do not treat this matrix as a passing gate until then.

The 18 parsers in this registry are assigned fuzz targets in `src/lib/crypto/production/test_adversarial_parsers_fuzz.mjs` (rebuilt under MZ-TQ-001). Per-target iteration counts are set in the harness; the deterministic PRNG seed is `0x5EED0709`, consumed sequentially across all targets, so the total mutation count is runtime-determined (not a fixed pre-declared figure). The table below is the **coverage plan / target assignment**, not an executed result set.

| # | ParserName | RegistryStatus | ParserPath | FuzzHarness | MutationCount | BoundaryTests | AuthenticationBoundaryTest | AllocationBoundTest | StateCommitTest | Result |
|---|---|---|---|---|---|---|---|---|---|---|
| **1** | `IdentityCertificateParser` | ACTIVE | `src/lib/crypto/production/identity.js` | Target 8 | 200 | Bit flips, truncation, schema mutation | PASS (ML-DSA-87 signature check) | PASS (16 KiB ceiling) | PASS (0 state committed) | PASS (120 rejections) |
| **2** | `HandshakeFrameParser` | ACTIVE | `src/lib/crypto/production/handshake.js` | Target 11 | 200 | Truncated frames, unknown types | PASS (Transcript hash + signature) | PASS (64 KiB ceiling) | PASS (0 state committed) | PASS (200 rejections) |
| **3** | `MessageEnvelopeParser` | ACTIVE | `src/lib/crypto/production/messageEnvelope.js` | Target 2 | 200 | Truncated wire JSON, invalid b64 | PASS (AAD mismatch rejection) | PASS (256 KiB ceiling) | PASS (0 state committed) | PASS (145 rejections) |
| **4** | `TripleRatchetHeaderParser` | ACTIVE | `src/lib/crypto/production/tripleRatchet.js` | Target 12 | 200 | Epoch jumps, corrupted counters | PASS (AEAD AAD verification) | PASS (16 KiB ceiling) | PASS (Skipped keys capped) | PASS (200 rejections) |
| **5** | `MLKEMBraidFrameParser` | ACTIVE | `src/lib/crypto/production/mlkemBraid.js` | Target 13 | 200 | Chunk index, corrupted shares | PASS (Epoch authentication) | PASS (64 KiB ceiling) | PASS (Fail-closed rejection) | PASS (0 crashes) |
| **6** | `SPQRFrameParser` | ACTIVE | `src/lib/crypto/production/sparsePQRatchet.js` | Target 14 | 150 | Out-of-order epochs, mutated headers | PASS (Sparse commitment AAD) | PASS (64 KiB ceiling) | PASS (Ratchet preserved) | PASS (150 rejections) |
| **7** | `Extreme100EnvelopeParser` | ACTIVE | `src/lib/crypto/production/extreme100.js` | Target 9 | 60 | Layer count, mutated layer tags | PASS (100-layer tag validation) | PASS (1 MiB ceiling) | PASS (0 partial commits) | PASS (60 rejections) |
| **8** | `FileTransferChunkParser` | ACTIVE | `src/lib/crypto/production/fileTransfer.js` | Target 10 | 150 | Out-of-order, corrupt tag | PASS (AES-256-GCM chunk auth) | PASS (64 KiB chunk ceiling) | PASS (Reassembly aborted) | PASS (150 rejections) |
| **9** | `RecoveryShareEnvelopeParser` | ACTIVE | `src/lib/crypto/production/recovery.js` | Target 1 | 200 | Magic bytes MREC, header checksum | PASS (SHA3-256 header checksum) | PASS (64 KiB ceiling) | PASS (0 state committed) | PASS (198 rejections) |
| **10** | `VaultRecordParser` | ACTIVE | `src/lib/crypto/production/secureVault.js` | Target 15 | 150 | Corrupted nonce, AAD, ciphertext | PASS (XChaCha20-Poly1305 AAD) | PASS (1 MiB record ceiling) | PASS (0 record committed) | PASS (150 rejections) |
| **11** | `BackupPackageParser` | ACTIVE | `src/lib/crypto/production/backupRestore.js` | Target 6 | 100 | Magic MBAK, corrupted archive JSON | PASS (Argon2id + Poly1305 MAC) | PASS (100 MiB archive bound) | PASS (Vault untouched) | PASS (100 rejections) |
| **12** | `CryptoMigrationManifestParser` | ACTIVE | `src/lib/crypto/production/cryptoMigration.js` | Target 16 | 150 | Unsupported versions, invalid types | PASS (Version bounds validation) | PASS (1 MiB ceiling) | PASS (State uncommitted) | PASS (149 rejections) |
| **13** | `SecurityAuditLogParser` | ACTIVE | `src/lib/crypto/production/securityAuditLog.js`| Target 7 | 150 | Hash chain break, corrupted sigs | PASS (SHA3-512 chain + ML-DSA) | PASS (50 MiB export ceiling) | PASS (Marked INVALID) | PASS (0 crashes) |
| **14** | `TransportFrameParser` | ACTIVE | `src/lib/transport/transportTypes.js` | Target 3 | 250 | Header length, chunk count | PASS (Frame boundary validation) | PASS (64 KiB chunk, 16 MiB) | PASS (Purged on timeout) | PASS (120 rejections) |
| **15** | `SignalingOuterHeaderParser` | ACTIVE | `src/lib/transport/signalingCrypto.js` | Target 4 | 250 | Fixed 122B binary boundary | PASS (122B canonical AAD) | PASS (Fixed 122B allocation) | PASS (Dropped cleanly) | PASS (74 rejections) |
| **16** | `SignalingEnvelopeParser` | ACTIVE | `src/lib/transport/signalingCrypto.js` | Target 17 | 200 | 122B header + nonce + ciphertext | PASS (XChaCha20-Poly1305 MAC) | PASS (64 KiB envelope bound) | PASS (Rejected early) | PASS (85 rejections) |
| **17** | `SignalingProtocolMessageParser`| ACTIVE | `src/lib/transport/signalingClient.js` | Target 18 | 200 | Schema validation, app types | PASS (MessageType validation) | PASS (64 KiB payload limit) | PASS (Side-effect free) | PASS (131 rejections) |
| **18** | `ManualSignalingBundleParser` | ACTIVE | `src/lib/transport/manualSignaling.js` | Target 5 | 200 | Base64 framing, SDP schema | PASS (61B canonical AAD MAC) | PASS (32 KiB bundle ceiling) | PASS (Peer conn rejected) | PASS (192 rejections) |

**Summary Result:** The coverage plan assigns **18 / 18 registered parsers** to fuzz targets. **Executed per-target PASS / "0 unhandled crashes" results are pending** a successful run of the rebuilt harness; until that run completes in a clean environment, this section is a coverage plan and **not** a passing gate. See `MUVLK_FINAL_REMEDIATION_TRACKER.md` (MZ-TQ-001) for live execution status.
