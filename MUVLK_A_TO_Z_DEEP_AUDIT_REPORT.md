# MUVLK Protocol V3 — A-to-Z Deep Security Audit Report

**Document Identifier:** MUVLK-ATOZ-DEEP-AUDIT-2026
**Publication Date:** 2026-09-08
**Base Commit:** `1964f28a7e38e1017a63eb967c55aff18fd3f905`
**Audit Method:** Direct source + runtime review (SOURCE + RUNTIME authoritative over historical docs)
**Scope:** Handshake/room auth, ratchet/nonce/AEAD, vault & recovery, backup/restore, browser/app surface, transport/signaling, test assurance integrity
**Status:** `ENGINEERING AUDIT COMPLETE — LOCAL REMEDIATION FIXED IN SOURCE + EXECUTED GREEN (final closure 2026-09-15) — EXTERNAL AUDIT / LIVE INFRA PENDING — NOT AUTHORIZED FOR FINAL SECURITY SIGNOFF`

> **Post-audit remediation update (see §8).** All locally-fixable findings below
> are remediated **in source** and their regression suites **executed green in the
> final closure run — re-verified 2026-09-15 on the Next 15 tree**. The local
> items a runtime probe had surfaced (static-route CSP hydration; `nanoid`/`postcss`
> advisories) are now **resolved**, and the last upstream `next` **Critical**
> advisory is **eliminated** by the `next@14.2.35 → next@15.5.25` single-major
> upgrade (`npm audit` Critical 0 / High 0). Per-finding disposition, the new discoveries, and the embed-framing
> decision are in **§8**; companion documents: `MUVLK_FINAL_REMEDIATION_REPORT.md`,
> `MUVLK_FINAL_REMEDIATION_TRACKER.md`, `MUVLK_FINAL_RELEASE_GATE.md`,
> `MUVLK_TEST_ASSURANCE_CLASSIFICATION.md`. The findings table in §2 is retained
> **as-found** (audit provenance); §8 records what changed.

---

## 1. Executive Summary

This report is the machine-and-human reconciled deep audit of MUVLK Protocol V3, produced by reading the live source tree and runtime behavior rather than trusting prior marketing/status documents. Every finding below was confirmed against exact source lines at the base commit.

**Headline results:**
- **No P0 (release-blocking crypto break) found.** Transactional decrypt invariants hold across the message layer and Triple Ratchet: ratchet state is committed only *after* the AEAD tag verifies, with clone-and-rollback-on-failure. No nonce/key reuse in any AEAD construction. No plaintext fallback in the message path. No silent version downgrade (STANDARD policy is fail-closed at the V3 floor).
- **1 P1 (release-blocking auth weakness):** password-less rooms fall back to a public constant `'default-room-secret'` as the handshake auth secret, enabling first-contact MITM on rooms created without the CSPRNG invite fragment.
- **7 P2 findings:** Shamir production-bypass surface, unbounded Argon2 params on vault open, non-transactional backup restore, restore audit-checkpoint trust, production CSP `unsafe-inline`, SDK `postMessage` missing origin check, and an unbounded EC-ratchet fast-forward CPU DoS driven by unauthenticated header counters.
- **2 test-integrity findings:** the adversarial fuzz harness "crash counter" is a tautology (always passes), and the master assertion headline mixes benchmark-loop iterations into the "security assertions" count.
- **P3 cleanup:** signaling room broadcast vs. targeted routing, per-IP room-counter reset defeating the sustained limit, `endsWith` origin over-matching, media sender fail-open to plaintext, deprecated header, fake console credentials/claims, doc mismatches.

**Preserved verified-good properties** are inventoried in §5 and MUST NOT be regressed by remediation.

---

## 2. Canonical Findings Table

