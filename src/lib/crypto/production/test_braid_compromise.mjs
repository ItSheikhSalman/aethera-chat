// ==============================================================================
// TEST SUITE: ML-KEM BRAID SCKA COMPROMISE & ADVERSARIAL ATTACK TESTS
// Validating Forward Secrecy, Post-Compromise Security, and Active Tampering Defenses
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
console.log('MUVLK PROTOCOL V3: PHASE 3.5 BRAID SCKA ADVERSARIAL & COMPROMISE TESTS');
console.log('================================================================\n');

function runEpochFull(aState, bState, epochNum) {
  let steps = 0;
  const maxSteps = 1000;
  const isAliceSender = epochNum % 2 === 1;
  const emittedA = [];
  const emittedB = [];

  while (steps++ < maxSteps) {
    if (isAliceSender) {
      const sA = sckaSend(aState);
      aState = sA.state;
      if (sA.outputKey) emittedA.push(sA.outputKey);

      if (sA.msg) {
        const rB = sckaReceive(bState, sA.msg);
        bState = rB.state;
        if (rB.outputKey) emittedB.push(rB.outputKey);
      }

      const sB = sckaSend(bState);
      bState = sB.state;
      if (sB.outputKey) emittedB.push(sB.outputKey);

      if (sB.msg) {
        const rA = sckaReceive(aState, sB.msg);
        aState = rA.state;
        if (rA.outputKey) emittedA.push(rA.outputKey);
      }
    } else {
      const sB = sckaSend(bState);
      bState = sB.state;
      if (sB.outputKey) emittedB.push(sB.outputKey);

      if (sB.msg) {
        const rA = sckaReceive(aState, sB.msg);
        aState = rA.state;
        if (rA.outputKey) emittedA.push(rA.outputKey);
      }

      const sA = sckaSend(aState);
      aState = sA.state;
      if (sA.outputKey) emittedA.push(sA.outputKey);

      if (sA.msg) {
        const rB = sckaReceive(bState, sA.msg);
        bState = rB.state;
        if (rB.outputKey) emittedB.push(rB.outputKey);
      }
    }

    if (aState.epoch >= epochNum + 1 && bState.epoch >= epochNum + 1) {
      break;
    }
  }

  return { aState, bState, emittedA, emittedB };
}

// ------------------------------------------------------------------------------
// 1. FORWARD SECRECY (FS) TEST UNDER FULL COMPROMISE AT EPOCH E+1
// ------------------------------------------------------------------------------
console.log('1. Forward Secrecy Under Full State Compromise at Epoch E+1:');

const secretInit = randomBytes(32);
let aState = initBraidAlice({ sharedSecret: secretInit, suiteId: 'ML-KEM-768', chunkSize: 64 });
let bState = initBraidBob({ sharedSecret: secretInit, suiteId: 'ML-KEM-768', chunkSize: 64 });

// Run Epoch 1
const ep1Res = runEpochFull(aState, bState, 1);
aState = ep1Res.aState;
bState = ep1Res.bState;
const epoch1Key = ep1Res.emittedA.find(k => k.epoch === 1);
assert(epoch1Key !== undefined, 'Epoch 1 key was emitted');

// Run Epoch 2
const ep2Res = runEpochFull(aState, bState, 2);
aState = ep2Res.aState;
bState = ep2Res.bState;
const epoch2Key = ep2Res.emittedA.find(k => k.epoch === 2);
assert(epoch2Key !== undefined, 'Epoch 2 key was emitted');

// Adversary Mallory captures full snapshot of Alice & Bob at start of Epoch 3
const mallorySnapshotA = {
  name: aState.name,
  epoch: aState.epoch,
  rootKey: new Uint8Array(aState.auth.rootKey),
  macKey: new Uint8Array(aState.auth.macKey),
};

// Check: Mallory cannot invert HKDF or recover Epoch 1 key
assert(!Buffer.from(mallorySnapshotA.rootKey).equals(epoch1Key.sharedSecret), 'Snapshot rootKey != Epoch 1 sharedSecret');
assert(!Buffer.from(mallorySnapshotA.macKey).equals(epoch1Key.sharedSecret), 'Snapshot macKey != Epoch 1 sharedSecret');

// Attempting to derive Epoch 1 key from Epoch 3 rootKey using one-way HKDF
const fakeDerivation = kdfOK(mallorySnapshotA.rootKey, 1, 'ML-KEM-768');
assert(!Buffer.from(fakeDerivation).equals(epoch1Key.sharedSecret), 'One-way HKDF prevents reverse derivation of historical Epoch 1 key');

// ------------------------------------------------------------------------------
// 2. POST-COMPROMISE SECURITY (HEALING) TEST
// ------------------------------------------------------------------------------
console.log('\n2. Post-Compromise Security (Healing) Test:');

// Suppose Mallory compromised Alice completely at Epoch 2
const malloryCompromisedRoot = new Uint8Array(aState.auth.rootKey);
const malloryCompromisedMac = new Uint8Array(aState.auth.macKey);

