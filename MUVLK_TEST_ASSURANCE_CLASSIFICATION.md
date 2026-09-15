# MUVLK Protocol V3 — Test Assurance Classification

**Document Identifier:** MUVLK-TEST-ASSURANCE-CLASSIFICATION-2026
**Status:** `CLASSIFICATION FRAMEWORK ESTABLISHED — CONCRETE COUNTS POPULATED FROM FINAL CLOSURE 2026-09-15 RUN`
**Related findings:** MZ-TQ-001 (fuzz-harness tautology), MZ-TQ-002 (assertion-count inflation)
**Authoritative runner:** `src/lib/crypto/production/run_all_suites.mjs`

> [!IMPORTANT]
> **Execution status (final closure 2026-09-15).** The reclassified runner has
> been **executed**. The concrete totals below are **measured results** from that
> run: **Category A = 1800** security checks, **Category B = 2033** benchmark
> iterations (reported separately, never summed), **TOTAL FAILED = 0**, and **0**
> fuzz failure outcomes across 18 targets / 3210 mutations. The +11 Category-A
> delta over the prior 1789 is `test_media_sender_fail_closed.mjs` (11 checks),
> now wired into the `security` partition of `run_all_suites.mjs`. Structural
> facts (which suites exist, which loops are declared) remain as source-declared.
> No test result in this document is fabricated; every number traces to the
> `_closure_runner.mjs` / `_fuzz_verify.mjs` run of the final closure (2026-09-15).
> **These counts were re-confirmed unchanged on the Next 15 tree** after the
> `next@14.2.35 → next@15.5.25` framework upgrade — the entire batch was re-run and
> produced identical results (Category A = 1800, Category B = 2033, TOTAL FAILED =
> 0, fuzz 0 failure outcomes across 18 targets / 3210 mutations), confirming the
> assurance classification survived the migration intact.

---

## 1. Why this document exists (MZ-TQ-002)

The previous master runner scraped a `passed` count out of every suite's stdout
and summed **all** of them into a single headline —
`TOTAL PASSED ASSERTIONS` — which was reported publicly as **"4,298 security
assertions."**

That figure was **misleading** because it conflated three fundamentally
different things:

1. **Distinct security assertions** — each a check of one security-relevant
   property (a KAT vector match, a negative/rejection test, a nonce-uniqueness
   invariant, a fail-closed throw).
2. **Benchmark / property loop iterations** — the same assertion executed
   hundreds of times inside a `for` loop to measure throughput or exercise a
   property repeatedly (e.g. `test_phase5_benchmark.mjs` runs `5×100` record
   round-trips and `3×500` null-safety checks). Counting each iteration as a
   distinct "security assertion" inflates the total by roughly two thousand.
3. **Adversarial fuzz outcomes** — structured-mutation results that are not
   pass/fail assertions at all but outcome tallies (see §4).

**The "4,298 security assertions" wording is retired and MUST NOT be
reused.** It is replaced by the category-partitioned reporting defined below.

---

## 2. Assurance categories

| Category | Definition | Counts as a "security assertion"? | Where reported |
|---|---|---|---|
| **A — Distinct Security Assertion** | A single check of one security property: KAT/vector equality, a negative test that a malformed/forged/oversized input is rejected, an invariant (nonce uniqueness, transactional-commit ordering, downgrade fail-closed). | **Yes** | `SECURITY-SUITE CHECKS PASSED` headline |
| **B — Benchmark / Property Loop Iteration** | One iteration of a performance or property loop that repeats a Category-A style check `N` times over generated inputs. Establishes throughput / statistical coverage, not a new distinct property. | **No** | `BENCHMARK-LOOP ITERATIONS PASSED` headline (separate) |
| **C — Adversarial Fuzz Outcome** | A per-mutation classification from the rebuilt fuzz harness (VALID_ACCEPT / EXPECTED_REJECTION / UNEXPECTED_ACCEPTANCE / UNEXPECTED_EXCEPTION / TIMEOUT / RESOURCE_LIMIT_FAILURE). | **No** (reported as outcome tallies; any failure outcome fails the gate) | Fuzz suite's own outcome report |
| **D — Differential KAT Vector** | A known-answer vector checked against a reference implementation (e.g. ML-KEM differential). Special case of Category A, vector-driven. | **Yes** (as Category A) | `SECURITY-SUITE CHECKS PASSED` |

The two headline categories (A and B) are **intentionally not summed.** The
runner (`run_all_suites.mjs:106-122`) prints them on separate lines with an
explicit note to that effect.

---

## 3. Suite classification (source-declared)

Partitioning as encoded in `run_all_suites.mjs` (the `[suitePath, category]`
tuples):

### 3.1 Security suites (Category A / D) — 25 suites

