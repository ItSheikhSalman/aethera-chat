// ==============================================================================
// MUVLK PHASE 7 — STATE MACHINE & PROTOCOL TRANSITION ABUSE TEST SUITE
// Requirement 6.2: Attacks the state machines, invalid orderings, concurrent
// transitions, replayed steps, and ensures fail-closed transaction guarantees.
// ==============================================================================

import crypto from 'node:crypto';
import { HandshakeStateMachine } from './handshakeStateMachine.js';
import { ROOM_POLICIES } from './suiteRegistry.js';
import {
  generateX25519KeyPair,
  x25519SharedSecret,
} from './x25519.js';
import {
  generateKemKeyPair,
  kemEncapsulate,
  kemDecapsulate,
  combineHybridIKM,
} from './postQuantum.js';
import {
  MessageReplayGuard,
  MessageCounterState,
  createEnvelopeHeader,
  serializeEnvelopeForWire,
  parseEnvelopeFromWire,
  MESSAGE_TYPE,
} from './messageEnvelope.js';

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
console.log('MUVLK PHASE 7 STATE MACHINE & PROTOCOL TRANSITION ABUSE SUITE');
console.log('============================================================\n');

// ------------------------------------------------------------------------------
// Test 1: Handshake Invalid Orderings & Role Violations
// ------------------------------------------------------------------------------
console.log('1. Testing Handshake State Machine Role Violations & Out-of-Order Calls...');

const roomSecret = 'HighEntropyRoomSecret-2026-SuperSecure-MUVLK-RoomAuth';
const aliceId = 'peer_alice_001';
const bobId = 'peer_bob_002';
const roomId = 'room_state_machine_abuse_01';

// A) Non-initiator calling startHello must be rejected
const bobResponder = new HandshakeStateMachine(bobId, roomSecret, false, {
  version: 3,
  suiteId: 'MUVLK_V3_STANDARD',
  policy: ROOM_POLICIES.STANDARD,
});

let nonInitiatorRejected = false;
try {
  await bobResponder.startHello(roomId, new Uint8Array(32), new Uint8Array(1184));
} catch (e) {
  nonInitiatorRejected = e.message.includes('Only initiator can start HELLO');
}
assert(nonInitiatorRejected, 'Responder calling startHello() is strictly rejected');

// B) Initiator processing WELCOME before HELLO is started
const aliceInitiator = new HandshakeStateMachine(aliceId, roomSecret, true, {
  version: 3,
  suiteId: 'MUVLK_V3_STANDARD',
  policy: ROOM_POLICIES.STANDARD,
});

let welcomeBeforeHelloRejected = false;
try {
  await aliceInitiator.processWelcome({ type: 'handshake-welcome' }, new Uint8Array(32));
} catch (e) {
  welcomeBeforeHelloRejected = true;
}
assert(welcomeBeforeHelloRejected, 'Calling processWelcome() in START state is rejected');

// C) Responder processing CONFIRM before HELLO
let confirmBeforeHelloRejected = false;
try {
  await bobResponder.processConfirm({ type: 'handshake-confirm' });
} catch (e) {
  confirmBeforeHelloRejected = true;
}
assert(confirmBeforeHelloRejected, 'Calling processConfirm() before processHello() is rejected');

// ------------------------------------------------------------------------------
// Test 2: Valid Handshake Flow Followed by Post-Complete Transitions
// ------------------------------------------------------------------------------
console.log('\n2. Testing Replay & Illegal State Transitions After Handshake COMPLETE...');

// Generate real keys
const aliceX = generateX25519KeyPair();
const aliceKem = generateKemKeyPair('ML-KEM-768');
const bobX = generateX25519KeyPair();

// Step 1: Alice startHello
const helloMsg = await aliceInitiator.startHello(roomId, aliceX.publicKey, aliceKem.publicKey);
assert(aliceInitiator.state === 'AWAIT_WELCOME', 'Alice state is AWAIT_WELCOME');

// Step 2: Bob processHello
bobResponder.state = 'START';
const enc = kemEncapsulate('ML-KEM-768', new Uint8Array(helloMsg.pqKey));
const bobClassical = x25519SharedSecret(bobX.privateKey, new Uint8Array(helloMsg.classicalKey));
const bobIkm = combineHybridIKM(bobClassical, enc.sharedSecret);

