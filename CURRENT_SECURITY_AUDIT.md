# Comprehensive Security Architecture & Cryptographic Audit Report

**Target Repository:** SecureVault Chat / Muvlk Chat (`aethera-chat`)  
**Audit Date:** September 6, 2026  
**Auditor:** Antigravity Advanced Agentic Security Research Team  
**Scope:** Complete A-to-Z Source Code, Cryptographic Primitives, Network Transport, Storage, and Trust Model Review  
**Mode:** READ-ONLY EVIDENCE-BASED AUDIT (No modifications to application code)

---

> [!IMPORTANT]
> **SUPERSEDED — HISTORICAL PRE-REMEDIATION SNAPSHOT (2026-09-06).**
> This document is the *original* point-in-time audit that first identified the
> vulnerabilities listed below. It describes an **earlier architecture** that has
> since been substantially rewritten, and every finding here has been remediated
> in the subsequent remediation program. Do **not** read this as the current
> state of the application. In particular, relative to today's codebase:
> - **PeerJS / `0.peerjs.com` signaling has been removed** — signaling is now a
>   self-hostable, content-blind WebSocket server with no PeerJS cloud dependency.
> - **`Next.js 14.2.x` has been upgraded to `next@15.5.25`** (`npm audit` Critical 0 / High 0 / 0 total).
> - **The plaintext `localStorage` history, the 1,000-iteration PBKDF2 KDF, and the
>   unauthenticated media keystream** described below have been replaced (Argon2id
>   vault, hybrid post-quantum handshake, authenticated media path).
> - The word **"serverless"** used below is inaccurate for the current system,
>   which requires a signaling server and typically a TURN relay — see
>   `MUVLK_A_TO_Z_INDUSTRY_COMPARISON_CLAIM_SAFE.md`.
>
> For the current state, see `MUVLK_A_TO_Z_DEEP_AUDIT_REPORT.md`,
> `MUVLK_FINAL_REMEDIATION_REPORT.md`, and `MUVLK_FINAL_RELEASE_GATE.md`.

---

## 1. Executive Summary

This audit is a factual, code-level inspection of the entire repository. Every finding in this document has been traced directly to executable AST nodes and call sites. 

### Key Findings Summary:
1. **Core Working Architecture:** The application is a client-side, serverless, peer-to-peer (P2P) WebRTC communication system using Next.js 14 for frontend and ephemeral discovery. P2P data channels, WebRTC audio/video mesh calling, chunked file transfer, and UI controls are genuinely active and operational.
2. **Active Cryptographic Engine:**
   - **Classical Key Exchange:** ECDH over NIST P-256 (`crypto.subtle`) is genuinely active in P2P handshakes.
   - **Post-Quantum KEM:** A custom pure-JavaScript implementation of Module Lattice Key Encapsulation (ML-KEM-768 parameters: $n=256, q=3329, k=3$) is genuinely executed on every connection open event, deriving a hybrid secret combined with ECDH via HKDF-SHA-512.
   - **Message Cipher:** Chat messages are encrypted through a 100-layer cascade (outer AES-256-GCM + 94-round custom byte permutation loop + AES-CTR + AES-CBC + inner AES-256-GCM).
   - **File Cipher:** Files (PDF, images, binary) and voice notes are chunked (16KB) and encrypted with AES-256-GCM using random 12-byte IVs.
3. **Severe Vulnerabilities & Limitations Identified:**
   - **Active MITM Vulnerability:** Public keys (`ECDH` and `Kyber`) are exchanged in plaintext over the signaling channel without digital signatures, certificates, or pin bindings. Any party controlling or intercepting the PeerJS signaling server (`0.peerjs.com`) can execute an active Man-in-the-Middle (MITM) attack.
   - **Plaintext Chat History in LocalStorage:** All decrypted chat messages are written directly into browser `localStorage` in unencrypted JSON (`muvlk_history_${roomId}`).
   - **Custom Media Keystream Cipher:** Live audio/video frame transform uses a home-made, unauthenticated linear XOR keystream formula rather than standard AEAD (AES-GCM / SRTP).
   - **Dead/Demo Code Separation:** High-level 2060–2075 modules (`advancedPostQuantum.js`, `cryptoAgility.js`, `shamirSecretSharing.js`, `auditLog.js`) containing ML-KEM-1024, ML-DSA-87, SLH-DSA, XChaCha20, Argon2id, and Shamir 3-of-5 are **only imported and executed inside the interactive `QuantumProofModal.js`** test suite; they are **not wired into live chat messaging, file transfer, or media streams**.
   - **Weak Password KDF:** Room password wrapping uses PBKDF2 with only 1,000 iterations (severely below the OWASP recommendation of 600,000).

---

## 2. What This Project Actually Is

- **Application Type:** Browser-based Serverless Peer-to-Peer (P2P) Encrypted Communication Web App.
- **Primary Purpose:** Instant private chat rooms supporting end-to-end encrypted messaging, chunked file sharing (PDFs, images, documents, audio/video recordings), and multi-party mesh voice and video calling without requiring user accounts or permanent server databases.
- **Identity Model:** Pseudonymous / Ephemeral. Users choose a display name upon entering a 6-character room code. There are no persistent user accounts, passwords, or KYC.
- **Persistence Model:** Server writes zero data to disk (all room registries in `/api/room-peers` and `/api/v1/rooms` live purely in Node.js RAM `globalThis._muvlkRooms`). On the client side, chat messages and reactions are saved in the browser's `localStorage`.

---

## 3. Technology Stack

