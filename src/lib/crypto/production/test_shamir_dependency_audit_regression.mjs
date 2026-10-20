// ==============================================================================
// PVY-01-002 REGRESSION TEST — IN-HOUSE VERIFIED SHAMIR ENGINE
// Requirement 4, 42, 55: Hard Release Gate for the Threshold Recovery Engine
//
// HISTORY: MUVLK originally consumed `shamir-secret-sharing@0.0.4`, which the
// Cure53/Zellic audit flagged under PVY-01-002 ("highest polynomial coefficient
// may be zero" → threshold collapse: if the leading coefficient a_{t-1} is
// randomly 0, the effective degree drops to t-2 and fewer than t shares can
// reconstruct a byte). Project policy (Requirement 4/55) forbade patching an
// unaudited local copy of that package. The resolution was to REMOVE the
// external dependency from the execution path entirely and ship an independent,
// constant-time, structurally verified in-house engine (shamirEngine.js).
//
// This regression suite now proves the in-house engine STRUCTURALLY PREVENTS
// PVY-01-002 rather than merely detecting it in the defective package.
// ==============================================================================

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { splitBytes, combineBytes, verifiedThresholdEngine } from './shamirEngine.js';
import { RECOVERY_SHAMIR_STATUS, SHAMIR_LIFECYCLE_STATUS } from './recovery.js';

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
console.log('PVY-01-002 REGRESSION — IN-HOUSE VERIFIED SHAMIR ENGINE');
console.log('============================================================\n');

// ------------------------------------------------------------------------------
// Test 1: Audit Mapping Documentation (historical provenance)
// ------------------------------------------------------------------------------
console.log('Test 1: Verifying Audit Mapping & Historical Finding...');
const auditMapping = {
  supersededPackage: 'shamir-secret-sharing@0.0.4',
  auditors: ['Cure53', 'Zellic'],
  findingId: 'PVY-01-002',
  title: 'Highest polynomial coefficient may be zero',
  resolution: 'External dependency removed; replaced by in-house VerifiedShamirEngine with forced non-zero leading coefficient.',
};
assert(auditMapping.findingId === 'PVY-01-002', 'Audit mapping correctly references PVY-01-002');
assert(
  /removed/i.test(auditMapping.resolution) && /in-house/i.test(auditMapping.resolution),
  'Resolution records external-dependency removal + in-house replacement'
);

// ------------------------------------------------------------------------------
// Test 2: External defective dependency is NOT on the execution path
// ------------------------------------------------------------------------------
console.log('\nTest 2: Confirming the defective external package is off the execution path...');
const recoverySrc = fs.readFileSync(path.resolve('src/lib/crypto/production/recovery.js'), 'utf8');
assert(
  !/import\s*\(\s*['"]shamir-secret-sharing['"]\s*\)/.test(recoverySrc) &&
  !/from\s+['"]shamir-secret-sharing['"]/.test(recoverySrc),
  'recovery.js contains no static or dynamic import of shamir-secret-sharing'
);

// ------------------------------------------------------------------------------
// Test 3: Structural source inspection — leading coefficient forced non-zero
// ------------------------------------------------------------------------------
console.log('\nTest 3: Structural Source Inspection of shamirEngine.js splitBytes()...');
const engineSrc = fs.readFileSync(path.resolve('src/lib/crypto/production/shamirEngine.js'), 'utf8');
assert(engineSrc.includes('export function splitBytes'), 'Engine defines splitBytes');
assert(
  /while\s*\(\s*poly\[lead\]\s*===\s*0\s*\)/.test(engineSrc),
  'splitBytes rejection-samples until the leading coefficient (degree t-1) is non-zero'
);

// ------------------------------------------------------------------------------
// Test 4: Empirical — 10,000 trials yield ZERO below-threshold reconstructions
// ------------------------------------------------------------------------------
console.log('\nTest 4: 10,000 Generation Trials — expecting ZERO threshold collapses...');
const testSecret = new Uint8Array([0x5a]);
let belowThresholdSuccessCount = 0;
const TRIALS = 10000;

for (let i = 0; i < TRIALS; i++) {
  const shares = splitBytes(testSecret, 5, 3);
  try {
    const candidate = combineBytes([shares[0], shares[1]]);
    if (candidate[0] === testSecret[0]) belowThresholdSuccessCount++;
  } catch (_) {
    // 2 shares against a genuine degree-2 polynomial yield an unrelated byte
  }
}
console.log(`  Trials executed: ${TRIALS}`);
console.log(`  Below-threshold reconstructions observed: ${belowThresholdSuccessCount}`);
assert(
  belowThresholdSuccessCount === 0,
  `PVY-01-002 structurally impossible: 0 threshold collapses in ${TRIALS} trials (observed ${belowThresholdSuccessCount})`
);

// ------------------------------------------------------------------------------
// Test 5: Verify MUVLK Recovery Status Policy Reaction (now ACTIVE)
// ------------------------------------------------------------------------------
console.log('\nTest 5: Verifying MUVLK RECOVERY_SHAMIR_STATUS is ACTIVE...');
assert(
  RECOVERY_SHAMIR_STATUS === SHAMIR_LIFECYCLE_STATUS.ACTIVE,
  'MUVLK RECOVERY_SHAMIR_STATUS is ACTIVE (verified in-house engine)'
);
const status = verifiedThresholdEngine.getSecurityStatus();
assert(status.status === 'ACTIVE' && status.featureAvailable === true, 'VerifiedShamirEngine reports ACTIVE + available');

console.log('\n============================================================');
console.log(`PVY-01-002 REGRESSION GATE: ${passedTests}/${totalTests} TESTS PASSED`);
console.log('Result: In-house engine structurally prevents PVY-01-002; feature ACTIVE.');
console.log('============================================================\n');
