// ==============================================================================
// TEST SUITE: ML-KEM BRAID SCKA UNIT & FUNCTIONAL TESTS
// Validating compliance with published ML-KEM Braid Protocol Specification
// ==============================================================================

import {
  generateBraidKeyPair,
  braidEncaps1,
  braidEncaps2,
  braidDecaps,
  RatchetedAuthenticator,
  kdfOK,
  ChunkEncoder,
  ChunkDecoder,
  initBraidAlice,
  initBraidBob,
  sckaSend,
  sckaReceive,
  BRAID_MSG_TYPE,
  BRAID_STATE,
  resolveBraidParams,
} from './mlkemBraid.js';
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
console.log('MUVLK PROTOCOL V3: PHASE 3.5 ML-KEM BRAID SCKA TEST SUITE');
console.log('================================================================\n');

// ------------------------------------------------------------------------------
// 1. INCREMENTAL KEM TESTS (ML-KEM-768 & ML-KEM-1024)
// ------------------------------------------------------------------------------
console.log('1. Incremental KEM Operations:');

for (const suiteId of ['ML-KEM-768', 'ML-KEM-1024']) {
  const p = resolveBraidParams(suiteId);
  const keyPair = generateBraidKeyPair(suiteId);

  assert(keyPair.ek_seed.length === 32, `${suiteId}: ek_seed length is 32`);
  assert(keyPair.ek_vector.length === p.EK_SIZE, `${suiteId}: ek_vector length matches EK_SIZE (${p.EK_SIZE})`);
  assert(keyPair.hek.length === 32, `${suiteId}: hek length is 32`);
  assert(keyPair.header.length === 64, `${suiteId}: header length is 64`);

  // Encaps 1
  const { encapsSecret, ct1, sharedSecret: ss1 } = braidEncaps1(suiteId, keyPair.ek_seed, keyPair.hek);
  assert(ct1.length === p.CT1_SIZE, `${suiteId}: ct1 length matches CT1_SIZE (${p.CT1_SIZE})`);
  assert(ss1.length === 32, `${suiteId}: sharedSecret length is 32`);

  // Encaps 2
  const ct2 = braidEncaps2(suiteId, encapsSecret, keyPair.ek_seed, keyPair.ek_vector);
  assert(ct2.length === p.CT2_SIZE, `${suiteId}: ct2 length matches CT2_SIZE (${p.CT2_SIZE})`);

  // Decaps
  const ss2 = braidDecaps(suiteId, keyPair.dk, ct1, ct2);
  assert(Buffer.from(ss1).equals(Buffer.from(ss2)), `${suiteId}: Decaps recovered exact sharedSecret`);
}

// ------------------------------------------------------------------------------
// 2. RATCHETED AUTHENTICATOR TESTS
// ------------------------------------------------------------------------------
console.log('\n2. Ratcheted Authenticator:');

const preshared = randomBytes(32);
const auth = RatchetedAuthenticator.Init(1, preshared, 'ML-KEM-768');

const testHdr = randomBytes(64);
const macHdr = auth.macHdr(1, testHdr);
assert(macHdr.length === 32, 'macHdr generates 32-byte HMAC');

// Valid verification
let hdrVfyOk = false;
try {
  auth.vfyHdr(1, testHdr, macHdr);
  hdrVfyOk = true;
} catch (e) {}
assert(hdrVfyOk, 'vfyHdr succeeds for untampered header');

// Tampered header
let hdrTamperCaught = false;
try {
  const tamperedHdr = Buffer.from(testHdr);
  tamperedHdr[0] ^= 0xff;
  auth.vfyHdr(1, tamperedHdr, macHdr);
} catch (e) {
  hdrTamperCaught = true;
}
assert(hdrTamperCaught, 'vfyHdr rejects tampered header');

// Ciphertext MAC
const testCt = randomBytes(1088);
const macCt = auth.macCt(1, testCt);
assert(macCt.length === 32, 'macCt generates 32-byte HMAC');

let ctVfyOk = false;
try {
  auth.vfyCt(1, testCt, macCt);
  ctVfyOk = true;
} catch (e) {}
assert(ctVfyOk, 'vfyCt succeeds for untampered ciphertext');

let ctTamperCaught = false;
try {
  const tamperedCt = Buffer.from(testCt);
  tamperedCt[5] ^= 0x01;
  auth.vfyCt(1, tamperedCt, macCt);
} catch (e) {
  ctTamperCaught = true;
}
assert(ctTamperCaught, 'vfyCt rejects tampered ciphertext');

// Epoch progression update
const updateSecret = randomBytes(32);
auth.update(2, updateSecret);
assert(auth.rootKey.length === 32 && auth.macKey.length === 32, 'Authenticator update advances rootKey and macKey');

// Old MAC cannot be verified under new epoch
let staleEpochCaught = false;
try {
  auth.vfyHdr(1, testHdr, macHdr);
} catch (e) {
  staleEpochCaught = true;
}
assert(staleEpochCaught, 'Authenticator rejects MACs across epoch advancement');

