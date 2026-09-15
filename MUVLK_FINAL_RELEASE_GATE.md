# MUVLK Protocol V3 — Final Release Gate

**Document Identifier:** MUVLK-FINAL-RELEASE-GATE-2026
**Base Commit:** `1964f28a7e38e1017a63eb967c55aff18fd3f905` (+ in-tree remediation)
**Companion:** `MUVLK_FINAL_REMEDIATION_REPORT.md`,
`MUVLK_FINAL_REMEDIATION_TRACKER.md`, `MUVLK_A_TO_Z_DEEP_AUDIT_REPORT.md`,
`MUVLK_TEST_ASSURANCE_CLASSIFICATION.md`, `AUDIT_REMEDIATION_TRACKER.md`.

---

## 0. Gate decision

> ## `GATE STATE: AUDIT_READY_EXTERNAL_AUDIT_PENDING`
>
> **NOT AUTHORIZED FOR FINAL SECURITY SIGNOFF · NOT AUTHORIZED FOR PRODUCTION RELEASE.**
>
> **Post-migration re-verification (2026-09-15 — re-run on the Next 15 tree):** the
> framework was upgraded **`next@14.2.35` → `next@15.5.25`** (single-major bump that
> remediates the Critical advisory `GHSA-p293-qw3h-jr36` / `GHSA-2xp9-vwfh-vxw4`,
> fixed upstream in 15.5.24; React unchanged at 18.3.1), and the full internal batch
> was re-run for real against it with identical results. Crypto + transport masters
> are **GREEN (TOTAL FAILED = 0; 1800 Category-A security checks, 2033 Category-B
> benchmark iterations reported separately)**, fuzz is **18/18 targets / 3210
> mutations with 0 failure outcomes**, `next build` succeeds with **all routes
> dynamic (`ƒ`)**, and the deployed bundle is confirmed **free of the Shamir
> dependency** and of every forbidden string. The static-route CSP defect (G14)
> remains **FIXED** under Next 15: all routes are server-rendered on demand, carry
> the per-request nonce, and hydrate with **0 `script-src` violations** in headless
> Chromium (§4a / audit §9.4). The prior supply-chain blocker (G15) is now
> **CLEARED**: `npm audit` reports **Critical 0 / High 0 / 0 total**. Release
> therefore remains blocked **only** by the genuine external dependencies that
> cannot be satisfied from the codebase: independent security audit, live
> signaling/TURN infrastructure, cross-ISP/real-NAT and Safari testing, and a
> `security.txt` owner contact.

This is the **maximum permissible** state. `PRODUCTION_RELEASE_AUTHORIZED` MUST
NOT be emitted absent a completed independent audit **and** live-infrastructure
evidence.

---

## 1. Gate criteria

