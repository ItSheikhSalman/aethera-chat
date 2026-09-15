# MUVLK Protocol V3 — Final Remediation Report

**Document Identifier:** MUVLK-FINAL-REMEDIATION-REPORT-2026
**Base Commit:** `1964f28a7e38e1017a63eb967c55aff18fd3f905` (+ in-tree remediation)
**Method:** SOURCE + RUNTIME authoritative — every closure below was confirmed by
reading the current source tree, not by trusting prior status documents.
**Companion:** `MUVLK_FINAL_REMEDIATION_TRACKER.md` (per-finding table),
`MUVLK_A_TO_Z_DEEP_AUDIT_REPORT.md` (findings of record),
`MUVLK_TEST_ASSURANCE_CLASSIFICATION.md`, `MUVLK_FINAL_RELEASE_GATE.md`.

> [!IMPORTANT]
> **Execution honesty (post-migration re-verification 2026-09-15, Next 15).** After
> upgrading the framework **`next@14.2.35` → `next@15.5.25`** (single-major bump
> remediating the Critical advisory `GHSA-p293-qw3h-jr36` / `GHSA-2xp9-vwfh-vxw4`,
> fixed upstream in 15.5.24; React unchanged at 18.3.1), the full internal batch was
> re-run for real with identical results: `_closure_runner.mjs` = 26 suites PASS / 0
> FAIL, syntax 106/106, crypto master **TOTAL FAILED 0** (1800 Category-A security
> checks vs 2033 Category-B benchmark iterations, reported separately and never
> summed), transport master **210/0**, browser E2E **121 headless + 27 Chromium**;
> rebuilt fuzz = **18/18 targets, 3210 mutations, 0 failure outcomes**; `next build`
> succeeded (all routes `ƒ` dynamic) and the deployed bundle is **free of the
> Shamir dependency** and every forbidden string. Every source fix below is backed
> by an actual green run. All previously-open local items are now resolved and
> reported honestly, not force-passed: (a) the static-route CSP hydration defect is
> **FIXED** — all routes render dynamically, carry the per-request nonce, and
> hydrate with **0 `script-src` violations**, with no weakening of the CSP contract
> (§2.6); (b) the `nanoid`/`postcss` advisories are **resolved** via npm `overrides`
> and the last `next` Critical advisory is **eliminated** by the upgrade, so `npm
> audit` is now **Critical 0 / High 0 / 0 total**. The release gate remains
> `AUDIT_READY_EXTERNAL_AUDIT_PENDING` (external blockers unmet).

---

## 1. Summary

The MUVLK Protocol V3 deep audit (`MUVLK_A_TO_Z_DEEP_AUDIT_REPORT.md`) recorded
**0 P0**, **1 P1**, **7 P2**, **2 test-integrity P2**, and **7 P3** findings plus
one embed-framing configuration item.

At the close of this remediation window:

- **P0:** none — nothing to remediate; the transactional-decrypt, nonce-safety,
  downgrade-fail-closed, and hybrid-KEM properties inventoried in the audit §5
  were re-confirmed intact and were **not** weakened by any fix.
- **P1 (MZ-P1-001):** **fixed in source** — the public `'default-room-secret'`
  constant is eliminated; room auth is fail-closed.
- **P2 (7 crypto/app + 2 test-integrity):** all **fixed / rebuilt in source and
  retested green**. MZ-P2-001 is now **code-path fixed *and* packaged** — dep moved
  to `devDependencies`, `npm install` re-synced the lockfile, `next build`
  succeeded, and the deployed bundle is confirmed Shamir-free. MZ-P2-005's CSP fix
  is confirmed (no `'unsafe-inline'` in production) and the static-route hydration
  defect a runtime probe had surfaced is now **FIXED** (§2.6).
- **P3:** six **fixed in source** or **verified-absent**; MZ-P3-005 **partial**
  (fabricated claims removed, non-blocking hygiene residual documented); the
  embed-framing item resolved **KEEP-DENIED**.
- **Test execution:** **EXECUTED green (post-migration re-verification 2026-09-15,
  Next 15)** — 26 closure suites pass (syntax 106/106), crypto/transport masters
  TOTAL FAILED 0, fuzz 18/18. All previously-open local items are resolved: the
  static-route CSP hydration defect is **FIXED**, the `nanoid`/`postcss` advisories
  are cleared via `overrides`, and the last upstream `next` Critical advisory is
  **eliminated** by the `14.2.35 → 15.5.25` upgrade (`npm audit` Critical 0 / High
  0 / 0 total).