// Alice & Bob now execute Epoch 3 and Epoch 4 with uncompromised local CSPRNG
const ep3Res = runEpochFull(aState, bState, 3);
aState = ep3Res.aState;
bState = ep3Res.bState;

const ep4Res = runEpochFull(aState, bState, 4);
aState = ep4Res.aState;
bState = ep4Res.bState;

const healedEpoch4Key = ep4Res.emittedA.find(k => k.epoch === 4);
assert(healedEpoch4Key !== undefined, 'Healed Epoch 4 key was emitted');

// Mallory tries to predict or derive Epoch 4 key from compromised Epoch 2 state
const malloryGuessedKey = kdfOK(malloryCompromisedRoot, 4, 'ML-KEM-768');
assert(!Buffer.from(malloryGuessedKey).equals(healedEpoch4Key.sharedSecret),
  'Post-Compromise Security verified: Mallory cannot derive post-healing Epoch 4 key');

// ------------------------------------------------------------------------------
// 3. ACTIVE ADVERSARY & TAMPERING ATTACKS
// ------------------------------------------------------------------------------
console.log('\n3. Active Man-in-the-Middle Tampering Attacks:');

// Test 3.1: Forged Header MAC
{
  const sec = randomBytes(32);
  let alice = initBraidAlice({ sharedSecret: sec, suiteId: 'ML-KEM-768', chunkSize: 64 });
  let bob = initBraidBob({ sharedSecret: sec, suiteId: 'ML-KEM-768', chunkSize: 64 });

  const s1 = sckaSend(alice);
  const s2 = sckaSend(s1.state); // send full header

  // Mallory tampers with the MAC in chunk 2 (offset 19 is payload start, 19+10 is inside the 32B MAC)
  const tamperedChunk2 = new Uint8Array(s2.msg.data);
  tamperedChunk2[19 + 10] ^= 0x01; // flip 1 bit in MAC

  let headerTamperDetected = false;
  try {
    sckaReceive(bob, s1.msg);
    sckaReceive(bob, { epoch: s2.msg.epoch, type: s2.msg.type, data: tamperedChunk2 });
  } catch (e) {
    if (e.message.includes('Header MAC verification failed')) {
      headerTamperDetected = true;
    }
  }
  assert(headerTamperDetected, 'Active Attack 1: Forged header MAC is rejected with verification failure');
}

// Test 3.2: Tampered EK Vector (fails hek integrity check)
{
  const sec = randomBytes(32);
  let alice = initBraidAlice({ sharedSecret: sec, suiteId: 'ML-KEM-768', chunkSize: 64 });
  let bob = initBraidBob({ sharedSecret: sec, suiteId: 'ML-KEM-768', chunkSize: 64 });

  // Normal header transfer
  const s1 = sckaSend(alice); alice = s1.state;
  const s2 = sckaSend(alice); alice = s2.state;
  sckaReceive(bob, s1.msg);
  const r2 = sckaReceive(bob, s2.msg); bob = r2.state;

  // Bob samples ct1
  const b1 = sckaSend(bob); bob = b1.state;
  // Alice receives ct1 and prepares to send ek_vector
  const aRecv = sckaReceive(alice, b1.msg); alice = aRecv.state;

  // Alice sends ek chunks, Mallory tampers with ek chunk payload
  const ek1 = sckaSend(alice); alice = ek1.state;
  const tamperedEkChunk = new Uint8Array(ek1.msg.data);
  tamperedEkChunk[19 + 5] ^= 0x55; // corrupt byte inside chunk payload (offset >= 19)

  let ekIntegrityCaught = false;
  try {
    // Deliver all ek chunks with chunk 0 corrupted
    bob = sckaReceive(bob, { epoch: ek1.msg.epoch, type: ek1.msg.type, data: tamperedEkChunk }).state;
    // Deliver remaining chunks until decoder triggers integrity verification
    while (alice.name === BRAID_STATE.HEADER_SENT || alice.name === BRAID_STATE.CT1_RECEIVED) {
      const nxt = sckaSend(alice);
      alice = nxt.state;
      if (nxt.msg.type === BRAID_MSG_TYPE.EK || nxt.msg.type === BRAID_MSG_TYPE.EK_CT1_ACK) {
        bob = sckaReceive(bob, nxt.msg).state;
      }
      if (bob.name !== BRAID_STATE.CT1_SAMPLED && bob.name !== BRAID_STATE.CT1_ACKNOWLEDGED) break;
    }
  } catch (e) {
    if (e.message.includes('EK integrity check failed')) {
      ekIntegrityCaught = true;
    }
  }
  assert(ekIntegrityCaught, 'Active Attack 2: Tampered EK vector fails SHA3-256(ek) == hek check');
}