| # | Criterion | State | Evidence / blocker |
|---|---|---|---|
| G1 | No open P0 | **MET** | Audit found 0 P0; transactional-decrypt / nonce-safety / downgrade-fail-closed / hybrid-KEM properties re-confirmed intact (audit §5). |
| G2 | P1 fixed in source | **MET** | MZ-P1-001 — `roomAuth.js` fail-closed; `'default-room-secret'` eliminated from code paths. |
| G3 | P1 fix retested (executed) | **MET** | `test_passwordless_room_auth.mjs` executed **PASS** (final closure 2026-09-15). |
| G4 | All P2 fixed in source | **MET** | MZ-P2-002/003/004/005/006/007 + MZ-TQ-001/002 fixed/rebuilt; MZ-P2-001 code-path fixed, packaging now done (G9). |
| G5 | All P2 retested (executed) | **MET** | All P2 regression suites executed **green** (2026-09-15). MZ-P2-005's prior static-route hydration residual is resolved: all routes now render dynamically, carry the nonce, and hydrate with 0 `script-src` violations (§4a). |
| G6 | P3 fixed / justified | **MET** (MZ-P3-005 PARTIAL, documented; embed-framing KEEP-DENIED) | See tracker. |
| G7 | Test-integrity findings closed | **MET (executed)** | MZ-TQ-001 rebuilt fuzz executed: 18 targets / 3210 mutations / **0 failure outcomes**. MZ-TQ-002 runner executed: security **1800** vs benchmark 2033 reported separately (never summed), TOTAL FAILED 0. "4,298 security assertions" stays retired. |
| G8 | Full regression green | **MET** | `_closure_runner.mjs` 26 PASS / 0 FAIL / 0 MISSING, syntax 106/106; crypto master TOTAL FAILED 0 (1800 Cat-A / 2033 Cat-B); transport master 210/0. |
| G9 | MZ-P2-001 packaging (dep → devDeps + build) | **MET** | `devDependencies` + `npm install` (lockfile now marks the pkg `dev: true`, out of root deps) + `next build` succeeded; deployed `.next` scan confirms the Shamir dep is **absent** from the production bundle. |
| G10 | Independent external security audit | **OPEN (external)** | `AUDIT_REMEDIATION_TRACKER.md` EXT-AUD-001 `OPEN`. |
| G11 | Live WSS signaling + coturn TURN deployed & verified | **OPEN (external)** | Audit §6. |
| G12 | Cross-ISP / real-NAT relay + Safari native WebRTC testing | **OPEN (external)** | Audit §6. |
| G13 | `security.txt` owner contact | **OPEN (external)** | Audit §6. |
| G14 | Static-route hydration under strict CSP | **MET (re-verified 2026-09-15 under Next 15)** | Contract-preserving fix (routes forced dynamic — `next build` shows all routes `ƒ` server-rendered on demand) survives the framework upgrade. Runtime headless-Chromium check (Chrome/152): all 7 routes carry the per-request nonce, hydrate (`self.__next_f` populated), and emit **0 `script-src` violations**; no `'unsafe-inline'`/`'unsafe-eval'` re-added, `'strict-dynamic'` preserved (§4a). |
| G15 | No known-critical advisories on prod deps | **MET (2026-09-15)** | Framework upgraded **`next@14.2.35` → `next@15.5.25`** (Critical advisory `GHSA-p293-qw3h-jr36` / `GHSA-2xp9-vwfh-vxw4` fixed upstream in 15.5.24). `npm audit` now reports **Critical 0 / High 0 / 0 total** (`_audit_after_migration.json`). The prior `nanoid`/`postcss` HIGHs remain **resolved** via npm `overrides` (nanoid@3.3.19, postcss@8.5.28); SBOM regenerated to record the pins + re-validated. No `npm audit fix --force` used. |

**Gate math:** G1–G9 are internal and **MET / executed-green** (re-run 2026-09-15
on the Next 15 tree), with no open runtime residual (the former MZ-P2-005/G14
static-route hydration defect is fixed and verified). **G14 and G15 are now both
MET** — the Next Critical advisory was eliminated by the `14.2.35 → 15.5.25`
upgrade, so **there is no remaining open local blocker**. G10–G13 are **external**
and independently required. No criterion is fabricated as satisfied.

---

## 2. What is genuinely done

- Zero P0; no cryptographic break found.
- Every locally-fixable P1/P2/P3 finding is **fixed or rebuilt in source**, each
  re-confirmed by direct read at the current tree (not from prior docs).
- Preserved-good properties intact; no standardized primitive replaced; **no new
  crypto feature added**; no expected test value weakened to force green.
- Protected invariants respected (`'temporarily unavailable'` recovery-gate
  substring preserved). The SBOM (`muvlk-sbom.cyclonedx.json`) was **deliberately
  regenerated** to record the two new security pins (postcss@8.5.28,
  nanoid@3.3.19) and **re-validated** against its updated pinned SHA-256 — the
  validation test's strictness is unchanged (still fails closed on any hash
  mismatch), only the expected hash was advanced to the correct new value.