No finding is reported as externally retested; internal remediation does not
authorize release (`AUDIT_REMEDIATION_TRACKER.md` invariant is preserved).

---

## 2. Remediation detail (source-confirmed)

### 2.1 MZ-P1-001 — Password-less room weak shared secret (P1)

The pre-fix code derived the handshake auth secret from
`this.password || 'default-room-secret'`, so any room without a password AND
without the CSPRNG `#s=` invite fragment authenticated with a globally-known
constant — a first-contact MITM vector on the V3 path itself.

**Fix (confirmed):** a single canonical source, `roomAuth.js`
`resolveRoomAuthSecret({roomId, inviteSecret, password})`, derives a 64-byte
SHA3-512 auth secret under a fixed domain label and **throws
`MissingRoomSecretError`** when neither an invite secret nor a password is
present (fail-closed; `DEFAULT_ROOM_SECRET_FORBIDDEN = true`). `peer.js` routes
all room auth through `_resolveRoomAuthSecretHex()` (`:214-215`, consumed at
`:284`). A source-wide search confirms the `'default-room-secret'` literal now
appears **only** in explanatory comments and in the assertion test that forbids
it — never in an executable code path. A human password may *strengthen* the
secret but can never be the sole source.

**Regression (authored):** `test_passwordless_room_auth.mjs` — asserts the
constant is absent from `peer.js`, that two password-less rooms derive distinct
secrets, and that derivation throws fail-closed with no secret.

### 2.2 MZ-P2-001 — Shamir production-bypass surface (P2)

**Fix (confirmed, code path):** `recovery.js` `assertRecoveryShamirAvailable()`
now fences both test escape hatches — the `allowTestDependency` option and the
`MUVLK_ALLOW_TEST_SHAMIR` environment variable — behind a hard
`NODE_ENV !== 'production'` check; in production it throws
`RecoveryDependencyUnavailableError` regardless of option or environment. The
defective `shamir-secret-sharing@0.0.4` is imported only through **dynamic**
`await import(...)` (`:142,:149`) reached solely after the gate passes, keeping
it off the production module-load path. `RECOVERY_SHAMIR_STATUS` remains
`BLOCKED_PENDING_DEPENDENCY_VERIFICATION`; no homebrew Shamir was introduced.

**Residual (packaging — DONE + verified, final closure 2026-09-15):** `shamir-secret-sharing@0.0.4`
was moved from `dependencies` to `devDependencies`; `npm install` re-synced
`package-lock.json` (the package is now marked `dev: true` and is out of the root
production dependency set); `next build` succeeded; and a scan of the deployed
`.next/static` + `.next/server` artifact confirms the string
`shamir-secret-sharing` (and the `MUVLK_ALLOW_TEST_SHAMIR` escape hatch) is
**absent** from the production bundle. Because the source import is dynamic and
production-gated, the move was safe and the build proves production never bundles
it. `RECOVERY_SHAMIR_STATUS` stays `BLOCKED_PENDING_DEPENDENCY_VERIFICATION`.

**Regression (authored):** `test_shamir_deep_evaluation.mjs` asserts production
refuses activation despite both hatches; `test_shamir_dependency_audit_regression.mjs`
empirically re-detects the PVY-01-002 threshold collapse.

### 2.3 MZ-P2-002 — Unbounded Argon2 KDF DoS on unlock (P2)

**Fix (confirmed):** `identityVault.js` defines a **frozen** `KDF_BOUNDS` and
calls `assertKdfParamsWithinBounds()` before every derivation and, crucially,
**before allocation** in `openVault` (`:280`). The bound comes from a
module-level frozen constant, not from the untrusted record, so an attacker
cannot raise the ceiling. `secureVault.js` and `backupRestore.js` follow the
complementary pattern: derive with a **local frozen KDF profile** (default
param), while the untrusted blob supplies only salt/nonce/ciphertext plus an
AAD-bound `profileId` (tampering it fails the tag, not the allocation).

**Regression (authored):** `test_vault_kdf_bounds.mjs` — over-large/zero/negative
params throw before derivation; legitimate stored params still open.

### 2.4 MZ-P2-003 — Non-transactional backup restore (P2)

**Fix (confirmed):** `backupRestore.js:393-420` snapshots the target
(`rollbackSnapshot = targetVault.serialize()`), attempts deserialize + save, and
on any failure restores from the snapshot (or `reset()`), then rethrows
`"Transactional restore aborted and rolled back"`. The live vault can no longer
be left half-overwritten.

**Regression (authored):** `test_backup_restore_transactional.mjs` — injects a
post-deserialize failure and asserts the original vault survives.

