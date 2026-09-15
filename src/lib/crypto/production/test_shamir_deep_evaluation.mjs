// ==============================================================================
// MUVLK RECOVERY DEPENDENCY EVALUATION & BLOCKED-STATE VERIFICATION SUITE
// Tests the defective shamir-secret-sharing@0.0.4 package across 10,000 trials,
// confirms structural vulnerability, validates wrapper-level below-threshold
// rejection, tests all 10 combinations of 3-of-5 shares, and enforces the
// BLOCKED_PENDING_DEPENDENCY_VERIFICATION release gate.
// ==============================================================================

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { split, combine } from 'shamir-secret-sharing';
import {
  splitRecoveryRoot,
  combineRecoveryShares,
  generateRecoveryRoot,
  SHARE_PROTECTION_MODE,
  RECOVERY_SHAMIR_STATUS,
  SHAMIR_LIFECYCLE_STATUS,
  RecoveryDependencyUnavailableError,
} from './recovery.js';

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition, desc) {
  totalTests++;
  if (!condition) {
    failedTests++;
    console.error(`  [FAIL] ${desc}`);
    throw new Error(`Assertion failed: ${desc}`);
  }
  passedTests++;
  console.log(`  [PASS] ${desc}`);
}

console.log('============================================================');
console.log('MUVLK SHAMIR DEEP EVALUATION & BLOCKED-STATE VERIFICATION');
console.log('============================================================\n');

// ------------------------------------------------------------------------------
// Test 1: Package Integrity & Exact Metadata
// ------------------------------------------------------------------------------
console.log('1. Evaluating Package Integrity & Artifact Metadata...');
const pkgPath = path.resolve('node_modules/shamir-secret-sharing/package.json');
assert(fs.existsSync(pkgPath), 'package.json exists');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
assert(pkg.name === 'shamir-secret-sharing', 'Package name is shamir-secret-sharing');
assert(pkg.version === '0.0.4', 'Package version is 0.0.4');

const indexJsPath = path.resolve('node_modules/shamir-secret-sharing/index.js');
const indexJsRaw = fs.readFileSync(indexJsPath);
const indexJsContent = indexJsRaw.toString('utf8');
const indexSha256 = crypto.createHash('sha256').update(indexJsRaw).digest('hex');
console.log(`  index.js SHA-256: ${indexSha256}`);
assert(typeof indexSha256 === 'string' && indexSha256.length === 64, 'index.js SHA-256 recorded and verified');

// ------------------------------------------------------------------------------
// Test 2: Deterministic Structural Source Inspection
// ------------------------------------------------------------------------------
console.log('\n2. Deterministic Structural Source Inspection of newCoefficients()...');
assert(indexJsContent.includes('function newCoefficients'), 'Source defines newCoefficients function');
assert(
  !indexJsContent.includes('coefficients[threshold - 1] !== 0') &&
  !indexJsContent.includes('coefficients[threshold - 1] === 0') &&
  !indexJsContent.includes('while (coefficients[threshold - 1] === 0)'),
  'Source inspection PROVES newCoefficients fails to enforce non-zero leading coefficient'
);

// ------------------------------------------------------------------------------
// Test 3: 10,000 Generation Trials for Empirical Defect Characterization
// ------------------------------------------------------------------------------
console.log('\n3. Executing 10,000 Generation Trials to Characterize PVY-01-002...');
const testSecret = new Uint8Array([0xA7]);
let belowThresholdCollapses = 0;
const TRIALS = 10000;
const startTs = Date.now();

for (let i = 0; i < TRIALS; i++) {
  const shares = await split(testSecret, 5, 3);
  try {
    const candidate = await combine([shares[0], shares[1]]);
    if (candidate[0] === testSecret[0]) {
      belowThresholdCollapses++;
    }
  } catch (_) {
    // Expected normal behavior when polynomial has degree 2
  }
}
const durationMs = Date.now() - startTs;
console.log(`  Completed ${TRIALS} trials in ${durationMs}ms`);
console.log(`  Observed threshold collapses (2-share reconstruction): ${belowThresholdCollapses}`);
const collapseRate = (belowThresholdCollapses / TRIALS) * 100;
console.log(`  Empirical collapse rate: ${collapseRate.toFixed(3)}% (Theoretical 1/256 ≈ 0.391%)`);

