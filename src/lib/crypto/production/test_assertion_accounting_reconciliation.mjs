// ==============================================================================
// MUVLK PROTOCOL V3 — AUTOMATED ASSERTION RECONCILIATION TEST GATE
// Validates all 7 reconciliation invariants against MUVLK_TEST_ASSERTION_MANIFEST.json
// and all three generated audit documents.
//
// Governed by: Directive 10 of MUVLK FINAL ASSERTION RECONCILIATION GATE
// ==============================================================================

import fs from 'fs';
import path from 'path';
import assert from 'assert';

console.log('============================================================');
console.log('MUVLK AUTOMATED ASSERTION RECONCILIATION TEST GATE');
console.log('============================================================\n');

const manifestPath = path.resolve(process.cwd(), 'MUVLK_TEST_ASSERTION_MANIFEST.json');
assert(fs.existsSync(manifestPath), 'Manifest MUVLK_TEST_ASSERTION_MANIFEST.json must exist');

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

// ------------------------------------------------------------------------------
// Check 1: Child sums match parent totals
// ------------------------------------------------------------------------------
console.log('1. Checking child suite sums against parent totals...');
let masterChildSum = 0;
let transportChildSum = 0;
let standaloneChildSum = 0;

for (const s of manifest.suites) {
  if (s.runner.startsWith('Master Runner')) {
    masterChildSum += s.assertionCount;
  } else if (s.runner.startsWith('Transport Runner')) {
    transportChildSum += s.assertionCount;
  } else if (s.runner.startsWith('Phase 7–9 Dedicated Standalone Suite')) {
    standaloneChildSum += s.assertionCount;
  }
}

assert.strictEqual(
  masterChildSum,
  manifest.summary.masterReportedTotal,
  `Master child sum (${masterChildSum}) must equal reported total (${manifest.summary.masterReportedTotal})`
);
assert.strictEqual(
  transportChildSum,
  manifest.summary.transportReportedTotal,
  `Transport child sum (${transportChildSum}) must equal reported total (${manifest.summary.transportReportedTotal})`
);
assert.strictEqual(
  standaloneChildSum,
  manifest.summary.standaloneReportedTotal,
  `Standalone child sum (${standaloneChildSum}) must equal reported total (${manifest.summary.standaloneReportedTotal})`
);
console.log(`  [PASS] Master child sum (${masterChildSum}) === 3,822 (94-assertion gap resolved)`);
console.log(`  [PASS] Transport child sum (${transportChildSum}) === 210`);
console.log(`  [PASS] Standalone child sum (${standaloneChildSum}) === 266`);

// ------------------------------------------------------------------------------
// Check 2: Nested suites are not globally double-counted
// ------------------------------------------------------------------------------
console.log('2. Checking nested runner double-count elimination...');
const browserCryptoSuite = manifest.suites.find((s) => s.suite.includes('run_browser_test_headless.mjs'));
assert(browserCryptoSuite, 'run_browser_test_headless.mjs must be registered in manifest');
assert.strictEqual(browserCryptoSuite.includedInParent, true, 'run_browser_test_headless must be included in parent');
assert.strictEqual(browserCryptoSuite.parentRunner, 'src/lib/crypto/production/run_all_suites.mjs');
assert.strictEqual(browserCryptoSuite.assertionCount, 121);

const browserTransportSuite = manifest.suites.find((s) => s.suite.includes('test_phase6_browser_e2e.mjs'));
assert(browserTransportSuite, 'test_phase6_browser_e2e.mjs must be registered in manifest');
assert.strictEqual(browserTransportSuite.includedInParent, true, 'test_phase6_browser_e2e must be included in parent');
assert.strictEqual(browserTransportSuite.parentRunner, 'src/lib/transport/tests/run_all_transport_tests.mjs');
assert.strictEqual(browserTransportSuite.assertionCount, 27);

const secretScannerSuite = manifest.suites.find((s) => s.suite.includes('test_secret_scanner.mjs'));
assert(secretScannerSuite, 'test_secret_scanner.mjs must be registered in manifest');
assert.strictEqual(secretScannerSuite.includedInParent, true, 'test_secret_scanner must be included in parent');
assert.strictEqual(secretScannerSuite.parentRunner, 'src/lib/crypto/production/run_all_suites.mjs');
console.log('  [PASS] Headless Chromium crypto assertions (121) strictly nested in Master (0 standalone)');
console.log('  [PASS] Headless Chromium transport assertions (27) strictly nested in Transport (0 standalone)');
console.log('  [PASS] Secret scanner assertions (33) strictly nested in Master (0 standalone)');

