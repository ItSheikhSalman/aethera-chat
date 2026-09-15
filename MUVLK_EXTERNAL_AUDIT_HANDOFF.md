# MUVLK Protocol V3 — External Security Audit Handoff

**Document Identifier:** MUVLK-EXTERNAL-AUDIT-HANDOFF-2026
**Prepared:** 2026-09-15
**Base commit:** `1964f28a7e38e1017a63eb967c55aff18fd3f905` (+ in-tree remediation)
**Release state at handoff:** `AUDIT_READY_EXTERNAL_AUDIT_PENDING`

---

## 0. Purpose and honest framing

This document hands the MUVLK Protocol V3 codebase to an **independent third-party
security auditor**. It is a scope-and-materials package, not an audit result.

> **This project has NOT been independently audited.** All testing described here
> is **internal, automated self-testing** performed by the development process. It
> is evidence of engineering diligence, **not** a substitute for independent
> review. Nothing in this repository — including any "self-assessed" compliance
> statement — may be represented as an external audit, certification, or
> attestation. The purpose of this handoff is to *enable* that independent audit.

The maximum release state achievable without a completed independent audit **and**
live-infrastructure evidence is `AUDIT_READY_EXTERNAL_AUDIT_PENDING`. Do not
represent the product as `PRODUCTION_RELEASE_AUTHORIZED` on the strength of this
document.

---

## 1. System overview for the auditor

| Component | Location | Runtime |
|-----------|----------|---------|
| Web client | `src/` | Next.js 15.5.25, React 18.3.1 |
| Signaling server | `services/signaling-server/` | Node.js 24 (standalone `ws`) |
| TURN relay | `infra/coturn/` | coturn 4.6.x |
| CSP middleware | `src/middleware.js` | per-request nonce, `strict-dynamic` |
| Crypto core + tests | `src/lib/crypto/production/` | Node ESM |

Data-flow summary: the signaling server performs **content-blind** rendezvous of
opaque encrypted envelopes only; media and messages travel peer-to-peer over
WebRTC data channels; TURN relays media when a direct path is unavailable and is
**fail-closed** (`RELAY_ONLY` never downgrades to direct).

---

## 2. Audit scope — 24 items

The auditor is asked to independently verify the following. Items marked
**(internal-tested)** have internal automated tests whose *claims* the auditor
should independently confirm; items marked **(design)** are properties to review;
items marked **(external)** require live infrastructure or third-party action.

### A. Cryptographic core
1. **(internal-tested)** Hybrid handshake X25519 + ML-KEM-768 — confirm neither
   primitive alone yields the session key; confirm domain separation
   (`MUVLK_DOMAIN_SEPARATION_REGISTRY.md`).
2. **(internal-tested)** Triple-Ratchet message layer — forward secrecy and
   post-compromise recovery; skipped-message-key bounds
   (`test_ratchet_skip_bounds.mjs`).
3. **(internal-tested)** AEAD content encryption (AES-256-GCM / XChaCha20-Poly1305)
   — nonce uniqueness and misuse resistance; **no plaintext fallback** on failure.
4. **(design)** SPQR / ML-KEM Braid construction — review the composition for
   soundness; confirm it adds no downgrade path.
5. **(design)** Extreme100 optional multi-pass AEAD — confirm it is
   defense-in-depth only and cannot weaken the base guarantee.
6. **(internal-tested)** Vault / backup / identity formats — transactional restore
   (`test_backup_restore_transactional.mjs`), secure vault
   (`test_secure_vault.mjs`); confirm no partial-write key exposure.
7. **(design)** KDF/label hygiene and key-lifetime — verify against
   `MUVLK_CRYPTOGRAPHIC_INVENTORY.md` and `MUVLK_WIRE_FORMAT_REGISTRY.md`.
8. **(design)** Randomness sourcing — confirm all key/nonce material derives from
   platform CSPRNG; no `Math.random` in security paths (note the documented,
   non-blocking demo room-code residual, MZ-P3-005).

### B. Recovery
9. **(design)** Social/Shamir recovery is **disabled in production**:
   `RECOVERY_SHAMIR_STATUS = BLOCKED_PENDING_DEPENDENCY_VERIFICATION`. Confirm the
   rejected `shamir-secret-sharing` dependency is a `devDependency` and **absent**
   from the production bundle. Confirm no homemade Shamir was substituted.
10. **(internal-tested)** Recovery gate fails closed — the `'temporarily
    unavailable'` path (`test_recovery_v3.mjs` Test 0) must remain.

### C. Transport & signaling
11. **(design)** Signaling server is content-blind — confirm it rejects all
    application message types and relays only opaque envelopes (`server.js`,
    `room.js`).
12. **(internal-tested)** TURN REST credentials — `username={expiry}:{peerId}`,
    `credential=HMAC-SHA1(sharedSecret, username)`, TTL 1800s
    (`turnCredentials.js`, `test_turn_credentials.mjs`). Confirm the shared secret
    is never exposed to clients.
13. **(design)** `RELAY_ONLY` fail-closed policy in `src/lib/transport/` — confirm
    no silent downgrade to `DIRECT`.
