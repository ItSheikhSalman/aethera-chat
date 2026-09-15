# MUVLK Protocol V3 — Final Remediation Tracker (Internal Findings MZ-*)

**Document Identifier:** MUVLK-FINAL-REMEDIATION-TRACKER-2026
**Base Commit:** `1964f28a7e38e1017a63eb967c55aff18fd3f905` (+ in-tree remediation)
**Companion documents:** `MUVLK_A_TO_Z_DEEP_AUDIT_REPORT.md` (findings of record),
`MUVLK_FINAL_REMEDIATION_REPORT.md` (narrative + source evidence),
`MUVLK_TEST_ASSURANCE_CLASSIFICATION.md`, `MUVLK_FINAL_RELEASE_GATE.md`,
`AUDIT_REMEDIATION_TRACKER.md` (external-auditor findings PVY-*/EXT-*).

> [!IMPORTANT]
> This tracker covers the **internal deep-audit findings (`MZ-*`)**. External
> auditor findings (`PVY-*`, `EXT-AUD-*`) live in `AUDIT_REMEDIATION_TRACKER.md`
> and are **not** superseded here.

---

## 1. Disposition vocabulary

Through the earlier remediation window the local command/agent classifier was
unavailable, so **source remediation state** and **test-execution state** were
tracked as *separate* axes and no source fix was silently upgraded to
"retested/passed". **The classifier has since recovered and the full batch
executed green in the final closure run (2026-09-15)**, so the eligible findings
below are promoted to `RETEST_PASSED` against actual run evidence.

| Disposition | Meaning |
|---|---|
| `RETEST_PASSED` | Regression executed and green (final closure 2026-09-15 run). |
| `RETEST_PASSED · RUNTIME_RESIDUAL` | *(Historical — no longer in use.)* Was applied to MZ-P2-005 while the G14 static-route hydration probe was open; that defect is now **FIXED**, so MZ-P2-005 is plain `RETEST_PASSED`. |
| `SOURCE_FIXED · PACKAGING_DONE` | Code-path fix confirmed in source **and** the packaging/build step (dependency move + reinstall + `next build`) executed and build-verified. |
| `PARTIAL` | The fabricated/unsafe behavior is removed; documented non-blocking residual remains. |
| `VERIFIED_ABSENT` | Confirmed the risky construct is not present; recorded to prevent regression. |
| `SOURCE_FIXED (KEEP-DENIED)` | Deliberate security posture; no change wanted. |

**Findings whose suites ran green in the final closure run (2026-09-15) are marked
`RETEST_PASSED`.** The two-axis discipline is retained in the history; the honest
current state is that execution occurred and the internal batch is green. Internal
retest is **not** a substitute for the external audit gate.

---

## 2. Findings tracker