`test_security_v3`, `test_ratchet_v3`, `test_ratchet_compromise`,
`test_peer_ratchet_flows`, `test_peer_v3_flows`, `test_ratchet_braid`,
`test_mlkem_braid`, `test_braid_compromise`, `test_erasure_coding`,
`test_mlkem_differential_kat` (Category D), `test_braid_13_transitions`,
`test_spqr_triple_ratchet`, `test_vulnerable_message_set`, `test_crypto_audit`,
`test_extreme100_v2`, `test_shamir_dependency_audit_regression`,
`test_recovery_v3`, `test_secure_vault`, `test_crypto_migration`,
`test_security_audit_log`, `test_backup_restore`, `test_secret_scanner`,
`test_media_sender_fail_closed` (MZ-P3-004 — newly wired into the security
partition; 11 checks, the +11 Category-A delta), `test_phase5_release_gate`,
`run_browser_test_headless`.

### 3.2 Benchmark suites (Category B) — 2 suites

- `test_extreme100_benchmark`
- `test_phase5_benchmark` — source-declared loops include `5×100 = 500`
  record-integrity round-trips and `3×500 = 1500` null-safety checks
  (`test_phase5_benchmark.mjs:160-186`). These `~2000` iterations are the bulk
  of what the retired headline miscounted as security assertions.

### 3.3 Finding-specific regression suites (Category A / C — run standalone)

Authored for individual findings; not all are wired into `run_all_suites.mjs`:

| Suite | Finding | Category |
|---|---|---|
| `test_passwordless_room_auth.mjs` | MZ-P1-001 | A |
| `test_ratchet_skip_bounds.mjs` | MZ-P2-007 | A |
| `test_backup_restore_transactional.mjs` | MZ-P2-003 | A |
| `test_shamir_deep_evaluation.mjs` | MZ-P2-001 / PVY-01-002 | A |
| `test_sbom_validation.mjs` | MZ-P3-007 / supply chain | A |
| `test_adversarial_parsers_fuzz.mjs` | MZ-TQ-001 | **C** |

---

## 4. Adversarial fuzz outcomes (Category C — MZ-TQ-001)

`test_adversarial_parsers_fuzz.mjs` was rebuilt (see MZ-TQ-001) to record a real
six-value outcome taxonomy per mutation instead of the previous always-true
crash counter. Its results are **outcome tallies, not assertion counts**, and
must never be folded into Category A:

- `VALID_ACCEPT`, `EXPECTED_REJECTION` — expected, non-failing outcomes.
- `UNEXPECTED_ACCEPTANCE`, `UNEXPECTED_EXCEPTION`, `TIMEOUT`,
  `RESOURCE_LIMIT_FAILURE` — **failure** outcomes; any non-zero count fails the
  fuzz gate (`process.exit(1)`) and writes a repro fixture under
  `src/lib/crypto/production/fuzz_fixtures/`.

Per-target acceptance contract: `authenticated` targets (magic + fixed-length +
AEAD/checksum/signature formats) must reject every **changed** mutation;
`structural` targets (pure serializers and return-value-validated parsers) are
held only to the bounded-execution / no-crash property. **Executed (final closure
2026-09-15):** 18/18 targets across **3210 mutations** produced **only**
`VALID_ACCEPT` and `EXPECTED_REJECTION` outcomes — **0** `UNEXPECTED_ACCEPTANCE`,
**0** `UNEXPECTED_EXCEPTION`, **0** `TIMEOUT`, **0** `RESOURCE_LIMIT_FAILURE`. No
repro fixture was written (no failure outcome), and no acceptance contract was
weakened to reach this result.

---

## 5. Reporting rule (going forward)

1. Report Category A and Category B as **separate** headline numbers.
2. Never publish a single combined "security assertions" total.
3. Report Category C as an outcome table, never as an assertion count.
4. The concrete numbers below are populated from the actual `run_all_suites.mjs`
   (via `_closure_runner.mjs`) and fuzz executions of the **final closure (2026-09-15)**:

| Headline | Value | Source |
|---|---|---|
| SECURITY-SUITE CHECKS PASSED (Category A/D) | **1800** | `run_all_suites.mjs` (2026-09-15) |
| BENCHMARK-LOOP ITERATIONS PASSED (Category B) | **2033** (separate — not summed with A) | `run_all_suites.mjs` (2026-09-15) |
| TOTAL FAILED | **0** | `run_all_suites.mjs` (2026-09-15) |
| Fuzz failure outcomes (Category C) | **0** (18 targets / 3210 mutations) | `test_adversarial_parsers_fuzz.mjs` (2026-09-15) |

> Category A (1800) and Category B (2033) are reported separately and are
> **never** summed. The retired "4,298 security assertions" figure is **not**
> reconstructable from these numbers and MUST NOT be reintroduced.

---

*End of MUVLK Test Assurance Classification.*