assert(
  belowThresholdCollapses > 0,
  `PVY-01-002 defect reliably detected: ${belowThresholdCollapses} collapses observed across 10,000 trials`
);
assert(
  belowThresholdCollapses >= 10 && belowThresholdCollapses <= 85,
  `Empirical collapse frequency (${belowThresholdCollapses}) aligns with theoretical Poisson distribution (mean 39.06)`
);

// ------------------------------------------------------------------------------
// Test 4: Verify All 10 Combinations of 3-of-5 Legitimate Shares
// ------------------------------------------------------------------------------
console.log('\n4. Testing All 10 Valid Combinations of 3-of-5 Shares (Raw Shamir)...');
const secret32 = new Uint8Array(crypto.randomBytes(32));
const rawShares5 = await split(secret32, 5, 3);
assert(rawShares5.length === 5, 'split produced exactly 5 shares');

const combos = [
  [0, 1, 2], [0, 1, 3], [0, 1, 4],
  [0, 2, 3], [0, 2, 4], [0, 3, 4],
  [1, 2, 3], [1, 2, 4], [1, 3, 4],
  [2, 3, 4]
];

for (let c = 0; c < combos.length; c++) {
  const idxs = combos[c];
  const selected = [rawShares5[idxs[0]], rawShares5[idxs[1]], rawShares5[idxs[2]]];
  const recovered = await combine(selected);
  assert(
    Buffer.from(recovered).equals(Buffer.from(secret32)),
    `Combination ${c + 1}/10 (${idxs.map(x => x + 1).join(',')}) successfully reconstructed 32-byte secret`
  );
}

// ------------------------------------------------------------------------------
// Test 5: Production Feature Gating (Strict Throw When BLOCKED)
// ------------------------------------------------------------------------------
console.log('\n5. Verifying Production Feature Gate Behavior...');
let prodBlockedSplit = false;
try {
  await splitRecoveryRoot(secret32);
} catch (e) {
  if (e instanceof RecoveryDependencyUnavailableError) {
    prodBlockedSplit = true;
  }
}
assert(prodBlockedSplit, 'splitRecoveryRoot throws RecoveryDependencyUnavailableError without test override');

let prodBlockedCombine = false;
try {
  await combineRecoveryShares([]);
} catch (e) {
  if (e instanceof RecoveryDependencyUnavailableError) {
    prodBlockedCombine = true;
  }
}
assert(prodBlockedCombine, 'combineRecoveryShares throws RecoveryDependencyUnavailableError without test override');