| FindingID | Sev | Source-fix evidence (current tree) | Regression test | Disposition |
|---|---|---|---|---|
| **MZ-P1-001** | P1 | `roomAuth.js` — `resolveRoomAuthSecret()` derives a 64-byte SHA3-512 auth secret and throws `MissingRoomSecretError` when neither invite secret nor password is present (fail-closed). `peer.js:80,214-215,284` routes all room auth through it. No `'default-room-secret'` literal remains in production code (only in explanatory comments and the assertion test). | `test_passwordless_room_auth.mjs` (asserts constant absent, distinct secrets per room, fail-closed throw) | `RETEST_PASSED` |
| **MZ-P2-001** | P2 | `recovery.js:70-95` — `assertRecoveryShamirAvailable()` fences BOTH escape hatches (`allowTestDependency` option and `MUVLK_ALLOW_TEST_SHAMIR` env var) behind `NODE_ENV !== 'production'`; production always throws `RecoveryDependencyUnavailableError`. The blocked dependency is loaded only via **dynamic** `await import('shamir-secret-sharing')` (`:142,:149`) reached only after the gate passes, so it is off the production module-load path. `RECOVERY_SHAMIR_STATUS = BLOCKED_PENDING_DEPENDENCY_VERIFICATION`. **Packaging DONE + build-verified (final closure 2026-09-15):** dep moved to `devDependencies`; `npm install` re-synced the lockfile (pkg now `dev: true`, out of root deps); `next build` succeeded (all routes `ƒ` dynamic); deployed `.next/static`+`.next/server` scan confirms `shamir-secret-sharing` and `MUVLK_ALLOW_TEST_SHAMIR` **absent** from the production bundle. Production recovery remains BLOCKED by design. | `test_shamir_deep_evaluation.mjs`, `test_shamir_dependency_audit_regression.mjs` | `RETEST_PASSED · PACKAGING_DONE` (production recovery stays BLOCKED by design) |
| **MZ-P2-002** | P2 | `identityVault.js` — frozen `KDF_BOUNDS` (`:67`); `assertKdfParamsWithinBounds()` (`:96`) invoked before every derivation and **before allocation** in `openVault` (`:126,:145,:280`). `secureVault.js` / `backupRestore.js` derive with **local frozen KDF profiles**; the untrusted blob supplies only salt/nonce/ciphertext + AAD-bound profile id, so the DoS ceiling cannot be raised by attacker input. | `test_vault_kdf_bounds.mjs` (authored); `test_secure_vault.mjs` | `RETEST_PASSED` |
| **MZ-P2-003** | P2 | `backupRestore.js:393-420` — restore snapshots the target (`rollbackSnapshot = targetVault.serialize()`), attempts deserialize+save, and on any failure rolls back (`deserialize(rollbackSnapshot)` / `reset()`) then rethrows `"Transactional restore aborted and rolled back"`. | `test_backup_restore_transactional.mjs` | `RETEST_PASSED` |
| **MZ-P2-004** | P2 | `backupRestore.js:~360-368` — audit chain verified against an **externally pinned** anchor via `constantTimeEqual`; `auditTrustLevel` ∈ {`EXTERNALLY_ANCHORED_SIGNED`, `EXTERNALLY_ANCHORED`, `SIGNATURE_VERIFIED_NO_ANCHOR`, `INTERNALLY_CONSISTENT_ONLY`, `NO_AUDIT_LOG`}; `signatureActuallyVerified` requires an external key AND ≥1 verified checkpoint — no trust drawn solely from the payload. | `test_backup_restore_transactional.mjs` Tests C & D (external anchor enforcement + signature-honesty gate) | `RETEST_PASSED` |
| **MZ-P2-005** | P2 | `src/middleware.js:38-40` — production `script-src 'self' 'nonce-<per-request>' 'strict-dynamic'` (no `'unsafe-inline'`); per-request nonce (`:30-34`) propagated to Next via `x-nonce`. `next.config.mjs:3-7` documents that no static CSP is set (would conflict). Render strategy corrected so **all** routes are server-rendered on demand (`next build` shows every route `ƒ`), each receiving the nonce. Dev retains `unsafe-inline`/`unsafe-eval` for HMR only. | Headless-Chromium CDP probe (Chrome/152): nonce present, **no `unsafe-inline`/`unsafe-eval`** in prod; **all 7 routes hydrate with 0 `script-src` violations**; Google Fonts removed → 0 `style-src` violations | `RETEST_PASSED` (assertion green; **G14 FIXED** — render strategy corrected so all routes are dynamic, carry the nonce, and hydrate with 0 `script-src` violations; CSP contract unchanged, no `unsafe-inline` re-added, `strict-dynamic` preserved) |
| **MZ-P2-006** | P2 | `public/sdk.js:57-81` — `trustedOrigin = new URL(baseUrl).origin`; handler returns early unless `event.origin === trustedOrigin`, then checks `event.data.source === 'muvlk-embed'`. Inbound-only; no outgoing `postMessage`, no `'*'` target. | `test_sdk_postmessage_origin` (jsdom, authored) | `RETEST_PASSED` |
| **MZ-P2-007** | P2 | `tripleRatchet.js` — `MAX_EC_SKIPPED=200` (`:27`); decrypt-time rejects oversized `N` (`:227`) and `PN` (`:233`) **before** derivation; `fastForward` capped (`:323-325`, `"fastForward skip too large"`). Matches the SPQR large-skip model. | `test_ratchet_skip_bounds.mjs` (instruments HKDF call count) | `RETEST_PASSED` |
| **MZ-TQ-001** | P2 (test) | `test_adversarial_parsers_fuzz.mjs` rebuilt: six-value outcome taxonomy, per-target acceptance contracts (authenticated vs structural), repro-fixture capture, runtime-computed totals, `process.exit(1)` on any failure outcome. The always-true crash counter and the "18/18 / ZERO crashes / 100%" headline are removed. | The rebuilt harness is itself the regression | `RETEST_PASSED` |
| **MZ-TQ-002** | P2 (test) | `run_all_suites.mjs` partitions suites into `security` vs `benchmark`, tallies each separately, and prints two headlines with an explicit "not summed" note. The single mixed `TOTAL PASSED ASSERTIONS` headline and the "4,298 security assertions" figure are retired. See `MUVLK_TEST_ASSURANCE_CLASSIFICATION.md`. | Reclassified runner + classification doc | `RETEST_PASSED` |
| **MZ-P3-001** | P3 | `services/signaling-server/server.js:369-387` — parses `recipientHex`, rejects self-addressing, routes via `forwardToPeer(...)` (targeted) instead of room broadcast. | Directed-frame transport test (authored) | `RETEST_PASSED` |
| **MZ-P3-002** | P3 | `services/signaling-server/room.js:250-256` — `_cleanup` **rebuilds** `ipRoomCount` from live rooms instead of `.clear()`, so the per-IP cap holds across cleanup cycles; `destroy()` clears both maps. | Sustained per-IP cap test (authored) | `RETEST_PASSED` |
| **MZ-P3-003** | P3 | `services/signaling-server/auth.js:180` — `validateOrigin` uses exact equality `return origin === allowed` (the `endsWith` suffix bypass is removed; comment records the prior defect). | Suffix-collision rejection test (authored) | `RETEST_PASSED` |
| **MZ-P3-004** | P3 | `mediaEncryption.js:161-176` — sender `catch` does **not** enqueue; drops fail-closed, warns once (`encryptionFailureWarned`), `":175 // Intentionally NOT enqueuing: fail closed."`. Receiver drops undecryptable frames. | `test_media_sender_fail_closed.mjs` — **executed 11/11 PASS**, wired into the `security` partition of `run_all_suites.mjs` | `RETEST_PASSED` (sender-path negative test now **executed 11/11 PASS** and wired into the security partition; receiver drop + source fail-closed confirmed — the prior coverage gap is closed) |
| **MZ-P3-005** | P3 | Fabricated claims removed: `api/v1/rooms/route.js:40-46` hardcodes `keyVerified = false` with honest `credentialTier = 'Community (unauthenticated · self-hosted demo)'` and returns `authenticated: false`; fabricated `mvlk_live_...` secret generation removed from `page.js`/`console/page.js` (survives only in comments explaining why not to fabricate). **Residual (non-blocking):** `generateRoomCode()` uses `Math.random()` for the public room code (not an auth secret — auth is the CSPRNG invite secret, MZ-P1-001); the demo API is intentionally open (wildcard CORS, unauthenticated `DELETE`) and documented as a self-hosted demo, not an authenticated service. | UI/API honesty review checklist | `PARTIAL` |
| **MZ-P3-006** | P3 | `next.config.mjs:8-13` `securityHeaders` contains **no** `X-XSS-Protection`; `vercel.json` likewise omits it. Deprecated header confirmed absent; framing/XSS handled by CSP (`frame-ancestors 'none'`, nonce script-src). | Header snapshot test (deprecated header absent) | `VERIFIED_ABSENT` |
| **MZ-P3-007** | P3 | `package.json` — all direct deps exact-pinned (Noble `2.4.0`/`0.7.1`, `next 15.5.25`, `react 18.3.1`, etc.) plus npm `overrides` pinning transitive `postcss@8.5.28` and `nanoid@3.3.19`. **SBOM regenerated + validation executed PASS** — `muvlk-sbom.cyclonedx.json` was deliberately regenerated to record the new pins and re-validated against its updated pinned SHA-256 (fail-closed strictness unchanged). With the pins in place **and after upgrading `next@14.2.35` → `next@15.5.25`** (Critical advisory `GHSA-p293-qw3h-jr36` / `GHSA-2xp9-vwfh-vxw4` fixed upstream in 15.5.24), `npm audit` reports **Critical 0 / High 0 / 0 total**; the prior `nanoid`/`postcss` HIGHs and the `next` Critical advisory are all **resolved**. Gate item **G15** is now **MET** (deliberate single-major upgrade; no `--force`). | `test_sbom_validation.mjs` (SHA-256-pinned SBOM, updated hash) | `RETEST_PASSED` (SBOM regenerated + green; G15 **MET** — `next` upgraded to 15.5.25, `nanoid`/`postcss` resolved) |
| **Embed-framing** (§4) | P3 (config) | `src/middleware.js:56` `frame-ancestors 'none'` applies to all matched routes incl. `/chat/*`; `vercel.json` `X-Frame-Options: DENY` is consistent. **Disposition: KEEP-DENIED** — cross-origin iframe embedding via the SDK is intentionally unsupported (anti-clickjacking posture wins over the embed convenience) until a future scoped, opt-in embed-origin allowlist is designed. Not a defect; a deliberate security choice. | Framing-policy snapshot test | `SOURCE_FIXED (KEEP-DENIED)` |

