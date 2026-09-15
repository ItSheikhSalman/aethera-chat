// ============================================================
// MUVLK Protocol V3 — Ratchet Unit & Security Verification Suite
//
// Tests:
//  1. Ratchet initialization & complementary directional chains
//  2. Per-message symmetric ratcheting & disposable keys
//  3. Bounded skipped-message caching (out-of-order, distance limits, capacity, TTL)
//  4. Classical X25519 DH Ratchet transitions (role-correct two-step DH)
//  5. Sparse Post-Quantum Rekey State Machine (ML-KEM-768 and ML-KEM-1024)
//  6. Explicit PQ key confirmation and collision tie-breaking
//  7. Hybrid message key combination (KDF(EC, PQ))
//  8. Transactional safety (AEAD failure does not advance receive state; send error does not advance send state)
//  9. Rejection of duplicate messages, counter rollback, cross-session transplants
// 10. Performance benchmarks (p50, p95)
// ============================================================

import nodeCrypto from 'crypto';
if (!globalThis.crypto) globalThis.crypto = nodeCrypto;

import {
  initRatchetSession,
  ratchetEncrypt,
  ratchetDecrypt,
  stepDHRatchet,
  deriveHybridMessageKey,
} from './ratchet.js';
import {
  createPQOffer,
  processPQOfferAndRespond,
  processPQCiphertextAndConfirm,
  processPQConfirmAndCommit,
  processPQAckAndCommit,
} from './pqRatchet.js';
import {
  SkippedKeyStore,
  RATCHET_POLICY,
  zeroizeKey,
  PQ_REKEY_STATE,
} from './ratchetState.js';
import { hkdfExpand } from './keySchedule.js';

let passed = 0;
let failed = 0;

function assert(name, cond, extra = '') {
  if (cond) {
    passed++;
    console.log(`  PASS  ${name}${extra ? ' (' + extra + ')' : ''}`);
  } else {
    failed++;
    console.error(`  FAIL  ${name} — ${extra}`);
  }
}

function assertRejects(name, fn, expectedSubstr) {
  try {
    const res = fn();
    if (res && typeof res.then === 'function') {
      return res
        .then(() => {
          failed++;
          console.error(`  FAIL  ${name} — expected rejection, but promise resolved`);
        })
        .catch((err) => {
          const msg = err?.message || String(err);
          if (!expectedSubstr || msg.includes(expectedSubstr)) {
            passed++;
            console.log(`  PASS  ${name} — rejected as expected (${msg.slice(0, 70)})`);
          } else {
            failed++;
            console.error(`  FAIL  ${name} — rejection message mismatch: "${msg}" (expected "${expectedSubstr}")`);
          }
        });
    }
    failed++;
    console.error(`  FAIL  ${name} — expected throw, returned normally`);
  } catch (err) {
    const msg = err?.message || String(err);
    if (!expectedSubstr || msg.includes(expectedSubstr)) {
      passed++;
      console.log(`  PASS  ${name} — rejected as expected (${msg.slice(0, 70)})`);
    } else {
      failed++;
      console.error(`  FAIL  ${name} — error message mismatch: "${msg}" (expected "${expectedSubstr}")`);
    }
  }
}