### 2.5 MZ-P2-004 — Circular restore audit-checkpoint trust (P2)

**Fix (confirmed):** the restored audit chain is verified against an
**externally pinned** anchor (device/identity anchor supplied by the caller),
compared with `constantTimeEqual`. `auditTrustLevel` is downgraded honestly
through `EXTERNALLY_ANCHORED_SIGNED → EXTERNALLY_ANCHORED →
SIGNATURE_VERIFIED_NO_ANCHOR → INTERNALLY_CONSISTENT_ONLY → NO_AUDIT_LOG`;
`signatureActuallyVerified` requires an external key **and** at least one
verified checkpoint, so no integrity claim is drawn solely from the payload
being authenticated.

**Regression (authored):** `test_backup_restore_transactional.mjs` Tests C & D (external anchor enforcement + signature-honesty gate).

### 2.6 MZ-P2-005 — Production CSP `'unsafe-inline'` (P2)

**Fix (confirmed):** CSP is now issued per-request by `src/middleware.js`, which
mints a fresh nonce and emits production `script-src 'self' 'nonce-<nonce>'
'strict-dynamic'` — **no `'unsafe-inline'`**. Next.js stamps the nonce onto its
own bootstrap/hydration scripts via the propagated `x-nonce` header;
`connect-src`, `worker-src blob:`, and `media-src` are preserved so WebRTC,
Argon2 workers, and blob media keep working. `next.config.mjs` documents that no
static CSP is set (a second nonce-less header would weaken this one). Dev retains
`'unsafe-inline'`/`'unsafe-eval'` for HMR only.

**Regression (executed — final closure 2026-09-15 — FIXED):** a headless-Chromium
CDP probe (Chrome/152.0.7977.83) confirmed production `script-src` carries a
per-request nonce with **no `'unsafe-inline'` and no `'unsafe-eval'`** — the
MZ-P2-005 assertion itself **passes**. The static-route hydration defect (G14)
that a prior probe surfaced is now **resolved**: the render strategy was corrected
so **all** routes (`/`, `/chat`, `/console`, `/docs`, `/status`, `/_not-found`,
and the dynamic `/chat/[roomId]`) are server-rendered on demand (`next build`
shows every route `ƒ`), each receives the middleware nonce, hydrates
(`self.__next_f` populated), and emits **0 `script-src` violations**. The prior
cosmetic `style-src` violation from the Google Fonts stylesheet is also gone:
the remote Google Fonts dependency was **removed** in favor of self-hosted/system
fonts, so there are now **0 `style-src` violations** as well. The fix is
contract-preserving — `'unsafe-inline'` was **not** re-added and `'strict-dynamic'`
was **not** dropped; the CSP contract is unchanged and only the render strategy
(plus the font-source removal) changed.

### 2.7 MZ-P2-006 — SDK `postMessage` missing origin check (P2)

**Fix (confirmed):** `public/sdk.js` computes `trustedOrigin =
new URL(baseUrl).origin` and returns early unless `event.origin ===
trustedOrigin` before inspecting `event.data.source === 'muvlk-embed'`. The SDK
is inbound-only; it never posts outward and never uses a `'*'` target.

**Regression (authored):** `test_sdk_postmessage_origin` (jsdom) — spoofed-origin
messages ignored, trusted-origin messages dispatched.

### 2.8 MZ-P2-007 — EC-ratchet fast-forward CPU DoS (P2)

**Fix (confirmed):** `tripleRatchet.js` rejects oversized skips **before** any
HKDF work — decrypt-time guards on `N` (`:227`) and `PN` (`:233`), plus a
matching cap inside `fastForward` (`:323-325`, `"fastForward skip too large"`),
all bounded by `MAX_EC_SKIPPED = 200`. This brings the EC ratchet in line with
the SPQR large-skip rejection that the audit identified as the correct model.

**Regression (authored):** `test_ratchet_skip_bounds.mjs` — instruments the HKDF
call count to prove an over-cap header throws before deriving, while legitimate
in-window skips still decrypt.

### 2.9 MZ-TQ-001 — Adversarial fuzz-harness tautology (P2, test integrity)

The prior `test_adversarial_parsers_fuzz.mjs` counted every caught exception as a
"safe rejection", never incremented its crash counter, and asserted a condition
that could not fail — then printed "18/18 PASSED / 3,300+ mutations / ZERO
unhandled crashes / 100%." That headline was unearned and silent-acceptance bugs
were invisible.

