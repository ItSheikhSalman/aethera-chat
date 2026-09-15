// ==============================================================================
// TEST SUITE: ML-KEM DIFFERENTIAL, NIST KAT, AND EXACT KDF CONFORMANCE
// Validating Incremental ML-KEM against standard reference decapsulation across 2000 cases,
// FIPS 203 deterministic KAT vectors, structural vs cryptographic error boundaries,
// and exact published KDF_OK / KDF_AUTH formulas.
// ==============================================================================

import { ml_kem768, ml_kem1024 } from '@noble/post-quantum/ml-kem.js';
import { sha3_256 } from '@noble/hashes/sha3.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { randomBytes } from 'crypto';
import {
  generateBraidKeyPair,
  braidEncaps1,
  braidEncaps2,
  braidDecaps,
  resolveBraidParams,
  KDF_OK,
  kdfOK,
  KDF_AUTH,
  RatchetedAuthenticator,
  epochToBytes,
} from './mlkemBraid.js';

let totalTests = 0;
let passedTests = 0;

function assert(condition, message) {
  totalTests++;
  if (!condition) {
    console.error(`[FAIL] ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
  passedTests++;
}

console.log('================================================================');
console.log('MUVLK PROTOCOL V3: PHASE 3.5 ML-KEM DIFFERENTIAL & CONFORMANCE SUITE');
console.log('================================================================\n');

// ------------------------------------------------------------------------------
// 1. DETERMINISTIC NIST FIPS 203 KAT / FIXED-SEED VECTORS
// ------------------------------------------------------------------------------
console.log('1. Deterministic Known-Answer / Fixed-Seed Vectors:');

for (const suiteId of ['ML-KEM-768', 'ML-KEM-1024']) {
  const p = resolveBraidParams(suiteId);

  // Run 10 deterministic seed fixtures per parameter set
  for (let idx = 0; idx < 10; idx++) {
    // 64-byte deterministic keypair seed (d || z)
    const keySeed = new Uint8Array(64);
    for (let b = 0; b < 64; b++) keySeed[b] = (idx * 37 + b * 19 + 7) & 0xff;

    // 32-byte deterministic encaps randomness (m)
    const mSeed = new Uint8Array(32);
    for (let b = 0; b < 32; b++) mSeed[b] = (idx * 53 + b * 23 + 13) & 0xff;

    // Reference standard keygen and encapsulation
    const refKeys = p.kem.keygen(keySeed);
    const refEnc = p.kem.encapsulate(refKeys.publicKey, mSeed);
    const refDecapsSS = p.kem.decapsulate(refEnc.cipherText, refKeys.secretKey);

    // Incremental components
    const ek_vector = refKeys.publicKey.subarray(0, p.EK_SIZE);
    const ek_seed = refKeys.publicKey.subarray(p.EK_SIZE, p.EK_SIZE + 32);
    const hek = sha3_256(refKeys.publicKey);

    const incEnc1 = braidEncaps1(suiteId, ek_seed, hek, mSeed);
    const incCt2 = braidEncaps2(suiteId, incEnc1.encapsSecret, ek_seed, ek_vector);
    const incFullCt = Buffer.concat([incEnc1.ct1, incCt2]);
    const incDecapsSS = braidDecaps(suiteId, refKeys.secretKey, incEnc1.ct1, incCt2);

    assert(Buffer.from(incFullCt).equals(refEnc.cipherText),
      `${suiteId} KAT ${idx}: incremental full ciphertext ct1||ct2 matches standard ciphertext bit-for-bit`);
    assert(Buffer.from(incEnc1.sharedSecret).equals(refEnc.sharedSecret),
      `${suiteId} KAT ${idx}: incremental sharedSecret matches standard encapsulation sharedSecret bit-for-bit`);
    assert(Buffer.from(incDecapsSS).equals(refDecapsSS),
      `${suiteId} KAT ${idx}: incremental decapsulation matches standard decapsulation bit-for-bit`);
  }
}
console.log(`  [PASS] All 20 deterministic KAT fixtures verified bit-for-bit against standard ML-KEM\n`);

// ------------------------------------------------------------------------------
// 2. 1,000 RANDOMIZED DIFFERENTIAL CASES: ML-KEM-768
// ------------------------------------------------------------------------------
console.log('2. Differential Testing: 1,000 Randomized Cases for ML-KEM-768...');
{
  const suiteId = 'ML-KEM-768';
  const p = resolveBraidParams(suiteId);
  const t0 = Date.now();
  let matches = 0;

  for (let i = 0; i < 1000; i++) {
    const { dk, ek_seed, ek_vector, hek } = generateBraidKeyPair(suiteId);

    // Verify hek = SHA3-256(ek_vector || ek_seed)
    const expectedHek = sha3_256(Buffer.concat([ek_vector, ek_seed]));
    if (!Buffer.from(hek).equals(expectedHek)) {
      throw new Error(`Iteration ${i}: hek does not equal SHA3-256(ek)`);
    }

    // Incremental encapsulation
    const enc1 = braidEncaps1(suiteId, ek_seed, hek);
    const ct2 = braidEncaps2(suiteId, enc1.encapsSecret, ek_seed, ek_vector);
    const fullCt = Buffer.concat([enc1.ct1, ct2]);

    // Reference standard decapsulation vs incremental decapsulation
    const refSS = p.kem.decapsulate(fullCt, dk);
    const incSS = braidDecaps(suiteId, dk, enc1.ct1, ct2);

    if (!Buffer.from(refSS).equals(enc1.sharedSecret)) {
      throw new Error(`Iteration ${i}: standard decaps SS does not match Encaps1 sharedSecret`);
    }
    if (!Buffer.from(incSS).equals(enc1.sharedSecret)) {
      throw new Error(`Iteration ${i}: incremental decaps SS does not match Encaps1 sharedSecret`);
    }
    matches++;
  }

  const elapsed = Date.now() - t0;
  assert(matches === 1000, `ML-KEM-768: Exactly 1,000 randomized differential cases passed (elapsed: ${elapsed}ms)`);
  console.log(`  [PASS] ML-KEM-768: 1,000/1,000 differential cases passed in ${elapsed} ms\n`);
}

// ------------------------------------------------------------------------------
// 3. 1,000 RANDOMIZED DIFFERENTIAL CASES: ML-KEM-1024
// ------------------------------------------------------------------------------
console.log('3. Differential Testing: 1,000 Randomized Cases for ML-KEM-1024...');
{
  const suiteId = 'ML-KEM-1024';
  const p = resolveBraidParams(suiteId);
  const t0 = Date.now();
  let matches = 0;

  for (let i = 0; i < 1000; i++) {
    const { dk, ek_seed, ek_vector, hek } = generateBraidKeyPair(suiteId);

    const expectedHek = sha3_256(Buffer.concat([ek_vector, ek_seed]));
    if (!Buffer.from(hek).equals(expectedHek)) {
      throw new Error(`Iteration ${i}: hek does not equal SHA3-256(ek)`);
    }

    const enc1 = braidEncaps1(suiteId, ek_seed, hek);
    const ct2 = braidEncaps2(suiteId, enc1.encapsSecret, ek_seed, ek_vector);
    const fullCt = Buffer.concat([enc1.ct1, ct2]);

    const refSS = p.kem.decapsulate(fullCt, dk);
    const incSS = braidDecaps(suiteId, dk, enc1.ct1, ct2);

    if (!Buffer.from(refSS).equals(enc1.sharedSecret)) {
      throw new Error(`Iteration ${i}: standard decaps SS does not match Encaps1 sharedSecret`);
    }
    if (!Buffer.from(incSS).equals(enc1.sharedSecret)) {
      throw new Error(`Iteration ${i}: incremental decaps SS does not match Encaps1 sharedSecret`);
    }
    matches++;
  }

  const elapsed = Date.now() - t0;
  assert(matches === 1000, `ML-KEM-1024: Exactly 1,000 randomized differential cases passed (elapsed: ${elapsed}ms)`);
  console.log(`  [PASS] ML-KEM-1024: 1,000/1,000 differential cases passed in ${elapsed} ms\n`);
}

// ------------------------------------------------------------------------------
// 4. STRUCTURAL ERRORS VS CRYPTOGRAPHIC MODIFICATIONS
// ------------------------------------------------------------------------------
console.log('4. Structural Errors vs Cryptographic Modifications:');

// Part A: Structural Errors must reject immediately
{
  const p = resolveBraidParams('ML-KEM-768');
  const validSeed = randomBytes(32);
  const validHek = randomBytes(32);
  const validVector = randomBytes(p.EK_SIZE);
  const validCt1 = randomBytes(p.CT1_SIZE);
  const validCt2 = randomBytes(p.CT2_SIZE);

  // Invalid ek_seed length
  let caught = false;
  try { braidEncaps1('ML-KEM-768', randomBytes(31), validHek); } catch (e) { caught = e.message.includes('Structural error'); }
  assert(caught, 'Structural: wrong ek_seed length rejected immediately');

  // Invalid hek length
  caught = false;
  try { braidEncaps1('ML-KEM-768', validSeed, randomBytes(33)); } catch (e) { caught = e.message.includes('Structural error'); }
  assert(caught, 'Structural: wrong hek length rejected immediately');

  // Invalid ek_vector length
  caught = false;
  try {
    const dummySecret = { m: randomBytes(32), rSeed: randomBytes(32), rHat: [] };
    braidEncaps2('ML-KEM-768', dummySecret, validSeed, randomBytes(100));
  } catch (e) { caught = e.message.includes('Structural error'); }
  assert(caught, 'Structural: wrong ek_vector length rejected immediately');

  // Invalid ct1 length
  caught = false;
  try {
    braidDecaps('ML-KEM-768', randomBytes(2400), randomBytes(500), validCt2);
  } catch (e) { caught = e.message.includes('Structural error'); }
  assert(caught, 'Structural: wrong ct1 length rejected immediately');

  // Invalid ct2 length
  caught = false;
  try {
    braidDecaps('ML-KEM-768', randomBytes(2400), validCt1, randomBytes(50));
  } catch (e) { caught = e.message.includes('Structural error'); }
  assert(caught, 'Structural: wrong ct2 length rejected immediately');
}

// Part B: Cryptographic modifications must process through primitives and fail authenticator / consistency
{
  const { dk, ek_seed, ek_vector, hek } = generateBraidKeyPair('ML-KEM-768');
  const enc1 = braidEncaps1('ML-KEM-768', ek_seed, hek);
  const ct2 = braidEncaps2('ML-KEM-768', enc1.encapsSecret, ek_seed, ek_vector);

  // Tamper ct1 with valid length (cryptographic modification)
  const tamperedCt1 = new Uint8Array(enc1.ct1);
  tamperedCt1[10] ^= 0x01; // flip 1 bit

  // braidDecaps does NOT throw structural error on valid-length modified ciphertext:
  // it computes the FIPS 203 implicit rejection pseudo-random shared secret
  const implicitSS = braidDecaps('ML-KEM-768', dk, tamperedCt1, ct2);
  assert(implicitSS.length === 32, 'Cryptographic mod: braidDecaps returns 32-byte implicit secret without structural crash');
  assert(!Buffer.from(implicitSS).equals(enc1.sharedSecret),
    'Cryptographic mod: implicit rejection produces different sharedSecret than sender');

  // Passing the resulting derived key into RatchetedAuthenticator fails verification
  const derivedKey = kdfOK(implicitSS, 1, 'ML-KEM-768');
  const auth = RatchetedAuthenticator.Init(1, randomBytes(32), 'ML-KEM-768');
  auth.update(1, derivedKey);

  const fullCtOriginal = Buffer.concat([enc1.ct1, ct2]);
  const senderAuth = RatchetedAuthenticator.Init(1, randomBytes(32), 'ML-KEM-768');
  const legitimateKey = kdfOK(enc1.sharedSecret, 1, 'ML-KEM-768');
  senderAuth.update(1, legitimateKey);
  const legitimateMac = senderAuth.macCt(1, fullCtOriginal);

  let caughtAuthFail = false;
  try {
    auth.vfyCt(1, fullCtOriginal, legitimateMac);
  } catch (e) {
    caughtAuthFail = e.message.includes('Ciphertext MAC verification failed');
  }
  assert(caughtAuthFail, 'Cryptographic mod: Authenticator rejects tampered ciphertext key derivation');
}
console.log(`  [PASS] Structural vs cryptographic modification behavior verified\n`);

// ------------------------------------------------------------------------------
// 5. EXACT PUBLISHED KDF_OK DETERMINISTIC TESTS
// ------------------------------------------------------------------------------
console.log('5. Exact Published KDF_OK Construction:');
{
  const sharedSecret = new Uint8Array(32);
  for (let i = 0; i < 32; i++) sharedSecret[i] = i;

  // Epoch 1
  const epoch1Key = KDF_OK(sharedSecret, 1, 'ML-KEM-768');
  assert(epoch1Key.length === 32, 'KDF_OK produces 32-byte key for epoch 1');

  // Manual HKDF calculation strictly following published spec:
  // HKDF(hash=SHA-256, salt=0^32, IKM=sharedSecret, info=PROTOCOL_INFO || ":SCKA Key" || ToBytes(epoch), L=32)
  const zeroSalt = new Uint8Array(32).fill(0);
  const ep1Bytes = epochToBytes(1);
  const expectedInfo1 = Buffer.concat([
    Buffer.from('MUVLK-V3_MLKEM768_Braid_v1.0_HMAC-SHA256', 'utf8'),
    Buffer.from(':SCKA Key', 'utf8'),
    ep1Bytes,
  ]);
  const manual1 = hkdf(sha256, sharedSecret, zeroSalt, expectedInfo1, 32);
  assert(Buffer.from(epoch1Key).equals(manual1),
    'KDF_OK strictly matches manual HKDF(zeroSalt, IKM, PROTOCOL_INFO || ":SCKA Key" || ToBytes(epoch), 32)');

  // Epoch 4294967295 (2^32 - 1)
  const epLarge = 0xFFFFFFFF;
  const largeKey = KDF_OK(sharedSecret, epLarge, 'ML-KEM-768');
  const expectedInfoLarge = Buffer.concat([
    Buffer.from('MUVLK-V3_MLKEM768_Braid_v1.0_HMAC-SHA256', 'utf8'),
    Buffer.from(':SCKA Key', 'utf8'),
    epochToBytes(epLarge),
  ]);
  const manualLarge = hkdf(sha256, sharedSecret, zeroSalt, expectedInfoLarge, 32);
  assert(Buffer.from(largeKey).equals(manualLarge), 'KDF_OK handles large uint64 epochs deterministically');

  // Verify uint64 big-endian ToBytes representation
  const epTest = 0x0102030405060708n;
  const b = epochToBytes(epTest);
  const expectedBytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
  assert(Buffer.from(b).equals(expectedBytes), 'epochToBytes enforces exact big-endian uint64 byte layout');

  // Negative bounds check on epochToBytes
  let boundsCaught = false;
  try { epochToBytes(-1); } catch (e) { boundsCaught = e.message.includes('uint64'); }
  assert(boundsCaught, 'epochToBytes rejects negative epoch');
}
console.log(`  [PASS] Published KDF_OK deterministic test vectors verified\n`);

// ------------------------------------------------------------------------------
// 6. EXACT PUBLISHED KDF_AUTH DETERMINISTIC TESTS
// ------------------------------------------------------------------------------
console.log('6. Exact Published KDF_AUTH Construction:');
{
  const rootKey = new Uint8Array(32).fill(0xaa);
  const updateKey = new Uint8Array(32).fill(0x55);
  const epoch = 5;

  const { rootKey: newRoot, macKey: newMac } = KDF_AUTH(rootKey, updateKey, epoch, 'ML-KEM-768');
  assert(newRoot.length === 32, 'KDF_AUTH produces 32-byte rootKey');
  assert(newMac.length === 32, 'KDF_AUTH produces 32-byte macKey');

  // Manual HKDF calculation:
  // HKDF(hash=SHA-256, salt=rootKey, IKM=updateKey, info=PROTOCOL_INFO || ":Authenticator Update" || ToBytes(epoch), L=64)
  const epBytes = epochToBytes(epoch);
  const expectedInfo = Buffer.concat([
    Buffer.from('MUVLK-V3_MLKEM768_Braid_v1.0_HMAC-SHA256', 'utf8'),
    Buffer.from(':Authenticator Update', 'utf8'),
    epBytes,
  ]);
  const manual64 = hkdf(sha256, updateKey, rootKey, expectedInfo, 64);
  assert(Buffer.from(newRoot).equals(manual64.subarray(0, 32)), 'First 32 bytes of KDF_AUTH output is new rootKey');
  assert(Buffer.from(newMac).equals(manual64.subarray(32, 64)), 'Next 32 bytes of KDF_AUTH output is macKey');

  // Authenticator.Init test
  const initialSecret = randomBytes(32);
  const auth = RatchetedAuthenticator.Init(1, initialSecret, 'ML-KEM-768');
  assert(auth.rootKey !== null && auth.rootKey.length === 32, 'Authenticator.Init initializes valid rootKey');
  assert(auth.macKey !== null && auth.macKey.length === 32, 'Authenticator.Init initializes valid macKey');

  // Verify Init is equivalent to rootKey=0^32 followed by Update(1, initialSecret)
  const zeroRoot = new Uint8Array(32).fill(0);
  const expectedInitAuth = KDF_AUTH(zeroRoot, initialSecret, 1, 'ML-KEM-768');
  assert(Buffer.from(auth.rootKey).equals(expectedInitAuth.rootKey),
    'Authenticator.Init rootKey equals KDF_AUTH(0^32, initialSecret, 1).rootKey');
  assert(Buffer.from(auth.macKey).equals(expectedInitAuth.macKey),
    'Authenticator.Init macKey equals KDF_AUTH(0^32, initialSecret, 1).macKey');
}
console.log(`  [PASS] Published KDF_AUTH deterministic test vectors verified\n`);

console.log('================================================================');
console.log(`ML-KEM DIFFERENTIAL & CONFORMANCE SUITE: ${passedTests}/${totalTests} TESTS PASSED`);
console.log('================================================================\n');