- **Internal execution batch ran for real (2026-09-15 — final closure):**
  `_closure_runner.mjs` = **26 suites PASS / 0 FAIL / 0 MISSING**, syntax
  **106/106**; crypto master **TOTAL FAILED 0** (1800 Category-A security checks,
  2033 Category-B benchmark iterations reported **separately**, never summed);
  transport master **210/0**; browser E2E **121 headless + 27 Chromium**; rebuilt
  fuzz **18/18 targets, 3210 mutations, 0 failure outcomes**. The +11 Category-A
  delta over the prior 1789 is the newly-wired `test_media_sender_fail_closed.mjs`
  (11 checks) now counted in the `security` partition of `run_all_suites.mjs`.
- **MZ-P2-001 packaging done + verified:** dependency moved to `devDependencies`,
  `npm install` re-synced the lockfile (pkg now `dev: true`, out of root deps),
  `next build` succeeded, and a scan of the deployed `.next/static` + `.next/server`
  output confirms `shamir-secret-sharing` and every other forbidden string
  (`peerjs`, public STUN/TURN, `default-room-secret`, `MUVLK_ALLOW_TEST_SHAMIR`,
  embedded key material, `script-src 'unsafe-inline'`) is **absent**.

## 3. What is honestly NOT done

- **MZ-P3-005 residual (documented, non-blocking).** The demo room-code
  generator's `Math.random` path and the open demo API surface remain a
  documented hardening residual, accepted as non-blocking for the internal gate.
- **All external blockers (G10–G13) remain open** — independent security audit,
  live WSS signaling + coturn TURN, cross-ISP/real-NAT + Safari native WebRTC, and
  a `security.txt` owner contact cannot be satisfied from the codebase.

### 3a. Previously-open local items now RESOLVED (audit trail)

- **Supply-chain Critical advisory on `next` (G15 — was OPEN local, now MET
  2026-09-15).** The framework was upgraded **`next@14.2.35` → `next@15.5.25`**, a
  single-major bump that remediates the Critical advisory (`GHSA-p293-qw3h-jr36` /
  `GHSA-2xp9-vwfh-vxw4`, fixed upstream in 15.5.24). React is **unchanged** at
  18.3.1 (Next 15 supports React 18). `npm audit` now reports **Critical 0 / High 0
  / 0 total** (`_audit_after_migration.json`); the `nanoid`/`postcss` HIGHs stay
  resolved via npm `overrides` (nanoid@3.3.19, postcss@8.5.28). The SBOM was
  regenerated (`next` component + dependency graph → 15.5.25) and re-validated
  against its new pinned SHA-256. The full internal batch was re-run on the Next 15
  tree with identical green results. **No `npm audit fix --force`** was used — the
  fix was a deliberate, minimal single-major framework upgrade.
- **Static-route hydration under strict CSP (G14 — was OPEN 2026-09-11, now
  FIXED).** The contract-preserving fix forces all routes to dynamic rendering
  (`next build` shows every route `ƒ` server-rendered on demand). A headless
  Chromium probe (Chrome/152) confirms all 7 routes carry the per-request nonce,
  hydrate (`self.__next_f` populated), and emit **0 `script-src` violations** —
  with **no** re-addition of `'unsafe-inline'`/`'unsafe-eval'` and
  `'strict-dynamic'` preserved. Fixed by correcting the render strategy, *not* by
  weakening the CSP contract.
- **Media sender-fail-closed coverage gap (was a documented caveat, now
  CLOSED).** `test_media_sender_fail_closed.mjs` now executes **11/11 PASS** and
  is wired into the `security` partition of `run_all_suites.mjs` — the fail-closed
  sender path (`mediaEncryption.js` catch path does not enqueue) is now covered by
  an executed automated negative test, no longer only by source read.

---

## 4. Release-blocking execution batch (EXECUTED — final closure 2026-09-15)