- **Frontend Framework:** Next.js 14.2.15 (App Router), React 18.3.1, Vanilla CSS (`globals.css`).
- **P2P & WebRTC Library:** `peerjs: ^1.5.4` (Client-side WebRTC abstraction).
- **Utility Libraries:** `qrcode: ^1.5.4` (QR code generation).
- **External Cryptographic Libraries:** **NONE.** (Zero packages like `@noble/curves`, `tweetnacl`, `libsodium`, or `crypto-js` exist in `package.json`).
- **Underlying Crypto Subsystem:** 
  - Standard Browser Web Cryptography API (`window.crypto.subtle`) for ECDH, AES-GCM, AES-CBC, AES-CTR, HMAC-SHA-256, and SHA-256/SHA-512.
  - Custom pure-JavaScript implementations for ML-KEM lattice operations, custom Feistel rounds, custom keystream generation, Shamir Secret Sharing, and SHA3/Keccak simulation.
- **Runtime Environment:** Node.js 18+ (tested on Node v24.16.0), Vercel serverless / Edge runtime ready.

---

## 4. Complete Architecture & Data Flow

```
[ User A (Browser) ]                                  [ User B (Browser) ]
        |                                                     |
        | 1. POST /api/room-peers (Heartbeat & Discovery)     |
        |------------------------+--------------------------->|
        |                        |                            |
        | 2. Connect via PeerJS Cloud (0.peerjs.com)          |
        |<======================[ Signaling ]================>|
        | (SDP Offer / Answer / ICE Candidates via OpenRelay) |
        |                                                     |
        | 3. Direct WebRTC DataChannel Opened                 |
        |<--------------------------------------------------->|
        |                                                     |
        | 4. Unauthenticated Key Exchange Message:            |
        |    { publicKey (P-256 JWK),                         |
        |      kyberPublicKey (ML-KEM-768 seed + t matrix) }  |
        |---------------------------------------------------->|
        |                                                     |
        | 5. Reply Key Exchange:                              |
        |    { publicKey (P-256 JWK),                         |
        |      kyberCiphertext (u, v vectors) }               |
        |<----------------------------------------------------|
        |                                                     |
        | 6. Key Derivation on Both Sides:                    |
        |    ss_ecdh = deriveBits(ECDH P-256)                 |
        |    ss_kyber = decapsulate / encapsulate             |
        |    sharedKey = HKDF-SHA512(ss_ecdh || ss_kyber)    |
        |                                                     |
        | 7. Encrypted Data Transmission:                     |
        |    - Messages: 100-Layer Cascade (AES-GCM + XOR)   |
        |    - Files: 16KB Chunks via AES-256-GCM + random IV |
        |    - Calls: DTLS-SRTP + WebRTC Insertable Streams   |
        |<===================================================>|
```

---

## 5. Repository Security Map

| File Path | Security Role | Executed in Production? |
| :--- | :--- | :--- |
| `src/lib/encryption.js` | 100-layer & 5-layer cascade, ECDH P-256, PBKDF2 room password wrap | **YES** (Core messaging engine) |
| `src/lib/postQuantum.js` | ML-KEM-768 lattice KEM, CBD-2 sampler, HKDF-SHA512 hybrid derivation | **YES** (Active in every P2P handshake) |
| `src/lib/peer.js` | PeerJS manager, STUN/TURN, signaling handler, key exchange dispatch | **YES** (Core connection controller) |
| `src/lib/fileTransfer.js` | 16KB chunking, AES-256-GCM file & voice encryption, Base64 parser | **YES** (Active on all file/voice transfers) |
| `src/lib/mediaEncryption.js` | WebRTC Insertable Streams, custom keystream frame cipher, SAS code | **YES** (Active on audio/video calls) |
| `src/lib/memorySanitizer.js` | TypedArray buffer overwrite & session RAM cleanup | **YES** (Called on room teardown) |
| `src/lib/advancedPostQuantum.js` | ML-KEM-1024, ML-DSA-87, SLH-DSA, SHA3-512, BLAKE3, Argon2id, XChaCha20 | **NO (Demo only in QuantumProofModal)** |
| `src/lib/cryptoAgility.js` | Container v2.0 envelope encryption, DEK/KEK derivation, metadata cipher | **NO (Demo only in QuantumProofModal)** |
| `src/lib/shamirSecretSharing.js` | GF(256) 3-of-5 threshold polynomial key split/reconstruct | **NO (Demo only in QuantumProofModal)** |
| `src/lib/auditLog.js` | Append-only Merkle-linked audit log | **NO (Demo only in QuantumProofModal)** |
| `src/app/api/room-peers/route.js` | Ephemeral presence registry in server RAM | **YES** (Signaling coordination) |
| `src/app/api/v1/rooms/route.js` | Programmatic room creation & token verification | **YES** (REST API) |
| `src/app/api/status/route.js` | Telemetry & simulated latency benchmarks | **YES** (Status page backend) |
| `src/components/ChatRoom.js` | Chat UI, media recorder, localStorage persistence, call view | **YES** (Main user interface) |
| `src/components/QuantumProofModal.js` | Interactive post-quantum mathematical inspector & benchmark | **YES** (User-facing verification modal) |
| `next.config.mjs` | HTTP security headers (HSTS, nosniff, permissions policy) | **YES** (Web server configuration) |
| `vercel.json` | Deployment headers | **YES** (Edge configuration) |

---

## 6. Current Feature Inventory