| Finding ID | Severity | Category | Affected Files | Exact Source Evidence | Exploit / Impact Scenario | Confidence | Release-Blocking | Recommended Remediation | Required Regression Test |
|---|---|---|---|---|---|---|---|---|---|
| **MZ-P1-001** | P1 / High | Handshake auth (weak shared secret) | `src/lib/peer.js:588`, `src/lib/peer.js:719`, `src/lib/peer.js:254` | `const roomSecret = this.password \|\| 'default-room-secret';` (initiator 588, responder 719); `const rawSecret = this.password \|\| 'default-room-secret';` (signaling auth 254). The V3 `HandshakeStateMachine` auth secret is derived from `roomSecret`. | A room created/joined without a password AND without the CSPRNG `#s=` invite fragment authenticates its handshake with a globally-known constant. An active on-path attacker at first contact can complete the handshake as either party → full MITM of the "encrypted" session. Not a V2 downgrade (downgrade resistance is independently sound); this is a *weak-secret* defect on the V3 path itself. | High (confirmed source) | **YES** | Password-less rooms MUST derive a fresh high-entropy `RoomAuthSecret` (≥256-bit CSPRNG). The invite-link UX already mints a 32-byte CSPRNG secret into `#s=` (`src/app/page.js:141-146`); make THAT the canonical auth secret. Human password may *strengthen* (mix-in) but must never be the *only* source, and the `'default-room-secret'` literal must be removed entirely (fail-closed if no secret is present). | New: `test_passwordless_room_auth.mjs` — assert (a) no handshake secret equals the constant, (b) two rooms with no password derive distinct auth secrets, (c) handshake throws fail-closed when no CSPRNG secret is available. |
| **MZ-P2-001** | P2 | Recovery / dependency bypass | `src/lib/crypto/production/recovery.js:56-68` | `assertRecoveryShamirAvailable`: returns `true` if `options.allowTestDependency === true` (57-59) OR `process.env.MUVLK_ALLOW_TEST_SHAMIR === '1'` (60-62). `shamir-secret-sharing@0.0.4` still in `package.json` deps. | The PVY-01-002 defective Shamir dependency (threshold collapse ~0.39%) can be re-activated in a production build via an env var or an options flag, bypassing the feature gate. Ships the defective dependency in the bundle. | High (confirmed source) | No (mitigated, but architecture must harden) | Remove `shamir-secret-sharing` from production dependencies (move to `devDependencies`, test-only). Remove the `MUVLK_ALLOW_TEST_SHAMIR` env activation route from the production code path — gate test opt-in behind a build that cannot be reached in prod. Keep `RECOVERY_SHAMIR_STATUS = BLOCKED_PENDING_DEPENDENCY_VERIFICATION`. Do NOT homebrew Shamir. | Extend `test_shamir_deep_evaluation.mjs`: assert prod build (`NODE_ENV=production`) throws `RecoveryDependencyUnavailableError` even with env var set; assert dependency absent from production bundle. |
| **MZ-P2-002** | P2 | Vault KDF resource DoS | `src/lib/crypto/production/identityVault.js:200-223` (esp. 212) | `openVault` derives with `kdf` taken from the record: `deriveVaultKey(unlockSecret, salt, kdf)` where `kdf.MemoryCost/TimeCost/Parallelism` are attacker-controlled with no MIN/MAX bounds. | A crafted vault record with `MemoryCost: 4194304` (4 GiB) or huge `TimeCost` forces the victim's browser/worker to attempt an arbitrarily expensive Argon2 derivation synchronously → memory-exhaustion / hang DoS on unlock. | High (confirmed source) | No | Bound all KDF params before execution: enforce `MIN ≤ MemoryCost ≤ MAX`, `TimeCost`, `Parallelism`, `DKLen` against a hard policy ceiling; reject out-of-range params with a typed error *before* calling `argon2id`. Never retry malicious params synchronously. | New: `test_vault_kdf_bounds.mjs` — assert over-large/zero/negative params throw before derivation; assert legitimate stored params still open. |
| **MZ-P2-003** | P2 | Backup restore transactionality | `src/lib/crypto/production/backupRestore.js:319-323` | Step 9 mutates target in place: `targetVault.deserialize(packageData.vault); await targetVault.save();` — no staging vault, no atomic commit, no rollback. | A restore that fails partway (I/O error during `save`, or a later validation added downstream) leaves the live vault in a half-overwritten state → identity loss / corruption. | High (confirmed source) | No | Restore into a candidate/staging vault, validate fully, then atomically commit (swap) with rollback on any failure. Keep the prior vault recoverable until commit succeeds. | New: `test_backup_restore_transactional.mjs` — inject a failure after deserialize; assert original vault is intact (rollback), and success path commits atomically. |
| **MZ-P2-004** | P2 | Restore audit-checkpoint trust | `src/lib/crypto/production/backupRestore.js:299-312` | `verifyAuditLog(packageData.audit.entries, packageData.audit.checkpoints)` — the checkpoints used to verify integrity are carried *inside the same untrusted backup package*. | An attacker who crafts a backup can supply matching forged checkpoints, so audit-chain "verification" validates against attacker-chosen anchors → integrity guarantee is circular. | Medium-High (confirmed source; depends on checkpoint semantics) | No | Verify the restored audit chain against an *externally pinned* checkpoint/root key (e.g., the device's stored identity anchor or a separately-provisioned key), not a value drawn from the same backup. Do not trust a key that travels with the payload it authenticates. | Implemented in `test_backup_restore_transactional.mjs` Tests C & D — assert a backup with self-consistent-but-forged checkpoints is rejected when it disagrees with the pinned anchor. |
| **MZ-P2-005** | P2 | CSP `unsafe-inline` (prod) | `next.config.mjs:11-13`, `:17` | `const scriptSrc = isProd ? "'self' 'unsafe-inline'" : ...;` → production `script-src 'self' 'unsafe-inline'`. | Inline-script allowance materially weakens XSS containment; any injected inline `<script>` executes. Undermines the otherwise-strong header set. | High (confirmed source) | No | Remove `'unsafe-inline'` from production `script-src` using per-response nonces or hashes, without breaking Next.js hydration, web workers, or WebRTC. Verify build + runtime (no CSP violations in console) after change. | New/extended: CSP header assertion test + manual E2E check that hydration, worker, and WebRTC still function with nonce-based CSP. |
| **MZ-P2-006** | P2 | SDK `postMessage` origin | `public/sdk.js:69-84` | `messageHandler(event)` checks `event.data.source === 'muvlk-embed'` but never checks `event.origin`. | Any page/frame can post `{source:'muvlk-embed', type:'call.ended', ...}` to the embedder and trigger `onEvent`/`onPeerJoin`/`onCallEnd` callbacks → spoofed embed events, potential UI/logic abuse. | High (confirmed source) | No | Require `event.origin === trustedOrigin` (the embed base URL / configured origin) before dispatching. Reject and optionally log mismatches. | New: `test_sdk_postmessage_origin` (jsdom/browser) — assert spoofed-origin messages are ignored; trusted-origin messages dispatch. |
| **MZ-P2-007** | P2 | EC ratchet fast-forward CPU DoS | `src/lib/crypto/production/tripleRatchet.js:266`, `:297-309` (contrast SPQR `sparsePQRatchet.js:289-291`) | `ratchetReceiveKey`: `while (this.recvChain.N < N) { ...HKDF... }` (266) and `fastForward(targetN)` (297-309) run one HKDF per index driven by attacker-controlled **unauthenticated** header counters `N`/`PN`, *before* the AEAD tag authenticates the header. `MAX_EC_SKIPPED = 200` bounds skipped-key *memory* in the main loop (evict oldest, 275-279) but not *CPU*; `fastForward` has no eviction/cap at all. SPQR correctly caps: `if (distance > this.maxSkipped) throw '[SPQR] Large skip attack rejected'`. | A single forged message with a huge header `N`/`PN` forces the receiver to perform an unbounded number of HKDF derivations pre-authentication → CPU/memory DoS. Inconsistent with the SPQR path which already rejects large skips. | High (confirmed source) | No | Apply the SPQR model to the EC ratchet: reject headers whose implied skip distance exceeds `MAX_EC_SKIPPED` *before* doing any derivation; cap `fastForward` identically. Fail-closed on oversized counters. | New: `test_ratchet_skip_bounds.mjs` — assert a header with `N` beyond the cap throws before performing derivations (instrument HKDF call count); assert legitimate in-window skips still decrypt. |
| **MZ-TQ-001** (Finding B) | P2 (test integrity) | Fuzz harness tautology | `src/lib/crypto/production/test_adversarial_parsers_fuzz.mjs:185`, `:214` | `unhandledCrashes` initialized `0` (185) and never incremented; `assert(unhandledCrashes === 0)` (214) is always true. Silent-acceptance bugs are invisible. Runtime "18/18 PASS" with "149 fail-closed rejections" of 150 means ≥1 mutation was silently accepted and NOT flagged. | The fuzz suite cannot fail on the very class of bug it claims to cover. "18/18 PASSED" is not evidence of parser robustness. | High (confirmed source + runtime) | No (but PASS result invalid until fixed) | Rebuild the harness per §6: track VALID_ACCEPT / EXPECTED_REJECTION / UNEXPECTED_ACCEPTANCE / UNEXPECTED_EXCEPTION / TIMEOUT / RESOURCE_LIMIT_FAILURE; each parser declares an acceptance contract; save repro fixtures; re-run the registry and report real outcomes. | Rebuilt `test_adversarial_parsers_fuzz.mjs` that can and does fail on unexpected acceptance; committed repro fixtures. |
| **MZ-TQ-002** (Finding C) | P2 (test integrity) | Assertion-count inflation | `src/lib/crypto/production/test_phase5_benchmark.mjs:160-166`, `:180-186`, `:242`; `run_all_suites.mjs:61-74` | Benchmark loops (5×100 = 500 `assert(rec[3]===42)`; 3×500 = 1500 `assert(rec !== null)`; plus ~Shamir/audit/backup iterations) emit `PASSED: ${passed}` (242), scraped by the master runner regex (61-74) into the "TOTAL PASSED ASSERTIONS" headline. ~2000 benchmark-loop iterations are counted as "security assertions." | The "4,298 security assertions" headline conflates benchmark loop iterations with distinct security assertions → misleading assurance claim. | High (confirmed source) | No | Reclassify per §7 into separate headline categories (see `MUVLK_TEST_ASSURANCE_CLASSIFICATION.md`); do NOT preserve "4,298 security assertions" wording that mixes benchmark loops. Report benchmark loop checks as their own category. | `MUVLK_TEST_ASSURANCE_CLASSIFICATION.md` produced; master runner no longer emits a single mixed headline. |
| **MZ-P3-001** (Finding K) | P3 | Signaling routing | `services/signaling-server/server.js:318-327` | `handleBinaryMessage` broadcasts the encrypted envelope to the whole room "for simplicity." | Encrypted payloads (still content-blind) are fanned to all room members rather than the intended peer → unnecessary metadata/bandwidth amplification, larger surface. | High (confirmed source) | No | Implement targeted routing to the addressed transport ID; broadcast only where protocol genuinely requires it. | Transport test asserting a directed frame reaches only the target peer. |
| **MZ-P3-002** (Finding L) | P3 | Per-IP room limit lifecycle | `services/signaling-server/room.js:222-228` | `_cleanup` calls `this.ipRoomCount.clear()` every 60s → resets all per-IP counters, defeating `maxRoomsPerIp` as a sustained limit. | An attacker can exceed the intended per-IP room cap by pacing creations across cleanup windows. | High (confirmed source) | No | Replace blanket clear with proper lifecycle accounting: decrement on room close; expire only stale zero entries. | Test asserting sustained per-IP cap holds across multiple cleanup cycles. |
| **MZ-P3-003** (Finding M) | P3 | Origin suffix over-match | `services/signaling-server/auth.js:170-173` | `validateOrigin` uses `origin.endsWith(allowed)` → `evil-muvlk.com` ends with `muvlk.com`. | Malicious origins that share a suffix with an allowed host pass the origin check. | High (confirmed source) | No | Parse the URL and compare the full origin (scheme + host + port) for equality against the allowlist, not a string suffix. | Test asserting suffix-collision origins are rejected; exact origins accepted. |
| **MZ-P3-004** | P3 | Media sender fail-open | `src/lib/crypto/production/mediaEncryption.js:160-162` | `catch (e) { controller.enqueue(frame); }` enqueues the ORIGINAL UNENCRYPTED frame on any encryption error. | On an encryption error the E2EE layer silently degrades to plaintext frames (DTLS-SRTP still covers the hop, but the E2EE guarantee is lost without signal). | High (confirmed source) | No | Fail-closed: on encryption error, drop the frame (do not enqueue plaintext) and surface an error/telemetry signal. Do not emit unencrypted media on the E2EE path. | New: `test_media_fail_closed` — assert an induced encryption error drops the frame rather than enqueuing plaintext. |
| **MZ-P3-005** | P3 | Fake console credentials/claims | `src/app/page.js:1237` (`mvlk_live_${Math.random()...}`), `src/app/console/page.js`, `src/app/status/page.js`, `src/app/docs/page.js` | Trial "API key" generated with `Math.random()`; console/status/docs pages present figures/claims. | Fake "live" credentials and unverifiable compliance/marketing claims in shipped UI. | Medium (confirmed source for key; claims need per-page review) | No | Remove/replace fake credential generation with a clearly-labeled demo placeholder; scrub unverifiable compliance/marketing claims (align with §11 external-blocker honesty). | Manual UI review checklist; no `mvlk_live_` fabricated secret pattern in shipped bundle. |
| **MZ-P3-006** | P3 | Deprecated header | (headers set in `next.config.mjs`) / prior `X-XSS-Protection` reference | Conditional finding from directive §3: `X-XSS-Protection` is deprecated and can introduce vulnerabilities in legacy engines. | Deprecated header may cause unexpected filtering behavior. | Medium | No | Ensure `X-XSS-Protection` is not set (rely on CSP). Confirmed current `securityHeaders` set does not include it — record as verified-absent. | Header snapshot test asserting the deprecated header is absent. |
| **MZ-P3-007** | P3 | Dependency pinning | `package.json` | Directive §5 P3: dependency pinning hygiene. | Unpinned/loose ranges risk supply-chain drift. | Medium | No | Keep Noble libs exact-pinned (already exact); pin remaining direct deps to exact versions; verify against SBOM. | SBOM/lockfile consistency check. |

---

## 3. Ratchet / Nonce / AEAD Audit (Section §1 — the previously-incomplete area, now complete)

Reviewed: `messageEncryption.js`, `messageEnvelope.js`, `tripleRatchet.js`, `sparsePQRatchet.js`, `extreme100.js`, `mediaEncryption.js`, `fileTransfer.js` (and `signalingCrypto.js` under transport).

### 3.1 Transactional decrypt — PASS (no P0)
- **Message layer** (`messageEncryption.js:119-130`): replay check → AEAD verify → `replayGuard.commit()` **only after** the tag verifies. Correct ordering; no state commit before authentication.
- **Triple Ratchet** (`tripleRatchet.js:537-599`): decrypt clones candidate state, commits atomically **only after** AEAD tag verifies, zeroizes on rollback. Correct.
- **MessageEnvelope** (`messageEnvelope.js:248-326`): monotonic `MessageCounterState` per session|epoch; `MessageReplayGuard` (window 512) with check/commit split; commit only after AEAD verify. Correct.

### 3.2 Nonce constructions — all collision-safe (no P0/P1 nonce reuse)
| Path | Construction | Reuse hazard |
|---|---|---|
| V3 messages (`tripleRatchet.js:513-514`, `messageEnvelope.js:89`) | Random 24-byte (XChaCha20-Poly1305, 192-bit) per message | None — random 192-bit nonce space |
| Files (`fileTransfer.js:11-16`, key 124, prefix 132) | Per-file random 256-bit DEK + 64-bit random `prefix64` ‖ 32-bit `chunkIndex` (AES-256-GCM) | None — unique per (file, chunk) |
| Media (`mediaEncryption.js:67-83`) | Per-epoch HKDF key; nonce = per-epoch salt XOR 32-bit frameCounter (AES-256-GCM) | Safe within an epoch; 32-bit counter must not wrap without epoch rotation (documented; receiver enforces epoch bounds ±5, replay window 100) |
| Extreme100 (`extreme100.js:268-283`, 304-321) | Deterministic HKDF(extremeRoot, info=context‖layerNum‖algoId); odd layers XChaCha20-Poly1305, even AES-256-GCM | Safe — `extremeRoot` is per-message-fresh (ratchet key), so deterministic layer nonces never repeat across messages |
| Signaling (`signalingCrypto.js:158-184`) | Per-session random 16-byte prefix ‖ 8-byte BE sequence (24 bytes); fresh key on reconnect | Safe — fresh session prefix + monotonic sequence; deterministic-nonce validation on decrypt |

### 3.3 Skipped-key / fast-forward bounds
- **SPQR** (`sparsePQRatchet.js:258-312`): correctly caps skip (`distance > maxSkipped` → throw, 289-291), epoch bounds (262-269), rollback rejection (284-286), MKSKIPPED eviction (299-305). **Model to follow.**
- **EC ratchet** (`tripleRatchet.js:266`, `297-309`): **MZ-P2-007** — memory bounded (`MAX_EC_SKIPPED=200`) but CPU unbounded; `fastForward` uncapped. Inconsistent with SPQR. Pre-auth CPU DoS.

### 3.4 Retransmit / reconnect / reload
- Reconnect derives a fresh signaling session key (`signalingCrypto.js:107-126`) — no nonce reuse across reconnects.
- Message nonces are random per message, so retransmit/reload cannot induce (key, nonce) reuse.

**Ratchet audit conclusion:** one P2 (MZ-P2-007) and one P3 (MZ-P3-004, media fail-open). No P0/P1 in the ratchet/nonce domain.

---

## 4. Conditional Findings Verification (directive §3)

| Conditional claim | Verified outcome |
|---|---|
| Console "production API keys" | **Confirmed** fake — `src/app/page.js:1237` generates `mvlk_live_...` via `Math.random()`. → MZ-P3-005. |
| Room password in URL fragment | **Confirmed by design** — `#s=` fragment (`src/app/page.js:146`; read+cleared in `chat/[roomId]/page.js:82-88`). Fragment is not sent to the server; cleared from the address bar after read. Residual: browser history/extensions. Acceptable with the fragment-clear mitigation; documented. |
| X-XSS-Protection | **Verified absent** from current `securityHeaders` (`next.config.mjs:8-13`, corrected from the stale `:31-37` reference) **and** from `vercel.json`. → MZ-P3-006 (keep absent; framing/XSS handled by CSP). |
| Embed framing conflict | `frame-ancestors 'none'` is set by the per-request CSP middleware (`src/middleware.js:56`, corrected from the stale `next.config.mjs:27` reference) and applies to all matched routes incl. `/chat/:path*`; `vercel.json` `X-Frame-Options: DENY` is consistent. It blocks the SDK cross-origin iframe-embed use case (`public/sdk.js` injects an iframe). **Confirmed conflict, resolved KEEP-DENIED (§8):** the anti-clickjacking deny posture is retained deliberately; cross-origin `/chat` embedding stays unsupported until a future scoped, opt-in embed-origin allowlist is designed. Not a defect — a security-over-convenience decision. |

---

## 5. Preserved Verified-Good Properties (MUST NOT REGRESS)

Confirmed present and correct; remediation must not weaken any of these:

1. **V3 floor enforced / no silent downgrade** — STANDARD policy `allowLegacy:false`; V3 HELLO into a legacy room throws (`peer.js:724-726`); suite negotiation is transcript-bound floor/offered/selected, fail-closed on downgrade.
2. **Transcript binding + mutual key confirmation** in the handshake state machine.
3. **Hybrid X25519 + ML-KEM** shared-secret derivation (`deriveHybridPostQuantumSecret`, `peer.js:785,844`); KDF_HYBRID = HKDF-Extract(salt=pqKey, ikm=ecKey).
4. **X25519 required on V3 — no silent P-256 fallback** (`peer.js:234-237` throws if curve unavailable).
5. **RELAY_ONLY fail-closed** ICE (`iceConfig.js:100-105`, policy `'relay'`); `auditIceConfig` rejects google/cloudflare/openrelay/peerjs (`iceConfig.js:238-255`). No hardcoded public STUN/TURN.
6. **Transactional decrypt** (message layer + Triple Ratchet) — commit only after AEAD verify.
7. **All AEAD nonces collision-safe** (§3.2).
8. **SPQR large-skip rejection** (`sparsePQRatchet.js:289-291`).
9. **Signaling is content-blind / encrypted-payload** with fixed-width binary AAD, fresh key per reconnect, replay guard with generation supersession (`signalingCrypto.js`).
10. **ML-DSA-87 identity**, random VMK, SHA3-512 audit chain, Argon2id vault (KDF params must be bounded — see MZ-P2-002; the vault AEAD/format itself is sound: `openVault` derives with the record's stored params and verifies the Poly1305 tag before use, `identityVault.js:200-227`).
11. **Ephemeral TTL-bound coturn credentials** (HMAC-SHA1 REST format), secret server-side only, rate-limited.
12. **Fresh per-file random DEK**, per-recipient DEK wrapping (`fileTransfer.js`).
13. **Origin check, rate limits, per-type size caps, type allowlist** on the signaling server (with the P3 refinements MZ-P3-002/003).

*(ID reference: Shamir bypass = MZ-P2-001; vault KDF bounds = MZ-P2-002.)*

---

## 6. External Blockers (directive §11 — NOT fabricated as complete)

The following are genuine external dependencies and MUST remain open; none may be reported as satisfied:

- Public WSS signaling deployment (real cross-ISP verification) — **PENDING**
- Public coturn TURN deployment — **PENDING**
- Cross-ISP / real-NAT relay testing — **PENDING**
- Safari native WebRTC testing — **PENDING**
- Independent third-party security audit — **PENDING**
- `security.txt` owner contact — **PENDING**

**Maximum permissible final state:** `AUDIT_READY_EXTERNAL_AUDIT_PENDING` / `ENGINEERING_VERIFIED_EXTERNAL_DEPENDENCIES_PENDING`. **Never** `PRODUCTION_RELEASE_AUTHORIZED` absent genuine external audit + live infra evidence.

---

## 7. Remediation Priority Summary

- **P0:** none found.
- **P1:** MZ-P1-001 (passwordless `default-room-secret`).
- **P2:** MZ-P2-001 (Shamir bypass), MZ-P2-002 (vault KDF bounds), MZ-P2-003 (backup restore transactionality), MZ-P2-004 (restore checkpoint anchor), MZ-P2-005 (CSP unsafe-inline), MZ-P2-006 (SDK postMessage origin), MZ-P2-007 (EC ratchet fast-forward DoS); test-integrity MZ-TQ-001 (fuzz tautology), MZ-TQ-002 (assertion inflation).
- **P3:** MZ-P3-001 (signaling routing), MZ-P3-002 (IP room lifecycle), MZ-P3-003 (origin parse), MZ-P3-004 (media fail-open), MZ-P3-005 (fake console creds/claims), MZ-P3-006 (deprecated header — keep absent), MZ-P3-007 (dependency pinning), plus embed framing-policy scoping (§4).

Remediation proceeds in P1 → P2 → P3 order with the regression discipline defined in directive §8 (failing test first, minimal fix, targeted + subsystem + full crypto/transport regression for P0/P1; never change expected values to regain green).

---

## 8. Remediation Disposition (post-audit update)

The §2 table is retained **as-found**. This section records the current
source-confirmed disposition of every finding, verified by direct read of the
live tree (not from prior status docs). **Test execution completed in the final
closure run (2026-09-15)**; every eligible finding executed **green** and is now
`RETEST_PASSED` (§9). Full detail: `MUVLK_FINAL_REMEDIATION_REPORT.md` and
`MUVLK_FINAL_REMEDIATION_TRACKER.md`.

| Finding | Disposition | Source-confirmed evidence (current tree) |
|---|---|---|
| MZ-P1-001 | **FIXED (source)** | `roomAuth.js` `resolveRoomAuthSecret()` fail-closed (`MissingRoomSecretError`); `peer.js:80,214-215,284`; `'default-room-secret'` gone from code paths (comments/test only). |
| MZ-P2-001 | **FIXED (code path) · PACKAGING DONE + VERIFIED** | `recovery.js:70-95` fences both escape hatches behind `NODE_ENV!=='production'`; dynamic `import('shamir-secret-sharing')` (`:142,:149`) off the prod load path. Packaging done: dep → `devDependencies`, `npm install` (lockfile `dev:true`), `next build`; deployed `.next` scan confirms the dep **absent** (§9.3). Production recovery stays BLOCKED by design. |
| MZ-P2-002 | **FIXED (source)** | `identityVault.js` frozen `KDF_BOUNDS` (`:67`) + `assertKdfParamsWithinBounds` before allocation (`:126,:145,:280`); `secureVault.js`/`backupRestore.js` local frozen KDF profiles. |
| MZ-P2-003 | **FIXED (source)** | `backupRestore.js:393-420` snapshot → try → rollback → rethrow "Transactional restore aborted and rolled back". |
| MZ-P2-004 | **FIXED (source)** | `backupRestore.js:~360-368` external-anchor `auditTrustLevel` ladder; `constantTimeEqual`; no trust from payload-carried key alone. |
| MZ-P2-005 | **FIXED (source; relocated) · RUNTIME VERIFIED** | CSP moved from `next.config.mjs` to per-request `src/middleware.js:38-40`: prod `script-src 'self' 'nonce-…' 'strict-dynamic'`, no `'unsafe-inline'` (runtime-confirmed, §9.4). Prior static-route hydration residual **RESOLVED**: routes forced dynamic so all carry the nonce and hydrate with 0 `script-src` violations — CSP contract unchanged (§9.4). |
| MZ-P2-006 | **FIXED (source)** | `public/sdk.js:57-81` `trustedOrigin` + `event.origin === trustedOrigin` gate; inbound-only. |
| MZ-P2-007 | **FIXED (source)** | `tripleRatchet.js` `MAX_EC_SKIPPED=200`; pre-derivation rejects `N`/`PN` (`:227,:233`); `fastForward` cap (`:323-325`). |
| MZ-TQ-001 | **REBUILT (source) · RETEST_PASSED** | `test_adversarial_parsers_fuzz.mjs` rebuilt: six-value outcome taxonomy, per-target contracts, fixtures, runtime totals, `exit(1)` on failure. False "18/18 / ZERO crashes / 100%" headline removed. **Executed (final closure 2026-09-15): 18/18, 3210 mutations, 0 failure outcomes** (§9.2). |
| MZ-TQ-002 | **REBUILT (source) · RETEST_PASSED** | `run_all_suites.mjs` security/benchmark partition, two separate headlines; "4,298 security assertions" retired (`MUVLK_TEST_ASSURANCE_CLASSIFICATION.md`). **Executed (final closure 2026-09-15): 1800 Cat-A / 2033 Cat-B, TOTAL FAILED 0** (§9.1). |
| MZ-P3-001 | **FIXED (source)** | `services/signaling-server/server.js:369-387` targeted `forwardToPeer`; self-address reject. |
| MZ-P3-002 | **FIXED (source)** | `services/signaling-server/room.js:250-256` rebuilds `ipRoomCount` from live rooms. |
| MZ-P3-003 | **FIXED (source)** | `services/signaling-server/auth.js:180` exact `origin === allowed`. |
| MZ-P3-004 | **FIXED (source) · RETEST_PASSED** | `mediaEncryption.js:161-176` fail-closed drop; no plaintext enqueue. Dedicated negative test `test_media_sender_fail_closed.mjs` **executed 11/11 PASS** and wired into the `security` partition of `run_all_suites.mjs` (§9.6). |
| MZ-P3-005 | **PARTIAL** | Fabricated `authenticated:true` removed (`api/v1/rooms/route.js:45` `keyVerified=false`, honest tier); fabricated `mvlk_live_…` secrets removed. Residual (non-blocking): room code via `Math.random`; open self-hosted demo API (wildcard CORS, unauthenticated `DELETE`) documented as demo, not claimed secure. |
| MZ-P3-006 | **VERIFIED-ABSENT** | No `X-XSS-Protection` in `next.config.mjs:8-13` or `vercel.json`. |
| MZ-P3-007 | **FIXED (source) · SBOM REGENERATED + PASSED · G15 MET** | All direct deps exact-pinned in `package.json` plus npm `overrides` for `postcss@8.5.28` / `nanoid@3.3.19`; `test_sbom_validation.mjs` executed **PASS** against the **regenerated** SHA-256-pinned manifest (fail-closed strictness unchanged). After the `next@14.2.35 → next@15.5.25` upgrade, `npm audit` now **Critical 0 / High 0 / 0 total** — the `next` Critical advisory and the prior `nanoid`/`postcss` HIGHs are all resolved (G15 **MET**, §9.5). |
| Embed-framing (§4) | **KEEP-DENIED (decision)** | `src/middleware.js:56` `frame-ancestors 'none'` retained deliberately; cross-origin SDK embedding unsupported pending a future scoped opt-in allowlist. |

### 8.1 New discoveries during remediation

1. **Honest API auth gate (folded into MZ-P3-005).** `api/v1/rooms/route.js` had
   `keyVerified = ... || authHeader.length > 10`, which marked any non-trivial
   header as "verified" and returned `authenticated: true` — a fabricated
   security claim for an endpoint with **no** verification backend. Now hardcoded
   `keyVerified = false` with `credentialTier = 'Community (unauthenticated ·
   self-hosted demo)'`; response reports `authenticated: false`.
2. **Header-set consistency (folded into MZ-P3-006).** Cross-checked
   `next.config.mjs` (static), `src/middleware.js` (per-request CSP), and
   `vercel.json`: no deprecated `X-XSS-Protection` anywhere; framing deny is
   consistent (`frame-ancestors 'none'` + `X-Frame-Options: DENY`). Recorded to
   prevent a future re-introduction or a conflicting second CSP header.

### 8.2 Residual / pending (not fabricated as complete)

- **Test execution** of the entire regression batch — **EXECUTED (final closure
  2026-09-15)**; results in §9. TOTAL FAILED = 0 across crypto + transport
  masters; fuzz 18/18 with 0 failure outcomes.
- **MZ-P2-001 packaging** (dep relocation + `next build` + bundle scan) —
  **DONE**; production `.next` deployed output confirmed free of
  `shamir-secret-sharing` / `MUVLK_ALLOW_TEST_SHAMIR` (§9).
- **MZ-P2-005 static-route CSP residual — RESOLVED (§9.4):** the residual a
  headless-Chromium probe had surfaced (build-time prerendered routes could not
  carry a per-request nonce, so their scripts were CSP-blocked and did not
  hydrate) is fixed by forcing those routes to dynamic rendering. All 7 routes now
  carry the nonce and hydrate with **0 `script-src` violations**; the CSP contract
  is unchanged (`'unsafe-inline'` not re-added, `'strict-dynamic'` preserved).
- **External blockers (§6)** — all remain OPEN.

**Maximum permissible state:** `AUDIT_READY_EXTERNAL_AUDIT_PENDING` (§6),
unchanged — now gated **only** by the external blockers (§6). The upstream `next`
supply-chain advisory that previously also gated this state (G15) is now **MET** —
eliminated by the `next@14.2.35 → next@15.5.25` upgrade (`npm audit` Critical 0 /
High 0) — and the static-route CSP defect is **FIXED** (§9.4).

---

## 9. Execution Results (final closure — 2026-09-15)

The §4/§8 execution batch was run for real on the current tree. Commands and raw
per-suite logs are captured under `closure_logs/` (`_summary.json`,
`_csp_runtime_evidence.txt`). Nothing below is inferred from prior docs.

### 9.1 Automated regression — GREEN

| Suite group | Result |
|---|---|
| `_closure_runner.mjs` batch (syntax + 24 finding/regression suites + 2 masters) | **26 PASS, 0 FAIL, 0 MISSING; syntax 106/106** |
| Crypto master `run_all_suites.mjs` | **SECURITY-SUITE CHECKS = 1800 (Cat A/D); BENCHMARK-LOOP ITERATIONS = 2033 (Cat B, reported separately); TOTAL FAILED = 0** |
| Transport master `run_all_transport_tests.mjs` | **210 assertions, 0 failed** (13 suites incl. live signaling, TURN ephemeral/outage fail-closed, relay privacy, native framing, Chromium WebRTC E2E) |
| Browser E2E | `run_browser_test_headless` **121 checks PASS**; Chromium transport E2E **27 PASS** |

This retires the PENDING state for the internal execution axis: MZ-P1-001,
MZ-P2-002/003/004/006/007, MZ-TQ-001, MZ-TQ-002, MZ-P3-007 and the P3 signaling
findings all executed **green** → `RETEST_PASSED`.

### 9.2 Adversarial fuzz (MZ-TQ-001) — Category C outcome tally

18 targets fuzzed, **3210** structured mutations. `UNEXPECTED_ACCEPTANCE = 0`,
`UNEXPECTED_EXCEPTION = 0`, `TIMEOUT = 0`, `RESOURCE_LIMIT_FAILURE = 0`;
**failing targets = 0**. No harness contract was weakened; the rebuilt taxonomy
`exit(1)`-on-failure gate held and passed on its own terms.

### 9.3 MZ-P2-001 packaging — VERIFIED

`shamir-secret-sharing@0.0.4` sits in `devDependencies`; `npm install`
re-derived the lockfile so the package is now marked `dev: true` and removed from
the root `dependencies` set. `next build` succeeded (10/10 pages, middleware
26.9 kB). A scan of the **deployed** `.next` output (`static/` + `server/`, cache
excluded) found **no** `shamir-secret-sharing`, **no** `MUVLK_ALLOW_TEST_SHAMIR`,
**no** `default-room-secret`, **no** peerjs / Google-STUN / Cloudflare-STUN(ICE) /
OpenRelay, and **no** private-key material (the one `-----BEGIN` hit is a crypto
library's PEM serializer/parser, not embedded keys). ICE config resolves to a
self-hosted `stun:/turn:localhost:3478` structure only. **Shamir prod bundle:
ABSENT.**

### 9.4 CSP runtime check — FIXED (all routes hydrate, 0 violations)

Production `next start`, headers read from real requests + hydration observed in
real headless Chromium (Chrome/152.0.7977.83):

- Per-request nonce present — **PASS** (distinct nonce per request).
- `script-src` has no `'unsafe-inline'` — **PASS** (runtime header confirmed).
- No `'unsafe-eval'` in production — **PASS**; `'strict-dynamic'` preserved.
- App hydration works — **PASS on all 7 routes**: `/`, `/chat`, `/console`,
  `/docs`, `/status`, `/_not-found`, and the dynamic `/chat/[roomId]` each carry
  the per-request nonce, populate `self.__next_f` (React hydrates), and emit
  **0 `script-src` violations**.
- `style-src` violations — **0** (Google Fonts removed; see below).

**Fix (contract-preserving):** the prior defect — build-time prerendered routes
emitting un-nonced scripts that the strict CSP blocked, so those pages did not
hydrate — is resolved by forcing the affected routes to **dynamic rendering**, so
Next.js stamps the middleware nonce onto every route's bootstrap scripts.
`next build` now reports **all** routes as `ƒ` (server-rendered on demand). The
CSP contract is **unchanged**: `'unsafe-inline'` was **not** re-added and
`'strict-dynamic'` was **not** dropped, so MZ-P2-005 stays fixed and this was not
a fabricated pass. The earlier cosmetic `style-src` violation is also resolved:
the remote Google Fonts stylesheet (`fonts.googleapis.com`) dependency was
**removed** in favor of self-hosted/system fonts, eliminating the last `style-src`
violation. Verified against the raw `closure_logs/` CSP runtime evidence.

### 9.5 Supply-chain advisories (pinned prod deps)

`npm audit` (post-migration re-verification 2026-09-15, Next 15) reports
**Critical 0 / High 0 / 0 total** against the production deps. The previously
**CRITICAL** `next@14.2.35` advisory (aggregated DoS/SSRF/cache-poisoning/RCE CVEs
incl. `GHSA-p293-qw3h-jr36` / `GHSA-2xp9-vwfh-vxw4`) is **eliminated** by upgrading
**`next@14.2.35` → `next@15.5.25`** (fixed upstream in 15.5.24; React unchanged at
18.3.1). The prior `nanoid` (**HIGH**) and `postcss` (**HIGH**) advisories remain
**resolved** via npm `overrides` pinning `nanoid@3.3.19` and `postcss@8.5.28`; the
SBOM was **regenerated** (`next` component + dependency graph → 15.5.25) and
**re-validated** (MZ-P3-007). Gate item **G15** is now **MET** — the fix was a
deliberate, minimal single-major framework upgrade. No `npm audit fix --force` was
performed.

### 9.6 Media sender-fail-closed — dedicated test now EXECUTED

The sender-side media fail-closed fix (MZ-P3-004, `mediaEncryption.js:161-176`)
is source-confirmed, and the receiver-side replay-drop is executed-green (inside
`test_security_v3` / `test_crypto_audit`). The prior coverage gap is now
**closed**: `test_media_sender_fail_closed.mjs` executes **11/11 PASS** — a
dedicated negative test asserting the sender `catch` path **drops** rather than
enqueues plaintext — and is wired into the `security` partition of
`run_all_suites.mjs` (the +11 Category-A delta, 1789 → 1800). No longer a caveat.

---

*End of MUVLK A-to-Z Deep Security Audit Report.*