> All commands below were run for real (final closure 2026-09-15) via
> `_closure_runner.mjs` and `_fuzz_verify.mjs`, plus the headless-Chromium CSP
> probe (§4a); results in §0/§1/§2 and `MUVLK_A_TO_Z_DEEP_AUDIT_REPORT.md §9`.
> The block is retained verbatim as the reproducible record.

```
# 0. Syntax
node --check src/lib/crypto/production/test_adversarial_parsers_fuzz.mjs
node --check src/lib/crypto/production/run_all_suites.mjs
node --check services/signaling-server/server.js
node --check services/signaling-server/room.js
node --check services/signaling-server/auth.js

# 1. Finding-specific regressions
node src/lib/crypto/production/test_passwordless_room_auth.mjs
node src/lib/crypto/production/test_ratchet_skip_bounds.mjs
node src/lib/crypto/production/test_backup_restore_transactional.mjs
node src/lib/crypto/production/test_secure_vault.mjs

# 2. Rebuilt integrity tooling (capture REAL outcomes)
node src/lib/crypto/production/test_adversarial_parsers_fuzz.mjs
node src/lib/crypto/production/run_all_suites.mjs

# 3. Recovery / dependency / SBOM (preserve 'temporarily unavailable' Test 0)
node src/lib/crypto/production/test_recovery_v3.mjs
node src/lib/crypto/production/test_shamir_deep_evaluation.mjs
node src/lib/crypto/production/test_sbom_validation.mjs

# 4. MZ-P2-001 packaging
#    - move shamir-secret-sharing to devDependencies in package.json
npm install
npm run build            # next build — prove prod bundle excludes the dep
#    - regenerate browser_e2e_bundle.js; re-run SBOM validation

# 5. Full regression
node src/lib/crypto/production/run_all_suites.mjs   # TOTAL FAILED must be 0
```

**Promotion rule:** a finding moves to `RETEST_PASSED` only when its suite is
green in an actual run. When the full batch is green **and** the external
criteria (G10–G13) are satisfied with evidence, and only then, may the gate be
re-evaluated above `AUDIT_READY_EXTERNAL_AUDIT_PENDING`.

---

## 5. Sign-off block (to be completed post-run / post-audit)

| Gate | Owner | Date | Result |
|---|---|---|---|
| Internal execution batch green | automated (`_closure_runner.mjs` / `_fuzz_verify.mjs`) | 2026-09-15 | **PASS** — 26/26 suites, syntax 106/106, crypto TOTAL FAILED 0 (1800 Cat-A / 2033 Cat-B), transport 210/0, fuzz 18/18 (3210 mutations, 0 failures) |
| MZ-P2-001 packaging verified via build | automated (`next build` + deployed-bundle scan) | 2026-09-15 | **PASS** — Shamir dep ABSENT from production bundle |
| Static-route CSP hydration (G14) | automated (`next build` render-strategy + headless-Chromium probe) | 2026-09-15 | **FIXED (local)** — all 7 routes dynamic, nonce-carried, hydrate, 0 `script-src` violations |
| SBOM regenerate + validate | automated (`test_sbom_validation.mjs`) | 2026-09-15 | **PASS** — regenerated with new pins, re-validated against updated pinned SHA-256 |
| Supply-chain advisories (G15) | automated (`next` major upgrade + `npm audit` + full regression) | 2026-09-15 | **MET** — `next 14.2.35 → 15.5.25`; `npm audit` Critical 0 / High 0 / 0 total |
| Independent external audit | _pending external auditor_ | _pending_ | _pending_ |
| Live infra (WSS/TURN, cross-ISP, Safari) | _pending_ | _pending_ | _pending_ |
| Final release authorization | **WITHHELD** | — | `AUDIT_READY_EXTERNAL_AUDIT_PENDING` |

---

*End of MUVLK Final Release Gate.*