const welcomeMsg = await bobResponder.processHello(helloMsg, bobX.publicKey, enc.cipherText, bobIkm);
assert(bobResponder.state === 'AWAIT_CONFIRM', 'Bob state is AWAIT_CONFIRM');

// Step 3: Alice processWelcome
const alicePq = kemDecapsulate('ML-KEM-768', new Uint8Array(welcomeMsg.pqCiphertext), aliceKem.secretKey);
const aliceClassical = x25519SharedSecret(aliceX.privateKey, new Uint8Array(welcomeMsg.classicalKey));
const aliceIkm = combineHybridIKM(aliceClassical, alicePq);

const confirmMsg = await aliceInitiator.processWelcome(welcomeMsg, aliceIkm);
assert(aliceInitiator.state === 'AWAIT_CONFIRM_ACK', 'Alice state is AWAIT_CONFIRM_ACK');
assert(aliceInitiator.sessionRoot instanceof Uint8Array, 'Alice sessionRoot derived');

// Step 4: Bob processConfirm
const confirmAckMsg = await bobResponder.processConfirm(confirmMsg);
assert(bobResponder.state === 'ESTABLISHED', 'Bob state is ESTABLISHED');
assert(bobResponder.sessionRoot instanceof Uint8Array, 'Bob sessionRoot derived');

// Step 5: Alice processConfirmAck
await aliceInitiator.processConfirmAck(confirmAckMsg);
assert(aliceInitiator.state === 'ESTABLISHED', 'Alice state is ESTABLISHED');

// Verify session roots match
assert(
  Buffer.from(aliceInitiator.sessionRoot).equals(Buffer.from(bobResponder.sessionRoot)),
  'Alice and Bob derived identical SessionRoot'
);

// D) Attempting to send duplicate HELLO to Bob who is already ESTABLISHED
let duplicateHelloRejected = false;
try {
  await bobResponder.processHello(helloMsg, bobX.publicKey, enc.cipherText, bobIkm);
} catch (e) {
  duplicateHelloRejected = true;
}
assert(duplicateHelloRejected, 'Duplicate HELLO to already ESTABLISHED peer is rejected');

// E) Attempting duplicate CONFIRM to Bob who is already ESTABLISHED
let duplicateConfirmRejected = false;
try {
  await bobResponder.processConfirm(confirmMsg);
} catch (e) {
  duplicateConfirmRejected = true;
}
assert(duplicateConfirmRejected, 'Duplicate CONFIRM to already ESTABLISHED peer is rejected');

// F) Calling startHello on already ESTABLISHED initiator
let helloAfterCompleteRejected = false;
try {
  await aliceInitiator.startHello(roomId, aliceX.publicKey, aliceKem.publicKey);
} catch (e) {
  helloAfterCompleteRejected = true;
}
assert(helloAfterCompleteRejected, 'Calling startHello() on ESTABLISHED state is rejected');

// ------------------------------------------------------------------------------
// Test 3: Replay Guard & Counter Abuse
// ------------------------------------------------------------------------------
console.log('\n3. Testing Message Counter & Replay Guard Abuse Surface...');

const replayGuard = new MessageReplayGuard(512);
const counterState = new MessageCounterState();
const sessionId = 'test_session_abuse_001';
const epoch = 1;

// Normal in-order sequence
for (let i = 0; i < 20; i++) {
  const nextCtr = counterState.next(sessionId, epoch);
  const check = replayGuard.check(sessionId, epoch, nextCtr);
  assert(check.ok, `In-order counter ${nextCtr} accepted`);
  replayGuard.commit(sessionId, epoch, nextCtr);
}

// A) Immediate duplicate replay (counter = 10)
const duplicateCheck = replayGuard.check(sessionId, epoch, 10);
assert(!duplicateCheck.ok && duplicateCheck.reason.includes('replayed'), 'Immediate duplicate counter replay rejected');

// B) Out-of-order counter within sliding window (e.g., skip 20..24, receive 25)
const outOfOrderCheck = replayGuard.check(sessionId, epoch, 25);
assert(outOfOrderCheck.ok, 'Out-of-order forward counter within window accepted');
replayGuard.commit(sessionId, epoch, 25);

// Replay of out-of-order counter 25
const oooReplayCheck = replayGuard.check(sessionId, epoch, 25);
assert(!oooReplayCheck.ok && oooReplayCheck.reason.includes('replayed'), 'Replay of out-of-order counter 25 rejected');