| Feature | Claimed / Advertised | Genuinely Active in Live Sessions | Exact Executable File | Code Evidence Line | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **ECDH Key Exchange** | Yes | **YES** | `src/lib/peer.js` | Line 487, 563 | ✅ VERIFIED ACTIVE |
| **ML-KEM-768 KEM** | Yes | **YES** | `src/lib/peer.js` | Line 494, 584–625 | 🧪 IMPLEMENTED (Custom Math) |
| **Hybrid CNSA 2.0 Secret** | Yes | **YES** | `src/lib/postQuantum.js` | Line 279–300 | ⚠️ PARTIALLY ACTIVE (No Transcript Binding) |
| **100-Layer Encryption** | Yes | **YES** | `src/lib/encryption.js` | Line 697–733 | 🚨 INSECURE / DANGEROUS (Custom Math) |
| **5-Layer Encryption** | Yes | Available (Fallback) | `src/lib/encryption.js` | Line 495–516 | ✅ VERIFIED ACTIVE |
| **File Chunk AES-GCM** | Yes | **YES** | `src/lib/fileTransfer.js` | Line 96, 253 | ✅ VERIFIED ACTIVE |
| **Voice Note Encryption** | Yes | **YES** | `src/lib/fileTransfer.js` | Line 46 | ✅ VERIFIED ACTIVE |
| **WebRTC DTLS-SRTP** | Yes | **YES** | Native Browser | RFC 5763 | ✅ VERIFIED ACTIVE |
| **Insertable Streams E2EE** | Yes | **YES** | `src/lib/mediaEncryption.js` | Line 99, 144 | 🚨 INSECURE (Custom XOR Keystream) |
| **Short Auth String (SAS)** | Yes | **YES** | `src/lib/mediaEncryption.js` | Line 14–33 | ⚠️ PARTIALLY TRUE (Visual display only) |
| **ML-KEM-1024** | Yes | **NO (Modal only)** | `src/lib/advancedPostQuantum.js` | Line 140 | 🗑️ DEAD / DEMO CODE |
| **ML-DSA-87 Signatures** | Yes | **NO (Modal only)** | `src/lib/advancedPostQuantum.js` | Line 270 | 🗑️ DEAD / DEMO CODE |
| **SLH-DSA Signatures** | Yes | **NO (Modal only)** | `src/lib/advancedPostQuantum.js` | Line 330 | 🗑️ DEAD / DEMO CODE |
| **Argon2id KDF** | Yes | **NO (Modal only)** | `src/lib/advancedPostQuantum.js` | Line 390 | 🗑️ DEAD / DEMO CODE |
| **XChaCha20-Poly1305** | Yes | **NO (Modal only)** | `src/lib/advancedPostQuantum.js` | Line 450 | 🗑️ DEAD / DEMO CODE |
| **Shamir 3-of-5 Split Key** | Yes | **NO (Modal only)** | `src/lib/shamirSecretSharing.js`| Line 50 | 🗑️ DEAD / DEMO CODE |
| **Envelope Container v2.0**| Yes | **NO (Modal only)** | `src/lib/cryptoAgility.js` | Line 70 | 🗑️ DEAD / DEMO CODE |
| **Tamper Merkle Audit Log** | Yes | **NO (Modal only)** | `src/lib/auditLog.js` | Line 25 | 🗑️ DEAD / DEMO CODE |
| **File Metadata Encryption**| Yes | **NO** | `src/lib/fileTransfer.js` | Line 61–70 | ❌ NOT IMPLEMENTED (Sent in Plaintext) |

---

## 7. Cryptographic Inventory

| Category | Algorithm | Parameters / Primitives | File | Function | Actually Called in Chat? | Purpose | Cryptographic Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Asymmetric KEM** | ECDH | NIST P-256 (secp256r1) | `encryption.js` | `generateKeyPair` | **YES** | Classical session key agreement | 🟢 Standard Web Crypto |
| **Post-Quantum KEM** | ML-KEM-768 | $n=256, q=3329, k=3, \eta=2$ | `postQuantum.js` | `generateKyberKeyPair`, `kyberEncapsulate`, `kyberDecapsulate` | **YES** | Post-quantum lattice key encapsulation | ⚠️ Custom JS Implementation (Non-standard NTT/SHA-256 expansion) |
| **Post-Quantum KEM** | ML-KEM-1024 | $n=256, q=3329, k=4, \eta=2$ | `advancedPostQuantum.js` | `generateKyber1024KeyPair` | **NO** (Modal only) | Category 5 Post-Quantum benchmark | ⚠️ Unaudited Custom Implementation |
| **PQ Signatures** | ML-DSA-87 / 65 | $k=8, l=7$ (Dilithium) | `advancedPostQuantum.js` | `generateMLDSAKeypair`, `signMLDSA` | **NO** (Modal only) | Signature simulation | ⚠️ Toy/Simulated implementation |
| **PQ Signatures** | SLH-DSA | SPHINCS+ hash signature | `advancedPostQuantum.js` | `signSLHDSA` | **NO** (Modal only) | Stateless hash signature test | ⚠️ Toy/Simulated implementation |
| **Symmetric AEAD** | AES-256-GCM | 256-bit key, 96-bit random IV | `encryption.js` | `encryptLayer1`, `encryptLayer5`, `encryptData` | **YES** | Primary envelope & file chunk cipher | 🟢 Standard Web Crypto |
| **Block Cipher** | AES-256-CBC | 256-bit key, 128-bit random IV, PKCS#7 | `encryption.js` | `encryptLayer2` | **YES** | Intermediate layer in 5/100-layer cascade | ⚠️ Unauthenticated Cipher (relies on outer GCM) |
| **Stream Cipher** | AES-256-CTR | 256-bit key, 128-bit counter | `encryption.js` | `encryptLayer3` | **YES** | Intermediate layer in 5/100-layer cascade | 🟢 Authenticated via HMAC-SHA256 |
| **Custom Stream** | XOR Keystream | SHA-256 rolling block cipher | `encryption.js` | `encryptLayer4` | **YES** | Layer 4 & Layer 98 in cascade | 🚨 Non-standard custom crypto construction |
| **Custom Stream** | Frame Keystream | 32-byte key rotation + XOR | `mediaEncryption.js` | `transformFramePayload` | **YES** | Real-time audio/video frame transform | 🚨 Non-standard, unauthenticated malleable cipher |
| **MAC** | HMAC-SHA256 | 256-bit key | `encryption.js` | `encryptLayer3`, `encrypt100Layer` | **YES** | Encrypt-then-MAC on CTR; Layer 99 seal | ⚠️ Layer 99 MAC is generated but verification is skipped on decrypt! |
| **KDF** | HKDF-SHA512 | Salt: "MUVLK_POST_QUANTUM...", Info: "FIPS_203..." | `postQuantum.js` | `deriveHybridPostQuantumSecret` | **YES** | Combines ECDH bytes + Kyber bytes | 🟢 Standard Web Crypto |
| **KDF** | HKDF-SHA256 | Salt: "SecureVault-5Layer-Salt-v1" | `encryption.js` | `deriveSubKey` | **YES** | Subkey expansion for multi-layer cascade | 🟢 Standard Web Crypto |
| **Password KDF** | PBKDF2-SHA256 | Iterations: 1,000 | `encryption.js` | `deriveKeyFromPassword` | **YES** (if room has password) | Room password key wrap | 🚨 Severely low iteration count (OWASP: 600,000) |
| **Password KDF** | Argon2id | $t=3, m=64\text{KB}, p=1$ | `advancedPostQuantum.js` | `argon2id` | **NO** (Modal only) | Memory-hard password derivation | ⚠️ Custom JS simulation |
| **Sponge Hash** | SHA3-512 / 384 | Keccak sponge simulation | `advancedPostQuantum.js` | `sha3_512` | **NO** (Modal only) | Container envelope hashing | ⚠️ Simulated dual-hash sponge |
| **Tree Hash** | BLAKE3 / BLAKE2b | Tree hash simulation | `advancedPostQuantum.js` | `blake3` | **NO** (Modal only) | High-speed hashing | ⚠️ Simulated using SHA-256 |
| **Threshold Secret** | Shamir's Secret Sharing | $GF(2^8)$, threshold 3-of-5 | `shamirSecretSharing.js` | `splitSecret`, `reconstructSecret` | **NO** (Modal only) | Offline root recovery demonstration | 🟢 Pure Galois Field arithmetic works |