---

## 3. Aggregate state

| Axis | Count |
|---|---|
| Findings total (MZ-*) | 17 + embed-framing item |
| P0 | 0 |
| Source-fix complete | 17 / 17 (MZ-P2-001 packaging now done + build-verified; MZ-P3-005 honesty-fixed with documented non-blocking residual) |
| `RETEST_PASSED` (executed green — final closure 2026-09-15) | **15** (all P1/P2/TQ + MZ-P3-001/002/003/004/007); MZ-P2-005 is now plain `RETEST_PASSED` (G14 fixed, residual cleared) |
| `PARTIAL` / `VERIFIED_ABSENT` / `KEEP-DENIED` | MZ-P3-005 / MZ-P3-006 / embed-framing |
| Local items from execution (now resolved) | **G14** static-route CSP hydration — **FIXED** (all routes dynamic, nonce-carried, hydrate, 0 `script-src` violations; Google Fonts removed → 0 `style-src` violations); **G15** — **MET** (`next@14.2.35` → `next@15.5.25` eliminates the Critical advisory; `nanoid`/`postcss` resolved via `overrides`; `npm audit` Critical 0 / High 0) |
| Genuine external blockers | see `MUVLK_A_TO_Z_DEEP_AUDIT_REPORT.md §6` |

---

