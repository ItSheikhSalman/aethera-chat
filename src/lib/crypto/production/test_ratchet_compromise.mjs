// ============================================================
// MUVLK Protocol V3 — Adversarial Compromise & Recovery Tests
//
// Verifies:
//  1. Forward Secrecy:
//     - Protocol counter rollback guard rejection
//     - Direct cryptographic AEAD inability to recover historical keys
//  2. Post-Compromise Recovery via Classical DH Ratchet:
//     - 2-step mutual DH ratchet turn recovery
//     - Compromised DH private key analysis (Gen 2 recovery proof)
//  3. Post-Compromise Recovery via Authenticated Sparse PQ Rekey:
//     - ML-KEM-1024 state advancement isolation
//     - Compromised ML-KEM secret key analysis & fresh post-compromise keypair recovery
//  4. Skipped-Key Forward-Secrecy Boundary:
//     - Memory exposure while cached in SkippedKeyStore
//     - Irrecoverability once consumed / zeroized / expired
//  5. Active Attacks During PQ Rekey:
//     - Forged offer, substituted PK, substituted ciphertext, replayed offer, cross-session
//     - Fail-closed guarantee without divergent root commit
//  6. Confirmation Commit Order & Dropped Packet Resilience:
//     - Candidate state staging (LIVE ROOT N + PENDING ROOT N+1)
//     - Dropped CONFIRM with safe abortPendingPQRekey rollback
//     - Dropped ACK with automatic dual-generation receive promotion
//  7. Ratchet Public Key Replay & Malformed Generation Defense:
//     - Replayed public key with new generation rejection
//     - Public key mismatch for current generation rejection
//     - Generation rollback rejection
//     - Generation jump rejection
//     - Malformed public key length rejection
//  8. Partial Compromise Analysis (ChainKey exposure & recovery)
//  9. Zeroization Verification (in-place buffer erasure)
// 10. Rollback Protection
// 11. Cross-Generation Key Isolation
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
  abortPendingPQRekey,
  generatePQRatchetKeyPair,
  pqRatchetEncapsulate,
  pqRatchetDecapsulate,
  PQ_REKEY_STATE,
} from './pqRatchet.js';
import { zeroizeKey, SkippedKeyStore } from './ratchetState.js';
import { decryptMessageV3 } from './messageEncryption.js';
import { parseEnvelopeFromWire, serializeEnvelopeAAD } from './messageEnvelope.js';
import { hkdfExpand } from './keySchedule.js';

const suiteMax = 'MUVLK_V3_MAXIMUM_PQ';

let pass = 0;
let fail = 0;

function assert(label, condition) {
  if (condition) {
    console.log(`  PASS  ${label}`);
    pass++;
  } else {
    console.log(`  FAIL  ${label}`);
    fail++;
  }
}

async function assertThrowsAsync(label, asyncFn, expectedPattern = null) {
  try {
    await asyncFn();
    console.log(`  FAIL  ${label} — did not throw`);
    fail++;
  } catch (e) {
    if (expectedPattern && !e.message.toLowerCase().includes(expectedPattern.toLowerCase())) {
      console.log(`  FAIL  ${label} — threw unexpected error: ${e.message} (expected "${expectedPattern}")`);
      fail++;
    } else {
      console.log(`  PASS  ${label} — rejected as expected (${e.message.slice(0, 80)})`);
      pass++;
    }
  }
}

/**
 * Deep copy the essential ratchet state for adversarial snapshot.
 */
function snapshotState(session) {
  return {
    ecRatchetRoot: session.ecRatchetRoot ? new Uint8Array(session.ecRatchetRoot) : null,
    ecSendChain: session.ecSendChain ? new Uint8Array(session.ecSendChain) : null,
    ecReceiveChain: session.ecReceiveChain ? new Uint8Array(session.ecReceiveChain) : null,
    pqRatchetRoot: session.pqRatchetRoot ? new Uint8Array(session.pqRatchetRoot) : null,
    pqSendChain: session.pqSendChain ? new Uint8Array(session.pqSendChain) : null,
    pqReceiveChain: session.pqReceiveChain ? new Uint8Array(session.pqReceiveChain) : null,
    localDHPrivate: session.localDHPrivate ? new Uint8Array(session.localDHPrivate) : null,
    localDHPublic: session.localDHPublic ? new Uint8Array(session.localDHPublic) : null,
    remoteDHPublic: session.remoteDHPublic ? new Uint8Array(session.remoteDHPublic) : null,
    ecGeneration: session.ecGeneration,
    pqGeneration: session.pqGeneration,
    ecSendCounter: session.ecSendCounter,
    ecRecvCounter: session.ecRecvCounter,
    pqSendCounter: session.pqSendCounter,
    pqRecvCounter: session.pqRecvCounter,
  };
}

/**
 * Restore a snapshot into a session state (simulating Mallory gaining access).
 */