// C) Extreme stale counter outside sliding window (counter = 100 when maxCounter = 1000, window = 512)
replayGuard.commit(sessionId, epoch, 1000);
const staleCheck = replayGuard.check(sessionId, epoch, 100);
assert(!staleCheck.ok && staleCheck.reason.includes('outside replay window'), 'Counter outside sliding window rejected');

// D) Stale epoch injection
const staleEpochCheck = replayGuard.check(sessionId, 0, 5);
assert(!staleEpochCheck.ok && staleEpochCheck.reason.includes('stale key epoch'), 'Stale epoch strictly rejected');

// ------------------------------------------------------------------------------
// Test 4: Fail-Closed Invariant on Corrupted Authentication
// ------------------------------------------------------------------------------
console.log('\n4. Testing Fail-Closed Invariant: Corrupted Authenticator Zeroizes State...');

const charlieInitiator = new HandshakeStateMachine('charlie', roomSecret, true, {
  version: 3,
  suiteId: 'MUVLK_V3_STANDARD',
  policy: ROOM_POLICIES.STANDARD,
});

const daveResponder = new HandshakeStateMachine('dave', roomSecret, false, {
  version: 3,
  suiteId: 'MUVLK_V3_STANDARD',
  policy: ROOM_POLICIES.STANDARD,
});

const charlieX = generateX25519KeyPair();
const charlieKem = generateKemKeyPair('ML-KEM-768');
const daveX = generateX25519KeyPair();

const charlieHello = await charlieInitiator.startHello(roomId, charlieX.publicKey, charlieKem.publicKey);

// Dave generates legitimate welcome
const daveEnc = kemEncapsulate('ML-KEM-768', new Uint8Array(charlieHello.pqKey));
const daveClassical = x25519SharedSecret(daveX.privateKey, new Uint8Array(charlieHello.classicalKey));
const daveIkm = combineHybridIKM(daveClassical, daveEnc.sharedSecret);

const daveWelcome = await daveResponder.processHello(charlieHello, daveX.publicKey, daveEnc.cipherText, daveIkm);

// Tamper with auth tag in welcome message
const tamperedWelcome = JSON.parse(JSON.stringify(daveWelcome));
tamperedWelcome.authTag[0] ^= 0xff; // Invert bits of authTag

const charliePq = kemDecapsulate('ML-KEM-768', new Uint8Array(tamperedWelcome.pqCiphertext), charlieKem.secretKey);
const charlieClassical = x25519SharedSecret(charlieX.privateKey, new Uint8Array(tamperedWelcome.classicalKey));
const charlieIkm = combineHybridIKM(charlieClassical, charliePq);

let tamperedWelcomeFailed = false;
try {
  await charlieInitiator.processWelcome(tamperedWelcome, charlieIkm);
} catch (e) {
  tamperedWelcomeFailed = e.message.includes('Invalid Responder Auth Tag');
}
assert(tamperedWelcomeFailed, 'Corrupted authTag in WELCOME strictly rejected');
assert(charlieInitiator.state !== 'ESTABLISHED', 'Initiator state does NOT transition to ESTABLISHED on auth failure');
assert(charlieInitiator.sessionRoot === null, 'Initiator does NOT commit sessionRoot on auth failure');

// Tamper with confirm authTag to Dave
const validConfirm = await charlieInitiator.processWelcome(daveWelcome, charlieIkm);
const tamperedConfirm = JSON.parse(JSON.stringify(validConfirm));
tamperedConfirm.authTag[0] ^= 0xff;

let tamperedConfirmFailed = false;
try {
  await daveResponder.processConfirm(tamperedConfirm);
} catch (e) {
  tamperedConfirmFailed = e.message.includes('Invalid Initiator Auth Tag');
}
assert(tamperedConfirmFailed, 'Corrupted authTag in CONFIRM strictly rejected by responder');
assert(daveResponder.state !== 'ESTABLISHED', 'Responder state does NOT transition to ESTABLISHED on auth failure');
assert(daveResponder.sessionRoot === null, 'Responder does NOT commit sessionRoot on auth failure');

console.log('\n============================================================');
console.log(`STATE MACHINE ABUSE SUITE: ${passedTests}/${totalTests} TESTS PASSED`);
console.log('Result: All illegal transitions, role violations, and replays rejected.');
console.log('Status: 100% fail-closed state invariants verified.');
console.log('============================================================\n');
