// ==============================================================================
// MUVLK PROTOCOL V3 — RECOVERY ADVERSARIAL TEST SUITE
// Requirement 41 & 15: Full Adversarial Gate for 3-of-5 Recovery Root Architecture
// ==============================================================================

import {
  generateRecoveryRoot,
  splitRecoveryRoot,
  combineRecoveryShares,
  parseShareEnvelope,
  deriveRecoveryVerifier,
  authenticateRecoveryRoot,
  rotateRecoveryShares,
  rotateRecoveryRoot,
  exportShareBase64,
  importShareBase64,
  SHARE_PROTECTION_MODE,
  RECOVERY_MAGIC,
  __MUVLK_SHAMIR_COMBINE_CALLS__,
  resetShamirCallCounter,
  RecoveryDependencyUnavailableError,
  assertRecoveryShamirAvailable,
} from './recovery.js';
import { TripleRatchetSession, TR_PROTOCOL_INFO } from './tripleRatchet.js';
import { generateIdentity } from './identity.js';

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

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let c = 0;
  for (let i = 0; i < a.length; i++) {
    c |= a[i] ^ b[i];
  }
  return c === 0;
}

console.log('============================================================');
console.log('MUVLK PROTOCOL V3: RECOVERY ADVERSARIAL TEST SUITE');
console.log('============================================================\n');

// ------------------------------------------------------------------------------
// Test 0: Production Feature Gate is ACTIVE (Requirements 2 & 20)
// The verified in-house engine activates the feature, so the production path
// must SUCCEED with no environment override.
// ------------------------------------------------------------------------------
console.log('Test 0: Production Feature Gate is ACTIVE (in-house verified engine)...');

const root0 = generateRecoveryRoot();
delete process.env.MUVLK_ALLOW_TEST_SHAMIR;

assert(assertRecoveryShamirAvailable() === true, 'assertRecoveryShamirAvailable() returns true (ACTIVE)');

let prodSplitOk = false;
let prodShares0;
try {
  prodShares0 = await splitRecoveryRoot(root0, SHARE_PROTECTION_MODE.RAW_EXPORT, null);
  prodSplitOk = Array.isArray(prodShares0) && prodShares0.length === 5;
} catch (_) {
  prodSplitOk = false;
}
assert(prodSplitOk, 'splitRecoveryRoot succeeds on the production path (no override needed)');

let prodCombineOk = false;
try {
  const rec = await combineRecoveryShares([prodShares0[0], prodShares0[1], prodShares0[2]]);
  prodCombineOk = constantTimeEqual(rec, root0);
} catch (_) {
  prodCombineOk = false;
}
assert(prodCombineOk, 'combineRecoveryShares reconstructs the root on the production path');

// Remaining adversarial & format tests run identically; no escape hatch required.

// ------------------------------------------------------------------------------
// Test 1: Generate 5 Shares & Reconstruct All 10 3-of-5 Combinations (TEST-ONLY)
// ------------------------------------------------------------------------------
console.log('\nTest 1: Generating 5 shares and testing all 10 3-share combinations (Test Harness)...');

const root1 = generateRecoveryRoot();
assert(root1 instanceof Uint8Array && root1.length === 32, 'RecoveryRoot is 32 CSPRNG bytes');

const passphrase = 'Ultra-Secure-Phase5-Passphrase-2026!';
const verifierContext = new Uint8Array([
  0, 1, // RecoveryVersion 1
  ...new Uint8Array(16).fill(0xaa), // RecoveryID
  ...new Uint8Array(16).fill(0xbb), // VaultID
  ...new Uint8Array(32).fill(0xcc), // IdentityFingerprint
]);
const expectedVerifierTag = deriveRecoveryVerifier(root1, verifierContext);

const shares = await splitRecoveryRoot(
  root1,
  SHARE_PROTECTION_MODE.PASSPHRASE_ENCRYPTED,
  passphrase
);

assert(shares.length === 5, 'Generated exactly 5 share envelopes');