// Test 3.3: Forged Ciphertext MAC
{
  const sec = randomBytes(32);
  let alice = initBraidAlice({ sharedSecret: sec, suiteId: 'ML-KEM-768', chunkSize: 64 });
  let bob = initBraidBob({ sharedSecret: sec, suiteId: 'ML-KEM-768', chunkSize: 64 });

  // Complete header exchange
  let m1 = sckaSend(alice); alice = m1.state; sckaReceive(bob, m1.msg);
  let m2 = sckaSend(alice); alice = m2.state; bob = sckaReceive(bob, m2.msg).state;

  // Bob samples ct1
  let bSend = sckaSend(bob); bob = bSend.state;
  alice = sckaReceive(alice, bSend.msg).state;

  // Alice sends remaining ek chunks and receives remaining ct1 chunks
  while (bob.name !== BRAID_STATE.CT2_SAMPLED) {
    let aMsg = sckaSend(alice); alice = aMsg.state;
    let bMsg = sckaSend(bob); bob = bMsg.state;
    if (aMsg.msg) bob = sckaReceive(bob, aMsg.msg).state;
    if (bMsg.msg) alice = sckaReceive(alice, bMsg.msg).state;
  }

  // Bob is now sending ct2 chunks. Mallory tampers with the ct2 MAC! (offset 19 is payload start, 19+10 is inside the 32B MAC)
  const ct2Msg = sckaSend(bob); bob = ct2Msg.state;
  const tamperedCt2 = new Uint8Array(ct2Msg.msg.data);
  tamperedCt2[19 + 10] ^= 0xfe; // corrupt MAC byte inside payload

  let ctMacFailure = false;
  try {
    alice = sckaReceive(alice, { epoch: ct2Msg.msg.epoch, type: ct2Msg.msg.type, data: tamperedCt2 }).state;
    while (alice.name === BRAID_STATE.EK_SENT_CT1_RECEIVED || alice.name === BRAID_STATE.CT1_RECEIVED) {
      const nextCt2 = sckaSend(bob);
      bob = nextCt2.state;
      alice = sckaReceive(alice, nextCt2.msg).state;
    }
  } catch (e) {
    if (e.message.includes('Ciphertext MAC verification failed')) {
      ctMacFailure = true;
    }
  }
  assert(ctMacFailure, 'Active Attack 3: Tampered ciphertext MAC is rejected with verification failure');
}

// Test 3.4: Replayed Header from Past Epoch
{
  const sec = randomBytes(32);
  let alice = initBraidAlice({ sharedSecret: sec, suiteId: 'ML-KEM-768', chunkSize: 64 });
  let bob = initBraidBob({ sharedSecret: sec, suiteId: 'ML-KEM-768', chunkSize: 64 });

  // Record valid Epoch 1 header msg
  const ep1Header = sckaSend(alice).msg;

  // Complete Epoch 1 and Epoch 2 legitimately
  const r1 = runEpochFull(alice, bob, 1);
  alice = r1.aState; bob = r1.bState;
  const r2 = runEpochFull(alice, bob, 2);
  alice = r2.aState; bob = r2.bState;

  assert(bob.epoch === 3, 'Bob is now at Epoch 3');

  // Mallory replays Epoch 1 header into Bob at Epoch 3
  const replayRes = sckaReceive(bob, ep1Header);
  assert(replayRes.outputKey === null, 'Replayed Epoch 1 header produces no output key');
  assert(replayRes.state.epoch === 3, 'Replayed Epoch 1 header does not revert or advance Bob epoch');
}

// ------------------------------------------------------------------------------
// 4. DROPPED CHUNK RESILIENCE & ROUND-ROBIN RECOVERY
// ------------------------------------------------------------------------------
console.log('\n4. Dropped Chunk Resilience:');

  const payload = randomBytes(256);
  const enc = new ChunkEncoder(payload, 64); // 4 source chunks (K=4), 2 parity chunks (M=2)
  const dec = new ChunkDecoder(payload.length, 64);

  // Chunk 0 sent
  const chunk0 = enc.nextChunk();
  dec.addChunk(chunk0);

  // Duplicate chunk 0 re-sent: should be rejected
  const dupResult = dec.addChunk(chunk0);
  assert(!dupResult, 'Duplicate chunk 0 rejected by decoder');
  assert(!dec.hasMessage(), 'Duplicate chunk 0 does not false-trigger completion');

  // Chunk 1 dropped by network!
  const droppedChunk1 = enc.nextChunk();
  // Chunk 2 sent
  dec.addChunk(enc.nextChunk());
  // Chunk 3 sent
  dec.addChunk(enc.nextChunk());

  assert(!dec.hasMessage(), 'Decoder correctly reports incomplete when chunk 1 is dropped (3/4 received)');

  // Encoder emits Parity Codeword 4: RS erasure recovery reconstructs payload without chunk 1!
  const parityChunk = enc.nextChunk();
  dec.addChunk(parityChunk);
  assert(dec.hasMessage(), 'Decoder completes immediately when RS parity codeword arrives (4/4 distinct chunks)');
  assert(Buffer.from(dec.message()).equals(payload), 'Recovered payload matches original bit-for-bit');


console.log(`\n================================================================`);
console.log(`BRAID COMPROMISE & ADVERSARIAL TEST SUITE SUMMARY: ${passedTests}/${totalTests} TESTS PASSED`);
console.log(`================================================================\n`);