**Fix (confirmed, rebuilt):** the harness now records a real six-value outcome
taxonomy (`VALID_ACCEPT`, `EXPECTED_REJECTION`, `UNEXPECTED_ACCEPTANCE`,
`UNEXPECTED_EXCEPTION`, `TIMEOUT`, `RESOURCE_LIMIT_FAILURE`), assigns each of the
18 targets an acceptance **contract** (`authenticated` targets must reject every
changed mutation; `structural` targets are held to bounded-execution / no-crash),
distinguishes a graceful fail-closed throw from a `TypeError`/`RangeError`
crash, captures repro fixtures under `fuzz_fixtures/`, computes all totals at
runtime (nothing hardcoded), and calls `process.exit(1)` on any failure outcome.
The false headline is removed. **Executed (final closure 2026-09-15): PASS** —
18/18 targets across 3210 mutations produced **0 failure outcomes** (no
`UNEXPECTED_ACCEPTANCE`, `UNEXPECTED_EXCEPTION`, `TIMEOUT`, or
`RESOURCE_LIMIT_FAILURE`); outcomes are VALID_ACCEPT / EXPECTED_REJECTION only.
No acceptance contract was weakened to reach this result.

### 2.10 MZ-TQ-002 — Assertion-count inflation (P2, test integrity)

**Fix (confirmed, rebuilt):** `run_all_suites.mjs` partitions suites into
`security` vs `benchmark`, tallies `securityChecks` and `benchmarkIterations`
separately, and prints two headlines with an explicit "intentionally NOT summed"
note plus a pointer to `MUVLK_TEST_ASSURANCE_CLASSIFICATION.md`. The single mixed
`TOTAL PASSED ASSERTIONS` headline and the "4,298 security assertions" figure are
retired. The `totalFailed > 0 → exit(1)` gate is preserved.

**Executed (final closure 2026-09-15):** the reclassified runner reported **1800
Category-A security checks** and **2033 Category-B benchmark iterations** as two
separate headlines, **TOTAL FAILED = 0**. The two figures are not summed; the
retired "4,298" conflation is not reintroduced. (The +11 over the prior 1789 is
`test_media_sender_fail_closed.mjs`, now counted in the `security` partition —
see §2.11 MZ-P3-004.)

### 2.11 P3 findings

- **MZ-P3-001** (signaling routing): `server.js:369-387` parses `recipientHex`,
  rejects self-addressing, and routes via `forwardToPeer(...)` — targeted, not
  broadcast.
- **MZ-P3-002** (per-IP room lifecycle): `room.js:250-256` **rebuilds**
  `ipRoomCount` from live rooms each cleanup instead of clearing it, so the
  sustained per-IP cap holds.
- **MZ-P3-003** (origin over-match): `auth.js:180` uses exact equality
  `origin === allowed`; the `endsWith` suffix bypass is removed.
- **MZ-P3-004** (media fail-open): `mediaEncryption.js:161-176` drops on
  encryption error (fail-closed) and never enqueues plaintext; warns once. **Now
  covered by an executed automated negative test** — `test_media_sender_fail_closed.mjs`
  runs **11/11 PASS** and is wired into the `security` partition of
  `run_all_suites.mjs`; the prior "source-read-only coverage gap" is closed.
- **MZ-P3-005** (fake console creds/claims): **PARTIAL** — the fabricated
  `authenticated:true` claim is removed (`route.js:45` `keyVerified=false`,
  honest tier) and fabricated `mvlk_live_...` secrets are gone; residual
  non-blocking hygiene (room code via `Math.random`; open self-hosted demo API)
  is documented, not claimed as secure.
- **MZ-P3-006** (deprecated header): `X-XSS-Protection` **verified absent** from
  both `next.config.mjs` and `vercel.json`.
- **MZ-P3-007** (dependency pinning): all direct deps exact-pinned in
  `package.json`; **SBOM validation executed PASS** (final closure 2026-09-15).
  The SHA-256-pinned `muvlk-sbom.cyclonedx.json` was **deliberately regenerated**
  to record two new security pins (postcss@8.5.28, nanoid@3.3.19 via npm
  `overrides`) and **re-validated** against its updated pinned SHA-256 — the
  validation test still fails closed on any hash mismatch (strictness unchanged).
  With those pins in place — and after upgrading **`next@14.2.35` → `next@15.5.25`**
  (Critical advisory `GHSA-p293-qw3h-jr36` / `GHSA-2xp9-vwfh-vxw4` fixed upstream in
  15.5.24) — `npm audit` now reports **Critical 0 / High 0 / 0 total**. The prior
  `nanoid` / `postcss` **HIGH** findings and the `next` **Critical** advisory are
  all **resolved**; gate item **G15** is now **MET**. The fix was a deliberate,
  minimal single-major framework upgrade — **no `npm audit fix --force`** was run.