// Parse and inspect envelopes
for (let i = 0; i < 5; i++) {
  const parsed = parseShareEnvelope(shares[i]);
  assert(parsed.shareNumber === i + 1, `Share #${i + 1} has correct ShareNumber`);
  assert(parsed.shamirX > 0 && parsed.shamirX <= 255, `Share #${i + 1} has non-zero ShamirX (${parsed.shamirX})`);
  assert(parsed.threshold === 3, `Share #${i + 1} threshold is 3`);
  assert(parsed.totalShares === 5, `Share #${i + 1} totalShares is 5`);
}

// Generate all 10 combinations of 3 from 5
const combinations = [];
for (let i = 0; i < 5; i++) {
  for (let j = i + 1; j < 5; j++) {
    for (let k = j + 1; k < 5; k++) {
      combinations.push([i, j, k]);
    }
  }
}
assert(combinations.length === 10, 'Generated all 10 valid 3-of-5 combinations');

let comboCount = 0;
for (const [i, j, k] of combinations) {
  comboCount++;
  const subset = [shares[i], shares[j], shares[k]];
  const recovered = await combineRecoveryShares(
    subset,
    passphrase,
    verifierContext,
    expectedVerifierTag
  );
  assert(
    constantTimeEqual(recovered, root1),
    `Combination ${comboCount}/10 [shares ${i + 1}, ${j + 1}, ${k + 1}] reconstructed exact RecoveryRoot`
  );
}

// ------------------------------------------------------------------------------
// Test 2: MUVLK Wrapper Enforces >=3 Shares (All 10 2-share combos rejected)
// ------------------------------------------------------------------------------
console.log('\nTest 2: Testing Wrapper Below-Threshold Rejection (0, 1, 2 shares)...');

resetShamirCallCounter();

// 0 shares rejected
let rejected0 = false;
try {
  await combineRecoveryShares([], passphrase, verifierContext, expectedVerifierTag);
} catch (e) {
  rejected0 = true;
}
assert(rejected0, '0 shares strictly rejected before combine()');

// 1 share rejected
let rejected1 = false;
try {
  await combineRecoveryShares([shares[0]], passphrase, verifierContext, expectedVerifierTag);
} catch (e) {
  rejected1 = true;
}
assert(rejected1, '1 share strictly rejected before combine()');

// All 10 possible 2-share combinations must be rejected by the wrapper
const pairs = [];
for (let i = 0; i < 5; i++) {
  for (let j = i + 1; j < 5; j++) {
    pairs.push([i, j]);
  }
}
assert(pairs.length === 10, 'Generated all 10 2-share pairs');

let pairRejections = 0;
for (const [i, j] of pairs) {
  try {
    await combineRecoveryShares([shares[i], shares[j]], passphrase, verifierContext, expectedVerifierTag);
  } catch (e) {
    if (e.message.includes('minimum 3 required')) {
      pairRejections++;
    }
  }
}
assert(pairRejections === 10, 'All 10 2-share pairs rejected by MUVLK wrapper before combine()');
assert(__MUVLK_SHAMIR_COMBINE_CALLS__ === 0, 'Underlying combine() was NEVER invoked for any <3 share set');

// > 5 shares rejected
let rejected6 = false;
try {
  await combineRecoveryShares(
    [shares[0], shares[1], shares[2], shares[3], shares[4], shares[0]],
    passphrase
  );
} catch (e) {
  rejected6 = true;
}
assert(rejected6, 'More than 5 shares strictly rejected');

// ------------------------------------------------------------------------------
// Test 3: Envelope Tampering & Corruption Matrix
// ------------------------------------------------------------------------------
console.log('\nTest 3: Testing Envelope Tampering & Corruption Matrix...');

// Duplicate ShareNumber / Duplicate Share rejected
let dupRejected = false;
try {
  await combineRecoveryShares([shares[0], shares[0], shares[1]], passphrase);
} catch (e) {
  dupRejected = true;
}
assert(dupRejected, 'Duplicate share/ShareNumber strictly rejected');

// Cross-ShareSetID Mix rejected
const root2 = generateRecoveryRoot();
const foreignShares = await splitRecoveryRoot(root2, SHARE_PROTECTION_MODE.PASSPHRASE_ENCRYPTED, passphrase);
let crossSetRejected = false;
try {
  await combineRecoveryShares([shares[0], shares[1], foreignShares[2]], passphrase);
} catch (e) {
  crossSetRejected = e.message.includes('Cross-ShareSet mix rejected');
}
assert(crossSetRejected, 'Cross-ShareSetID mix strictly rejected');

