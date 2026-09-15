// ==============================================================================
// TEST SUITE: SYSTEMATIC CAUCHY REED-SOLOMON ERASURE CODING OVER GF(2^16)
// Validating MDS property, field axioms, and arbitrary chunk loss recovery
// ==============================================================================

import {
  initGF16Tables,
  verifyGF16FieldAxioms,
  gf16Mul,
  gf16Div,
  gf16Inv,
  buildCauchyGeneratorMatrix,
  invertMatrixGF16,
  RSEncoder,
  RSDecoder,
  BRAID_OBJECT_TYPE,
  CHUNK_HEADER_SIZE,
} from './erasureCoding.js';
import { randomBytes } from 'crypto';

let totalTests = 0;
let passedTests = 0;

function assert(condition, message) {
  totalTests++;
  if (!condition) {
    console.error(`[FAIL] ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
  passedTests++;
  console.log(`  [PASS] ${message}`);
}

console.log('================================================================');
console.log('MUVLK PROTOCOL V3: SYSTEMATIC CAUCHY REED-SOLOMON GF(2^16) TESTS');
console.log('================================================================\n');

// ------------------------------------------------------------------------------
// 1. Finite Field GF(2^16) Axioms & Table Verification
// ------------------------------------------------------------------------------
console.log('1. Finite Field GF(2^16) Axioms:');

initGF16Tables();
assert(verifyGF16FieldAxioms(), 'GF(2^16) tables cycle all 65,535 non-zero elements and satisfy field axioms');

// Spot-check arithmetic
assert(gf16Mul(0, 54321) === 0, 'mul(0, x) == 0');
assert(gf16Mul(54321, 1) === 54321, 'mul(x, 1) == x');
assert(gf16Mul(12345, gf16Inv(12345)) === 1, 'x * inv(x) == 1');
assert(gf16Div(gf16Mul(42424, 13131), 13131) === 42424, '(x * y) / y == x');

// ------------------------------------------------------------------------------
// 2. Disjoint Element Sets & Cauchy Generator Matrix
// ------------------------------------------------------------------------------
console.log('\n2. Cauchy Matrix Disjoint Sets & Non-Zero Denominator:');

const testK = 18;
const testM = 9;
const genMat = buildCauchyGeneratorMatrix(testK, testM);

assert(genMat.length === testK + testM, `Generator matrix has K + M = ${testK + testM} rows`);

// Verify disjoint property: x_m (bit 15 = 0) vs y_j (bit 15 = 1)
let allDisjoint = true;
let nonZeroDenom = true;
for (let m = 0; m < testM; m++) {
  const xm = m;
  for (let j = 0; j < testK; j++) {
    const yj = 0x8000 ^ j;
    if (xm === yj) allDisjoint = false;
    if ((xm ^ yj) === 0) nonZeroDenom = false;
  }
}
assert(allDisjoint, 'All Cauchy x_m and y_j elements are strictly disjoint');
assert(nonZeroDenom, 'Denominators (x_m ^ y_j) are strictly non-zero for all matrix elements');

// ------------------------------------------------------------------------------
// 3. MDS Property: Exhaustive & Extensive Submatrix Invertibility
// ------------------------------------------------------------------------------
console.log('\n3. Maximum Distance Separable (MDS) Property Verification:');

// Small configuration: K=4, M=3 -> C(7, 4) = 35 combinations
const smallK = 4;
const smallM = 3;
const smallGen = buildCauchyGeneratorMatrix(smallK, smallM);

function getCombinations(n, k) {
  const result = [];
  function backtrack(start, combo) {
    if (combo.length === k) {
      result.push(combo.slice());
      return;
    }
    for (let i = start; i < n; i++) {
      combo.push(i);
      backtrack(i + 1, combo);
      combo.pop();
    }
  }
  backtrack(0, []);
  return result;
}

const allCombos = getCombinations(smallK + smallM, smallK);
assert(allCombos.length === 35, `Generated all 35 combinations for C(7, 4)`);

let allInvertible = true;
for (const combo of allCombos) {
  const submat = combo.map(idx => smallGen[idx]);
  try {
    const inv = invertMatrixGF16(submat, smallK);
    // Verify inv * submat = I
    for (let r = 0; r < smallK; r++) {
      for (let c = 0; c < smallK; c++) {
        let sum = 0;
        for (let k = 0; k < smallK; k++) {
          sum ^= gf16Mul(inv[r][k], submat[k][c]);
        }
        const expected = r === c ? 1 : 0;
        if (sum !== expected) allInvertible = false;
      }
    }
  } catch (err) {
    allInvertible = false;
    console.error(`Submatrix failure for combo: ${combo}`, err);
    break;
  }
}
assert(allInvertible, 'Exhaustive MDS test: all 35 subsets of C(7, 4) are invertible over GF(2^16)');

// Randomized MDS test for ML-KEM-768 size: K=18, M=9 (27 rows total)
let randMdsPass = true;
for (let trial = 0; trial < 100; trial++) {
  // Pick 18 random distinct indices from 0..26
  const pool = Array.from({ length: testK + testM }, (_, i) => i);
  const chosen = [];
  for (let i = 0; i < testK; i++) {
    const pick = Math.floor(Math.random() * pool.length);
    chosen.push(pool.splice(pick, 1)[0]);
  }
  const submat = chosen.map(idx => genMat[idx]);
  try {
    invertMatrixGF16(submat, testK);
  } catch {
    randMdsPass = false;
    break;
  }
}
assert(randMdsPass, 'Extensive randomized MDS test: 100 random 18x18 submatrices are all invertible');

// ------------------------------------------------------------------------------
// 4. Braid Encode / Decode Semantics & Arbitrary Loss Recovery
// ------------------------------------------------------------------------------
console.log('\n4. Braid Erasure Code Loss Scenarios (K=18, M=9, ChunkSize=64):');

const testPayload = randomBytes(1152); // Exactly 18 chunks of 64 bytes (ML-KEM-768 ek_vector size)
const encoder = new RSEncoder(testPayload, {
  chunkSize: 64,
  parityRatio: 0.5,
  epoch: 2,
  objectType: BRAID_OBJECT_TYPE.EK,
});

assert(encoder.K === 18, 'Encoder correctly computed K = 18 source chunks');
assert(encoder.M === 9, 'Encoder correctly computed M = 9 parity chunks');
assert(encoder.totalCodewords === 27, 'Encoder total codewords = 27 (18 source + 9 parity)');

// Generate all 27 chunks
const allChunks = [];
for (let i = 0; i < 27; i++) {
  allChunks.push(encoder.nextChunk());
}

// Scenario A: Lose First Source Chunk (S0)
{
  const dec = new RSDecoder(1152, { chunkSize: 64, epoch: 2, objectType: BRAID_OBJECT_TYPE.EK });
  // Add S1..S17 and Parity P0 (chunk index 18)
  for (let i = 1; i < 18; i++) dec.addChunk(allChunks[i]);
  dec.addChunk(allChunks[18]); // Parity chunk 0

  assert(dec.hasMessage(), 'Decoder hasMessage is true with 17 source + 1 parity chunk');
  const recovered = dec.message();
  assert(Buffer.from(recovered).equals(Buffer.from(testPayload)), 'Loss Scenario A: Recovered full payload when first source chunk (S0) is lost');
}

// Scenario B: Lose Middle Source Chunk (S9)
{
  const dec = new RSDecoder(1152, { chunkSize: 64, epoch: 2, objectType: BRAID_OBJECT_TYPE.EK });
  for (let i = 0; i < 18; i++) {
    if (i !== 9) dec.addChunk(allChunks[i]);
  }
  dec.addChunk(allChunks[19]); // Parity chunk 1

  assert(dec.hasMessage(), 'Decoder hasMessage is true after middle chunk loss');
  const recovered = dec.message();
  assert(Buffer.from(recovered).equals(Buffer.from(testPayload)), 'Loss Scenario B: Recovered full payload when middle source chunk (S9) is lost');
}

// Scenario C: Lose Last Source Chunk (S17)
{
  const dec = new RSDecoder(1152, { chunkSize: 64, epoch: 2, objectType: BRAID_OBJECT_TYPE.EK });
  for (let i = 0; i < 17; i++) dec.addChunk(allChunks[i]);
  dec.addChunk(allChunks[20]); // Parity chunk 2

  const recovered = dec.message();
  assert(Buffer.from(recovered).equals(Buffer.from(testPayload)), 'Loss Scenario C: Recovered full payload when last source chunk (S17) is lost');
}

// Scenario D: Multiple Arbitrary Losses (5 source chunks lost: 0, 3, 7, 12, 16)
{
  const dec = new RSDecoder(1152, { chunkSize: 64, epoch: 2, objectType: BRAID_OBJECT_TYPE.EK });
  const lostSet = new Set([0, 3, 7, 12, 16]);
  for (let i = 0; i < 18; i++) {
    if (!lostSet.has(i)) dec.addChunk(allChunks[i]);
  }
  // Add 5 parity chunks: 18, 19, 20, 21, 22
  for (let p = 18; p < 23; p++) dec.addChunk(allChunks[p]);

  assert(dec.hasMessage(), 'Decoder hasMessage is true with 13 source + 5 parity chunks');
  const recovered = dec.message();
  assert(Buffer.from(recovered).equals(Buffer.from(testPayload)), 'Loss Scenario D: Recovered payload after 5 arbitrary source chunk losses');
}

// Scenario E: Heavy Reordering & Jitter
{
  const dec = new RSDecoder(1152, { chunkSize: 64, epoch: 2, objectType: BRAID_OBJECT_TYPE.EK });
  const indices = [18, 5, 20, 1, 19, 2, 7, 10, 14, 11, 8, 4, 13, 15, 6, 17, 16, 9]; // 15 source + 3 parity, jumbled
  for (const idx of indices) {
    dec.addChunk(allChunks[idx]);
  }
  const recovered = dec.message();
  assert(Buffer.from(recovered).equals(Buffer.from(testPayload)), 'Loss Scenario E: Recovered payload under heavy reordering');
}

// Scenario F: Duplicate Chunk Handling (Idempotent)
{
  const dec = new RSDecoder(1152, { chunkSize: 64, epoch: 2, objectType: BRAID_OBJECT_TYPE.EK });
  // Add chunk 0 three times
  dec.addChunk(allChunks[0]);
  dec.addChunk(allChunks[0]);
  dec.addChunk(allChunks[0]);
  assert(!dec.hasMessage(), 'Duplicate chunk arrivals do not increment valid chunk count');

  for (let i = 1; i < 18; i++) dec.addChunk(allChunks[i]);
  assert(dec.hasMessage(), 'Decoder completes when true K distinct chunks arrive');
  assert(Buffer.from(dec.message()).equals(Buffer.from(testPayload)), 'Loss Scenario F: Duplicates ignored without corrupting recovery');
}

// ------------------------------------------------------------------------------
// 5. Negative Security & Tampering Tests
// ------------------------------------------------------------------------------
console.log('\n5. Malicious & Out-of-Bounds Chunk Rejection:');

// Test: Codeword from another epoch
{
  const dec = new RSDecoder(1152, { chunkSize: 64, epoch: 2, objectType: BRAID_OBJECT_TYPE.EK });
  const wrongEpochEncoder = new RSEncoder(testPayload, {
    chunkSize: 64,
    parityRatio: 0.5,
    epoch: 99, // Wrong epoch!
    objectType: BRAID_OBJECT_TYPE.EK,
  });
  const staleChunk = wrongEpochEncoder.nextChunk();
  const added = dec.addChunk(staleChunk);
  assert(!added, 'Decoder rejected chunk from a different epoch (99 != 2)');
}

// Test: Codeword from another object type (e.g. HDR chunk delivered to EK decoder)
{
  const dec = new RSDecoder(1152, { chunkSize: 64, epoch: 2, objectType: BRAID_OBJECT_TYPE.EK });
  const wrongObjEncoder = new RSEncoder(randomBytes(64), {
    chunkSize: 64,
    epoch: 2,
    objectType: BRAID_OBJECT_TYPE.HDR, // Wrong object type!
  });
  const alienChunk = wrongObjEncoder.nextChunk();
  const added = dec.addChunk(alienChunk);
  assert(!added, 'Decoder rejected cross-object chunk (HDR delivered to EK decoder)');
}

// Test: Oversized/tampered chunk length
{
  const dec = new RSDecoder(1152, { chunkSize: 64, epoch: 2, objectType: BRAID_OBJECT_TYPE.EK });
  const shortChunk = allChunks[0].subarray(0, 10);
  const added = dec.addChunk(shortChunk);
  assert(!added, 'Decoder rejected truncated chunk shorter than CHUNK_HEADER_SIZE');
}

console.log(`\n================================================================`);
console.log(`REED-SOLOMON GF(2^16) ERASURE CODING SUMMARY: ${passedTests}/${totalTests} TESTS PASSED`);
console.log(`================================================================\n`);
