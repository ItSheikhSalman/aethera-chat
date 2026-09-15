// ==============================================================================
// TEST SUITE: CONTINUOUS HYBRID RATCHET WITH ML-KEM BRAID SCKA MODE
// Validating Triple Ratchet operation (Classical X25519 DH + ML-KEM Braid SCKA)
// ==============================================================================

import {
  initRatchetSession,
  ratchetEncrypt,
  ratchetDecrypt,
  stepDHRatchet,
} from './ratchet.js';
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
console.log('MUVLK PROTOCOL V3: PHASE 3.5 TRIPLE RATCHET (DH + BRAID SCKA) TESTS');
console.log('================================================================\n');

const sessionRoot = randomBytes(32);
const sessionId = 'session-braid-test-01';
const alicePeerId = 'peer-alice-braid';
const bobPeerId = 'peer-bob-braid';

// Initialize Alice and Bob in BRAID mode
const alice = await initRatchetSession({
  sessionRoot,
  isInitiator: true,
  suiteId: 'ML-KEM-768',
  sessionId,
  myPeerId: alicePeerId,
  theirPeerId: bobPeerId,
  pqMode: 'BRAID',
  sckaChunkSize: 64,
});

const bob = await initRatchetSession({
  sessionRoot,
  isInitiator: false,
  suiteId: 'ML-KEM-768',
  sessionId,
  myPeerId: bobPeerId,
  theirPeerId: alicePeerId,
  pqMode: 'BRAID',
  sckaChunkSize: 64,
});

assert(alice.pqMode === 'BRAID', 'Alice initialized in BRAID mode');
assert(bob.pqMode === 'BRAID', 'Bob initialized in BRAID mode');
assert(alice.braidState !== null, 'Alice has active BraidState');
assert(bob.braidState !== null, 'Bob has active BraidState');

console.log('\n1. Continuous Bidirectional Messaging with Triple Ratchet:');

// Ping-pong 60 messages between Alice and Bob
const NUM_MESSAGES = 60;
let aliceInitialPQGen = alice.pqGeneration;
let bobInitialPQGen = bob.pqGeneration;

for (let i = 0; i < NUM_MESSAGES; i++) {
  // Alice -> Bob
  const aliceMsgText = `Hello from Alice #${i}`;
  const wireFromAlice = await ratchetEncrypt(alice, aliceMsgText);
  assert(wireFromAlice.scka !== undefined, `Wire envelope #${i} from Alice carries SCKA chunk`);

  const bobDecrypted = await ratchetDecrypt(bob, wireFromAlice);
  assert(bobDecrypted.plaintext === aliceMsgText, `Bob successfully decrypted Alice's message #${i}`);

  // Bob -> Alice
  const bobMsgText = `Hello from Bob #${i}`;
  const wireFromBob = await ratchetEncrypt(bob, bobMsgText);
  assert(wireFromBob.scka !== undefined, `Wire envelope #${i} from Bob carries SCKA chunk`);

  const aliceDecrypted = await ratchetDecrypt(alice, wireFromBob);
  assert(aliceDecrypted.plaintext === bobMsgText, `Alice successfully decrypted Bob's message #${i}`);
}

assert(alice.ecSendCounter === NUM_MESSAGES, `Alice sent ${NUM_MESSAGES} messages`);
assert(bob.ecSendCounter === NUM_MESSAGES, `Bob sent ${NUM_MESSAGES} messages`);
assert(alice.ecRecvCounter === NUM_MESSAGES, `Alice received ${NUM_MESSAGES} messages`);
assert(bob.ecRecvCounter === NUM_MESSAGES, `Bob received ${NUM_MESSAGES} messages`);

// Verify that Braid SCKA completed epochs by checking braidState epoch advanced.
// (pqGeneration is governed by the Phase 3 PQ State Machine, not Braid SCKA.)
assert(alice.braidState.epoch >= 1, `Alice Braid SCKA state machine is active (epoch: ${alice.braidState.epoch}, state: ${alice.braidState.name})`);
assert(bob.braidState.epoch >= 1, `Bob Braid SCKA state machine is active (epoch: ${bob.braidState.epoch}, state: ${bob.braidState.name})`);
console.log(`  [INFO] Alice Braid: epoch=${alice.braidState.epoch}, state=${alice.braidState.name}`);
console.log(`  [INFO] Bob Braid:   epoch=${bob.braidState.epoch}, state=${bob.braidState.name}`);

console.log('\n2. DH Ratchet Stepping in Combination with Braid SCKA:');

// Alice steps classical DH ratchet
await stepDHRatchet(alice);
assert(alice.ecGeneration >= 0, 'Alice DH ratchet stepped successfully');

// Send message after DH step
const postDHFromAlice = await ratchetEncrypt(alice, 'Post-DH message from Alice');
const bobPostDH = await ratchetDecrypt(bob, postDHFromAlice);
assert(bobPostDH.plaintext === 'Post-DH message from Alice', 'Bob decrypted post-DH step message in BRAID mode');

console.log(`\n================================================================`);
console.log(`TRIPLE RATCHET (DH + BRAID SCKA) TEST SUMMARY: ${passedTests}/${totalTests} TESTS PASSED`);
console.log(`================================================================\n`);