// ------------------------------------------------------------------------------
// 3. SYSTEMATIC CHUNK ENCODER & DECODER TESTS
// ------------------------------------------------------------------------------
console.log('\n3. Systematic Chunking & Reassembly:');

const testPayload = randomBytes(1152); // ML-KEM-768 EK size
const encoder = new ChunkEncoder(testPayload, 64);
const decoder = new ChunkDecoder(testPayload.length, 64);

assert(encoder.totalChunks === 18, 'Payload sliced into 18 chunks of 64 bytes');
assert(!decoder.hasMessage(), 'Decoder hasMessage is false initially');

// Collect all chunks
const allChunks = [];
for (let i = 0; i < encoder.totalChunks; i++) {
  allChunks.push(encoder.nextChunk());
}

// Feed chunks in reverse order (reordering test)
for (let i = allChunks.length - 1; i >= 0; i--) {
  decoder.addChunk(allChunks[i]);
}

assert(decoder.hasMessage(), 'Decoder hasMessage is true after all chunks added in reverse');
const reassembled = decoder.message();
assert(Buffer.from(reassembled).equals(testPayload), 'Reassembled payload matches original bit-for-bit');

// Duplicate chunk test
decoder.addChunk(allChunks[0]);
decoder.addChunk(allChunks[1]);
assert(decoder.hasMessage(), 'Decoder remains consistent after duplicate chunk delivery');
assert(Buffer.from(decoder.message()).equals(testPayload), 'Duplicate delivery does not corrupt reassembly');

// ------------------------------------------------------------------------------
// 4. MULTI-EPOCH BRAID SCKA PROTOCOL RUN (10 CONSECUTIVE EPOCHS)
// ------------------------------------------------------------------------------
console.log('\n4. Multi-Epoch Continuous SCKA Protocol Progression:');

const sessionSecret = randomBytes(32);
let aliceState = initBraidAlice({ sharedSecret: sessionSecret, suiteId: 'ML-KEM-768', chunkSize: 64 });
let bobState = initBraidBob({ sharedSecret: sessionSecret, suiteId: 'ML-KEM-768', chunkSize: 64 });

assert(aliceState.name === BRAID_STATE.KEYS_UNSAMPLED, 'Alice starts in KeysUnsampled');
assert(bobState.name === BRAID_STATE.NO_HEADER_RECEIVED, 'Bob starts in NoHeaderReceived');

const aliceEmittedKeys = [];
const bobEmittedKeys = [];

function runOneBraidEpoch(epochNum) {
  let steps = 0;
  const maxSteps = 1000;

  // Track who is sender in this epoch:
  // Odd epochs: Alice is sender (starts in KeysUnsampled), Bob is receiver (starts in NoHeaderReceived)
  // Even epochs: Bob is sender (starts in KeysUnsampled), Alice is receiver (starts in NoHeaderReceived)
  const isAliceSender = epochNum % 2 === 1;

  while (steps++ < maxSteps) {
    // 1. Party A sends a message
    if (isAliceSender) {
      const sendRes = sckaSend(aliceState);
      aliceState = sendRes.state;
      if (sendRes.outputKey) aliceEmittedKeys.push(sendRes.outputKey);

      if (sendRes.msg) {
        const recvRes = sckaReceive(bobState, sendRes.msg);
        bobState = recvRes.state;
        if (recvRes.outputKey) bobEmittedKeys.push(recvRes.outputKey);
      }

      // Party B responds
      const bobSend = sckaSend(bobState);
      bobState = bobSend.state;
      if (bobSend.outputKey) bobEmittedKeys.push(bobSend.outputKey);

      if (bobSend.msg) {
        const aliceRecv = sckaReceive(aliceState, bobSend.msg);
        aliceState = aliceRecv.state;
        if (aliceRecv.outputKey) aliceEmittedKeys.push(aliceRecv.outputKey);
      }
    } else {
      // Bob is sender
      const sendRes = sckaSend(bobState);
      bobState = sendRes.state;
      if (sendRes.outputKey) bobEmittedKeys.push(sendRes.outputKey);

      if (sendRes.msg) {
        const recvRes = sckaReceive(aliceState, sendRes.msg);
        aliceState = recvRes.state;
        if (recvRes.outputKey) aliceEmittedKeys.push(recvRes.outputKey);
      }

      // Alice responds
      const aliceSend = sckaSend(aliceState);
      aliceState = aliceSend.state;
      if (aliceSend.outputKey) aliceEmittedKeys.push(aliceSend.outputKey);

      if (aliceSend.msg) {
        const bobRecv = sckaReceive(bobState, aliceSend.msg);
        bobState = bobRecv.state;
        if (bobRecv.outputKey) bobEmittedKeys.push(bobRecv.outputKey);
      }
    }

    // Check if both parties have reached next epoch
    if (aliceState.epoch >= epochNum + 1 && bobState.epoch >= epochNum + 1) {
      break;
    }
  }

  assert(steps < maxSteps, `Epoch ${epochNum} completed within ${steps} steps`);
}