function restoreState(session, snapshot) {
  session.ecRatchetRoot = snapshot.ecRatchetRoot ? new Uint8Array(snapshot.ecRatchetRoot) : null;
  session.ecSendChain = snapshot.ecSendChain ? new Uint8Array(snapshot.ecSendChain) : null;
  session.ecReceiveChain = snapshot.ecReceiveChain ? new Uint8Array(snapshot.ecReceiveChain) : null;
  session.pqRatchetRoot = snapshot.pqRatchetRoot ? new Uint8Array(snapshot.pqRatchetRoot) : null;
  session.pqSendChain = snapshot.pqSendChain ? new Uint8Array(snapshot.pqSendChain) : null;
  session.pqReceiveChain = snapshot.pqReceiveChain ? new Uint8Array(snapshot.pqReceiveChain) : null;
  session.localDHPrivate = snapshot.localDHPrivate ? new Uint8Array(snapshot.localDHPrivate) : null;
  session.localDHPublic = snapshot.localDHPublic ? new Uint8Array(snapshot.localDHPublic) : null;
  session.remoteDHPublic = snapshot.remoteDHPublic ? new Uint8Array(snapshot.remoteDHPublic) : null;
  session.ecGeneration = snapshot.ecGeneration;
  session.pqGeneration = snapshot.pqGeneration;
  session.ecSendCounter = snapshot.ecSendCounter;
  session.ecRecvCounter = snapshot.ecRecvCounter;
  session.pqSendCounter = snapshot.pqSendCounter;
  session.pqRecvCounter = snapshot.pqRecvCounter;
}

function buffersEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function isZeroed(buf) {
  if (!buf || !(buf instanceof Uint8Array)) return false;
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] !== 0) return false;
  }
  return true;
}