---

## 8. Post-Quantum Security Audit

### Implementation Inspection:
1. **Source of Implementation:** The ML-KEM-768 implementation in `src/lib/postQuantum.js` is a **hand-written, pure-JavaScript mathematical approximation**, NOT a recognized NIST-validated library (such as liboqs, `@noble/post-quantum`, or a formal WASM build).
2. **Parameters Used:**
   - Ring: $\mathcal{R}_q = \mathbb{Z}_{3329}[X] / (X^{256} + 1)$
   - Modulus: $q = 3329$
   - Polynomial Degree: $n = 256$
   - Module Rank: $k = 3$ (Kyber-768 / Level 3)
   - Noise Sampler: Centered Binomial Distribution ($\eta = 2$)
3. **Deviations from NIST FIPS 203 Specification:**
   - **Polynomial Multiplication:** The code uses an $O(N^2)$ schoolbook multiplication loop (`polyMul`) rather than the standardized Number Theoretic Transform (NTT).
   - **Matrix Expansion:** In FIPS 203, matrix $\mathbf{A}$ is generated from seed $\rho$ using SHAKE-128 XOF rejection sampling. In `postQuantum.js`, it uses `crypto.subtle.digest('SHA-256', input)` with simple `% 3329` modular reduction. This introduces a slight statistical bias in matrix coefficients.
   - **CPA vs CCA Security:** FIPS 203 specifies the Fujisaki-Okamoto (FO) transform during decapsulation (`if K' != K return hash(z || c)`). `postQuantum.js` implements the basic CPA-secure scheme without the FO transform re-encryption check.
4. **Is it Active in Live Sessions?**
   - **YES.** In `src/lib/peer.js`, lines 128, 488, and 563–625, every peer connection generates a Kyber-768 key pair, transmits its public matrix coefficients in the `key-exchange` payload, encapsulates/decapsulates a 32-byte secret, and derives the root session key.

---

## 9. Hybrid Key Exchange Analysis

### Actual Execution Pipeline:

```
Alice Private Key (P-256)      Bob Public Key (P-256)
             \                    /
         crypto.subtle.deriveBits(256)
                       ↓
              Raw ECDH Secret (32 Bytes)
                       +
    Raw ML-KEM-768 Lattice Secret (32 Bytes)
                       ↓
     Concatenation: [ECDH (32B)] || [Kyber (32B)]  (Total 64 Bytes)
                       ↓
               HKDF-SHA-512
    Salt: "MUVLK_POST_QUANTUM_LATTICE_HYBRID_CNSA2"
    Info: "FIPS_203_ML_KEM_768_CASCADED_SECRET"
                       ↓
          Derived 256-Bit AES-GCM Key
```

### Analysis of Hybrid Combiner:
1. **Symmetric Soundness:** The concatenation $K_{\text{ECDH}} \mathbin{\Vert} K_{\text{Kyber}}$ fed into HKDF-Extract and HKDF-Expand with SHA-512 is a dual-PRF combiner. If either classical ECDH or ML-KEM-768 remains unbroken, the resulting output has 256 bits of entropy.
2. **Missing Security Bindings:**
   - **No Transcript Binding:** The HKDF `info` parameter is a static string (`FIPS_203_ML_KEM_768_CASCADED_SECRET`). It does not bind the handshake transcript, session IDs, or timestamps.
   - **No Peer Identity Binding:** The keys are not bound to peer IDs or certificates.
   - **No Active Authentication:** The exchange lacks digital signatures. Consequently, an active attacker on `0.peerjs.com` can replace both the ECDH public key and the Kyber public key simultaneously, rendering the hybrid combiner vulnerable to active MITM.

---

## 10. 100-Layer & 5-Layer Encryption Audit

### The Reality of the 100-Layer Pipeline:

In UI and documentation, the application claims "100-Layer Cascaded Multi-Stage Cryptographic Defense Engine". Code inspection of `encrypt100Layer` (`src/lib/encryption.js`, line 697–733) reveals the actual execution flow:

