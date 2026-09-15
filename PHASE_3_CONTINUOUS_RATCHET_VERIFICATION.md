# MUVLK Protocol V3: Phase 3 Continuous Hybrid Ratchet Verification Report

**Protocol Version:** MUVLK Protocol V3 (Continuous Hybrid Ratchet + Authenticated Sparse PQ Rekey)  
**Status:** ✅ PHASE 3 VERIFIED — CONTINUOUS HYBRID MESSAGE RATCHET + AUTHENTICATED SPARSE PQ REKEY ACTIVE  
**Date:** September 6, 2026  
**Total Tests Passing:** **513 passed, 0 failed** (100% passing across all suites)

---

## Final Security Labels

| Security Property | Status | Implementation Details |
|---|---|---|
| **Per-Message Forward Secrecy** | **ACTIVE** | Independent classical and PQ symmetric chain advancement via HKDF-SHA-512; immediate buffer zeroization of message keys |
| **Classical DH Ratchet** | **ACTIVE** | Ephemeral X25519 keypairs per ratchet turn; role-correct root transitions; monotonic generation enforcement |
| **Classical Post-Compromise Recovery** | **TESTED** | Full recovery proven at Generation 2 after a 2-step mutual DH ratchet turn; historical snapshots cannot decrypt post-recovery traffic |
| **Authenticated PQ Rekey** | **ACTIVE** | 4-step state machine with ephemeral ML-KEM-1024 / ML-KEM-768; 64-byte mutual HMAC confirmation tags; candidate staging & tie-breaking |
| **Hybrid EC + PQ Message Keys** | **ACTIVE** | Canonical binary TLV context binding PRK = HKDF-Extract(PQMsgKey, ECMsgKey); wire AAD authentication via XChaCha20-Poly1305 |