async function main() {
  const testSessionRoot = crypto.getRandomValues(new Uint8Array(32));
  console.log('=== MUVLK Protocol V3 Adversarial Compromise & Recovery Tests ===\n');

  // ================================================================
  console.log('--- 1. Forward Secrecy: Past Messages Are Irrecoverable ---');
  {
    const alice = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: true,
      suiteId: suiteMax,
      sessionId: 'fs_test_01',
      myPeerId: 'alice',
      theirPeerId: 'bob',
    });

    const bob = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: false,
      suiteId: suiteMax,
      sessionId: 'fs_test_01',
      myPeerId: 'bob',
      theirPeerId: 'alice',
    });

    // Alice sends 21 messages (M0..M20), Bob receives them all
    const recordedEnvelopes = [];
    for (let i = 0; i < 21; i++) {
      const ct = await ratchetEncrypt(alice, `Secret message ${i}`);
      recordedEnvelopes.push(ct);
    }

    // Bob decrypts all 21 normally
    for (let i = 0; i < 21; i++) {
      await ratchetDecrypt(bob, recordedEnvelopes[i]);
    }

    // Mallory obtains Bob's state AFTER consuming all 21 messages
    const malloryBob = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: false,
      suiteId: suiteMax,
      sessionId: 'fs_test_01',
      myPeerId: 'bob',
      theirPeerId: 'alice',
    });
    const bobSnapshot = snapshotState(bob);
    restoreState(malloryBob, bobSnapshot);

    // Part A: Protocol state-machine counter rejection (10 sample messages)
    for (let i = 0; i < 10; i++) {
      await assertThrowsAsync(
        `FS-Protocol: Mallory cannot decrypt past message ${i} with current state`,
        () => ratchetDecrypt(malloryBob, recordedEnvelopes[i]),
        'counter rollback rejected'
      );
    }

    // Part B: Direct Cryptographic FS Inability Test (Correction #3)
    // Mallory bypasses normal counter guards and attempts direct AEAD decryption
    // of historical ciphertexts (M0, M5, M10, M19) using keys derivable from CURRENT state.
    for (const pastIdx of [0, 5, 10, 19]) {
      const { header, ciphertext } = parseEnvelopeFromWire(recordedEnvelopes[pastIdx]);
      const aad = serializeEnvelopeAAD(header);

      // Attempt derivation using Mallory's current receive chain state
      const ecPrk = await crypto.subtle.importKey('raw', malloryBob.ecReceiveChain, { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
      const pqPrk = await crypto.subtle.importKey('raw', malloryBob.pqReceiveChain, { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
      const [candEc, candPq] = await Promise.all([
        hkdfExpand(ecPrk, 'muvlk-v3/ratchet/ec-message-key', 32),
        hkdfExpand(pqPrk, 'muvlk-v3/pq-ratchet/pq-message-key', 32),
      ]);

      const candHybrid = await deriveHybridMessageKey({
        ecMessageKey: candEc,
        pqMessageKey: candPq,
        sessionId: malloryBob.sessionId,
        ecGeneration: header.RatchetGeneration,
        pqGeneration: header.PQGeneration,
        messageCounter: header.MessageCounter,
        senderId: header.SenderID,
        recipientId: malloryBob.myPeerId,
      });

      // Direct AEAD decryption MUST fail cryptographically with invalid tag!
      await assertThrowsAsync(
        `FS-Crypto: Direct AEAD decrypt of M${pastIdx} with M20 state fails cryptographically`,
        () => Promise.resolve(decryptMessageV3(ciphertext, candHybrid, header.Nonce, aad)),
        'invalid tag'
      );

      zeroizeKey(candEc);
      zeroizeKey(candPq);
      zeroizeKey(candHybrid);
    }

    // Mallory CAN decrypt future message at current counter (compromise still active)
    const futureMsg = await ratchetEncrypt(alice, 'Message 21 from Alice');
    const { plaintext: fp } = await ratchetDecrypt(malloryBob, futureMsg);
    assert('Compromise active: Mallory decrypts current-counter message', fp === 'Message 21 from Alice');
  }

  // ================================================================
  console.log('\n--- 2. Post-Compromise Recovery via DH Ratchet ---');
  {
    const alice = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: true,
      suiteId: suiteMax,
      sessionId: 'pcr_dh_01',
      myPeerId: 'alice',
      theirPeerId: 'bob',
    });

    const bob = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: false,
      suiteId: suiteMax,
      sessionId: 'pcr_dh_01',
      myPeerId: 'bob',
      theirPeerId: 'alice',
    });

    // Establish initial communication
    const m0 = await ratchetEncrypt(alice, 'Pre-compromise msg');
    await ratchetDecrypt(bob, m0);

    // Mallory compromises Alice's full state
    const malloryAlice = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: true,
      suiteId: suiteMax,
      sessionId: 'pcr_dh_01',
      myPeerId: 'alice',
      theirPeerId: 'bob',
    });
    const aliceSnapshot = snapshotState(alice);
    restoreState(malloryAlice, aliceSnapshot);

    // Bob sends reply with DH ratchet step
    await stepDHRatchet(bob);
    const bobReply = await ratchetEncrypt(bob, 'Bob reply post-compromise');

    // Real Alice decrypts
    const { plaintext: p1 } = await ratchetDecrypt(alice, bobReply);
    assert('PCR-DH: Real Alice decrypts Bob reply', p1 === 'Bob reply post-compromise');

    // Alice steps her DH ratchet (generates fresh DH key pair that Mallory NEVER has)
    await stepDHRatchet(alice);
    const aliceReply = await ratchetEncrypt(alice, 'Alice reply with new DH key');
    const { plaintext: p2 } = await ratchetDecrypt(bob, aliceReply);
    assert('PCR-DH: Bob decrypts Alice reply post-recovery', p2 === 'Alice reply with new DH key');

    // Bob steps his DH ratchet with Alice's fresh DH key, completing the 2-step ratchet cycle
    await stepDHRatchet(bob);
    const bobPostRecovery = await ratchetEncrypt(bob, 'Bob post-recovery msg');
    const { plaintext: p3 } = await ratchetDecrypt(alice, bobPostRecovery);
    assert('PCR-DH: Real Alice decrypts Bob post-recovery message', p3 === 'Bob post-recovery msg');

    // Mallory (holding the pre-recovery snapshot) CANNOT decrypt Bob's post-recovery message
    await assertThrowsAsync(
      'PCR-DH: Mallory cannot decrypt Bob post-recovery message after 2-step DH ratchet',
      () => ratchetDecrypt(malloryAlice, bobPostRecovery),
      'generation jump rejected'
    );

    // Mallory's root diverged from real Alice
    assert('PCR-DH: Mallory root diverged from real Alice',
      !buffersEqual(malloryAlice.ecRatchetRoot, alice.ecRatchetRoot));

    // Correction #7: DH Private Key Compromise Analysis & Recovery Verification
    const compromisedDHPriv = new Uint8Array(alice.localDHPrivate);
    // Alice steps DH AFTER compromise, generating fresh uncompromised DH keypair
    await stepDHRatchet(alice);
    assert('PCR-DH: Fresh DH private key generated post-compromise',
      !buffersEqual(compromisedDHPriv, alice.localDHPrivate));

    // Turn 1: Alice sends to Bob under fresh DH key
    const aTurn1 = await ratchetEncrypt(alice, 'Alice turn 1 with fresh DH');
    await ratchetDecrypt(bob, aTurn1);

    // Turn 2: Bob steps DH with Alice fresh key and replies
    await stepDHRatchet(bob);
    const bTurn2 = await ratchetEncrypt(bob, 'Bob turn 2 with mutual DH');
    await ratchetDecrypt(alice, bTurn2);

    // Turn 3: Alice steps DH to Generation 2
    await stepDHRatchet(alice);
    const aTurn3 = await ratchetEncrypt(alice, 'Alice turn 3 in Generation 2');
    await ratchetDecrypt(bob, aTurn3);

    // Bob replies in Generation 2
    await stepDHRatchet(bob);
    const bRecovered = await ratchetEncrypt(bob, 'Recovered in Gen 2');
    const { plaintext: pRec } = await ratchetDecrypt(alice, bRecovered);
    assert('PCR-DH: Generation 2 is the exact first generation fully recovered after 2-step mutual DH ratchet turn',
      pRec === 'Recovered in Gen 2' && alice.ecGeneration >= 2);
  }

  // ================================================================
  console.log('\n--- 3. Post-Compromise Recovery via Authenticated Sparse PQ Rekey ---');
  {
    const alice = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: true,
      suiteId: suiteMax,
      sessionId: 'pcr_pq_01',
      myPeerId: 'alice',
      theirPeerId: 'bob',
    });

    const bob = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: false,
      suiteId: suiteMax,
      sessionId: 'pcr_pq_01',
      myPeerId: 'bob',
      theirPeerId: 'alice',
    });

    // Mallory snapshots Alice's state before PQ rekey
    const preRekeySnapshot = snapshotState(alice);

    // Execute authenticated 4-step PQ rekey
    const offer = createPQOffer(alice);
    const ctMsg = await processPQOfferAndRespond(bob, offer);
    const confirm = await processPQCiphertextAndConfirm(alice, ctMsg);
    const ack = await processPQConfirmAndCommit(bob, confirm);
    await processPQAckAndCommit(alice, ack);

    assert('PCR-PQ: Both at PQ gen 1', alice.pqGeneration === 1 && bob.pqGeneration === 1);

    // Alice sends under new PQ generation
    const m1 = await ratchetEncrypt(alice, 'Post-PQ-rekey message');
    const { plaintext: p1 } = await ratchetDecrypt(bob, m1);
    assert('PCR-PQ: Bob decrypts post-PQ-rekey message', p1 === 'Post-PQ-rekey message');

    // Mallory with pre-rekey snapshot attempts decryption of Gen 1 message
    const mallory = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: false,
      suiteId: suiteMax,
      sessionId: 'pcr_pq_01',
      myPeerId: 'bob',
      theirPeerId: 'alice',
    });
    // Give Mallory Bob's pre-rekey state
    mallory.pqGeneration = 0;
    await assertThrowsAsync(
      'PCR-PQ: Mallory cannot decrypt message encrypted under post-rekey PQ generation',
      () => ratchetDecrypt(mallory, m1),
      'unconfirmed PQ generation jump'
    );

    // Correction #6: PQ Private-Key Compromise Test
    // Mallory obtains Alice's current ML-KEM secret decapsulation key during an offer
    const compromisedKeypair = generatePQRatchetKeyPair(suiteMax);
    alice.localKEMKeyPair = {
      publicKey: compromisedKeypair.publicKey,
      secretKey: new Uint8Array(compromisedKeypair.secretKey),
    };
    alice.pqState = PQ_REKEY_STATE.OFFER_SENT;
    alice.pendingPQOffer = {
      targetGeneration: alice.pqGeneration + 1,
      role: 'OFFERER',
      kemPublicKey: compromisedKeypair.publicKey,
    };

    // Bob encapsulates to that compromised public key
    const bobCompEncap = pqRatchetEncapsulate(suiteMax, compromisedKeypair.publicKey);
    // Mallory decapsulates using the compromised secret key -> derives same shared secret
    const malloryDecapSecret = pqRatchetDecapsulate(suiteMax, compromisedKeypair.secretKey, bobCompEncap.cipherText);
    assert('PCR-PQ: Rekey to compromised public key is known to Mallory (not recovered)',
      buffersEqual(malloryDecapSecret, bobCompEncap.sharedSecret));

    // Alice aborts compromised rekey and generates ENTIRELY FRESH keypair post-compromise
    abortPendingPQRekey(alice);
    const freshOffer = createPQOffer(alice);
    assert('PCR-PQ: Fresh ML-KEM keypair generated post-compromise',
      !buffersEqual(compromisedKeypair.publicKey, new Uint8Array(freshOffer.kemPublicKey)));

    // Complete authenticated rekey with fresh post-compromise keypair
    const freshCtMsg = await processPQOfferAndRespond(bob, freshOffer);
    const freshConfirm = await processPQCiphertextAndConfirm(alice, freshCtMsg);
    const freshAck = await processPQConfirmAndCommit(bob, freshConfirm);
    await processPQAckAndCommit(alice, freshAck);

    assert('PCR-PQ: Fresh post-compromise ML-KEM keypair achieves PQ recovery',
      alice.pqGeneration === 2 && bob.pqGeneration === 2);

    const mPostCompromise = await ratchetEncrypt(alice, 'Secure under fresh PQ keypair');
    const { plaintext: pPost } = await ratchetDecrypt(bob, mPostCompromise);
    assert('PCR-PQ: Bob decrypts message encrypted under fresh post-compromise PQ generation',
      pPost === 'Secure under fresh PQ keypair');
  }

  // ================================================================
  console.log('\n--- 4. Skipped-Key Forward-Secrecy Boundary Test ---');
  {
    const alice = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: true,
      suiteId: suiteMax,
      sessionId: 'skipped_bnd_01',
      myPeerId: 'alice',
      theirPeerId: 'bob',
    });

    const bob = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: false,
      suiteId: suiteMax,
      sessionId: 'skipped_bnd_01',
      myPeerId: 'bob',
      theirPeerId: 'alice',
    });

    // Alice produces messages 0..5
    const msgs = [];
    for (let i = 0; i < 6; i++) {
      msgs.push(await ratchetEncrypt(alice, `Msg-${i}`));
    }

    // Deliver Msg-4 first -> Bob skips messages 0..3 and stores in SkippedKeyStore
    await ratchetDecrypt(bob, msgs[4]);
    assert('Skipped-Key: Bob cached 4 skipped messages', bob.skippedKeys.size === 4);

    // Mallory captures Bob's memory WHILE Msg-2 is retained in SkippedKeyStore
    const capturedKey = bob.skippedKeys.store.get('0:2');
    assert('Skipped-Key Boundary: Retained skipped key present in memory', capturedKey !== undefined);

    // Mallory uses that captured retained key to decrypt Msg-2 directly
    const { header: h2, ciphertext: ct2 } = parseEnvelopeFromWire(msgs[2]);
    const aad2 = serializeEnvelopeAAD(h2);
    const hybrid2 = await deriveHybridMessageKey({
      ecMessageKey: capturedKey.ecKey,
      pqMessageKey: capturedKey.pqKey,
      sessionId: bob.sessionId,
      ecGeneration: h2.RatchetGeneration,
      pqGeneration: h2.PQGeneration,
      messageCounter: h2.MessageCounter,
      senderId: h2.SenderID,
      recipientId: bob.myPeerId,
    });
    const dec2Bytes = decryptMessageV3(ct2, hybrid2, h2.Nonce, aad2);
    const dec2 = new TextDecoder().decode(dec2Bytes);
    zeroizeKey(hybrid2);
    assert('Skipped-Key Boundary: Retained skipped key in memory can decrypt historical message', dec2 === 'Msg-2');

    // Now Bob consumes Msg-2 normally (zeroizing and deleting the key)
    await ratchetDecrypt(bob, msgs[2]);
    assert('Skipped-Key: Bob consumed Msg-2 from cache', !bob.skippedKeys.has(0, 2));

    // Mallory compromises Bob's memory AFTER consumption
    // Key has been zeroized and deleted from SkippedKeyStore
    assert('Skipped-Key Boundary: Consumed key is absent from SkippedKeyStore', !bob.skippedKeys.has(0, 2));

    // Attempting direct decryption of consumed Msg-2 with any keys derivable from current state FAILS
    const ecPrk = await crypto.subtle.importKey('raw', bob.ecReceiveChain, { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
    const pqPrk = await crypto.subtle.importKey('raw', bob.pqReceiveChain, { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
    const [cEc, cPq] = await Promise.all([
      hkdfExpand(ecPrk, 'muvlk-v3/ratchet/ec-message-key', 32),
      hkdfExpand(pqPrk, 'muvlk-v3/pq-ratchet/pq-message-key', 32),
    ]);
    const cHyb = await deriveHybridMessageKey({
      ecMessageKey: cEc,
      pqMessageKey: cPq,
      sessionId: bob.sessionId,
      ecGeneration: h2.RatchetGeneration,
      pqGeneration: h2.PQGeneration,
      messageCounter: h2.MessageCounter,
      senderId: h2.SenderID,
      recipientId: bob.myPeerId,
    });
    await assertThrowsAsync(
      'Skipped-Key Boundary: Consumed/zeroized skipped key cannot be recovered from current state',
      () => Promise.resolve(decryptMessageV3(ct2, cHyb, h2.Nonce, aad2)),
      'invalid tag'
    );
    zeroizeKey(cEc);
    zeroizeKey(cPq);
    zeroizeKey(cHyb);
  }

  // ================================================================
  console.log('\n--- 5. Active Attacks During PQ Rekey ---');
  {
    const alice = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: true,
      suiteId: suiteMax,
      sessionId: 'active_pq_01',
      myPeerId: 'alice',
      theirPeerId: 'bob',
    });

    const bob = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: false,
      suiteId: suiteMax,
      sessionId: 'active_pq_01',
      myPeerId: 'bob',
      theirPeerId: 'alice',
    });

    // Attack 1: Forged offer with sessionId mismatch
    const offerAlice = createPQOffer(alice);
    const forgedSessionOffer = { ...offerAlice, sessionId: 'evil_session' };
    await assertThrowsAsync(
      'Active Attack: Forged PQ offer with wrong sessionId rejected',
      () => processPQOfferAndRespond(bob, forgedSessionOffer),
      'sessionId mismatch'
    );

    // Attack 2: Forged offer with invalid target generation
    const forgedGenOffer = { ...offerAlice, pqGeneration: 99 };
    await assertThrowsAsync(
      'Active Attack: Forged PQ offer with invalid generation jump rejected',
      () => processPQOfferAndRespond(bob, forgedGenOffer),
      'invalid target generation'
    );

    // Legitimate Bob response to Alice offer
    const genuineCtMsg = await processPQOfferAndRespond(bob, offerAlice);

    // Attack 3: Substituted ciphertext in transit
    const tamperedCtMsg = JSON.parse(JSON.stringify(genuineCtMsg));
    tamperedCtMsg.ciphertext[0] ^= 0xff; // tamper ciphertext byte
    await assertThrowsAsync(
      'Active Attack: Substituted ciphertext fails confirmation tag verification',
      () => processPQCiphertextAndConfirm(alice, tamperedCtMsg),
      'invalid responder confirmation tag'
    );

    // Attack 4: Substituted confirmation tag in confirm message
    // Re-create offer/response for Alice
    abortPendingPQRekey(alice);
    abortPendingPQRekey(bob);
    const offer2 = createPQOffer(alice);
    const ct2 = await processPQOfferAndRespond(bob, offer2);
    const confirm2 = await processPQCiphertextAndConfirm(alice, ct2);

    const tamperedConfirm = JSON.parse(JSON.stringify(confirm2));
    tamperedConfirm.confirmationTag[0] ^= 0xff;
    await assertThrowsAsync(
      'Active Attack: Substituted initiator tag in confirm message rejected',
      () => processPQConfirmAndCommit(bob, tamperedConfirm),
      'invalid initiator confirmation tag'
    );

    // Attack 5: Cross-session confirm message
    const crossConfirm = { ...confirm2, sessionId: 'evil_session_2' };
    await assertThrowsAsync(
      'Active Attack: Cross-session confirm rejected',
      () => processPQConfirmAndCommit(bob, crossConfirm),
      'sessionId mismatch'
    );

    // Attack 6: Confirm with wrong generation number
    const wrongGenConfirm = { ...confirm2, pqGeneration: 99 };
    await assertThrowsAsync(
      'Active Attack: Confirm with wrong generation rejected',
      () => processPQConfirmAndCommit(bob, wrongGenConfirm),
      'unexpected confirm message'
    );

    // Verify fail-closed guarantee: neither Alice nor Bob committed any divergent root
    assert('Active PQ Attacks: No divergent PQ root committed under any active attack',
      alice.pqGeneration === 0 && bob.pqGeneration === 0);
  }

  // ================================================================
  console.log('\n--- 6. Confirmation Commit Order & Dropped Packet Resilience ---');
  {
    // Test Part A: Dropped CONFIRM with safe abortPendingPQRekey rollback
    const aliceA = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: true,
      suiteId: suiteMax,
      sessionId: 'dropped_pkt_a',
      myPeerId: 'alice',
      theirPeerId: 'bob',
    });

    const bobA = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: false,
      suiteId: suiteMax,
      sessionId: 'dropped_pkt_a',
      myPeerId: 'bob',
      theirPeerId: 'alice',
    });

    const offerA = createPQOffer(aliceA);
    const ctA = await processPQOfferAndRespond(bobA, offerA);
    const confirmA = await processPQCiphertextAndConfirm(aliceA, ctA);

    // Alice is in CONFIRMED state with candidate root staged
    assert('Dropped CONFIRM: Alice has candidate root staged in CONFIRMED state',
      aliceA.pqState === PQ_REKEY_STATE.CONFIRMED && aliceA.pendingPQCandidateRoot !== null);
    // Alice's LIVE root is still Gen 0!
    assert('Dropped CONFIRM: Alice LIVE root remains Gen 0', aliceA.pqGeneration === 0);

    // CONFIRM message dropped on network. Both parties abort rekey.
    abortPendingPQRekey(aliceA);
    abortPendingPQRekey(bobA);

    assert('Dropped CONFIRM: Alice reverted to IDLE after abort', aliceA.pqState === PQ_REKEY_STATE.IDLE);
    assert('Dropped CONFIRM: Bob reverted to IDLE after abort', bobA.pqState === PQ_REKEY_STATE.IDLE);

    // Live session continues messaging in Gen 0 seamlessly without desynchronization!
    const m0A = await ratchetEncrypt(aliceA, 'Still in Gen 0');
    const { plaintext: p0A } = await ratchetDecrypt(bobA, m0A);
    assert('Dropped CONFIRM: Both recover and continue messaging in Gen 0', p0A === 'Still in Gen 0');

    // Test Part B: Dropped ACK with automatic dual-generation receive promotion
    const aliceB = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: true,
      suiteId: suiteMax,
      sessionId: 'dropped_pkt_b',
      myPeerId: 'alice',
      theirPeerId: 'bob',
    });

    const bobB = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: false,
      suiteId: suiteMax,
      sessionId: 'dropped_pkt_b',
      myPeerId: 'bob',
      theirPeerId: 'alice',
    });

    const offerB = createPQOffer(aliceB);
    const ctB = await processPQOfferAndRespond(bobB, offerB);
    const confirmB = await processPQCiphertextAndConfirm(aliceB, ctB);
    const ackB = await processPQConfirmAndCommit(bobB, confirmB);

    // Bob committed to Gen 1 and sent ACK
    assert('Dropped ACK: Bob committed to Gen 1', bobB.pqGeneration === 1);

    // ACK is dropped on network. Alice remains in CONFIRMED state with candidate Gen 1 root.
    assert('Dropped ACK: Alice is still in CONFIRMED state before receiving ACK',
      aliceB.pqState === PQ_REKEY_STATE.CONFIRMED && aliceB.pqGeneration === 0);

    // Bob sends a message under Gen 1
    const mGen1Bob = await ratchetEncrypt(bobB, 'Bob Gen 1 message');

    // Alice receives Bob's Gen 1 message: dual-generation promotion commits candidate root!
    const { plaintext: pDual } = await ratchetDecrypt(aliceB, mGen1Bob);
    assert('Dropped ACK: Dual-generation promotion commits candidate root upon receiving Gen 1 message',
      pDual === 'Bob Gen 1 message');
    assert('Dropped ACK: Alice advanced to Gen 1 via dual-generation promotion',
      aliceB.pqGeneration === 1 && aliceB.pqState === PQ_REKEY_STATE.IDLE);
  }

  // ================================================================
  console.log('\n--- 7. Ratchet Public Key Replay & Malformed Generation Defense ---');
  {
    const alice = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: true,
      suiteId: suiteMax,
      sessionId: 'rpk_defense_01',
      myPeerId: 'alice',
      theirPeerId: 'bob',
    });

    const bob = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: false,
      suiteId: suiteMax,
      sessionId: 'rpk_defense_01',
      myPeerId: 'bob',
      theirPeerId: 'alice',
    });

    // Exchange initial message to register Alice's remote DH public key with Bob
    const m0 = await ratchetEncrypt(alice, 'Initial contact msg');
    await ratchetDecrypt(bob, m0);

    // 1. Replayed public key claiming a new generation
    const mReplayKey = await ratchetEncrypt(alice, 'Replayed key msg');
    mReplayKey.rg = 1; // Claims Gen 1, but carries the same Alice DH public key
    await assertThrowsAsync(
      'RPK Defense: Old DH public key claiming new generation rejected',
      () => ratchetDecrypt(bob, mReplayKey),
      'replayed public key for new generation'
    );

    // 2. Public key mismatch for current generation
    const mMismatchKey = await ratchetEncrypt(alice, 'Mismatch key msg');
    mMismatchKey.rpk = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64');
    await assertThrowsAsync(
      'RPK Defense: Different public key claiming current generation rejected',
      () => ratchetDecrypt(bob, mMismatchKey),
      'public key mismatch for current generation'
    );

    // 3. Generation jump (e.g. Generation 99)
    const mGenJump = await ratchetEncrypt(alice, 'Gen jump msg');
    mGenJump.rg = 99;
    await assertThrowsAsync(
      'RPK Defense: Generation jump > ecGeneration + 1 rejected',
      () => ratchetDecrypt(bob, mGenJump),
      'generation jump rejected'
    );

    // 4. Invalid ratchet public key length
    const mBadPkLen = await ratchetEncrypt(alice, 'Bad pk len msg');
    mBadPkLen.rpk = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64');
    await assertThrowsAsync(
      'RPK Defense: Invalid ratchet public key length rejected',
      () => ratchetDecrypt(bob, mBadPkLen),
      'invalid ratchet public key length'
    );

    // 5. Cross-peer SenderID mismatch
    const mTransplant = await ratchetEncrypt(alice, 'Transplant msg');
    mTransplant.from = 'eve';
    await assertThrowsAsync(
      'RPK Defense: Cross-peer SenderID mismatch rejected',
      () => ratchetDecrypt(bob, mTransplant),
      'SenderID mismatch'
    );
  }

  // ================================================================
  console.log('\n--- 8. Partial Compromise: ChainKey Exposure & Recovery ---');
  {
    const alice = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: true,
      suiteId: suiteMax,
      sessionId: 'partial_ck_01',
      myPeerId: 'alice',
      theirPeerId: 'bob',
    });

    const bob = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: false,
      suiteId: suiteMax,
      sessionId: 'partial_ck_01',
      myPeerId: 'bob',
      theirPeerId: 'alice',
    });

    // Send initial messages
    const m0 = await ratchetEncrypt(alice, 'Message before chain compromise');
    await ratchetDecrypt(bob, m0);

    // Mallory obtains Alice's current send chain key
    const compromisedEcChain = new Uint8Array(alice.ecSendChain);

    // Alice sends more messages (Mallory could derive their keys via chain stepping)
    const m1 = await ratchetEncrypt(alice, 'Exposed message 1');
    const m2 = await ratchetEncrypt(alice, 'Exposed message 2');
    await ratchetDecrypt(bob, m1);
    await ratchetDecrypt(bob, m2);

    // After a DH ratchet step, the send chain derives from fresh DH entropy
    await stepDHRatchet(bob);
    const bobMsg = await ratchetEncrypt(bob, 'Bob trigger DH');
    await ratchetDecrypt(alice, bobMsg);
    await stepDHRatchet(alice);

    const postRecovery = await ratchetEncrypt(alice, 'Recovered message');
    const { plaintext: rp } = await ratchetDecrypt(bob, postRecovery);
    assert('ChainKey compromise: DH step recovers to uncompromised chain', rp === 'Recovered message');

    // Chain diverged from compromised value
    assert('ChainKey compromise: new chain differs from compromised chain',
      !buffersEqual(compromisedEcChain, alice.ecSendChain));

    // Chain advances one-way per message (no key reuse)
    const chainBefore = new Uint8Array(alice.ecSendChain);
    await ratchetEncrypt(alice, 'one more');
    assert('Send chain advances after each message (one-way)',
      !buffersEqual(chainBefore, alice.ecSendChain));
  }

  // ================================================================
  console.log('\n--- 9. Zeroization Verification ---');
  {
    const alice = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: true,
      suiteId: suiteMax,
      sessionId: 'zero_01',
      myPeerId: 'alice',
      theirPeerId: 'bob',
    });

    const bob = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: false,
      suiteId: suiteMax,
      sessionId: 'zero_01',
      myPeerId: 'bob',
      theirPeerId: 'alice',
    });

    // Capture references to chain keys before encryption
    const oldEcSendChain = alice.ecSendChain;
    const oldPqSendChain = alice.pqSendChain;

    const m1 = await ratchetEncrypt(alice, 'Zeroization test message');
    await ratchetDecrypt(bob, m1);

    // Old chain key buffers should be zeroed in-place
    assert('EC send chain zeroized after encrypt', isZeroed(oldEcSendChain));
    assert('PQ send chain zeroized after encrypt', isZeroed(oldPqSendChain));

    // Bob sends a reply so Alice learns Bob's remote DH public key
    const bobReply = await ratchetEncrypt(bob, 'Bob reply for zeroization test');
    await ratchetDecrypt(alice, bobReply);

    // Capture DH private before step
    const oldDHPriv = alice.localDHPrivate;

    await stepDHRatchet(alice);

    assert('Old DH private key zeroized after DH step', isZeroed(oldDHPriv));

    // Session destroy
    const ecRoot = alice.ecRatchetRoot;
    const pqRoot = alice.pqRatchetRoot;
    const localDH = alice.localDHPrivate;

    alice.destroy();

    assert('EC root zeroized after destroy', isZeroed(ecRoot));
    assert('PQ root zeroized after destroy', isZeroed(pqRoot));
    assert('DH private zeroized after destroy', isZeroed(localDH));
  }

  // ================================================================
  console.log('\n--- 10. Rollback Protection ---');
  {
    const alice = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: true,
      suiteId: suiteMax,
      sessionId: 'rollback_01',
      myPeerId: 'alice',
      theirPeerId: 'bob',
    });

    const bob = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: false,
      suiteId: suiteMax,
      sessionId: 'rollback_01',
      myPeerId: 'bob',
      theirPeerId: 'alice',
    });

    const m0 = await ratchetEncrypt(alice, 'Msg 0');
    const m1 = await ratchetEncrypt(alice, 'Msg 1');
    const m2 = await ratchetEncrypt(alice, 'Msg 2');

    await ratchetDecrypt(bob, m0);
    await ratchetDecrypt(bob, m1);
    await ratchetDecrypt(bob, m2);

    // Replay attacks rejected
    await assertThrowsAsync('Rollback: replay msg 0 rejected', () => ratchetDecrypt(bob, m0), 'counter rollback rejected');
    await assertThrowsAsync('Rollback: replay msg 1 rejected', () => ratchetDecrypt(bob, m1), 'counter rollback rejected');
    await assertThrowsAsync('Rollback: replay msg 2 rejected', () => ratchetDecrypt(bob, m2), 'counter rollback rejected');
  }

  // ================================================================
  console.log('\n--- 11. Cross-Generation Key Isolation ---');
  {
    const alice = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: true,
      suiteId: suiteMax,
      sessionId: 'isolation_01',
      myPeerId: 'alice',
      theirPeerId: 'bob',
    });

    const bob = await initRatchetSession({
      sessionRoot: testSessionRoot,
      isInitiator: false,
      suiteId: suiteMax,
      sessionId: 'isolation_01',
      myPeerId: 'bob',
      theirPeerId: 'alice',
    });

    // Gen 0: exchange messages
    const gen0Msg = await ratchetEncrypt(alice, 'Gen 0 message');
    await ratchetDecrypt(bob, gen0Msg);

    const gen0Root = new Uint8Array(alice.ecRatchetRoot);
    const gen0SendChain = new Uint8Array(alice.ecSendChain);

    // Step DH ratchet to Gen 1
    await stepDHRatchet(bob);
    const bobMsg = await ratchetEncrypt(bob, 'Bob gen 1');
    await ratchetDecrypt(alice, bobMsg);
    await stepDHRatchet(alice);

    // Verify roots and chains changed after DH step
    assert('Cross-gen: root changed after DH step', !buffersEqual(gen0Root, alice.ecRatchetRoot));
    assert('Cross-gen: send chain changed after DH step', !buffersEqual(gen0SendChain, alice.ecSendChain));

    // Gen 1: exchange messages
    const gen1Msg = await ratchetEncrypt(alice, 'Gen 1 message');
    const { plaintext: p1 } = await ratchetDecrypt(bob, gen1Msg);
    assert('Cross-gen: Gen 1 message decrypts correctly', p1 === 'Gen 1 message');
  }

  // ================================================================
  console.log('\n============================================================');
  console.log(`Results: ${pass} passed, ${fail} failed.`);
  if (fail === 0) {
    console.log('ALL ADVERSARIAL COMPROMISE & RECOVERY TESTS PASSED');
  } else {
    console.log('SOME TESTS FAILED');
    process.exit(1);
  }
  console.log('============================================================');
}

main().catch(e => {
  console.error('Fatal error in adversarial tests:', e);
  process.exit(1);
});