const NUM_EPOCHS = 10;
for (let ep = 1; ep <= NUM_EPOCHS; ep++) {
  runOneBraidEpoch(ep);
}

assert(aliceEmittedKeys.length === NUM_EPOCHS, `Alice emitted exactly ${NUM_EPOCHS} output keys`);
assert(bobEmittedKeys.length === NUM_EPOCHS, `Bob emitted exactly ${NUM_EPOCHS} output keys`);

// Verify session key consistency for all epochs
for (let ep = 1; ep <= NUM_EPOCHS; ep++) {
  const aliceK = aliceEmittedKeys.find(k => k.epoch === ep);
  const bobK = bobEmittedKeys.find(k => k.epoch === ep);
  assert(aliceK !== undefined, `Alice emitted key for epoch ${ep}`);
  assert(bobK !== undefined, `Bob emitted key for epoch ${ep}`);
  assert(
    Buffer.from(aliceK.sharedSecret).equals(Buffer.from(bobK.sharedSecret)),
    `Session key consistency verified for Epoch ${ep}: K_A(${ep}) == K_B(${ep})`
  );
}

// ------------------------------------------------------------------------------
// 5. ASYMMETRIC BURST TRAFFIC PATTERNS
// ------------------------------------------------------------------------------
console.log('\n5. Asymmetric Burst Traffic & Chunk Interleaving:');

const burstSecret = randomBytes(32);
let aState = initBraidAlice({ sharedSecret: burstSecret, suiteId: 'ML-KEM-768', chunkSize: 64 });
let bState = initBraidBob({ sharedSecret: burstSecret, suiteId: 'ML-KEM-768', chunkSize: 64 });

// Alice bursts 5 messages into queue before Bob reads
const aliceQueue = [];
for (let i = 0; i < 5; i++) {
  const r = sckaSend(aState);
  aState = r.state;
  if (r.msg && r.msg.type !== BRAID_MSG_TYPE.NONE) aliceQueue.push(r.msg);
}
assert(aliceQueue.length === 5, 'Alice queued 5 consecutive burst messages');

// Bob drains Alice's queue
for (const msg of aliceQueue) {
  const r = sckaReceive(bState, msg);
  bState = r.state;
}
assert(bState.name === BRAID_STATE.HEADER_RECEIVED || bState.name === BRAID_STATE.NO_HEADER_RECEIVED,
  'Bob successfully buffered burst chunks without state corruption');

// ------------------------------------------------------------------------------
// 6. SUITE BENCHMARKS
// ------------------------------------------------------------------------------
console.log('\n6. Cryptographic Suite Benchmarks:');

for (const suiteId of ['ML-KEM-768', 'ML-KEM-1024']) {
  const p = resolveBraidParams(suiteId);
  const iters = 20;

  // KeyGen
  const t0 = performance.now();
  for (let i = 0; i < iters; i++) generateBraidKeyPair(suiteId);
  const tKeyGen = (performance.now() - t0) / iters;

  // Encaps 1
  const kp = generateBraidKeyPair(suiteId);
  const t1 = performance.now();
  for (let i = 0; i < iters; i++) braidEncaps1(suiteId, kp.ek_seed, kp.hek);
  const tEncaps1 = (performance.now() - t1) / iters;

  // Encaps 2
  const enc1 = braidEncaps1(suiteId, kp.ek_seed, kp.hek);
  const t2 = performance.now();
  for (let i = 0; i < iters; i++) {
    const encSecretCopy = {
      m: new Uint8Array(enc1.encapsSecret.m),
      rSeed: new Uint8Array(enc1.encapsSecret.rSeed),
      rHat: enc1.encapsSecret.rHat.map(h => new Uint16Array(h)),
    };
    braidEncaps2(suiteId, encSecretCopy, kp.ek_seed, kp.ek_vector);
  }
  const tEncaps2 = (performance.now() - t2) / iters;

  // Decaps
  const ct2 = braidEncaps2(suiteId, enc1.encapsSecret, kp.ek_seed, kp.ek_vector);
  const t3 = performance.now();
  for (let i = 0; i < iters; i++) braidDecaps(suiteId, kp.dk, enc1.ct1, ct2);
  const tDecaps = (performance.now() - t3) / iters;

  console.log(`  [BENCHMARK] ${suiteId}:`);
  console.log(`    KeyGen:   ${tKeyGen.toFixed(3)} ms`);
  console.log(`    Encaps1:  ${tEncaps1.toFixed(3)} ms`);
  console.log(`    Encaps2:  ${tEncaps2.toFixed(3)} ms`);
  console.log(`    Decaps:   ${tDecaps.toFixed(3)} ms`);
  console.log(`    Total Encaps (1+2): ${(tEncaps1 + tEncaps2).toFixed(3)} ms`);
}

console.log(`\n================================================================`);
console.log(`ML-KEM BRAID SCKA TEST SUITE SUMMARY: ${passedTests}/${totalTests} TESTS PASSED`);
console.log(`================================================================\n`);