14. **(design)** No PeerJS dependency and no PeerJS cloud signaling anywhere in the
    build. No public Google/Cloudflare/OpenRelay ICE fallback.
15. **(design)** Origin validation on the signaling server (`auth.js`
    `validateOrigin`) — exact-match, never `*`.
16. **(design)** DoS defenses — per-IP room/join caps, per-socket message and TURN
    credential rate limits, max WS frame bytes (see
    `services/signaling-server/.env.example`).

### D. Web application
17. **(internal-tested)** Production CSP — per-request nonce, `strict-dynamic`, no
    `unsafe-inline`, no `unsafe-eval`; 7/7 routes hydrate with 0 `script-src`
    violations. Confirm on the deployed origin.
18. **(design)** `frame-ancestors 'none'` (embed-framing denied by design) — review
    the KEEP-DENIED decision.
19. **(design)** No secret material in any `NEXT_PUBLIC_*` variable or client
    bundle; confirm the deployed `.next` output is free of forbidden strings
    (`peerjs`, `default-room-secret`, `MUVLK_ALLOW_TEST_SHAMIR`, embedded keys).
20. **(design)** Best-effort memory sanitizer (`src/lib/memorySanitizer.js`) —
    confirm the header caveat is accurate (JS cannot guarantee zeroization) and no
    over-claim remains in code comments or UI.

### E. Supply chain
21. **(internal-tested)** `npm audit` Critical 0 / High 0 / 0 total on the pinned
    lockfile; `next@15.5.25` remediates `GHSA-p293-qw3h-jr36` /
    `GHSA-2xp9-vwfh-vxw4`. Confirm independently.
22. **(internal-tested)** SBOM (`muvlk-sbom.cyclonedx.json`) integrity — validate
    against its pinned SHA-256 (see `FINAL_DELIVERY/RELEASE_MANIFEST.json`).
23. **(external)** Dockerfile base-image **digest pinning** — the `infra/`
    Dockerfiles use version tags for build convenience and MUST be pinned to a
    resolved `@sha256:` digest before production deploy
    (`MUVLK_SUPPLY_CHAIN_SECURITY.md` §5.2).

### F. Live-infrastructure verification (external)
24. **(external)** End-to-end verification on live infrastructure — deployed WSS
    signaling + coturn TURN, cross-ISP / real-NAT relay traversal, and Safari
    native WebRTC behavior. These require real infrastructure and Apple hardware
    and are explicitly out of the codebase's reach.

---

## 3. What the auditor should be given (owner actions)

- Read access to this repository at the audited commit.
- A deployed staging environment on live infrastructure (blocker G11/G12), or
  permission and credentials to stand one up.
- The production `security.txt` owner security-contact value (blocker G13).
- Scope confirmation and rules of engagement for any active testing.

---

## 4. Materials index

| Topic | Document |
|-------|----------|
| Release gate & criteria | `MUVLK_FINAL_RELEASE_GATE.md` |
| Protocol spec | `MUVLK_PROTOCOL_V3_SPEC.md` |
| Threat models | `MUVLK_THREAT_MODEL.md`, `MUVLK_INFRASTRUCTURE_THREAT_MODEL.md` |
| Network/privacy model | `MUVLK_NETWORK_PRIVACY_MODEL.md` |
| Crypto inventory | `MUVLK_CRYPTOGRAPHIC_INVENTORY.md` |
| Domain separation | `MUVLK_DOMAIN_SEPARATION_REGISTRY.md` |
| Wire formats | `MUVLK_WIRE_FORMAT_REGISTRY.md`, `MUVLK_SIGNALING_PROTOCOL.md`, `MUVLK_WEBRTC_TRANSPORT_SPEC.md` |
| Untrusted-input parsers | `MUVLK_UNTRUSTED_INPUT_PARSER_REGISTRY.md` |
| Supply chain | `MUVLK_SUPPLY_CHAIN_SECURITY.md`, `muvlk-sbom.cyclonedx.json` |
| Standards self-assessments | `MUVLK_OWASP_ASVS_5_0_ASSESSMENT.md`, `MUVLK_NIST_SSDF_ALIGNMENT.md` |
| Defensible claims | `MUVLK_A_TO_Z_INDUSTRY_COMPARISON_CLAIM_SAFE.md` |
| Deployment / ops | `FINAL_DELIVERY/` |

---

## 5. Blockers restated

| ID | Blocker | Category | Owner action |
|----|---------|----------|--------------|
| G10 | Independent external security audit | `INDEPENDENT_AUDIT_REQUIRED` | Engage auditor |
| G11 | Live WSS signaling + coturn TURN | `INFRA_ACCESS_REQUIRED` | Provision infra |
| G12 | Cross-ISP/real-NAT + Safari native WebRTC | `INFRA_ACCESS_REQUIRED` + `DEVICE_ACCESS_REQUIRED` | Provide infra + Apple hardware |
| G13 | `security.txt` owner contact | `OWNER_INPUT_REQUIRED` | Provide security email |

*End of External Security Audit Handoff.*