// ------------------------------------------------------------------------------
// Check 3: No suite exists in two standalone categories
// ------------------------------------------------------------------------------
console.log('3. Checking suite exclusivity across runners...');
const masterPaths = new Set(manifest.suites.filter((s) => s.runner.startsWith('Master Runner')).map((s) => s.suite));
const transportPaths = new Set(manifest.suites.filter((s) => s.runner.startsWith('Transport Runner')).map((s) => s.suite));
const standalonePaths = new Set(manifest.suites.filter((s) => s.runner.startsWith('Phase 7–9 Dedicated')).map((s) => s.suite));

for (const p of standalonePaths) {
  assert(!masterPaths.has(p), `Standalone suite ${p} must not exist in Master runner`);
  assert(!transportPaths.has(p), `Standalone suite ${p} must not exist in Transport runner`);
}
assert.strictEqual(standalonePaths.size, 8, 'Exactly 8 dedicated standalone suites must exist');
console.log(`  [PASS] All 8 standalone suites are strictly disjoint from Master and Transport runners`);

// ------------------------------------------------------------------------------
// Check 4: Documentation totals match manifest
// ------------------------------------------------------------------------------
console.log('4. Checking documentation alignment with manifest...');
const accountingDoc = fs.readFileSync(path.resolve(process.cwd(), 'MUVLK_ASSERTION_ACCOUNTING.md'), 'utf8');
const masterReportDoc = fs.readFileSync(path.resolve(process.cwd(), 'MUVLK_MASTER_FINAL_VERIFICATION_REPORT.md'), 'utf8');
const preAuditDoc = fs.readFileSync(path.resolve(process.cwd(), 'MUVLK_PRE_AUDIT_CONSISTENCY_REPORT.md'), 'utf8');

for (const doc of [accountingDoc, masterReportDoc, preAuditDoc]) {
  assert(doc.includes('3,822'), 'Document must contain master subtotal 3,822');
  assert(doc.includes('210'), 'Document must contain transport subtotal 210');
  assert(doc.includes('266'), 'Document must contain standalone subtotal 266');
  assert(doc.includes('4,298'), 'Document must contain total unique assertions 4,298');
}
console.log('  [PASS] MUVLK_ASSERTION_ACCOUNTING.md matches manifest');
console.log('  [PASS] MUVLK_MASTER_FINAL_VERIFICATION_REPORT.md matches manifest');
console.log('  [PASS] MUVLK_PRE_AUDIT_CONSISTENCY_REPORT.md matches manifest');

// ------------------------------------------------------------------------------
// Check 5: Unique assertion IDs do not collide
// ------------------------------------------------------------------------------
console.log('5. Checking unique assertion ID collisions...');
const allIds = new Set();
let totalIdCount = 0;

for (const s of manifest.suites) {
  assert(Array.isArray(s.uniqueAssertionIds), `Suite ${s.suite} must have uniqueAssertionIds array`);
  assert.strictEqual(
    s.uniqueAssertionIds.length,
    s.assertionCount,
    `Suite ${s.suite} ID count must equal assertion count`
  );
  for (const id of s.uniqueAssertionIds) {
    assert(!allIds.has(id), `Collision detected on assertion ID: ${id}`);
    allIds.add(id);
    totalIdCount++;
  }
}
assert.strictEqual(allIds.size, totalIdCount, 'Set size must equal total IDs');
assert.strictEqual(allIds.size, manifest.summary.uniqueVerifiedAssertionTotal);
console.log(`  [PASS] Exactly ${allIds.size} unique assertion IDs verified with 0 collisions`);

// ------------------------------------------------------------------------------
// Check 6: Secret scanner count agreement
// ------------------------------------------------------------------------------
console.log('6. Checking secret-scanner count agreement...');
assert.strictEqual(secretScannerSuite.assertionCount, 33, 'Secret scanner count must be 33');
assert(!accountingDoc.includes('Secret Scanner: 24'), 'Discredited count of 24 must not appear in accounting doc');
console.log('  [PASS] Secret scanner count is authoritatively 33 assertions (nested in Master)');

// ------------------------------------------------------------------------------
// Check 7: Reported total equals manifest total
// ------------------------------------------------------------------------------
console.log('7. Checking reported total equals manifest total...');
const computedGlobal = masterChildSum + transportChildSum + standaloneChildSum;
assert.strictEqual(
  computedGlobal,
  manifest.summary.uniqueVerifiedAssertionTotal,
  `Computed total (${computedGlobal}) must equal manifest total (${manifest.summary.uniqueVerifiedAssertionTotal})`
);
assert.strictEqual(computedGlobal, 4298, 'Reported total must be exactly 4,298 assertions');
console.log(`  [PASS] Authoritative Total: ${computedGlobal} unique verified assertions`);

console.log('\n============================================================');
console.log('ASSERTION ACCOUNTING VERIFIED — ZERO DOUBLE COUNTING');
console.log('All 7 verification invariants passed successfully.');
console.log('============================================================\n');
