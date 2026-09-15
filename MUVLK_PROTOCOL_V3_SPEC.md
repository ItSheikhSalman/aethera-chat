# MUVLK Protocol Version 3 — Authoritative Technical Specification

**Document Identifier:** MUVLK-SPEC-V3-2026  
**Protocol Version:** 3.0.0  
**Status:** Authoritative Specification  
**Publication Date:** 2026-09-07  
**Associated Documents:**  
- `MUVLK_WIRE_FORMAT_REGISTRY.md` (Version 3.0.0)  
- `MUVLK_DOMAIN_SEPARATION_REGISTRY.md` (Version 3.0.0)  
- `MUVLK_UNTRUSTED_INPUT_PARSER_REGISTRY.md` (Version 1.0.0)  

---

## 1. Architectural Model & Zero-Trust Invariants

MUVLK Protocol V3 is an end-to-end encrypted (E2EE), post-quantum resilient real-time communications protocol executing within the web browser environment.

### 1.1 Zero-Trust Tenets
1. **Zero Central Trust:** The signaling server, STUN/TURN relays, and any intermediate networks are completely untrusted. They observe zero plaintext, zero user keys, and zero message metadata beyond ephemeral routing envelopes.
2. **Post-Quantum Forward Secrecy:** Security against "Harvest Now, Decrypt Later" (HNDL) adversaries is achieved through hybrid post-quantum key encapsulation (ML-KEM-768 / ML-KEM-1024) combined with classical ECDH (X25519).
3. **Fail-Closed Guarantees:** Any corrupted authentication tag, invalid state transition, or malformed frame immediately aborts processing and prevents partial state commitment.

---

## 2. Cryptographic Primitives & Parameters

| Function | Standard / RFC | Concrete Primitive | Implementation |
|---|---|---|---|
| Classical Key Exchange | RFC 7748 | Curve25519 (X25519) | `@noble/curves/ed25519.js` |
| Post-Quantum KEM | NIST FIPS 203 | ML-KEM-768 & ML-KEM-1024 | `@noble/post-quantum/ml-kem.js` |
| Primary Digital Signature | NIST FIPS 204 | ML-DSA-87 | `@noble/post-quantum/ml-dsa.js` |
| Checkpoint Root Signature | NIST FIPS 205 | SLH-DSA-SHA2-256s | `@noble/post-quantum/slh-dsa.js` |
| Cryptographic Hash | NIST FIPS 202 | SHA3-512 & SHA3-256 | `@noble/hashes/sha3.js` |
| Authenticated Encryption | RFC 8439 / draft-irtf | XChaCha20-Poly1305 (24B nonce) | `@noble/ciphers/chacha.js` |
| Storage Encryption | NIST SP 800-38D | AES-256-GCM (12B IV) | Web Crypto API (`crypto.subtle`) |
| Key Derivation Function | RFC 5869 | HKDF-SHA3-512 & HKDF-SHA-256 | `@noble/hashes/hkdf.js` |
| Password Hashing | RFC 9106 | Argon2id ($m=64\text{ MiB}, t=3\text{--}4, p=4$) | `@noble/hashes/argon2.js` |

---

## 3. Cryptographic Handshake & State Machine

The Protocol V3 handshake executes a 4-message mutual key agreement and key confirmation protocol.

```
Initiator                                                  Responder
   |                                                           |
   | -------- [1] MUVLK_V3_HELLO (X25519, ML-KEM, Suites) ---> |
   |                                                           |
   | <------- [2] MUVLK_V3_WELCOME (KEM-CT, X25519, Tag) ----- |
   |                                                           |
   | -------- [3] MUVLK_V3_CONFIRM (Init-Auth, KeyConfirm) --> |
   |                                                           |
   | <------- [4] MUVLK_V3_CONFIRM_ACK (Resp-KeyConfirm) ------ |
   |                                                           |
   === ESTABLISHED (SessionRoot Derived & Confirmed) ===========
```

### 3.1 Handshake Transcript Binding
Every handshake field is canonically serialized using length-prefixed binary encoding (`serializeTranscript(fields, FIELD_ORDER_V3)`):
$$\text{TranscriptHash} = \text{SHA3-512}(\text{SerializedTranscript})$$

### 3.2 Hybrid Key Derivation
1. Classical Shared Secret: $SS_{\text{classical}} = \text{X25519}(sk_{\text{init}}, pk_{\text{resp}})$
2. Post-Quantum Shared Secret: $SS_{\text{pq}} = \text{Decaps}(sk_{\text{KEM}}, CT_{\text{KEM}})$
3. Hybrid IKM: $IKM = SS_{\text{classical}} \mathbin{\Vert} SS_{\text{pq}}$ (64 bytes)
4. PRK: $PRK = \text{HKDF-Extract}(0^{64}, IKM)$
5. SessionRoot:
$$\text{SessionRoot} = \text{HKDF-Expand}(PRK, \text{"muvlk-v3/session-root|"} \mathbin{\Vert} \text{TranscriptHash} \mathbin{\Vert} \text{"\|"} \mathbin{\Vert} \text{SessionID} \mathbin{\Vert} \text{"\|"} \mathbin{\Vert} \text{SuiteID}, 32)$$

---

## 4. Session Key Schedule & Domain Separation

