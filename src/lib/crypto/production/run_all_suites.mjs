// ============================================================
// MASTER CRYPTOGRAPHIC VERIFICATION RUNNER FOR MUVLK PROTOCOL V3 & PHASE 4
// Runs all production test suites and reports passed checks BY CATEGORY.
//
// MZ-TQ-002 remediation: the previous runner scraped a "passed" count from each
// suite and summed ALL of them into a single "TOTAL PASSED ASSERTIONS" headline.
// That conflated benchmark/property LOOP ITERATIONS (e.g. 5x100 record-integrity
// loops, 3x500 null-checks in test_phase5_benchmark.mjs) with DISTINCT SECURITY
// ASSERTIONS, inflating the security-assurance claim (the retired "4,298 security
// assertions" figure). We now partition suites into `security` vs `benchmark`
// categories and report each separately; there is no single mixed "security
// assertions" headline. Authoritative classification lives in
// MUVLK_TEST_ASSURANCE_CLASSIFICATION.md.
// ============================================================

import { execFileSync } from 'node:child_process';
import path from 'node:path';

// Each entry: [suitePath, category]. category ∈ {'security','benchmark'}.
// 'benchmark' suites run performance/property LOOPS whose per-iteration checks are
// NOT distinct security assertions and must not be counted as such (MZ-TQ-002).
const suites = [
  ['src/lib/crypto/production/test_security_v3.mjs', 'security'],
  ['src/lib/crypto/production/test_ratchet_v3.mjs', 'security'],
  ['src/lib/crypto/production/test_ratchet_compromise.mjs', 'security'],
  ['test_peer_ratchet_flows.mjs', 'security'],
  ['test_peer_v3_flows.mjs', 'security'],
  ['src/lib/crypto/production/test_ratchet_braid.mjs', 'security'],
  ['src/lib/crypto/production/test_mlkem_braid.mjs', 'security'],
  ['src/lib/crypto/production/test_braid_compromise.mjs', 'security'],
  ['src/lib/crypto/production/test_erasure_coding.mjs', 'security'],
  ['src/lib/crypto/production/test_mlkem_differential_kat.mjs', 'security'],
  ['src/lib/crypto/production/test_braid_13_transitions.mjs', 'security'],
  ['src/lib/crypto/production/test_spqr_triple_ratchet.mjs', 'security'],
  ['src/lib/crypto/production/test_vulnerable_message_set.mjs', 'security'],
  ['src/lib/crypto/production/test_crypto_audit.mjs', 'security'],
  ['src/lib/crypto/production/test_extreme100_v2.mjs', 'security'],
  ['src/lib/crypto/production/test_extreme100_benchmark.mjs', 'benchmark'],
  ['src/lib/crypto/production/test_shamir_dependency_audit_regression.mjs', 'security'],
  ['src/lib/crypto/production/test_recovery_v3.mjs', 'security'],
  ['src/lib/crypto/production/test_secure_vault.mjs', 'security'],
  ['src/lib/crypto/production/test_crypto_migration.mjs', 'security'],
  ['src/lib/crypto/production/test_security_audit_log.mjs', 'security'],
  ['src/lib/crypto/production/test_backup_restore.mjs', 'security'],
  ['src/lib/crypto/production/test_media_sender_fail_closed.mjs', 'security'],
  ['src/lib/crypto/production/test_secret_scanner.mjs', 'security'],
  ['src/lib/crypto/production/test_phase5_benchmark.mjs', 'benchmark'],
  ['src/lib/crypto/production/test_phase5_release_gate.mjs', 'security'],
  ['src/lib/crypto/production/run_browser_test_headless.mjs', 'security'],
];

console.log('============================================================');
console.log('MUVLK MASTER CRYPTOGRAPHIC VERIFICATION SUITE');
console.log(`Executing ${suites.length} test suites...`);
console.log('============================================================\n');

let securityChecks = 0;      // passed checks from 'security' suites
let benchmarkIterations = 0; // passed loop-iterations from 'benchmark' suites
let totalFailed = 0;
const results = [];

for (const [suite, category] of suites) {
  process.stdout.write(`Running ${suite} [${category}]... `);
  const start = Date.now();
  try {
    const output = execFileSync(process.execPath, [path.resolve(suite)], {
      cwd: process.cwd(),
      encoding: 'utf8',
      stdio: 'pipe',
    });
    const elapsed = Date.now() - start;

    let passed = 0;
    let failed = 0;

    const passMatch = output.match(/(\d+)\s+passed\b/i) || output.match(/PASSED:\s*(\d+)/i) || output.match(/(\d+)\s*\/\s*\d+\s+TESTS PASSED/i);
    if (passMatch) {
      passed = parseInt(passMatch[1], 10);
    } else {
      const passMatches = output.match(/\[PASS\]|\bPASS\b/g);
      if (passMatches) passed = passMatches.length;
    }

    const failMatch = output.match(/FAILED:\s*(\d+)/i) || output.match(/,\s*(\d+)\s+FAILED/i);
    if (failMatch) {
      failed = parseInt(failMatch[1], 10);
    }

    if (category === 'benchmark') {
      benchmarkIterations += passed;
    } else {
      securityChecks += passed;
    }
    totalFailed += failed;

    results.push({ suite, category, passed, failed, elapsed, status: 'PASS' });
    console.log(`PASSED (${passed} ${category === 'benchmark' ? 'loop-iterations' : 'checks'} in ${elapsed}ms)`);
  } catch (err) {
    const elapsed = Date.now() - start;
    totalFailed++;
    results.push({ suite, category, passed: 0, failed: 1, elapsed, status: 'FAIL', error: err.message });
    console.log(`FAILED!`);
    console.error(err.stdout || err.stderr || err.message);
  }
}

console.log('\n============================================================');
console.log('MASTER VERIFICATION SUMMARY:');
console.log('============================================================');
for (const r of results) {
  const unit = r.category === 'benchmark' ? 'loop-iters' : 'checks';
  console.log(`  ${r.suite.padEnd(52)} [${r.category.padEnd(9)}] : ${r.status} (${r.passed} ${unit}, ${r.elapsed}ms)`);
}
console.log('------------------------------------------------------------');
// MZ-TQ-002: report categories separately. Do NOT emit a single mixed
// "TOTAL PASSED ASSERTIONS" / "security assertions" headline.
console.log(`SECURITY-SUITE CHECKS PASSED     : ${securityChecks}  (from security suites; each is a distinct security check/assertion)`);
console.log(`BENCHMARK-LOOP ITERATIONS PASSED : ${benchmarkIterations}  (performance/property loop counts — NOT distinct security assertions)`);
console.log(`TOTAL FAILED                     : ${totalFailed}`);
console.log('NOTE: the two categories above are intentionally NOT summed. The retired');
console.log('      single "security assertions" total (MZ-TQ-002) conflated them.');
console.log('      Authoritative breakdown: MUVLK_TEST_ASSURANCE_CLASSIFICATION.md');
console.log('============================================================\n');

if (totalFailed > 0) {
  console.error('VERIFICATION GATE FAILED: Some suites failed!');
  process.exit(1);
} else {
  console.log('ALL SUITES VERIFIED: ZERO REGRESSIONS (see category breakdown above).');
}
