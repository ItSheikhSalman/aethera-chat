# MUVLK Protocol V3 — Commit-Bound External Security Audit Package & Scope

**Document Version:** 1.0.0  
**Status:** Frozen Audit Intake Document  
**Date:** 2026-09-07  
**Compliance Directive:** Requirement #15 (MUVLK Final Master Roadmap)

> [!IMPORTANT]
> **Commit Binding Invariant:** External audit evaluations, findings, and certifications are strictly bound to the exact Git commit SHA and immutable artifacts identified below. Findings against this commit CANNOT automatically be claimed for materially different later code.

---

## 1. Exact Build & Cryptographic Identity

| Field | Value |
|---|---|
| **Exact Git Commit SHA** | `1964f28a7e38e1017a63eb967c55aff18fd3f905` |
| **Release Candidate Tag** | `v3.0.0-rc1-master` |
| **`package-lock.json` SHA-256** | `3ab5191bab2a8f484b1baf8cecc62bfdcd58667b623f96864fbeaf8a68c75525` |
| **`muvlk-sbom.cyclonedx.json` SHA-256** | `310b0540b570e15042b8ad1a2d3f310a87e81037fef08a072a6f08df30a24bab` (CYCLONEDX 1.5 SBOM) |
| **Runtime Engine / Node.js** | `v24.16.0` (LTS) |
| **Browser Compatibility Status** | **Chromium 120+:** VERIFIED (121 Headless CDP + 27 E2E Assertions)<br>**Firefox 120+:** TARGET / PENDING CROSS-BROWSER VERIFICATION<br>**Safari 17.2+:** TARGET / PENDING CROSS-BROWSER VERIFICATION |
| **Signaling Base Container** | `node:24.16.0-alpine@sha256:4ba4b72c91cf95c738e4a77feefd85c88b48873bc0e19483fc1277a0bc0ef052` |
| **Coturn Relay Base Container** | `coturn/coturn:4.6.3-alpine@sha256:d808e06c710db444bbff6331904a11581414ea202970b1d3d63351d386d999ec` |

---

## 2. Reproduction & Verification Commands

### 2.1 Clean Build
```bash
# Strictly enforce frozen dependencies without executing package lifecycle scripts
npm ci --ignore-scripts
npm run build
```

### 2.2 Core Cryptographic Regression Suites
```bash
# Master crypto regression suite (3,822 master assertions inclusive of 121 headless Chromium assertions; total 4,298 unique assertions)
node src/lib/crypto/production/run_all_suites.mjs

# Known-Answer / Consistency test suite (independent oracles)
node src/lib/crypto/production/test_known_answer_consistency.mjs

# State machine abuse & replay protection
node src/lib/crypto/production/test_state_machine_abuse.mjs

# Adversarial parser fuzzing suite (18 registered parsers, 3,300+ structured mutations)
node src/lib/crypto/production/test_adversarial_parsers_fuzz.mjs

# Bounded DoS & resource budget verification
node src/lib/crypto/production/test_resource_exhaustion_dos.mjs
```

### 2.3 Native WebRTC & Signaling Transport Suites
```bash
# Native WebRTC and transport master regression (210 assertions)
node src/lib/transport/tests/run_all_transport_tests.mjs
```

### 2.4 Registry Completeness & Uniqueness Suites
```bash
# Wire format completeness check (100% active format coverage)
node src/lib/crypto/production/test_wire_format_completeness.mjs

# Domain separation registry uniqueness check
node src/lib/crypto/production/test_domain_registry_check.mjs

# Deterministic protocol test vector verification
node src/lib/crypto/production/test_protocol_vectors.mjs

# Shamir 10,000-trial characterization and gate verification
node src/lib/crypto/production/test_shamir_deep_evaluation.mjs
```

---

## 3. In-Scope Codebase Modules

The following source directories and files are within the primary audit scope:
1. `src/lib/crypto/production/`:
   - `handshake.js`, `handshakeStateMachine.js` (Handshake protocol and transcript hashing)
   - `keySchedule.js` (Session key tree and HKDF derivation)
   - `tripleRatchet.js`, `sparsePQRatchet.js` (Classical + Post-Quantum ratchet)
   - `mlkemBraid.js` (ML-KEM Braid encapsulation and decapsulation)
   - `messageEnvelope.js` (Binary framing, sliding-window replay guard, counters)
   - `signatures.js`, `identity.js` (ML-DSA-87 and SLH-DSA-SHA2-256s digital signatures)
   - `secureVault.js`, `backupRestore.js` (Argon2id and AES-256-GCM storage at rest)
   - `securityAuditLog.js` (Tamper-evident SHA3-512 hash-chained audit log with ML-DSA-87 checkpoint signatures)
   - `extreme100.js` (Bucketed metadata obfuscation)
   - `fileTransfer.js` (Chunked FileDEK file transfer)
2. `src/lib/transport/`:
   - `nativeWebRTC.js` (Native WebRTC transport, chunking, deframing, reassembly DoS limits)
   - `manualSignaling.js` (Out-of-band manual connect bundle handling)
   - `signalingCrypto.js` (122-byte encrypted signaling wire protocol)
3. `services/signaling-server/`:
   - `server.js`, `auth.js`, `room.js`, `turnCredentials.js` (Standalone WebSocket signaling daemon)
4. `next.config.mjs`:
   - HTTP security headers and Content Security Policy (CSP).

---

## 4. Out-of-Scope Modules

The following components are explicitly excluded from the security boundary audit:
1. `src/app/` and `src/components/` UI Presentation Layer (except for CSP headers and DOMPurify sanitization).
2. Third-party STUN/TURN public infrastructure (removed from application).
3. Legacy V2 transport fallback routes (eliminated).

---

## 5. Known Blocked Features & Accepted Risks

1. **Threshold Social Recovery (`shamir-secret-sharing`):**
   - Status: **BLOCKED_PENDING_DEPENDENCY_VERIFICATION** (PVY-01-002).
   - The evaluated package fails threshold-integrity tests ($a_{t-1} = 0$ in $\approx 0.39\%$ generations).
   - Production entry points throw `RecoveryDependencyUnavailableError`. The application ships with threshold recovery disabled.
2. **Real VPS Public Infrastructure Evidence:**
   - Status: **PARTIALLY VERIFIED — REAL INFRASTRUCTURE VERIFICATION PENDING**.
   - Verified across localhost/mock/container network environments; real deployed public VPS and coturn live internet testing is pending final deployment.
3. **Pure-JS Post-Quantum Implementation:**
   - NIST algorithms (FIPS 203, FIPS 204, FIPS 205) are executed via pure JavaScript (`@noble/post-quantum`).
   - Constant-time execution in V8 cannot be formally guaranteed without browser-native Web Crypto support for post-quantum primitives.