From `SessionRoot`, 10 distinct subkeys are derived via HKDF-SHA-512 using the unique labels registered in `MUVLK_DOMAIN_SEPARATION_REGISTRY.md`:
- `RatchetRoot` $\leftarrow$ `muvlk-v3/ratchet-root`
- `MessageKey` $\leftarrow$ `muvlk-v3/message-key`
- `FileKEK` $\leftarrow$ `muvlk-v3/file-kek`
- `FileMetadataKey` $\leftarrow$ `muvlk-v3/file-metadata-key`
- `CallRoot` $\leftarrow$ `muvlk-v3/call-root`
- `SASKey` $\leftarrow$ `muvlk-v3/sas-key`
- `ReplayKey` $\leftarrow$ `muvlk-v3/replay-key`
- `ConfirmRoot` $\leftarrow$ `muvlk-v3/confirm-root`
- `ExporterSecret` $\leftarrow$ `muvlk-v3/exporter`
- `RekeySecret` $\leftarrow$ `muvlk-v3/rekey-secret`

---

## 5. Triple Ratchet Protocol

MUVLK Triple Ratchet combines three interlocking ratchets:
1. **Classical DH Ratchet:** X25519 ephemeral key exchange ratcheted on alternating dialogue turns (provides fine-grained break-in recovery).
2. **Symmetric Chain Ratchet:** HKDF-SHA-256 forward-secrecy chain advancing per message sent or received.
3. **SPQR Post-Quantum Ratchet (Sparse Post-Quantum Ratchet):** Periodic asynchronous ML-KEM-768 / ML-KEM-1024 key encapsulations interleaved into the root chain to defeat future quantum store-and-decrypt attacks.

### Message Envelope Structure (`MREC`)
Each message is wrapped in a 32-byte binary header:
- `Magic` (4B): `0x4D524543` ("MREC")
- `Version` (1B): `0x03`
- `MessageType` (1B): e.g., Text, Media, Ephemeral, Ack
- `KeyEpoch` (2B): Big-Endian uint16
- `MessageCounter` (4B): Big-Endian uint32
- `Nonce` (12B): Initial per-message entropy
- `PayloadLength` (4B): Big-Endian uint32
- `Ciphertext`: XChaCha20-Poly1305 encrypted payload
- `Tag` (16B): Poly1305 authentication tag computed over Header as AAD.

---

## 6. Active Wire Formats & Framing

The protocol specification incorporates all 17 ACTIVE wire formats documented in `MUVLK_WIRE_FORMAT_REGISTRY.md`:
1. `MUVLK_V3_HELLO` (Handshake start)
2. `MUVLK_V3_WELCOME` (Handshake response)
3. `MUVLK_V3_CONFIRM` (Initiator confirm)
4. `MUVLK_V3_CONFIRM_ACK` (Responder confirm ACK)
5. `MUVLK_WIRE_ENVELOPE_V3` (`MREC` binary message envelope)
6. `MUVLK_TRANSPORT_V2_FRAME` (`MT2F` 64 KiB chunked transport frame)
7. `MUVLK_EXTREME100_ENVELOPE` (`EX10` bucketed obfuscated envelope)
8. `MUVLK_FILEDEK_HEADER` (`FDEK` file transfer chunk manifest)
9. `MUVLK_SIGNALING_V1_FRAME` (`MSIG` 122-byte outer signaling binary frame)
10. `MUVLK_SIGNALING_CONTROL_MSG` (Signaling JSON control structures)
11. `MUVLK_MANUAL_SIGNALING_BUNDLE` (`MUV1` out-of-band QR/clipboard bundle)
12. `MUVLK_VAULT_CONTAINER` (`MVAU` Argon2id-encrypted IndexedDB partition)
13. `MUVLK_BACKUP_CONTAINER` (`MBAK` portable encrypted backup container)
14. `MUVLK_AUDIT_LOG_ENTRY` (`MAUD` ML-DSA-87 signed SHA3-512 hash chain audit entry)
15. `MUVLK_IDENTITY_CERT` (`MCER` public identity key certificate)
16. `MUVLK_SPQR_KEY_EXCHANGE` (`SPQR` post-quantum ratchet frame)
17. `MUVLK_BRAID_CT1_CT2` (`MBRD` ML-KEM Braid frame)

*Note on Recovery Bundle:* `MUVLK_RECOVERY_BUNDLE` is excluded from active production protocol traffic and remains strictly gated (`BLOCKED_PENDING_DEPENDENCY_VERIFICATION`).

---

## 7. Transport Layer & Reassembly DoS Controls

All network traffic over WebRTC data channels enforces bounded reassembly limits derived from real browser memory constraints:
- `MAX_LOGICAL_FRAME_BYTES` = 16,777,216 bytes (16 MiB)
- `MAX_CHUNK_BYTES` = 65,536 bytes (64 KiB)
- `MAX_TOTAL_CHUNKS` = 4,096 chunks
- `MAX_CONCURRENT_REASSEMBLIES_PER_PEER` = 16
- `MAX_REASSEMBLY_BYTES_PER_PEER` = 33,554,432 bytes (32 MiB)
- `MAX_REASSEMBLY_BYTES_GLOBAL` = 134,217,728 bytes (128 MiB)
- `REASSEMBLY_TIMEOUT_MS` = 30,000 ms

Any incoming chunk claiming a frame size larger than 16 MiB or exceeding peer allocations is dropped immediately before memory buffer allocation.