// ShamirX = 0 rejected
const badXShare = new Uint8Array(shares[0]);
badXShare[23] = 0; // Set ShamirX = 0
let zeroXRejected = false;
try {
  parseShareEnvelope(badXShare);
} catch (e) {
  zeroXRejected = e.message.includes('ShamirX coordinate cannot be 0');
}
assert(zeroXRejected, 'ShamirX = 0 rejected by envelope parser');

// Modified payload / Checksum corruption rejected
const corruptShare = new Uint8Array(shares[0]);
corruptShare[50] ^= 0xff; // corrupt a payload byte
let corruptRejected = false;
try {
  parseShareEnvelope(corruptShare);
} catch (e) {
  corruptRejected = e.message.includes('corruption detected');
}
assert(corruptRejected, 'Checksum failure detects bit corruption in share');

// Wrong Passphrase rejected
let wrongPwdRejected = false;
try {
  await combineRecoveryShares([shares[0], shares[1], shares[2]], 'Wrong-Password-12345!');
} catch (e) {
  wrongPwdRejected = e.message.includes('Passphrase decryption failed');
}
assert(wrongPwdRejected, 'Wrong passphrase rejected with generic failure');

// Header AAD Tampering rejected
// Modify ShareNumber in header without modifying payload, but recomputing checksum
const tamperedHeaderShare = new Uint8Array(shares[0]);
tamperedHeaderShare[22] = 4; // change ShareNumber from 1 to 4
// recompute checksum so checksum passes, but Poly1305 AAD verification must fail!
const newChecksum = (await import('@noble/hashes/sha3.js')).sha3_256(
  tamperedHeaderShare.slice(0, tamperedHeaderShare.length - 32)
);
tamperedHeaderShare.set(newChecksum, tamperedHeaderShare.length - 32);

let aadTamperRejected = false;
try {
  await combineRecoveryShares([tamperedHeaderShare, shares[1], shares[2]], passphrase);
} catch (e) {
  aadTamperRejected = e.message.includes('Passphrase decryption failed or envelope tampered');
}
assert(aadTamperRejected, 'AEAD AAD tamper rejected by XChaCha20-Poly1305');

// Candidate Root Verifier Failure rejected
const wrongVerifierContext = new Uint8Array(verifierContext);
wrongVerifierContext[10] ^= 0x01; // flip bit in context
let verifierFailRejected = false;
try {
  await combineRecoveryShares([shares[0], shares[1], shares[2]], passphrase, wrongVerifierContext, expectedVerifierTag);
} catch (e) {
  verifierFailRejected = e.message === 'Recovery material could not be authenticated.';
}
assert(verifierFailRejected, 'Verifier tag failure returns generic non-identifying error message');

// ------------------------------------------------------------------------------
// Test 4: Share Rotation & Root Rotation Engines
// ------------------------------------------------------------------------------
console.log('\nTest 4: Testing Share Rotation and Root Rotation Engines...');

// Share Rotation: keeps same RecoveryRoot, generates new 5 shares, verifies all 10 combinations
const rotationResult = await rotateRecoveryShares(
  root1,
  verifierContext,
  expectedVerifierTag,
  SHARE_PROTECTION_MODE.PASSPHRASE_ENCRYPTED,
  passphrase
);

assert(rotationResult.newShares.length === 5, 'Share rotation generated 5 new shares');
assert(!constantTimeEqual(rotationResult.newShareSetId, parseShareEnvelope(shares[0]).shareSetId), 'New ShareSetID is different');

// Old shares cannot be mixed with new shares
let mixedRotationRejected = false;
try {
  await combineRecoveryShares(
    [shares[0], rotationResult.newShares[1], rotationResult.newShares[2]],
    passphrase
  );
} catch (e) {
  mixedRotationRejected = e.message.includes('Cross-ShareSet mix rejected');
}
assert(mixedRotationRejected, 'Old retired shares cannot be combined with new rotated shares');