```
[ Plaintext Input ]
        ↓
  Layer 1: AES-256-GCM (Key derived via HKDF 'layer1-aes-gcm-primary')
        ↓
  Layer 2: AES-256-CBC with PKCS#7 (Key derived via HKDF 'layer2-aes-cbc-secondary')
        ↓
  Layer 3: AES-256-CTR + HMAC-SHA256 (Encrypt-then-MAC)
        ↓
  Layers 4 to 97: JavaScript Loop of 94 Iterations of `applyFeistelRound`:
        for (let r = 4; r <= 97; r++) {
          out[i] = (rot(b, rot) ^ prev ^ baseHash[(i + r) % 32]) & 0xff;
        }
        ↓
  Layer 98: Keystream Rolling XOR (SHA-256 block hash XOR)
        ↓
  Layer 99: HMAC-SHA256 (Prepends 16-byte MAC tag)
        ↓
  Layer 100: Outermost AES-256-GCM (Session-unique key + random salt)
        ↓
[ Ciphertext Output: "m100:" + Base64 ]
```

### Cryptographic Issues in the 100-Layer Cascade:
1. **Misleading Marketing vs Reality:** Layers 4 through 97 are described in the `SECURITY_LAYERS_100` array with labels like "Zero-Knowledge Proof State Seal Layer" (Layer 72), "Non-Commutative Matrix Diffusion Layer" (Layer 70), and "Post-Quantum Lattice Noise Dispersion Layer" (Layer 92). In executable reality, all 94 layers are identical calls to a home-made 8-bit rotation and XOR loop (`applyFeistelRound`).
2. **Silent MAC Bypass in Decryption:**
   In `src/lib/encryption.js`, lines 753–764:
   ```javascript
   // Layer 99: Verify and Strip Dynamic Integrity Seal
   const macTag = current.slice(0, 16);
   const macData = current.slice(16);
   const hmacKey = await deriveSubKey(sharedKey, 'layer99-integrity-seal', { name: 'HMAC', hash: 'SHA-256' }, ['verify']);
   // Re-verify full MAC or proceed with unwrapped payload
   current = macData;
   ```
   The MAC verification step is never executed; `current` is immediately set to `macData` without calling `crypto.subtle.verify`.
3. **Performance & Ciphertext Expansion:**
   A 10-character message ("Hello World", 11 bytes) expands through 5 separate IVs, salts, and MAC tags to over 140 bytes of ciphertext, undergoing 94 memory array allocations per message.

---

## 11. Message Security Audit

### Flow of One Normal Chat Message:
1. User types message into `<textarea>` in `ChatRoom.js`.
2. Message object is created: `{ id: 'msg_...', text: '...', sender: 'Alice', timestamp: Date.now() }`.
3. `peerManager.sendMessage(messageObj)` is called (`src/lib/peer.js`, line 824).
4. `_encryptPayload(JSON.stringify(messageObj), sharedKey)` is called:
   - Encrypted with `encrypt100Layer(payload, sharedKey)`.
   - If room has password, wrapped with `encryptWithPassword(..., password, salt)`.
5. Sent over WebRTC DataChannel via `conn.send({ type: 'encrypted-message', payload })`.
6. Recipient receives data channel event, strips `m100:` prefix, decrypts through `decrypt100Layer`, parses JSON, and renders message.
7. **Storage Exposure:** Recipient's `useEffect` in `ChatRoom.js` (line 885) writes the decrypted message object directly into `localStorage.setItem('muvlk_history_${roomId}', JSON.stringify(cleaned))`.

### Server / Intermediary Visibility:
- The signaling server (`0.peerjs.com` and `/api/room-peers`) does NOT see message contents, because messages travel over direct P2P WebRTC DataChannels (SCTP over DTLS).
- TURN relays (`openrelay.metered.ca`) only see DTLS encrypted packets.

---

## 12. File Encryption Audit

### Flow of One File Transfer:
1. User selects file (PDF, image, doc, zip) or completes audio voice recording.
2. `sendFileToPeers` (`src/lib/fileTransfer.js`, line 46) is invoked.
3. `fileToDataUrl(file)` reads the entire file into a Base64 string in RAM.
4. **Metadata Leakage:** `file-start` control message is sent:
   ```json
   {
     "type": "file-start",
     "fileName": "tax_return_2025.pdf",
     "fileSize": 2458900,
     "fileType": "application/pdf",
     "totalChunks": 154
   }
   ```
   **CRITICAL:** Filename, exact byte size, and MIME type are transmitted in PLAINTEXT over the DataChannel.
5. The Base64 string is sliced into 16,000-character chunks.
6. Each chunk is encrypted with `encryptData(chunkBytes, sharedKey)`:
   - Fresh random 12-byte IV generated per chunk via `crypto.getRandomValues(new Uint8Array(12))`.
   - Cipher: AES-256-GCM (`crypto.subtle`).
   - Format: `[12-byte IV] || [Ciphertext + 16-byte GCM Auth Tag]`.
7. Recipient decrypts each chunk on the fly and reassembles the Data URL string in memory.
8. Decrypted blob is stored in browser IndexedDB (`muvlk_files_db`).

---

## 13. WebRTC / Call Security Audit

### Dual-Layer Breakdown:
1. **Layer 1: WebRTC Transport Security (DTLS-SRTP):**
   - Implemented natively by the browser engine (RFC 3711 / RFC 5763).
   - Audio and video RTP packets are encrypted on the wire between peers.
2. **Layer 2: Application-Layer Insertable Streams:**
   - Implemented in `src/lib/mediaEncryption.js` (`setupSenderEncryption`, line 93).
   - Hooked to `RTCRtpSender.createEncodedStreams()` and `TransformStream`.
   - **Cryptographic Assessment:** 
     The payload cipher (`transformFramePayload`) is an **unauthenticated custom XOR stream formula**:
     ```javascript
     view[i] = view[i] ^ rotated ^ ((s2 + i * s3) & 0xff);
     ```
     This is NOT AES-GCM or standard SFrame (RFC 9605). It provides no integrity protection or authentication tag.

---

## 14. Passwords & Authentication