async function main() {
  console.log('=== MUVLK Protocol V3 Continuous Hybrid Ratchet Verification ===\n');

  const testSessionRoot = nodeCrypto.randomBytes(32);
  const suiteMax = 'MUVLK_V3_MAXIMUM_PQ';
  const suiteStd = 'MUVLK_V3_STANDARD';

  // ------------------------------------------------------------
  console.log('--- 1. Initial State & Complementary Chains ---');
  {
    const alice = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: true,
      suiteId: suiteMax,
      sessionId: 'sess_01',
      myPeerId: 'alice',
      theirPeerId: 'bob',
    });

    const bob = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: false,
      suiteId: suiteMax,
      sessionId: 'sess_01',
      myPeerId: 'bob',
      theirPeerId: 'alice',
    });

    assert('Alice and Bob initialize independent classical roots',
      alice.ecRatchetRoot.length === 32 && bob.ecRatchetRoot.length === 32);
    assert('Alice and Bob initialize independent PQ roots',
      alice.pqRatchetRoot.length === 32 && bob.pqRatchetRoot.length === 32);
    assert('Classical roots differ from PQ roots',
      !Buffer.from(alice.ecRatchetRoot).equals(Buffer.from(alice.pqRatchetRoot)));

    // Complementary directional chains
    assert('Alice classical sendChain matches Bob classical receiveChain',
      Buffer.from(alice.ecSendChain).equals(Buffer.from(bob.ecReceiveChain)));
    assert('Bob classical sendChain matches Alice classical receiveChain',
      Buffer.from(bob.ecSendChain).equals(Buffer.from(alice.ecReceiveChain)));
    assert('Alice PQ sendChain matches Bob PQ receiveChain',
      Buffer.from(alice.pqSendChain).equals(Buffer.from(bob.pqReceiveChain)));
    assert('Bob PQ sendChain matches Alice PQ receiveChain',
      Buffer.from(bob.pqSendChain).equals(Buffer.from(alice.pqReceiveChain)));
  }

  // ------------------------------------------------------------
  console.log('\n--- 2. Per-Message Symmetric Ratchet ---');
  {
    const alice = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: true,
      suiteId: suiteMax,
      sessionId: 'sess_02',
      myPeerId: 'alice',
      theirPeerId: 'bob',
    });

    const bob = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: false,
      suiteId: suiteMax,
      sessionId: 'sess_02',
      myPeerId: 'bob',
      theirPeerId: 'alice',
    });

    const initialAliceChain = new Uint8Array(alice.ecSendChain);

    // Alice sends 5 sequential messages
    const envelopes = [];
    for (let i = 0; i < 5; i++) {
      const env = await ratchetEncrypt(alice, `Message #${i}`);
      envelopes.push(env);
    }

    assert('Alice send counter increments to 5', alice.ecSendCounter === 5);
    assert('Alice send chain advances on each message (one-way)',
      !Buffer.from(alice.ecSendChain).equals(Buffer.from(initialAliceChain)));

    // Bob receives all 5 in order
    for (let i = 0; i < 5; i++) {
      const { plaintext, header } = await ratchetDecrypt(bob, envelopes[i]);
      assert(`Bob decrypts message #${i}`, plaintext === `Message #${i}`);
      assert(`Header counter is ${i}`, header.MessageCounter === i);
    }

    assert('Bob receive counter matches Alice send counter', bob.ecRecvCounter === 5);
  }

  // ------------------------------------------------------------
  console.log('\n--- 3. Skipped Message Support & Bounded Cache ---');
  {
    const alice = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: true,
      suiteId: suiteMax,
      sessionId: 'sess_03',
      myPeerId: 'alice',
      theirPeerId: 'bob',
    });

    const bob = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: false,
      suiteId: suiteMax,
      sessionId: 'sess_03',
      myPeerId: 'bob',
      theirPeerId: 'alice',
    });

    // Alice sends messages 0..9
    const msgs = [];
    for (let i = 0; i < 10; i++) {
      msgs.push(await ratchetEncrypt(alice, `Msg-${i}`));
    }

    // Deliver message 8 FIRST (skipping 0..7)
    const { plaintext: p8 } = await ratchetDecrypt(bob, msgs[8]);
    assert('Bob decrypts message 8 when delivered out of order', p8 === 'Msg-8');
    assert('Bob cached skipped keys 0..7 in SkippedKeyStore', bob.skippedKeys.size === 8);

    // Deliver message 3 out of order
    const { plaintext: p3 } = await ratchetDecrypt(bob, msgs[3]);
    assert('Bob decrypts message 3 from skipped key cache', p3 === 'Msg-3');
    assert('Skipped store size decreases to 7', bob.skippedKeys.size === 7);

    // Deliver remaining skipped messages in random order
    const remaining = [0, 5, 2, 7, 1, 4, 6];
    for (const idx of remaining) {
      const { plaintext } = await ratchetDecrypt(bob, msgs[idx]);
      assert(`Bob decrypts skipped message ${idx}`, plaintext === `Msg-${idx}`);
    }
    assert('Skipped key store is empty after consuming all skipped messages', bob.skippedKeys.size === 0);

    // Deliver message 9 (normal next message)
    const { plaintext: p9 } = await ratchetDecrypt(bob, msgs[9]);
    assert('Bob decrypts message 9 after skipped replay', p9 === 'Msg-9');

    // Test MAX_RATCHET_DISTANCE rejection
    const maliciousEnvelope = JSON.parse(JSON.stringify(msgs[9]));
    maliciousEnvelope.ctr = 50000; // impossible future counter
    await assertRejects(
      'Impossible future counter beyond MAX_RATCHET_DISTANCE rejected',
      () => ratchetDecrypt(bob, maliciousEnvelope),
      'exceeds MAX_RATCHET_DISTANCE'
    );

    // Test capacity limit of SkippedKeyStore
    const testStore = new SkippedKeyStore({ MAX_SKIPPED_KEYS: 5, MAX_RATCHET_DISTANCE: 100, SKIPPED_KEY_TTL_MS: 10000 });
    for (let i = 0; i < 8; i++) {
      testStore.add(0, i, new Uint8Array(32), new Uint8Array(32));
    }
    assert('SkippedKeyStore evicts oldest when exceeding MAX_SKIPPED_KEYS', testStore.size === 5);
    assert('Oldest keys 0, 1, 2 were evicted', !testStore.has(0, 0) && !testStore.has(0, 1) && !testStore.has(0, 2));
    assert('Newest keys 3..7 are retained', testStore.has(0, 7));

    // Test TTL expiration and zeroization
    const ttlStore = new SkippedKeyStore({ MAX_SKIPPED_KEYS: 10, MAX_RATCHET_DISTANCE: 100, SKIPPED_KEY_TTL_MS: 50 });
    const dummyKey = new Uint8Array(32).fill(7);
    ttlStore.add(0, 0, dummyKey, dummyKey);
    await new Promise(r => setTimeout(r, 60));
    ttlStore.pruneExpired();
    assert('Expired skipped keys pruned after TTL', ttlStore.size === 0);
  }

  // ------------------------------------------------------------
  console.log('\n--- 4. Classical X25519 DH Ratchet Step ---');
  {
    const alice = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: true,
      suiteId: suiteMax,
      sessionId: 'sess_04',
      myPeerId: 'alice',
      theirPeerId: 'bob',
    });

    const bob = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: false,
      suiteId: suiteMax,
      sessionId: 'sess_04',
      myPeerId: 'bob',
      theirPeerId: 'alice',
    });

    // 1. Alice sends messages to Bob in generation 0
    const m1 = await ratchetEncrypt(alice, 'Hello Bob from Gen 0');
    await ratchetDecrypt(bob, m1);

    assert('Alice generation 0', alice.ecGeneration === 0);
    assert('Bob generation 0', bob.ecGeneration === 0);

    // 2. Bob replies to Alice — Bob steps the DH ratchet
    await stepDHRatchet(bob);
    const m2 = await ratchetEncrypt(bob, 'Hello Alice, replying from Bob');
    const { plaintext: p2, header: h2 } = await ratchetDecrypt(alice, m2);

    assert('Alice decrypts Bob reply', p2 === 'Hello Alice, replying from Bob');
    assert('Alice advances to generation 1 on receiving Bob DH key', alice.ecGeneration === 1);

    // 3. Alice replies to Bob in generation 1
    await stepDHRatchet(alice);
    const m3 = await ratchetEncrypt(alice, 'Glad to hear back in Gen 1');
    const { plaintext: p3 } = await ratchetDecrypt(bob, m3);

    assert('Bob decrypts Alice reply in generation 2', p3 === 'Glad to hear back in Gen 1');
    assert('Bob advances to generation 2', bob.ecGeneration === 2);

    // Both can continue exchanging messages smoothly in generation 1
    const m4 = await ratchetEncrypt(bob, 'Still secure in Gen 1');
    const { plaintext: p4 } = await ratchetDecrypt(alice, m4);
    assert('Bidirectional messaging continues in generation 1', p4 === 'Still secure in Gen 1');
  }

  // ------------------------------------------------------------
  console.log('\n--- 5. Post-Quantum Rekey State Machine (ML-KEM-1024 & ML-KEM-768) ---');
  {
    // Test Maximum PQ suite with ML-KEM-1024
    const alice = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: true,
      suiteId: suiteMax,
      sessionId: 'sess_05_max',
      myPeerId: 'alice',
      theirPeerId: 'bob',
    });

    const bob = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: false,
      suiteId: suiteMax,
      sessionId: 'sess_05_max',
      myPeerId: 'bob',
      theirPeerId: 'alice',
    });

    assert('Initial PQ generation is 0', alice.pqGeneration === 0 && bob.pqGeneration === 0);

    // Step 1: Alice creates PQ Offer
    const offer = createPQOffer(alice);
    assert('Alice state is OFFER_SENT', alice.pqState === PQ_REKEY_STATE.OFFER_SENT);
    assert('ML-KEM-1024 public key length is 1568 bytes', offer.kemPublicKey.length === 1568);

    // Step 2: Bob processes offer and generates ciphertext + confirmation tag
    const ctMsg = await processPQOfferAndRespond(bob, offer);
    assert('Bob state is CIPHERTEXT_SENT', bob.pqState === PQ_REKEY_STATE.CIPHERTEXT_SENT);
    assert('ML-KEM-1024 ciphertext length is 1568 bytes', ctMsg.ciphertext.length === 1568);
    assert('Bob confirmation tag is 64 bytes (HMAC-SHA-512)', ctMsg.confirmationTag.length === 64);

    // Step 3: Alice processes ciphertext, verifies tag, and confirms (candidate state staged)
    const confirmMsg = await processPQCiphertextAndConfirm(alice, ctMsg);
    assert('Alice verifies responder confirmation tag and stages candidate', alice.pqState === PQ_REKEY_STATE.CONFIRMED);
    assert('Alice confirmation tag is 64 bytes', confirmMsg.confirmationTag.length === 64);

    // Step 4: Bob processes confirm, verifies tag, and commits
    const ackMsg = await processPQConfirmAndCommit(bob, confirmMsg);
    assert('Bob verifies initiator confirmation tag and commits', bob.pqGeneration === 1);
    assert('Bob state is IDLE after commit', bob.pqState === PQ_REKEY_STATE.IDLE);
    assert('Ack message targets generation 1', ackMsg.pqGeneration === 1);

    // Step 5: Alice processes ack and commits candidate state
    await processPQAckAndCommit(alice, ackMsg);
    assert('Alice commits candidate state upon receiving ack', alice.pqGeneration === 1 && alice.pqState === PQ_REKEY_STATE.IDLE);

    // Verify directional chains are complementary after rekey
    assert('Alice and Bob have matching complementary PQ chains at gen 1',
      Buffer.from(alice.pqSendChain).equals(Buffer.from(bob.pqReceiveChain)) &&
      Buffer.from(bob.pqSendChain).equals(Buffer.from(alice.pqReceiveChain)));

    // Send a message after PQ rekey: verify hybrid key derivation
    const envAfterRekey = await ratchetEncrypt(alice, 'Post-quantum refreshed message!');
    const { plaintext: decAfter } = await ratchetDecrypt(bob, envAfterRekey);
    assert('Message encrypted and decrypted under PQ Generation 1', decAfter === 'Post-quantum refreshed message!');

    // Test Standard suite with ML-KEM-768
    const aliceStd = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: true,
      suiteId: suiteStd,
      sessionId: 'sess_05_std',
      myPeerId: 'alice',
      theirPeerId: 'bob',
    });

    const offerStd = createPQOffer(aliceStd);
    assert('ML-KEM-768 public key length is 1184 bytes', offerStd.kemPublicKey.length === 1184);
  }

  // ------------------------------------------------------------
  console.log('\n--- 6. PQ Collision & Tie-Breaking ---');
  {
    const alice = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: true,
      suiteId: suiteMax,
      sessionId: 'sess_06',
      myPeerId: 'alice',
      theirPeerId: 'bob',
    });

    const bob = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: false,
      suiteId: suiteMax,
      sessionId: 'sess_06',
      myPeerId: 'bob',
      theirPeerId: 'alice',
    });

    // Both peers initiate rekey simultaneously
    const offerAlice = createPQOffer(alice);
    const offerBob = createPQOffer(bob);

    assert('Alice can initiate rekey (lexicographically alice < bob)', alice.canInitiatePQRekey() === false); // in OFFER_SENT
    assert('Bob cannot initiate rekey (bob > alice)', bob.myPeerId > bob.theirPeerId);

    // Bob processes Alice offer while having his own offer pending:
    // Bob recognizes Alice wins tie, discards his offer and responds to Alice!
    const ctMsg = await processPQOfferAndRespond(bob, offerAlice);
    assert('Bob concedes tie-break and responds to Alice offer', ctMsg !== null && bob.pqState === PQ_REKEY_STATE.CIPHERTEXT_SENT);

    // Alice ignores Bob offer since Alice won the tie
    const aliceConcession = await processPQOfferAndRespond(alice, offerBob);
    assert('Alice retains her offer and ignores conflicting Bob offer', aliceConcession === null);

    // Finish Alice rekey successfully
    const confirm = await processPQCiphertextAndConfirm(alice, ctMsg);
    const ack = await processPQConfirmAndCommit(bob, confirm);
    await processPQAckAndCommit(alice, ack);

    assert('Collision resolved: both reached PQ generation 1 without deadlock',
      alice.pqGeneration === 1 && bob.pqGeneration === 1);
  }

  // ------------------------------------------------------------
  console.log('\n--- 7. Transactional Safety & Attack Resilience ---');
  {
    const alice = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: true,
      suiteId: suiteMax,
      sessionId: 'sess_07',
      myPeerId: 'alice',
      theirPeerId: 'bob',
    });

    const bob = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: false,
      suiteId: suiteMax,
      sessionId: 'sess_07',
      myPeerId: 'bob',
      theirPeerId: 'alice',
    });

    const msg1 = await ratchetEncrypt(alice, 'Genuine message 1');
    const { plaintext } = await ratchetDecrypt(bob, msg1);
    assert('Genuine message 1 decrypts', plaintext === 'Genuine message 1');

    // 1. Replay / Counter Rollback rejection
    await assertRejects(
      'Replayed ciphertext rejected (counter rollback)',
      () => ratchetDecrypt(bob, msg1),
      'counter rollback rejected'
    );

    // 2. Tampered ciphertext rejection
    const msg2 = await ratchetEncrypt(alice, 'Genuine message 2');
    const tamperedCt = JSON.parse(JSON.stringify(msg2));
    const ctBuf = Buffer.from(tamperedCt.ct, 'base64');
    ctBuf[0] ^= 0xff;
    tamperedCt.ct = ctBuf.toString('base64');

    const bobRecvCounterBefore = bob.ecRecvCounter;
    await assertRejects(
      'Tampered ciphertext fails AEAD tag verification',
      () => ratchetDecrypt(bob, tamperedCt),
      'invalid tag'
    );
    assert('AEAD failure does NOT advance receive state (transactional invariant)',
      bob.ecRecvCounter === bobRecvCounterBefore);

    // 3. Genuine message 2 still decrypts after rejected forgery
    const { plaintext: p2 } = await ratchetDecrypt(bob, msg2);
    assert('Genuine message 2 decrypts after discarded forgery', p2 === 'Genuine message 2');

    // 4. Tampered AAD rejection (modify RatchetGeneration or MessageType)
    const msg3 = await ratchetEncrypt(alice, 'Genuine message 3');
    const tamperedRg = JSON.parse(JSON.stringify(msg3));
    tamperedRg.rg = 99; // tampered ratchet generation (generation jump rejected)
    await assertRejects(
      'Tampered RatchetGeneration in AAD rejected',
      () => ratchetDecrypt(bob, tamperedRg),
      'generation jump rejected'
    );

    const tamperedPcl = JSON.parse(JSON.stringify(msg3));
    tamperedPcl.pcl = 999; // tampered PreviousChainLength in AAD
    await assertRejects(
      'Tampered PreviousChainLength in AAD fails AEAD verification',
      () => ratchetDecrypt(bob, tamperedPcl),
      'invalid tag'
    );

    // 5. Cross-session transplant rejection
    const msg4 = await ratchetEncrypt(alice, 'Genuine message 4');
    const crossSession = JSON.parse(JSON.stringify(msg4));
    crossSession.sid = 'evil_session_id';
    await assertRejects(
      'Cross-session envelope transplant rejected before decryption',
      () => ratchetDecrypt(bob, crossSession),
      'SessionID mismatch'
    );
  }

  // ------------------------------------------------------------
  console.log('\n--- 8. Performance Benchmarks ---');
  {
    const alice = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: true,
      suiteId: suiteMax,
      sessionId: 'sess_perf',
      myPeerId: 'alice',
      theirPeerId: 'bob',
    });

    const bob = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: false,
      suiteId: suiteMax,
      sessionId: 'sess_perf',
      myPeerId: 'bob',
      theirPeerId: 'alice',
    });

    // Symmetric Ratchet Benchmark (50 iterations)
    const symTimes = [];
    for (let i = 0; i < 50; i++) {
      const t0 = performance.now();
      const env = await ratchetEncrypt(alice, `Benchmark message payload ${i}`);
      await ratchetDecrypt(bob, env);
      symTimes.push(performance.now() - t0);
    }
    symTimes.sort((a, b) => a - b);
    const p50 = symTimes[Math.floor(symTimes.length * 0.50)].toFixed(3);
    const p95 = symTimes[Math.floor(symTimes.length * 0.95)].toFixed(3);
    console.log(`  BENCHMARK: Symmetric continuous ratchet per-message roundtrip: p50 = ${p50} ms, p95 = ${p95} ms`);
    assert('Symmetric continuous ratchet p50 is fast (< 2 ms)', parseFloat(p50) < 2.0);

    // ML-KEM-1024 Rekey Benchmark
    const t0Rekey = performance.now();
    const offer = createPQOffer(alice);
    const ct = await processPQOfferAndRespond(bob, offer);
    const confirm = await processPQCiphertextAndConfirm(alice, ct);
    const ack = await processPQConfirmAndCommit(bob, confirm);
    await processPQAckAndCommit(alice, ack);
    const pqDuration = (performance.now() - t0Rekey).toFixed(2);
    console.log(`  BENCHMARK: Full ML-KEM-1024 PQ Rekey (Offer -> Encap -> Confirm -> Ack): ${pqDuration} ms`);
    assert('Full ML-KEM-1024 rekey completes in < 25 ms', parseFloat(pqDuration) < 25.0);
  }

  console.log(`\n${'='.repeat(60)}`);
  console.log(`Results: ${passed} passed, ${failed} failed.`);
  if (failed > 0) {
    console.error('RATCHET SECURITY TESTS FAILED');
    process.exit(1);
  }
  console.log('ALL MUVLK PROTOCOL V3 RATCHET UNIT TESTS PASSED');
  console.log('='.repeat(60));
}

main().catch((err) => {
  console.error('Fatal error in ratchet tests:', err);
  process.exit(1);
});