// Root Rotation: generates fresh root, executes rewrap callback, produces new verifier
let rewrappedCalled = false;
let oldKeyPassed = null;
let newKeyPassed = null;

const rootRotationResult = await rotateRecoveryRoot(
  root1,
  verifierContext,
  expectedVerifierTag,
  async (oldRoot, freshRoot) => {
    rewrappedCalled = true;
    oldKeyPassed = oldRoot;
    newKeyPassed = freshRoot;
  },
  SHARE_PROTECTION_MODE.PASSPHRASE_ENCRYPTED,
  passphrase
);

assert(rewrappedCalled, 'Root rotation triggered rewrap callback');
assert(constantTimeEqual(oldKeyPassed, root1), 'Rewrap callback received authentic old root');
assert(!constantTimeEqual(newKeyPassed, root1), 'Rewrap callback received distinct fresh root');
assert(rootRotationResult.freshRecoveryRoot.length === 32, 'Fresh RecoveryRoot is 32 bytes');

// Reconstruct under new verifier tag
const reconstructedFresh = await combineRecoveryShares(
  [rootRotationResult.newShares[0], rootRotationResult.newShares[1], rootRotationResult.newShares[2]],
  passphrase,
  verifierContext,
  rootRotationResult.newVerifierTag
);
assert(constantTimeEqual(reconstructedFresh, rootRotationResult.freshRecoveryRoot), 'Fresh root reconstructed and authenticated');

// ------------------------------------------------------------------------------
// Test 5: Base64 Transport Wrapper
// ------------------------------------------------------------------------------
console.log('\nTest 5: Testing Base64 Transport Wrapper...');

const b64Export = exportShareBase64(shares[0]);
assert(b64Export.startsWith('MREC3-'), 'Export starts with MREC3-');
const importedShare = importShareBase64(b64Export);
assert(constantTimeEqual(importedShare, shares[0]), 'Imported share matches original byte-for-byte');

// ------------------------------------------------------------------------------
// Test 6: Critical Security Property — Forward Secrecy Boundary Test (Req 15)
// ------------------------------------------------------------------------------
console.log('\nTest 6: Verifying Account Recovery CANNOT Decrypt Historical Triple Ratchet Ciphertext...');

const sessionRoot = new Uint8Array(32).fill(0x55);
const alice = new TripleRatchetSession({ sessionId: 'fs-test', isInitiator: true });
const bob = new TripleRatchetSession({ sessionId: 'fs-test', isInitiator: false });
await alice.init(sessionRoot);
await bob.init(sessionRoot);

// 1. Alice encrypts historical message to Bob
const historicalMsg = await alice.encrypt('Super-Secret-Historical-Message-Before-Recovery');

// 2. Bob receives and decrypts historical message (consumed ratchet key)
const bobDecrypted = await bob.decrypt(historicalMsg);
assert(bobDecrypted === 'Super-Secret-Historical-Message-Before-Recovery', 'Bob decrypted historical message');

// 3. Simulate Bob losing device and performing account recovery using RecoveryRoot & 3 shares
const recoveredRoot = await combineRecoveryShares(
  [shares[0], shares[1], shares[2]],
  passphrase,
  verifierContext,
  expectedVerifierTag
);

// 4. Attacker/Recovered device attempts to decrypt historical captured ciphertext
// RecoveryRoot is an independent 32-byte secret; it has zero access to consumed ratchet keys.
let recoveryCanDecryptHistorical = true;
try {
  const recoveredBob = new TripleRatchetSession({ sessionId: 'fs-test', isInitiator: false });
  await recoveredBob.init(recoveredRoot);
  await recoveredBob.decrypt(historicalMsg);
} catch (e) {
  recoveryCanDecryptHistorical = false;
}

assert(
  !recoveryCanDecryptHistorical,
  'FORWARD SECRECY INVARIANT MAINTAINED: Recovered device CANNOT derive historical consumed message keys'
);

console.log('\n============================================================');
console.log(`RECOVERY ADVERSARIAL TEST SUITE: ${passedTests}/${totalTests} TESTS PASSED`);
console.log('All 10 3-of-5 combinations, wrapper gates, and forward secrecy invariants verified.');
console.log('============================================================\n');