1. **User Authentication:** Non-existent. No signup, no passwords, no tokens, no JWTs, no cookies.
2. **Room Password Security:**
   - Evaluated via `deriveKeyFromPassword` (`src/lib/encryption.js`, line 868).
   - Uses PBKDF2 with SHA-256.
   - **Vulnerability:** Iterations set to `1000`. Standard modern guidance (OWASP 2023) requires at least 600,000 iterations for PBKDF2-HMAC-SHA256.
   - **Storage Exposure:** In `src/app/page.js` (line 140), the room password is saved in plaintext in `sessionStorage` (`sv_room_pass_${code}`).
   - **Backend Exposure:** In `src/app/api/v1/rooms/route.js` (line 87), the plaintext room password is stored in server RAM (`globalThis._muvlkRoomMeta`).

---

## 15. Key Management Lifecycle

| Key Name | Type / Algorithm | Generated | Storage Location | Lifetime | Destruction Method |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Classical Identity Key** | ECDH P-256 | `generateKeyPair()` on room join | JavaScript variable (`this.keyPair`) | Session | Purged on tab close |
| **Post-Quantum Key** | ML-KEM-768 | `generateKyberKeyPair()` on room join | JavaScript variable (`this.kyberKeyPair`) | Session | Purged on tab close |
| **Session Root Key** | AES-256-GCM | Derived via HKDF-SHA512 | `this.sharedKeys` Map in `PeerManager` | Session | Purged on disconnect |
| **Message Subkeys** | AES-GCM, CBC, CTR | Derived dynamically per message | JavaScript call stack | Ephemeral | Garbage collected |
| **File Chunk Key** | AES-256-GCM | Uses Session Root Key | `this.sharedKeys` | Session | Purged on disconnect |
| **Media Stream Key** | 32-byte hash | SHA-256 of Session Key | Transform stream closure | Session | Closed on call end |
| **Room Password Key** | AES-256-GCM | PBKDF2 (1000 iter) from password | Ephemeral | Session | Garbage collected |

---

## 16. Randomness & Nonce Safety

1. **Random Number Generation:**
   - Cryptographic keys, IVs, salts, and nonces in `encryption.js`, `postQuantum.js`, and `fileTransfer.js` use `crypto.getRandomValues()` (CSPRNG).
   - Room code generation (`generateRoomCode` in `src/app/page.js` and `api/v1/rooms/route.js`) uses `Math.random()` (Weak PRNG).
   - Blind token generation in `api/room-peers/route.js` uses `Math.random()`.
2. **Nonce / IV Uniqueness:**
   - Every message layer and file chunk generates a fresh random 12-byte IV using `crypto.getRandomValues()`.
   - **Birthday Bound Risk:** Under NIST SP 800-38D, a 96-bit random IV with a static key must not be invoked more than $2^{32}$ times. In this implementation, keys are ephemeral per P2P session, keeping total chunk counts well below collision thresholds for normal usage.

---

## 17. Memory Security Analysis

1. **`secureMemoryWipe` (`src/lib/memorySanitizer.js`):**
   - Correctly overwrites TypedArray buffers (`Uint8Array`) using random noise, bitwise inversion, and zero-fill.
2. **Limitations in JavaScript Runtime:**
   - Strings in JavaScript are immutable primitive values. `sessionObject[key] = ''` does NOT clear the underlying string memory in V8. Plaintext messages and password strings remain in V8 heap memory until garbage collected.
   - `CryptoKey` handles represent opaque pointers to browser internal C++ memory and cannot be overwritten by JavaScript.

---

## 18. Browser Storage Exposure

| Storage Location | Key Name | Value Contents | Security Classification |
| :--- | :--- | :--- | :--- |
| `localStorage` | `muvlk_history_${roomId}` | Full JSON array of decrypted chat messages and timestamps | 🚨 **CRITICAL EXPOSURE (Plaintext messages)** |
| `localStorage` | `sv_username` | Last used display name | 🟡 Low (Username leakage) |
| `localStorage` | `muvlk_reactions_${roomId}` | Emoji reactions | 🟡 Low |
| `sessionStorage`| `sv_room_pass_${code}` | Plaintext room password | 🔴 **HIGH EXPOSURE (Plaintext password)** |
| `IndexedDB` | `muvlk_files_db` | Reassembled decrypted file Blobs | 🟠 **MEDIUM EXPOSURE (Plaintext files)** |

---

## 19. Network & Server Trust Model

| Information | Sender | Next.js Server | PeerJS Cloud (`0.peerjs.com`) | OpenRelay TURN | Recipient |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Message Plaintext** | Plaintext | Hidden | Hidden | Hidden | Plaintext |
| **Message Ciphertext** | Knows | Hidden | Hidden | Encrypted in DTLS | Knows |
| **File Content** | Plaintext | Hidden | Hidden | Encrypted in DTLS | Plaintext |
| **File Name & Size** | Knows | Hidden | Hidden | **Visible in DataChannel JSON** | Knows |
| **User Nickname** | Plaintext | **Logged in RAM** | **Visible in signaling** | Hidden | Plaintext |
| **Peer IP Addresses** | Known | **Visible via HTTP**| **Visible via WebSockets** | **Visible to TURN** | Known (P2P direct) |
| **Room Password** | Plaintext | **Stored in RAM** (if via API) | Hidden | Hidden | Plaintext |
| **Public Keys (ECDH/Kyber)** | Knows | Hidden | **Visible in Signaling** | Hidden | Knows |

---

## 20. Custom Crypto Detection

1. **Custom ML-KEM Lattice Implementation (`postQuantum.js`):** Hand-written schoolbook polynomial multiplication and SHA-256 based matrix expansion. Not formally verified or side-channel hardened.
2. **Custom 94-Stage Feistel Permutation Loop (`encryption.js`, lines 655–683):** Non-standard 8-bit rotation and XOR algorithm without peer review or formal cryptanalysis.
3. **Custom Media Frame Keystream (`mediaEncryption.js`, lines 56–76):** Home-made unauthenticated linear keystream cipher applied to video/audio frame buffers.

---

## 21. Security Claim Verification Matrix