> [!NOTE]
> **Explicit Architectural Boundaries**:
> - `ML-KEM Braid: ACTIVE`: **NOT EXPOSED** (This implementation uses an Authenticated Sparse PQ Rekey State Machine, not the standardized ML-KEM Braid construction).
> - `Signal Triple Ratchet Compatible`: **NOT EXPOSED** (No claim of interoperability or conformance with Signal's Triple Ratchet is made).
> - `Formally Proven PQ PCS`: **NOT EXPOSED** (Claims are restricted strictly to the verified state-compromise threat model).

---

## Architectural Distinctions: Current Design vs. Published ML-KEM Braid

To prevent protocol ambiguity, the design of MUVLK Protocol V3 Phase 3 is documented explicitly:

```
Current MUVLK Phase 3:
Classical X25519 Double-Ratchet-style component
+
Per-message PQ symmetric chain
+
Periodic authenticated fresh ML-KEM rekey
+
Hybrid per-message KDF
```

This is **NOT** the same construction as the published ML-KEM Braid / Sparse Post-Quantum Ratchet (SCKA). Instead, it implements an **Authenticated Sparse Post-Quantum Rekey State Machine** operating in tandem with a classical Diffie-Hellman Double Ratchet. Under its tested threat model, it provides robust periodic post-quantum secret injection and post-compromise recovery against snapshot adversaries.

---

## Formal Threat Model Definition

The recovery and secrecy properties of the ratchet are evaluated against a defined 4-tier threat model:

1. **Tier A: Snapshot Compromise (Recoverable)**:
   - The adversary obtains an in-memory snapshot of the ratchet state at message $N$ (all active roots, chain keys, and ephemeral private keys), but loses endpoint read access immediately afterward.
   - **Protection**: The ratchet cryptographically recovers post-compromise confidentiality once fresh uncompromised entropy enters the session (after a 2-step mutual DH ratchet turn for classical recovery, and after an authenticated ML-KEM rekey with a fresh post-compromise keypair for PQ recovery).
2. **Tier B: Persistent Endpoint Compromise (Non-Recoverable)**:
   - The adversary retains continuous read access to process memory or application state.
   - **Protection**: No cryptographic ratchet can guarantee recovery while the host execution environment remains continuously compromised.
3. **Tier C: Active Network Adversary After Snapshot (Fail-Closed)**:
   - The adversary intercepts, injects, modifies, or replays network packets using previously captured snapshot material.
   - **Protection**: Mitigated by mutual 64-byte HMAC-SHA-512 confirmation tags, canonical binary TLV context binding, AAD header authentication in XChaCha20-Poly1305, and candidate-state staging with rollback-free dual-generation promotion.
4. **Tier D: Full Endpoint Control (Out of Scope)**:
   - The adversary modifies runtime application binary code or executes arbitrary code within the client environment.

---

## Forward Secrecy & Skipped-Key Boundary Guarantees

> [!IMPORTANT]
> **Forward Secrecy Verification Finding**:
> *Under the tested state-compromise model, consumed historical message keys were not derivable from the current ratchet state.*

### Cryptographic vs. Protocol Rejection
Previous protocol-level tests confirmed that replayed historical envelopes are rejected due to receive counter rollback guards (`counter < ecRecvCounter`). Phase 3 adds direct cryptographic verification:
- Historical envelopes $M_0 \dots M_{20}$ were preserved with their exact ciphertexts, nonces, and AAD headers.
- An attacker holding the legitimate state snapshot at $M_{20}$ bypassed all counter guards and attempted direct AEAD decryption using candidate keys derived from current receive chains.
- All decryption attempts failed cryptographically with AEAD tag authentication failures (`invalid tag`). Consumed historical message keys cannot be mathematically reconstructed from current ratchet chains due to the one-way property of HKDF-SHA-512.

### Skipped-Key Cache Boundary
- **Retained Keys**: If message $M_{N+K}$ arrives before $M_N$, intermediate keys $M_N \dots M_{N+K-1}$ are staged in `SkippedKeyStore` to support out-of-order delivery. If an in-memory snapshot occurs while these keys reside in cache, the adversary *can* decrypt those specific skipped messages.
- **Consumed / Expired Keys**: Once a skipped message is decrypted, evicted at capacity (`MAX_SKIPPED_KEYS = 1000`), or expired (`SKIPPED_KEY_TTL_MS = 300,000`), its buffer is immediately zeroized in-place (`zeroizeKey(buffer)`) and removed from the store.
- **Rule**: *Forward secrecy applies to consumed/expired historical message keys not intentionally retained for out-of-order delivery.*

---

## Canonical Binary TLV Hybrid KDF Context

The hybrid message key derivation replaces string-based concatenation with a strict, canonical binary TLV encoding adhering to field IDs:

```
[FieldID: uint16][Length: uint32][Value: bytes]
```

### Context Field Mapping
| Field Name | Field ID | Type | Content |
|---|---|---|---|
| `ProtocolLabel` | `1` | UTF-8 String | `muvlk-v3/hybrid-message-key` |
| `SessionID` | `2` | UTF-8 String | Peer session identifier (e.g., handshake transcript hash) |
| `ECGeneration` | `3` | `uint64` (big-endian) | Classical DH ratchet generation |
| `PQGeneration` | `4` | `uint64` (big-endian) | Post-quantum rekey generation |
| `MessageCounter` | `5` | `uint64` (big-endian) | Monotonic per-message chain counter |
| `SenderID` | `6` | UTF-8 String | Peer ID of the message sender |
| `RecipientID` | `7` | UTF-8 String | Peer ID of the message recipient |

### Key Extraction & Expansion
$$\text{PRK} = \text{HKDF-Extract}(\text{salt} = \text{PQMessageKey}, \, \text{ikm} = \text{ECMessageKey})$$
$$\text{FinalMessageKey} = \text{HKDF-Expand}(\text{PRK}, \, \text{canonicalHybridContext}, \, 32)$$

Immediately following AEAD encryption or decryption, `ECMessageKey`, `PQMessageKey`, and `FinalMessageKey` are zeroized in-place.

---

## Commitment Order & Dropped Packet Resilience

To prevent desynchronization during network instability, state transitions follow a candidate staging model:

$$\text{LIVE ROOT } N \quad + \quad \text{PENDING CANDIDATE ROOT } N+1$$

### 4-Step Rekey Flow
```
Offerer (Alice)                           Responder (Bob)
   |                                             |
   | -------- 1. pq-rekey-offer (pk) ----------> | [Generates ML-KEM keypair]
   |                                             | [Encapsulates ct, ss]
   | <--- 2. pq-rekey-ciphertext (ct, respTag) - | [Stages candidate root]
   |                                             |
   | [Verifies respTag; stages cand chains]      |
   | [State = CONFIRMED; Live root remains N]    |
   |                                             |
   | ------- 3. pq-rekey-confirm (initTag) ----> |
   |                                             | [Verifies initTag]
   |                                             | [COMMITS: Live root becomes N+1]
   | <------- 4. pq-rekey-ack (Gen N+1) -------- |
   |                                             |
   | [COMMITS: Live root becomes N+1]            |
```

### Dropped Packet Handling
1. **Dropped CONFIRM**:
   - Alice staged candidate state and sent `confirm`. If the packet is dropped, Bob remains in `CIPHERTEXT_SENT`.
   - Calling `abortPendingPQRekey(alice)` safely zeroizes candidate chains and returns state to `IDLE`.
   - Alice's Live Root $N$ and active directional chains are completely untouched, allowing both peers to continue chat in Gen $N$ without desynchronization.
2. **Dropped ACK (Dual-Generation Receive Promotion)**:
   - Bob verified `confirm` and committed to Gen $N+1$, then sent `ack`. If `ack` is dropped, Alice remains in `CONFIRMED` with her candidate root staged.
   - When Bob sends a chat message under Gen $N+1$, Alice inspects `header.PQGeneration === session.pqGeneration + 1`.
   - Detecting `pendingPQCandidateRoot && pqState === CONFIRMED`, Alice automatically promotes her candidate root and chains to Gen $N+1$ before decrypting, resolving the race condition without data loss.

---

## Comprehensive Test Suite Results (513 / 513 Passing)

```
======================================================================
ALL TEST SUITES PASSING (513 / 513 TOTAL TESTS, 0 FAILURES)
======================================================================
  1. test_ratchet_v3.mjs:          75 / 75 PASSED  (Unit & benchmarks)
  2. test_ratchet_compromise.mjs:  71 / 71 PASSED  (Adversarial FS/PCR)
  3. test_peer_ratchet_flows.mjs:  32 / 32 PASSED  (PeerManager E2E)
  4. test_peer_v3_flows.mjs:       21 / 21 PASSED  (Handshake/Identity)
  5. npm run test:security:       314 / 314 PASSED (Cryptographic suite)
  6. npm run build:                11 / 11 ROUTES  (Production build)
======================================================================
```

### Suite 1: `test_ratchet_v3.mjs` (75 Tests Passing)
- **Initial State & Complementary Chains** (7 tests): Independent classical and PQ roots, complementary directional chains.
- **Per-Message Symmetric Ratchet** (13 tests): 5 sequential messages, one-way chain progression, monotonic counters.
- **Skipped-Message Support & Cache** (17 tests): Out-of-order arrival, cache lookup, oldest-key eviction at capacity (`MAX_SKIPPED_KEYS = 1000`), TTL expiration pruning (`TTL = 300,000ms`), distance bounds (`MAX_RATCHET_DISTANCE = 2000`).
- **Classical DH Ratchet Step** (7 tests): Ephemeral X25519 stepping, generation advance, previous chain length tracking.
- **Authenticated PQ Rekey State Machine** (14 tests): ML-KEM-1024 (1568B pk, 1568B ct) & ML-KEM-768 (1184B pk), candidate staging, 64B mutual confirmation tags, full 4-way ACK commit.
- **PQ Collision & Tie-Breaking** (5 tests): Deterministic lexicographical peer ID tie-breaking, concession without deadlock.
- **Transactional Safety & Attack Resilience** (8 tests): Replay rejection, ciphertext tamper rejection, invariant preserved on AEAD failure, AAD tamper rejection (`rg` jump & `pcl` integrity), session transplant rejection.
- **Performance Benchmarks** (4 tests): Per-message roundtrip p50 = **1.74 ms** (< 2.0 ms); full ML-KEM-1024 4-step rekey = **11.69 ms** (< 25.0 ms).

### Suite 2: `test_ratchet_compromise.mjs` (71 Tests Passing)
- **Forward Secrecy Verification** (15 tests):
  - 10 historical messages rejected by protocol counter rollback guards.
  - Direct cryptographic verification: ciphertexts $M_0, M_5, M_{10}, M_{19}$ fail direct AEAD decryption (`invalid tag`) when attacker attempts derivation from $M_{20}$ state snapshot.
  - Active compromise verified (current-counter message decrypts).
- **Post-Compromise Recovery via Classical DH** (7 tests):
  - Compromised DH private key analysis: rekey with compromised key does not constitute recovery.
  - Fresh DH private key generated post-compromise.
  - 2-step mutual DH ratchet turn completed; Generation 2 verified as the exact first recovered generation.
- **Post-Compromise Recovery via Authenticated PQ Rekey** (7 tests):
  - Compromised ML-KEM decapsulation private key analyzed: Mallory can decapsulate ciphertexts addressed to compromised public key.
  - Alice generates entirely fresh ML-KEM keypair post-compromise.
  - Authenticated rekey completed; Bob decrypts under fresh generation; Mallory fails decryption (`unconfirmed PQ generation jump`).
- **Skipped-Key Forward-Secrecy Boundary** (6 tests):
  - Retained skipped key in `SkippedKeyStore` exposes historical message to memory-dump adversary.
  - Consumed and zeroized skipped key permanently irrecoverable from current state (AEAD tag mismatch).
- **Active Attacks During PQ Rekey** (7 tests):
  - Forged offer with wrong `sessionId` rejected (`sessionId mismatch`).
  - Forged offer with invalid generation jump rejected (`invalid target generation`).
  - Substituted ciphertext in transit rejected (`invalid responder confirmation tag`).
  - Substituted initiator tag in confirm message rejected (`invalid initiator confirmation tag`).
  - Cross-session confirm rejected (`sessionId mismatch`).
  - Confirm with wrong generation rejected (`unexpected confirm message`).
  - Zero divergent roots committed under active attack.
- **Confirmation Commit Order & Dropped Packets** (9 tests):
  - Dropped CONFIRM: candidate root staged, live root remains Gen 0, safe rollback via `abortPendingPQRekey`, continuous chat in Gen 0.
  - Dropped ACK: Bob committed to Gen 1, Alice in `CONFIRMED`, dual-generation receive promotion commits candidate root upon receiving Gen 1 message.
- **Ratchet Public Key Replay & Malformed Generations** (5 tests):
  - Replayed DH public key claiming new generation rejected (`replayed public key for new generation`).
  - Conflicting DH public key claiming current generation rejected (`public key mismatch for current generation`).
  - Generation jump rejected (`generation jump rejected`).
  - Invalid public key length rejected (`invalid ratchet public key length`).
  - Cross-peer SenderID mismatch rejected (`SenderID mismatch`).
- **Partial Compromise Analysis** (3 tests): Compromised send chain recovered after DH step; chain advances one-way per message.
- **Zeroization Verification** (6 tests): In-place erasure of `ecSendChain`, `pqSendChain`, old DH private keys, and live roots on `destroy()`.
- **Rollback Protection** (3 tests): Replayed messages unconditionally rejected.
- **Cross-Generation Key Isolation** (3 tests): Roots and chains strictly isolated across generations.

### Suite 3: `test_peer_ratchet_flows.mjs` (32 Tests Passing)
- Alice $\to$ Bob 100 continuous ratchet messages in exact order.
- Bob $\to$ Alice 100 continuous reverse messages in exact order.
- Alternating conversation turns with interleaved DH ratchet steps.
- Scrambled out-of-order delivery (`[0, 8, 3, 1, 9, 4, 2, 7, 5, 6]`) with cache depletion.
- Dropped packet recovery from `SkippedKeyStore`.
- Seamless in-session ML-KEM-1024 rekey during active chat across data channel.
- Subkey isolation: `fileKek`, `fileMetadataKey`, `mediaCallRoot`, and `sasKey` invariant across ratchet steps.
- Reconnection derives fresh session roots and resets ratchet state without stale key reuse.

### Suite 4: `test_peer_v3_flows.mjs` (21 Tests Passing)
- Maximum PQ and Standard suite handshakes.
- Chunked certificate transport (37.2 KB) and trust anchoring.
- Reconnection with compact pinned identity proofs (6.4 KB vs 37.2 KB).
- Protocol downgrade rejection (fail-closed against legacy V2 HELLO).
- Authorized identity rotation with SLH-DSA checkpointing.

### Suite 5: `npm run test:security` (314 Tests Passing)
- Complete cryptographic regression coverage of Phase 1.5B, Phase 2A, and Phase 2B invariants.

### Suite 6: Production Build (`npm run build`)
- Next.js 14 production build compiled cleanly with **0 errors** across all 11 routes.

---

## Future Roadmap (Phase 3.5 Consideration)

For a future maximum-security upgrade, the custom Authenticated Sparse PQ Rekey state machine may be evaluated for replacement by an implementation conforming to the published **ML-KEM Braid Sparse Continuous Key Agreement (SCKA)** and a **Sparse Post-Quantum Ratchet / Triple-Ratchet-style** composition. Any such enhancement will undergo independent verification prior to asserting continuous post-quantum post-compromise recovery guarantees.

---

## Verification Sign-Off

```
======================================================================
PHASE 3 VERIFIED —
CONTINUOUS HYBRID MESSAGE RATCHET +
AUTHENTICATED SPARSE PQ REKEY ACTIVE
======================================================================
```