- **Embed-framing (§4):** resolved **KEEP-DENIED** — `frame-ancestors 'none'`
  (`src/middleware.js:56`) applies to `/chat/*`; cross-origin SDK iframe
  embedding is intentionally unsupported pending a future scoped, opt-in
  embed-origin allowlist. A deliberate anti-clickjacking choice, not a defect.

---

## 3. Regression discipline followed (directive §8)

- Each fix has a **failing-test-first** regression companion (authored **and
  executed green** in the final closure batch).
- Fixes are **minimal and targeted**; no standardized primitive was replaced and
  **no new cryptographic feature** was added.
- **No expected value was changed to regain green.** Every closure suite ran and
  passed on its own merits; nothing was stubbed, skipped, or assumed passing.
- Preserved-good properties (audit §5) were re-read and left intact.
- Protected invariants respected: the `'temporarily unavailable'` substring
  preserved for `test_recovery_v3.mjs` Test 0; `muvlk-sbom.cyclonedx.json` was
  **deliberately regenerated** (not left unmodified) to record the new security
  pins and **re-validated** against its updated pinned SHA-256 by
  `test_sbom_validation.mjs` — the validation's fail-closed strictness is
  unchanged, only the expected hash advanced to the correct new value.

---

## 4. Execution batch — COMPLETED green (final closure 2026-09-15)

The following ran and were **green**, promoting every MZ-* finding whose suite
passed to `RETEST_PASSED` (see `MUVLK_FINAL_REMEDIATION_TRACKER.md §4`); results
of record are in `MUVLK_A_TO_Z_DEEP_AUDIT_REPORT.md §9`:

1. Syntax checks (`node --check`) on rewritten `.mjs` + signaling server files — **106/106 PASS**.
2. Finding-specific regressions (P1, KDF bounds, transactional restore, skip
   bounds, SDK origin, media fail-closed **11/11**, signaling tests) — **PASS**.
3. Rebuilt fuzz harness — **18/18 targets, 3210 mutations, 0 failure outcomes**.
4. Reclassified `run_all_suites.mjs` — **1800 Category-A / 2033 Category-B, TOTAL FAILED 0**.
5. MZ-P2-001 packaging: dep → `devDependencies`, `npm install`, `next build`
   (all routes `ƒ` dynamic) — **done**; deployed-bundle scan confirms Shamir
   **absent**; SBOM **regenerated + validation PASS**.
6. Full crypto + transport regression — **crypto TOTAL FAILED 0; transport 210/0**.
7. Static-route CSP hydration (G14) — **FIXED**: headless-Chromium probe confirms
   all 7 routes carry the nonce, hydrate, and emit **0 `script-src` violations**
   (Google Fonts removed → **0 `style-src` violations** too); CSP contract unchanged.
8. Framework security upgrade — **`next@14.2.35` → `next@15.5.25`** (React unchanged
   at 18.3.1); `npm audit` **Critical 0 / High 0 / 0 total**; SBOM regenerated
   (`next` → 15.5.25) + re-validated; full batch above re-run green on the Next 15
   tree. **No `npm audit fix --force`.**

**Still open (not part of this batch):** only the external blockers (G10–G13). The
`nanoid`/`postcss` advisories, the `next` Critical advisory (G15 — closed by the
`14.2.35 → 15.5.25` upgrade), and the static-route CSP defect that were previously
open here are now all **resolved**.

---

## 5. Disposition

**Engineering remediation of all locally-fixable findings is complete in source
and retested green (post-migration re-verification 2026-09-15, Next 15).** The
MZ-P2-001 packaging step is done and build-verified (Shamir absent from the
production bundle). All local items that were previously open are now **resolved**
and reported honestly, none force-passed: the static-route CSP hydration defect
(§2.6 / G14) is **FIXED** with the CSP contract intact; the `nanoid`/`postcss`
advisories are cleared via npm `overrides` (SBOM regenerated + re-validated); and
the last upstream `next` Critical advisory (G15) is **eliminated** by the
deliberate, minimal **`next@14.2.35` → `next@15.5.25`** single-major upgrade, so
`npm audit` is **Critical 0 / High 0 / 0 total**. The genuine external blockers
(independent audit, live WSS/TURN, cross-ISP/NAT and Safari testing,
`security.txt`) remain open and are **not** reported as satisfied.

**Maximum permissible state:** `AUDIT_READY_EXTERNAL_AUDIT_PENDING`. This report
does **not** authorize production release.

---

*End of MUVLK Final Remediation Report.*