## 4. Execution batch — COMPLETED green (final closure 2026-09-15)

Batch ran in the final closure window (see `MUVLK_FINAL_RELEASE_GATE.md §4`);
all steps green, so eligible findings advanced to `RETEST_PASSED`:

1. `node --check` on rewritten `.mjs` and the signaling server files — **106/106**.
2. `test_passwordless_room_auth.mjs`, `test_ratchet_skip_bounds.mjs`,
   `test_backup_restore_transactional.mjs`, `test_secure_vault.mjs`,
   `test_media_sender_fail_closed.mjs` (**11/11**) — **PASS**.
3. Rebuilt `test_adversarial_parsers_fuzz.mjs` — **18/18, 3210 mutations, 0 failure outcomes**.
4. Reclassified `run_all_suites.mjs` — **1800 Category-A / 2033 Category-B, TOTAL FAILED 0**.
5. `test_recovery_v3.mjs` (`'temporarily unavailable'` Test 0 preserved),
   `test_shamir_deep_evaluation.mjs`, `test_sbom_validation.mjs` (SBOM
   **regenerated + re-validated**) — **PASS**.
6. MZ-P2-001 packaging: `shamir-secret-sharing` → `devDependencies`,
   `npm install`, `next build` (all routes `ƒ` dynamic) — **done**; deployed-bundle
   scan confirms the dep **absent**; SBOM validation confirms manifest ↔ lockfile sync.
7. Full crypto + transport regression — **crypto TOTAL FAILED 0; transport 210/0**.
8. Static-route CSP hydration (G14) — **FIXED**: headless-Chromium probe (Chrome/152)
   confirms all 7 routes carry the nonce, hydrate, and emit **0 `script-src`
   violations**; Google Fonts removed → **0 `style-src` violations**; CSP contract
   unchanged (`'unsafe-inline'` not re-added, `'strict-dynamic'` preserved).
9. Framework security upgrade (G15) — **`next@14.2.35` → `next@15.5.25`** (React
   unchanged at 18.3.1); Critical advisory `GHSA-p293-qw3h-jr36` / `GHSA-2xp9-vwfh-vxw4`
   eliminated; `npm audit` **Critical 0 / High 0 / 0 total**; SBOM regenerated
   (`next` → 15.5.25) + re-validated; entire batch above re-run green on the Next 15
   tree. **No `npm audit fix --force`.**

`RETEST_PASSED` reflects an actual green run. Internal retest is **not** a
substitute for the external audit gate. The G14 static-route CSP hydration defect
is **FIXED**, the `nanoid`/`postcss` advisories **resolved**, and the `next`
Critical advisory (**G15**) **eliminated** by the `14.2.35 → 15.5.25` upgrade
(`npm audit` Critical 0 / High 0); only the external blockers (G10–G13) remain
open, so the release gate stays `AUDIT_READY_EXTERNAL_AUDIT_PENDING`.

---

*End of MUVLK Final Remediation Tracker.*