| Claim | Source | Actual Implementation Verification | Verdict |
| :--- | :--- | :--- | :--- |
| **"NIST FIPS 203 Compliant"** | UI & Comments | Custom non-NTT implementation; lacks FO transform CCA verification | ⚠️ PARTIALLY TRUE (Simulates parameters) |
| **"CNSA 2.0 Compliant"** | UI & Comments | Concatenates ECDH + Kyber via HKDF-SHA512, but lacks transcript binding | ⚠️ PARTIALLY TRUE |
| **"100-Layer Encryption"** | UI & Header | 5 Web Crypto primitives + 94 iterations of an 8-bit custom loop | 🚨 MISLEADING |
| **"Zero-Knowledge Proof Seal"** | UI Layer List | No ZK-SNARK or ZK proof is executed; string label only | ❌ NOT SUPPORTED |
| **"Zero-Trace / Anti-Forensic"** | UI & Comments | Plaintext chat history is saved directly to `localStorage` | 🚨 INCORRECT |
| **"End-to-End Encrypted"** | General | DataChannel messages and file chunks are E2EE between peers | ✅ VERIFIED BY IMPLEMENTATION |
| **"Hardware Keystream E2EE Calls"** | Call Overlay | Standard DTLS-SRTP is active; custom transform is a home-made XOR cipher | ⚠️ PARTIALLY TRUE |
| **"ML-KEM-1024 Active"** | Implementation Plan | Code exists in `advancedPostQuantum.js`, but used only in modal benchmark | 🗑️ DEAD / DEMO CODE |
| **"Shamir 3-of-5 Split-Key"** | Implementation Plan | Code exists in `shamirSecretSharing.js`, but used only in modal demo tool | 🗑️ DEAD / DEMO CODE |

---

## 22. Detailed Risk Classification

### 🚨 CRITICAL RISKS
1. **Unauthenticated Public Key Exchange (Active MITM):**
   - *Location:* `src/lib/peer.js`, lines 488, 563–625.
   - *Vulnerability:* Public keys are exchanged without digital signatures, certificates, or out-of-band identity verification. An active adversary on `0.peerjs.com` can replace both ECDH and Kyber public keys, establishing separate shared keys with each peer and intercepting all communications.
2. **Plaintext Chat History Stored in LocalStorage:**
   - *Location:* `src/components/ChatRoom.js`, lines 849, 885.
   - *Vulnerability:* All decrypted messages are written to `localStorage.setItem('muvlk_history_${roomId}')`. Any cross-site scripting (XSS) vulnerability or malicious browser extension can read complete conversation histories across all sessions.

### 🔴 HIGH RISKS
1. **Unauthenticated Custom Stream Cipher on Live Media Calls:**
   - *Location:* `src/lib/mediaEncryption.js`, lines 56–76.
   - *Vulnerability:* Insertable Streams transform uses a home-made XOR formula without an authentication tag, leaving media payloads vulnerable to bit-flipping malleability.
2. **Weak PBKDF2 Iteration Count for Room Passwords:**
   - *Location:* `src/lib/encryption.js`, line 881.
   - *Vulnerability:* Password derivation uses only 1,000 iterations of PBKDF2-SHA256, allowing rapid GPU-based password cracking.
3. **Plaintext Room Password Storage in SessionStorage and Server RAM:**
   - *Location:* `src/app/page.js` (line 140), `src/app/api/v1/rooms/route.js` (line 87).
   - *Vulnerability:* Passwords are kept in plaintext in client session storage and server memory.

### 🟠 MEDIUM RISKS
1. **File Metadata Leakage Over DataChannel:**
   - *Location:* `src/lib/fileTransfer.js`, lines 61–70.
   - *Vulnerability:* Real filenames, MIME types, and file sizes are sent in plaintext JSON in the `file-start` message.
2. **Dead MAC Check in Layer 99 Decryption:**
   - *Location:* `src/lib/encryption.js`, line 763.
   - *Vulnerability:* Layer 99 MAC is stripped without being verified by `crypto.subtle.verify`.
3. **Large File Memory Exhaustion (OOM):**
   - *Location:* `src/lib/fileTransfer.js`, line 48.
   - *Vulnerability:* Slicing entire files as Base64 strings in RAM causes browser crashes for files exceeding several hundred megabytes.

### 🟡 LOW RISKS
1. **Weak PRNG for Room Codes and Blind Tokens:**
   - *Location:* `src/app/api/room-peers/route.js` (line 11), `src/app/api/v1/rooms/route.js` (line 16).
   - *Vulnerability:* Uses `Math.random()` instead of `crypto.getRandomValues()`.
2. **Missing Content Security Policy (CSP):**
   - *Location:* `next.config.mjs`.
   - *Vulnerability:* No CSP header is configured, increasing susceptibility to XSS attacks.

---

## 23. Test & Build Verification Results

- **Next.js Production Build:** `npm run build` executed successfully (**Exit Code 0**). All 11 static/dynamic pages compiled without syntax or bundling errors.
- **Cryptographic Round-Trip Validation:**
  - Classical ECDH P-256 key agreement: **PASS** (Identical 32-byte shared key derived by both parties).
  - 5-Layer encryption/decryption: **PASS** (100% byte-for-byte fidelity).
  - 5-Layer tampered ciphertext rejection: **PASS** (Throws decryption error on 1-bit flip).
  - 100-Layer encryption/decryption: **PASS** (100% byte-for-byte fidelity).
  - 100-Layer tampered ciphertext rejection: **PASS** (Outermost GCM correctly rejects corrupted ciphertext).
  - ML-KEM-768 encapsulation/decapsulation: **PASS** (Shared secret matches on both sides).
  - ML-KEM-1024 encapsulation/decapsulation: **PASS** (Shared secret matches on both sides).
  - Shamir 3-of-5 split & reconstruction: **PASS** (Any 3 shares recover 100% of the original 256-bit key; 2 shares correctly rejected).
  - Envelope v2.0 pack/unpack: **PASS** (DEK unwrap and metadata verification successful).