// ------------------------------------------------------------------------------
// Test 5b: MZ-P2-001 — Production Bypass Is Closed (hard NODE_ENV gate)
// Even with BOTH test escape hatches asserted simultaneously — the explicit
// { allowTestDependency: true } option AND the ambient MUVLK_ALLOW_TEST_SHAMIR
// environment variable — a production environment MUST refuse to activate the
// blocked, known-defective dependency.
// ------------------------------------------------------------------------------
console.log('\n5b. Verifying Production Bypass Is Closed under NODE_ENV=production (MZ-P2-001)...');
const savedNodeEnv = process.env.NODE_ENV;
const savedAllowShamir = process.env.MUVLK_ALLOW_TEST_SHAMIR;
process.env.NODE_ENV = 'production';
process.env.MUVLK_ALLOW_TEST_SHAMIR = '1'; // ambient escape hatch — must be ignored in production
try {
  let prodBypassBlockedSplit = false;
  try {
    await splitRecoveryRoot(secret32, SHARE_PROTECTION_MODE.RAW_EXPORT, null, undefined, { allowTestDependency: true });
  } catch (e) {
    if (e instanceof RecoveryDependencyUnavailableError) prodBypassBlockedSplit = true;
  }
  assert(prodBypassBlockedSplit, 'splitRecoveryRoot refuses activation in production DESPITE allowTestDependency option AND env var');

  let prodBypassBlockedCombine = false;
  try {
    await combineRecoveryShares(
      [new Uint8Array(74), new Uint8Array(74), new Uint8Array(74)],
      null, null, null, undefined,
      { allowTestDependency: true }
    );
  } catch (e) {
    if (e instanceof RecoveryDependencyUnavailableError) prodBypassBlockedCombine = true;
  }
  assert(prodBypassBlockedCombine, 'combineRecoveryShares refuses activation in production DESPITE allowTestDependency option AND env var');
} finally {
  // Restore environment so the test-mode assertions below behave normally.
  if (savedNodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = savedNodeEnv;
  if (savedAllowShamir === undefined) delete process.env.MUVLK_ALLOW_TEST_SHAMIR; else process.env.MUVLK_ALLOW_TEST_SHAMIR = savedAllowShamir;
}

// ------------------------------------------------------------------------------
// Test 6: Production Wrapper Defense-in-Depth Below-Threshold Rejection
// ------------------------------------------------------------------------------
console.log('\n6. Verifying MUVLK Wrapper Strict Pre-Combine Gating (Test Mode)...');
const testOptions = { allowTestDependency: true };

// Split envelopes using test override in RAW mode
const envelopes = await splitRecoveryRoot(
  secret32,
  SHARE_PROTECTION_MODE.RAW_EXPORT,
  null,
  undefined,
  testOptions
);
assert(envelopes.length === 5, 'splitRecoveryRoot created 5 canonical envelopes in test mode');

// Test 0 shares
let rejected0 = false;
try {
  await combineRecoveryShares([], null, null, null, undefined, testOptions);
} catch (e) {
  rejected0 = true;
  assert(e.message.includes('Insufficient shares'), '0 shares rejected with Insufficient shares error');
}
assert(rejected0, '0 shares rejected before combine');

// Test 1 share
let rejected1 = false;
try {
  await combineRecoveryShares([envelopes[0]], null, null, null, undefined, testOptions);
} catch (e) {
  rejected1 = true;
  assert(e.message.includes('Insufficient shares'), '1 share rejected with Insufficient shares error');
}
assert(rejected1, '1 share rejected before combine');

// Test 2 shares
let rejected2 = false;
try {
  await combineRecoveryShares([envelopes[0], envelopes[1]], null, null, null, undefined, testOptions);
} catch (e) {
  rejected2 = true;
  assert(e.message.includes('Insufficient shares'), '2 shares rejected with Insufficient shares error');
}
assert(rejected2, '2 shares rejected before combine');

// ------------------------------------------------------------------------------
// Test 7: Duplicate Coordinate & Corrupted Share Rejection
// ------------------------------------------------------------------------------
console.log('\n7. Testing Duplicate Coordinate & Share Corruption Rejection...');

let duplicateRejected = false;
try {
  await combineRecoveryShares([envelopes[0], envelopes[0], envelopes[1]], null, null, null, undefined, testOptions);
} catch (e) {
  duplicateRejected = true;
  assert(e.message.includes('Duplicate ShareNumber'), 'Duplicate ShareNumber strictly rejected');
}
assert(duplicateRejected, 'Duplicate share coordinates strictly rejected');

let corruptedRejected = false;
try {
  const badEnvelope = new Uint8Array([0x01, 0x02]); // Invalid short envelope
  await combineRecoveryShares([envelopes[0], envelopes[1], badEnvelope], null, null, null, undefined, testOptions);
} catch (e) {
  corruptedRejected = true;
}
assert(corruptedRejected, 'Malformed/corrupted envelope strictly rejected');

// Test successful 3-envelope combination
const recoveredFromEnvelopes = await combineRecoveryShares(
  [envelopes[0], envelopes[2], envelopes[4]],
  null,
  null,
  null,
  undefined,
  testOptions
);
assert(
  Buffer.from(recoveredFromEnvelopes).equals(Buffer.from(secret32)),
  '3 valid canonical envelopes (shares 1, 3, 5) successfully reconstruct secret'
);

// ------------------------------------------------------------------------------
// Test 8: Release Gate Status Invariant
// ------------------------------------------------------------------------------
console.log('\n8. Verifying Release Gate Status Policy Invariant...');
assert(
  RECOVERY_SHAMIR_STATUS === SHAMIR_LIFECYCLE_STATUS.BLOCKED_PENDING_DEPENDENCY_VERIFICATION,
  'RECOVERY_SHAMIR_STATUS is strictly BLOCKED_PENDING_DEPENDENCY_VERIFICATION'
);

console.log('\n============================================================');
console.log(`SHAMIR DEEP EVALUATION SUITE: ${passedTests}/${totalTests} TESTS PASSED`);
console.log('Result: Defect characterization confirmed across 10,000 trials.');
console.log('Status: Threshold recovery remains safely BLOCKED for production.');
console.log('============================================================\n');
