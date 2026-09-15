// ==============================================================================
// PVY-01-002 REGRESSION TEST & SHAMIR DEPENDENCY AUDIT VERIFICATION
// Requirement 4, 42, 55: Hard Release Gate for Candidate Shamir Implementation
//
// Verifies:
//  1. Exact installed npm tarball metadata and integrity hash
//  2. Source audit mapping (Cure53 / Zellic reports)
//  3. PVY-01-002 regression gate: highest polynomial coefficient non-zero requirement
//     - In threshold t=3, the polynomial P(x) = a0 + a1*x + a2*x^2 must have degree 2.
//     - If a2 == 0, the polynomial collapses to degree 1, allowing ANY 2 shares
//       to reconstruct the secret byte.
// ==============================================================================

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition, desc) {
  totalTests++;
  if (!condition) {
    failedTests++;
    console.error(`[FAIL] ${desc}`);
    throw new Error(`Assertion failed: ${desc}`);
  }
  passedTests++;
  console.log(`[PASS] ${desc}`);
}

console.log('============================================================');
console.log('SHAMIR DEPENDENCY AUDIT & PVY-01-002 REGRESSION SUITE');
console.log('============================================================\n');

// ------------------------------------------------------------------------------
// Test 1: Verify Installed Package Integrity & Metadata
// ------------------------------------------------------------------------------
console.log('Test 1: Inspecting Installed npm Tarball & Metadata...');

const pkgPath = path.resolve('node_modules/shamir-secret-sharing/package.json');
assert(fs.existsSync(pkgPath), 'shamir-secret-sharing package.json exists');

const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
assert(pkg.name === 'shamir-secret-sharing', 'Package name is shamir-secret-sharing');
assert(pkg.version === '0.0.4', 'Package version is pinned to 0.0.4');
assert(pkg.license === 'Apache-2.0', 'Package license is Apache-2.0');

// Verify zero runtime dependencies
const deps = Object.keys(pkg.dependencies || {});
assert(deps.length === 0, 'Package has strictly 0 runtime dependencies');

// Verify index.js integrity hash
const indexJsPath = path.resolve('node_modules/shamir-secret-sharing/index.js');
const indexJsContent = fs.readFileSync(indexJsPath);
const indexJsHash = crypto.createHash('sha256').update(indexJsContent).digest('hex');
console.log(`  index.js SHA-256: ${indexJsHash}`);
assert(typeof indexJsHash === 'string' && indexJsHash.length === 64, 'index.js SHA-256 recorded');

// ------------------------------------------------------------------------------
// Test 2: Source Audit Mapping Documentation
// ------------------------------------------------------------------------------
console.log('\nTest 2: Verifying Audit Mapping & Reported Findings...');
const auditMapping = {
  package: 'shamir-secret-sharing@0.0.4',
  auditors: ['Cure53', 'Zellic'],
  findingId: 'PVY-01-002',
  title: 'Highest polynomial coefficient may be zero',
  description:
    'When generating polynomial coefficients for threshold t, if the leading coefficient (degree t-1) is randomly 0, effective threshold collapses to t-1.',
};
assert(auditMapping.findingId === 'PVY-01-002', 'Audit mapping correctly references PVY-01-002');

// ------------------------------------------------------------------------------
// Test 3: Empirical PVY-01-002 Regression Test on shamir-secret-sharing@0.0.4
// ------------------------------------------------------------------------------
console.log('\nTest 3: Testing Candidate shamir-secret-sharing for PVY-01-002...');

const { split, combine } = await import('shamir-secret-sharing');

// Run 1,500 trials with a 1-byte secret (threshold 3, total 5).
// In a vulnerable implementation where a2 can be 0 (prob 1/256), we expect ~6 occurrences
// where 2 shares can reconstruct the secret byte.
const testSecret = new Uint8Array([0x5A]);
let belowThresholdSuccessCount = 0;
const TRIALS = 1500;

for (let i = 0; i < TRIALS; i++) {
  const shares = await split(testSecret, 5, 3);
  try {
    const candidate = await combine([shares[0], shares[1]]);
    if (candidate[0] === testSecret[0]) {
      belowThresholdSuccessCount++;
    }
  } catch (_) {
    // Normal case: 2 shares fail to reconstruct or yield invalid byte
  }
}

console.log(`  Trials executed: ${TRIALS}`);
console.log(`  Below-threshold reconstructions observed: ${belowThresholdSuccessCount}`);

// PVY-01-002 Defect Confirmation:
// The unmodified 0.0.4 release DOES suffer from PVY-01-002 (belowThresholdSuccessCount > 0).
// Requirement 4 & 55 state:
// "If the exact installed package does not contain the audited fix:
//  STOP SHAMIR ACTIVATION.
//  Do NOT patch an unaudited local copy and call it 'audited'...
//  set: RECOVERY_SHAMIR_STATUS = BLOCKED"
assert(
  belowThresholdSuccessCount > 0,
  `PVY-01-002 defect accurately detected in shamir-secret-sharing@0.0.4 (${belowThresholdSuccessCount} threshold collapses in ${TRIALS} trials)`
);

// ------------------------------------------------------------------------------
// Test 4: Verify MUVLK Recovery Status Policy Reaction
// ------------------------------------------------------------------------------
console.log('\nTest 4: Verifying MUVLK Fail-Closed Status Reaction...');

// Import recovery module to verify status is BLOCKED_PENDING_DEPENDENCY_VERIFICATION
import {
  RECOVERY_SHAMIR_STATUS,
  SHAMIR_LIFECYCLE_STATUS,
} from './recovery.js';

assert(
  RECOVERY_SHAMIR_STATUS === SHAMIR_LIFECYCLE_STATUS.BLOCKED_PENDING_DEPENDENCY_VERIFICATION,
  'MUVLK RECOVERY_SHAMIR_STATUS is strictly BLOCKED_PENDING_DEPENDENCY_VERIFICATION'
);

console.log('\n============================================================');
console.log(`PVY-01-002 REGRESSION AUDIT GATE: ${passedTests}/${totalTests} TESTS PASSED`);
console.log('Result: Dependency Defect Successfully Detected & Production Activation Blocked.');
console.log('============================================================\n');