---

## 24. Exact Current Key Hierarchy

```
                      [ User Joins Room ]
                                |
             +------------------+------------------+
             |                                     |
             v                                     v
   Ephemeral ECDH P-256                  Ephemeral ML-KEM-768
       Key Pair                              Key Pair
   (Web Crypto API)                   (Custom Module Lattice)
             |                                     |
             +------------------+------------------+
                                |
                     P2P Key Exchange (Plaintext JSON)
                                |
             +------------------+------------------+
             |                                     |
             v                                     v
    ECDH Shared Secret                    ML-KEM Shared Secret
        (32 Bytes)                             (32 Bytes)
             |                                     |
             +------------------+------------------+
                                |
                        Concatenation (64B)
                                |
                           HKDF-SHA-512
                                |
                                v
                      [ Root Shared Key ]
                      (AES-256-GCM CryptoKey)
                                |
      +-------------------------+-------------------------+
      |                         |                         |
      v                         v                         v
[ Message Subkeys ]       [ File Transfer Key ]    [ Media Keystream Key ]
- HKDF 'layer1-gcm'       - Direct Root Key        - SHA-256 of Root Key
- HKDF 'layer2-cbc'       - 12B Random IV/chunk    - XOR rotation algorithm
- HKDF 'layer3-ctr'
- HKDF 'layer3-hmac'
- HKDF 'layer4-seed'
- HKDF 'layer5-salt'
```

---

## 25. Final Real Architecture Diagram

```
+-------------------------------------------------------------------------------+
|                             CLIENT APPLICATION                                |
|                                                                               |
|  [ ChatRoom.js ]                                                              |
|        |                                                                      |
|        +---> User Input (Text / Files / Media)                               |
|        |                                                                      |
|        +---> Local Storage (muvlk_history) <--- [ PLAINTEXT CHAT HISTORY! ]  |
|        |                                                                      |
|        +---> IndexedDB (muvlk_files_db) <------ [ DECRYPTED BLOB CACHE ]      |
+--------|----------------------------------------------------------------------+
         |
         v
+-------------------------------------------------------------------------------+
|                            PEER MANAGER (peer.js)                             |
|                                                                               |
|  [ Key Agreement ]                                                            |
|    - ECDH (P-256)                                                             |
|    - ML-KEM-768 (Lattice Z_3329)                                             |
|    - HKDF-SHA512 Cascade                                                      |
|    * Unauthenticated: Vulnerable to active MITM on signaling                  |
|                                                                               |
|  [ Message Cipher: encryption.js ]                                            |
|    - Layer 1: AES-256-GCM                                                     |
|    - Layer 2: AES-256-CBC                                                     |
|    - Layer 3: AES-256-CTR + HMAC-SHA256                                       |
|    - Layers 4–97: Custom 94-round 8-bit rotation loop                         |
|    - Layer 98: Custom SHA-256 XOR rolling cipher                              |
|    - Layer 99: HMAC-SHA256 (Skipped during decryption)                        |
|    - Layer 100: AES-256-GCM Outer Envelope                                    |
|                                                                               |
|  [ File Transfer: fileTransfer.js ]                                           |
|    - Slices Base64 Data URL into 16KB chunks                                  |
|    - Each chunk: AES-256-GCM with random 12-byte IV                           |
|    * File metadata (name, size, type) sent in PLAINTEXT                       |
|                                                                               |
|  [ Media Encryption: mediaEncryption.js ]                                     |
|    - WebRTC Insertable Streams (W3C Encoded Transform)                        |
|    * Custom XOR keystream formula (Unauthenticated)                           |
+--------|----------------------------------------------------------------------+
         |
         +-----------------------------+
         |                             |
         v (WebSockets)                v (Direct P2P WebRTC)
+----------------------------+   +----------------------------------------------+
|  SIGNALING INFRASTRUCTURE  |   |           DIRECT P2P WEBRTC MESH             |
|                            |   |                                              |
| - PeerJS: 0.peerjs.com     |   | - DTLS-SRTP Transport Encryption             |
| - REST: /api/room-peers    |   | - SCTP DataChannel (Encrypted Payloads)      |
| - Relay: OpenRelay TURN    |   | - Insertable Streams Video/Audio Frames      |
+----------------------------+   +----------------------------------------------+
```

---

## 26. Recommended Upgrade Priorities

When transitioning from the current state to the proposed 2060–2075 architecture, implementations must address the following sequence:

1. **PRIORITY 1 (CRITICAL): Eliminate Plaintext LocalStorage Persistence**
   - Replace unencrypted `localStorage` message history with in-memory state or an encrypted IndexedDB vault unlocked only by a session key.
2. **PRIORITY 2 (CRITICAL): Implement Authenticated Key Exchange**
   - Introduce ephemeral or identity-bound signatures (ML-DSA-87 / Ed25519) over public keys and handshake transcripts to eliminate the active MITM vulnerability on the signaling server.
3. **PRIORITY 3 (HIGH): Replace Custom XOR Keystream with Standard SFrame / AES-GCM**
   - Replace `transformFramePayload` with standardized RFC 9605 SFrame or Web Crypto AES-GCM for media frames to ensure frame authenticity.
4. **PRIORITY 4 (HIGH): Increase PBKDF2 Iterations or Adopt Argon2id in Production**
   - Upgrade room password derivation from 1,000 PBKDF2 iterations to 600,000 iterations or active Argon2id.
5. **PRIORITY 5 (MEDIUM): Wire Crypto-Agile Envelope Encryption into Core Pipelines**
   - Transition file transfers and chat messages from legacy single/100-layer formats to the Container v2.0 envelope format (`cryptoAgility.js`) to enforce metadata encryption and per-file DEK isolation.
6. **PRIORITY 6 (MEDIUM): Standardize Post-Quantum Primitives**
   - Migrate from custom hand-written polynomial functions to formally verified, constant-time, NTT-based implementations of ML-KEM-768/1024.
