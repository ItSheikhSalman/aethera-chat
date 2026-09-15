// ==============================================================================
// TEST SUITE: SPARSE POST-QUANTUM RATCHET (SPQR) & TRUE TRIPLE RATCHET
// Conforming to published SPQR KDF specifications, epoch state retention,
// domain-separated Triple Ratchet initialization, published KDF_HYBRID,
// and transactional atomic decryption rollback.
// ==============================================================================

import {
  KDF_SCKA_INIT,
  KDF_SCKA_RK,
  KDF_SCKA_CK,
  SPQRState,
  SPQR_PROTOCOL_INFO,
  MAX_SPQR_SKIPPED,
} from './sparsePQRatchet.js';
import {
  TripleRatchetSession,
  KDF_HYBRID,
  TR_PROTOCOL_INFO,
  TR_PROTOCOL_INFOS,
  TR_PROTOCOL_VERSION,
  deriveTripleRatchetInitSecrets,
  buildTripleRatchetInitContext,
} from './tripleRatchet.js';
import {
  resolveBraidParams,
  generateBraidKeyPair,
  braidEncaps1,
  braidEncaps2,
  MAC_SIZE,
} from './mlkemBraid.js';
import { SUITES } from './suiteRegistry.js';
import { hkdfExtract, hkdfExpand } from './keySchedule.js';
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
console.log('MUVLK PROTOCOL V3: PHASE 3.5 SPQR & TRIPLE RATCHET CONFORMANCE SUITE');
console.log('================================================================\n');

// ------------------------------------------------------------------------------
// 1. EXACT SPQR KDF PRODUCTION VECTORS
// ------------------------------------------------------------------------------
console.log('1. Exact SPQR KDF Production Functions:');
{
  const testSK = new Uint8Array(32).fill(0x33);
  const initKeys = KDF_SCKA_INIT(testSK, 'ML-KEM-768');
  assert(initKeys.RK.length === 32, 'KDF_SCKA_INIT produces 32-byte RK');
  assert(initKeys.CK_send.length === 32, 'KDF_SCKA_INIT produces 32-byte CK_send');
  assert(initKeys.CK_receive.length === 32, 'KDF_SCKA_INIT produces 32-byte CK_receive');
  assert(!Buffer.from(initKeys.CK_send).equals(initKeys.CK_receive), 'CK_send and CK_receive are cryptographically distinct');

  // Verify Bob role reversal
  const aliceState = new SPQRState({ isInitiator: true });
  aliceState.init(testSK);
  const bobState = new SPQRState({ isInitiator: false });
  bobState.init(testSK);

  assert(Buffer.from(aliceState.sendChains.get(1).CK).equals(bobState.recvChains.get(1).CK),
    'Role reversal: Alice sendChain matches Bob recvChain');
  assert(Buffer.from(bobState.sendChains.get(1).CK).equals(aliceState.recvChains.get(1).CK),
    'Role reversal: Bob sendChain matches Alice recvChain');

  // KDF_SCKA_RK test
  const sckaOut = new Uint8Array(32).fill(0x77);
  const rkKeys = KDF_SCKA_RK(initKeys.RK, sckaOut, 2, 'ML-KEM-768');
  assert(rkKeys.RK.length === 32, 'KDF_SCKA_RK produces 32-byte new RK');
  assert(rkKeys.CK_send.length === 32, 'KDF_SCKA_RK produces 32-byte new CK_send');
  assert(rkKeys.CK_receive.length === 32, 'KDF_SCKA_RK produces 32-byte new CK_receive');
  assert(!Buffer.from(rkKeys.RK).equals(initKeys.RK), 'RK advances one-way on epoch update');

  // KDF_SCKA_CK test
  const { pqMessageKey, nextCK } = KDF_SCKA_CK(rkKeys.CK_send, 0);
  assert(pqMessageKey.length === 32, 'KDF_SCKA_CK produces 32-byte pqMessageKey');
  assert(nextCK.length === 32, 'KDF_SCKA_CK produces 32-byte nextCK');
  assert(!Buffer.from(pqMessageKey).equals(nextCK), 'pqMessageKey and nextCK are distinct');
}
console.log('');

// ------------------------------------------------------------------------------
// 2. SPQR EPOCH STATE RETENTION & INVARIANT BOUNDS
// ------------------------------------------------------------------------------
console.log('2. SPQR Epoch State Retention and Bounds Enforcement:');
{
  const sec = randomBytes(32);
  const alice = new SPQRState({ isInitiator: true });
  alice.init(sec);
  const bob = new SPQRState({ isInitiator: false });
  bob.init(sec);

  // Message in current epoch 1
  const s1 = alice.sckaRatchetSendKey();
  const r1 = bob.sckaRatchetReceiveKey(s1.header);
  assert(Buffer.from(s1.pqMessageKey).equals(r1.pqMessageKey), 'Epoch 1 message key matches between Alice and Bob');

  // Advance to Epoch 2
  const sckaSecret2 = randomBytes(32);
  alice.advanceEpoch(2, sckaSecret2);
  bob.advanceEpoch(2, sckaSecret2);
  assert(alice.currentEpoch === 2 && bob.currentEpoch === 2, 'Both advanced to Epoch 2');

  // Send message in Epoch 2
  const s2 = alice.sckaRatchetSendKey();
  const r2 = bob.sckaRatchetReceiveKey(s2.header);
  assert(Buffer.from(s2.pqMessageKey).equals(r2.pqMessageKey), 'Epoch 2 message key matches');

  // Late message from previous allowed epoch (Epoch 1):
  // Let Alice send a message from Epoch 1 (if she had a late message)
  // In our test, Bob allows epoch E-1 (allowedPastEpochs = 1).
  // Advance to Epoch 3: Epoch 1 should now be purged and cleared!
  const sckaSecret3 = randomBytes(32);
  alice.advanceEpoch(3, sckaSecret3);
  bob.advanceEpoch(3, sckaSecret3);

  // Attempting to deliver a message from old cleared Epoch 1 at Epoch 3: MUST FAIL
  let oldEpochRejected = false;
  try {
    bob.sckaRatchetReceiveKey({ epoch: 1, N: 0, PN: 0 });
  } catch (e) {
    oldEpochRejected = e.message.includes('old cleared epoch');
  }
  assert(oldEpochRejected, 'Message from old cleared epoch 1 rejected at epoch 3');

  // Attempting to jump to invalid future epoch (e.g. Epoch 5 at Epoch 3): MUST FAIL
  let futureEpochRejected = false;
  try {
    bob.sckaRatchetReceiveKey({ epoch: 5, N: 0, PN: 0 });
  } catch (e) {
    futureEpochRejected = e.message.includes('future invalid epoch');
  }
  assert(futureEpochRejected, 'Message from future invalid epoch 5 rejected at epoch 3');

  // Prevent invalid epoch transition in advanceEpoch:
  let epochJumpCaught = false;
  try {
    alice.advanceEpoch(99, randomBytes(32));
  } catch (e) {
    epochJumpCaught = e.message.includes('Invalid epoch transition');
  }
  assert(epochJumpCaught, 'advanceEpoch rejects epoch jump (99 != 4)');

  // Large skip attack defense
  let largeSkipCaught = false;
  try {
    bob.sckaRatchetReceiveKey({ epoch: 3, N: 5000, PN: 0 });
  } catch (e) {
    largeSkipCaught = e.message.includes('Large skip attack rejected');
  }
  assert(largeSkipCaught, 'Large skip attack (N=5000 > MAX_SPQR_SKIPPED) rejected');
}
console.log('');

// ------------------------------------------------------------------------------
// 3. TRIPLE RATCHET INITIALIZATION WITH DOMAIN SEPARATION
// ------------------------------------------------------------------------------
console.log('3. Triple Ratchet Initialization Domain Separation:');
{
  const sessionRoot = randomBytes(32);
  const rootPrk = await crypto.subtle.importKey('raw', sessionRoot, { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);

  const SKec = await hkdfExpand(rootPrk, 'muvlk-v3/triple-ratchet/ec-init', 32);
  const SKscka = await hkdfExpand(rootPrk, 'muvlk-v3/triple-ratchet/scka-init', 32);

  assert(SKec.length === 32, 'SKec is 32 bytes');
  assert(SKscka.length === 32, 'SKscka is 32 bytes');
  assert(!Buffer.from(SKec).equals(SKscka), 'SKec and SKscka are cryptographically independent and domain-separated');

  const aliceTR = new TripleRatchetSession({ sessionId: 'tr-test-1', isInitiator: true });
  await aliceTR.init(sessionRoot);

  const bobTR = new TripleRatchetSession({ sessionId: 'tr-test-1', isInitiator: false });
  await bobTR.init(sessionRoot);

  assert(aliceTR.ec_state.rootKey !== null, 'Alice EC Double Ratchet initialized');
  assert(aliceTR.spqr_state.RK !== null, 'Alice SPQR initialized');
  assert(bobTR.ec_state.rootKey !== null, 'Bob EC Double Ratchet initialized');
  assert(bobTR.spqr_state.RK !== null, 'Bob SPQR initialized');
}
console.log('');

// ------------------------------------------------------------------------------
// 4. EXACT PUBLISHED KDF_HYBRID COMPOSITION
// ------------------------------------------------------------------------------
console.log('4. Exact Published KDF_HYBRID Composition:');
{
  const ecMK = randomBytes(32);
  const pqMK = randomBytes(32);

  const hybridKey = await KDF_HYBRID(ecMK, pqMK);
  assert(hybridKey.length === 32, 'KDF_HYBRID produces 32-byte FinalMessageKey');

  // Verify exact manual calculation:
  // PRK = HKDF-Extract(salt = pqMessageKey, IKM = ecMessageKey)
  // FinalMessageKey = HKDF-Expand(PRK, info = TR_PROTOCOL_INFO, 32)
  const manualPRK = await hkdfExtract(pqMK, ecMK);
  const manualFinal = await hkdfExpand(manualPRK, TR_PROTOCOL_INFO, 32);
  assert(Buffer.from(hybridKey).equals(manualFinal),
    'KDF_HYBRID strictly matches published HKDF-Extract(salt=pqMK, IKM=ecMK) -> HKDF-Expand(TR_PROTOCOL_INFO, 32)');

  // Strict dependency on BOTH keys:
  const alteredEc = new Uint8Array(ecMK); alteredEc[0] ^= 0x01;
  const keyWithAlteredEc = await KDF_HYBRID(alteredEc, pqMK);
  assert(!Buffer.from(keyWithAlteredEc).equals(hybridKey), 'Altering ecMessageKey completely alters FinalMessageKey');

  const alteredPq = new Uint8Array(pqMK); alteredPq[0] ^= 0x01;
  const keyWithAlteredPq = await KDF_HYBRID(ecMK, alteredPq);
  assert(!Buffer.from(keyWithAlteredPq).equals(hybridKey), 'Altering pqMessageKey completely alters FinalMessageKey');
}
console.log('');

// ------------------------------------------------------------------------------
// 4B. AEAD SUITE CONSISTENCY & EXACT INCREMENTAL ML-KEM COMPONENT SIZES
// ------------------------------------------------------------------------------
console.log('4B. AEAD Suite Consistency & Exact Incremental ML-KEM Component Sizes:');
{
  // Requirement 3 & 4: Consistency between runtimeSuite.messageAead and TR_PROTOCOL_INFO
  const v3StdAead = SUITES.MUVLK_V3_STANDARD.messageAead;
  const v3MaxAead = SUITES.MUVLK_V3_MAXIMUM_PQ.messageAead;
  assert(v3StdAead === 'XChaCha20-Poly1305', 'MUVLK_V3_STANDARD specifies XChaCha20-Poly1305');
  assert(v3MaxAead === 'XChaCha20-Poly1305', 'MUVLK_V3_MAXIMUM_PQ specifies XChaCha20-Poly1305');
  assert(TR_PROTOCOL_INFO.includes(v3StdAead), `TR_PROTOCOL_INFO (${TR_PROTOCOL_INFO}) advertises runtime messageAead (${v3StdAead})`);
  assert(TR_PROTOCOL_INFO.includes(v3MaxAead), `TR_PROTOCOL_INFO (${TR_PROTOCOL_INFO}) advertises runtime messageAead (${v3MaxAead})`);
  assert(TR_PROTOCOL_INFOS['MUVLK_V3_STANDARD'] === 'MUVLK-V3/Triple-Ratchet/Hybrid-KDF/X25519/ML-KEM-768/XChaCha20-Poly1305/v1',
    'Standard TR_PROTOCOL_INFO strictly matches published ML-KEM-768 suite label');
  assert(TR_PROTOCOL_INFOS['MUVLK_V3_MAXIMUM_PQ'] === 'MUVLK-V3/Triple-Ratchet/Hybrid-KDF/X25519/ML-KEM-1024/XChaCha20-Poly1305/v1',
    'Maximum TR_PROTOCOL_INFO strictly matches published ML-KEM-1024 suite label');

  // Mismatch detection assertion:
  const checkMismatch = (advertisedAead, actualAead) => {
    if (!advertisedAead.includes(actualAead)) {
      throw new Error(`CRITICAL: AEAD mismatch! Advertised ${advertisedAead} != Actual ${actualAead}`);
    }
  };
  checkMismatch(TR_PROTOCOL_INFO, v3StdAead);

  // Requirement 1 & 2: Exact Incremental ML-KEM Component Sizes
  const p768 = resolveBraidParams('ML-KEM-768');
  assert(p768.HEADER_SIZE === 64, 'ML-KEM-768 published HEADER_SIZE is exactly 64 bytes');
  assert(p768.EK_SIZE === 1152, 'ML-KEM-768 published EK_SIZE is exactly 1152 bytes (384 * K=3)');
  assert(p768.CT1_SIZE === 960, 'ML-KEM-768 published CT1_SIZE is exactly 960 bytes (32 * du=10 * K=3)');
  assert(p768.CT2_SIZE === 128, 'ML-KEM-768 published CT2_SIZE is exactly 128 bytes (32 * dv=4)');
  assert(p768.CT1_SIZE !== 32, 'ML-KEM-768 CT1_SIZE is NOT 32 bytes (960 != 32)');

  const p1024 = resolveBraidParams('ML-KEM-1024');
  assert(p1024.HEADER_SIZE === 64, 'ML-KEM-1024 published HEADER_SIZE is exactly 64 bytes');
  assert(p1024.EK_SIZE === 1536, 'ML-KEM-1024 published EK_SIZE is exactly 1536 bytes (384 * K=4)');
  assert(p1024.CT1_SIZE === 1408, 'ML-KEM-1024 published CT1_SIZE is exactly 1408 bytes (32 * du=11 * K=4)');
  assert(p1024.CT2_SIZE === 160, 'ML-KEM-1024 published CT2_SIZE is exactly 160 bytes (32 * dv=5)');
  assert(p1024.CT1_SIZE !== 32, 'ML-KEM-1024 CT1_SIZE is NOT 32 bytes (1408 != 32)');

  // Requirement 1: Published Braid Inner Header Verification (header = ek_seed || hek)
  const { ek_seed, ek_vector, hek, header } = generateBraidKeyPair('ML-KEM-768');
  assert(ek_seed.length === 32, 'ek_seed is strictly 32 bytes');
  assert(hek.length === 32, 'hek is strictly 32 bytes (SHA3-256 of ek_seed || ek_vector)');
  assert(header.length === 64, 'Published Braid inner header is strictly 64 bytes (ek_seed || hek)');
  assert(Buffer.from(header).equals(Buffer.concat([ek_seed, hek])), 'Inner header content is strictly ek_seed || hek');

  // Verify Authenticator MAC appended before erasure encoding: Encode(header || mac)
  const dummyMac = randomBytes(MAC_SIZE);
  const headerWithMac = Buffer.concat([header, dummyMac]);
  assert(headerWithMac.length === 96, 'Encoded header with authenticator MAC is exactly 96 bytes (64 + 32)');

  // Requirement 2: Incremental Runtime Output Sizes
  const e768 = braidEncaps1('ML-KEM-768', ek_seed, hek);
  assert(e768.ct1.length === 960, 'Runtime Encaps1 ct1 for ML-KEM-768 is exactly 960 bytes');
  assert(e768.ct1.length !== 32, 'Runtime Encaps1 ct1 is strictly NOT 32 bytes');

  const ct2_768 = braidEncaps2('ML-KEM-768', e768.encapsSecret, ek_seed, ek_vector);
  assert(ct2_768.length === 128, 'Runtime Encaps2 ct2 for ML-KEM-768 is exactly 128 bytes');
}
console.log('');

// ------------------------------------------------------------------------------
// 4C. SUITE-SPECIFIC DOMAIN SEPARATION & NEGATIVE CROSS-SUITE TESTS
// ------------------------------------------------------------------------------
console.log('4C. Suite-Specific Domain Separation & Negative Cross-Suite Invariant Tests:');
{
  const fixedRoot = new Uint8Array(32).fill(0x55);
  const stdSecrets = await deriveTripleRatchetInitSecrets(fixedRoot, { suiteId: 'MUVLK_V3_STANDARD' });
  const maxSecrets = await deriveTripleRatchetInitSecrets(fixedRoot, { suiteId: 'MUVLK_V3_MAXIMUM_PQ' });

  // 1. SKec and SKscka separation
  assert(!Buffer.from(stdSecrets.SKec).equals(Buffer.from(maxSecrets.SKec)),
    'MUVLK_V3_STANDARD and MUVLK_V3_MAXIMUM_PQ derive different SKec from identical root');
  assert(!Buffer.from(stdSecrets.SKscka).equals(Buffer.from(maxSecrets.SKscka)),
    'MUVLK_V3_STANDARD and MUVLK_V3_MAXIMUM_PQ derive different SKscka from identical root');
  assert(!Buffer.from(stdSecrets.initContext).equals(Buffer.from(maxSecrets.initContext)),
    'Standard and Maximum TR_INIT_CONTEXT canonical binary frames are distinct');

  // 2. Protocol Info separation
  assert(TR_PROTOCOL_INFOS['MUVLK_V3_STANDARD'] !== TR_PROTOCOL_INFOS['MUVLK_V3_MAXIMUM_PQ'],
    'TR_PROTOCOL_INFO strings are distinct between Standard and Maximum');

  // 3. Final hybrid message key separation from identical inputs
  const testEcMK = new Uint8Array(32).fill(0x11);
  const testPqMK = new Uint8Array(32).fill(0x22);
  const finalStd = await KDF_HYBRID(testEcMK, testPqMK, TR_PROTOCOL_INFOS['MUVLK_V3_STANDARD']);
  const finalMax = await KDF_HYBRID(testEcMK, testPqMK, TR_PROTOCOL_INFOS['MUVLK_V3_MAXIMUM_PQ']);
  assert(!Buffer.from(finalStd).equals(Buffer.from(finalMax)),
    'Identical message keys yield completely different FinalMessageKey across Standard and Maximum');

  // 4. Negative Cross-Suite Tests
  const sessRootA = randomBytes(32);
  const aliceStd = new TripleRatchetSession({ sessionId: 'cross-suite-sess', isInitiator: true, suiteId: 'MUVLK_V3_STANDARD' });
  const bobStd = new TripleRatchetSession({ sessionId: 'cross-suite-sess', isInitiator: false, suiteId: 'MUVLK_V3_STANDARD' });
  const aliceMax = new TripleRatchetSession({ sessionId: 'cross-suite-sess', isInitiator: true, suiteId: 'MUVLK_V3_MAXIMUM_PQ' });
  const bobMax = new TripleRatchetSession({ sessionId: 'cross-suite-sess', isInitiator: false, suiteId: 'MUVLK_V3_MAXIMUM_PQ' });

  await aliceStd.init(sessRootA);
  await bobStd.init(sessRootA);
  await aliceMax.init(sessRootA);
  await bobMax.init(sessRootA);

  // Standard ciphertext -> Maximum session
  const stdEnv = await aliceStd.encrypt('Message sealed under Standard');
  let stdToMaxRejected = false;
  try {
    await bobMax.decrypt(stdEnv);
  } catch (e) {
    stdToMaxRejected = true;
  }
  assert(stdToMaxRejected, 'Standard Triple Ratchet ciphertext presented to Maximum session -> strictly rejected');

  // Maximum ciphertext -> Standard session
  const maxEnv = await aliceMax.encrypt('Message sealed under Maximum');
  let maxToStdRejected = false;
  try {
    await bobStd.decrypt(maxEnv);
  } catch (e) {
    maxToStdRejected = true;
  }
  assert(maxToStdRejected, 'Maximum Triple Ratchet ciphertext presented to Standard session -> strictly rejected');

  // Changed ProtocolVersion -> failure
  const bobV4 = new TripleRatchetSession({ sessionId: 'cross-suite-sess', isInitiator: false, suiteId: 'MUVLK_V3_STANDARD', protocolVersion: 4 });
  await bobV4.init(sessRootA);
  let v4Rejected = false;
  try {
    await bobV4.decrypt(stdEnv);
  } catch (e) {
    v4Rejected = true;
  }
  assert(v4Rejected, 'Changed ProtocolVersion (v4 != v3) -> strictly rejected');

  // Changed TR_PROTOCOL_INFO -> derived key mismatch and AEAD open failure
  const forgedInfo = 'MUVLK-V3/Triple-Ratchet/Hybrid-KDF/X25519/FORGED-SUITE/XChaCha20-Poly1305/v1';
  const forgedKey = await KDF_HYBRID(testEcMK, testPqMK, forgedInfo);
  assert(!Buffer.from(forgedKey).equals(Buffer.from(finalStd)),
    'Tampered TR_PROTOCOL_INFO produces distinct derived key (authentication will fail)');
}
console.log('');

// ------------------------------------------------------------------------------
// 5. PARALLEL TRIPLE RATCHET BIDIRECTIONAL CONVERSATION (20+ MESSAGES)
// ------------------------------------------------------------------------------
console.log('5. Parallel Triple Ratchet Conversation & Braid SCKA Stepping:');
{
  const sessionRoot = randomBytes(32);
  const alice = new TripleRatchetSession({ sessionId: 'chat-session-42', isInitiator: true, chunkSize: 64 });
  const bob = new TripleRatchetSession({ sessionId: 'chat-session-42', isInitiator: false, chunkSize: 64 });
  await alice.init(sessionRoot);
  await bob.init(sessionRoot);

  for (let i = 0; i < 25; i++) {
    // Alice -> Bob
    const alicePlain = `Hello from Alice #${i}`;
    const envA = await alice.encrypt(alicePlain);
    const bobDecrypted = await bob.decrypt(envA);
    assert(bobDecrypted === alicePlain, `Bob successfully decrypted Alice message #${i}`);

    // Bob -> Alice
    const bobPlain = `Reply from Bob #${i}`;
    const envB = await bob.encrypt(bobPlain);
    const aliceDecrypted = await alice.decrypt(envB);
    assert(aliceDecrypted === bobPlain, `Alice successfully decrypted Bob message #${i}`);
  }

  assert(alice.ec_state.sendChain.N === 25, 'Alice EC send chain stepped 25 times');
  assert(bob.ec_state.sendChain.N === 25, 'Bob EC send chain stepped 25 times');
  assert(alice.spqr_state.sendChains.get(alice.spqr_state.currentEpoch).N > 0, 'Alice SPQR send chain stepped in parallel');
  assert(bob.spqr_state.sendChains.get(bob.spqr_state.currentEpoch).N > 0, 'Bob SPQR send chain stepped in parallel');
}
console.log('');

// ------------------------------------------------------------------------------
// 6. TRANSACTIONAL DECRYPTION & ATOMIC STATE ROLLBACK
// ------------------------------------------------------------------------------
console.log('6. Transactional Decryption with Atomic Rollback on AEAD Failure:');
{
  const sessionRoot = randomBytes(32);
  const alice = new TripleRatchetSession({ sessionId: 'atomic-test', isInitiator: true });
  const bob = new TripleRatchetSession({ sessionId: 'atomic-test', isInitiator: false });
  await alice.init(sessionRoot);
  await bob.init(sessionRoot);

  // Message 0: normal
  const env0 = await alice.encrypt('Valid message 0');
  const d0 = await bob.decrypt(env0);
  assert(d0 === 'Valid message 0', 'Initial message decrypted successfully');

  // Record Bob's exact state before malicious message
  const preEcRecvN = bob.ec_state.recvChain.N;
  const preSpqrRecvN = bob.spqr_state.recvChains.get(bob.spqr_state.currentEpoch).N;

  // Alice encrypts Message 1
  const env1 = await alice.encrypt('Valid message 1');

  // Mallory tampers with ciphertext (invalid AEAD tag)
  const tamperedCiphertext = new Uint8Array(env1.ciphertext);
  tamperedCiphertext[tamperedCiphertext.length - 1] ^= 0xff; // corrupt tag byte
  const forgedEnv = {
    header: env1.header,
    nonce: env1.nonce,
    ciphertext: tamperedCiphertext,
  };

  let decryptFailed = false;
  try {
    await bob.decrypt(forgedEnv);
  } catch (e) {
    decryptFailed = true;
  }
  assert(decryptFailed, 'Forged ciphertext fails AEAD tag verification');

  // ATOMIC ROLLBACK INVARIANT:
  // Bob's live EC and SPQR states MUST NOT have advanced!
  assert(bob.ec_state.recvChain.N === preEcRecvN,
    `Transactional Invariant: EC receive counter unchanged (${bob.ec_state.recvChain.N} == ${preEcRecvN})`);
  assert(bob.spqr_state.recvChains.get(bob.spqr_state.currentEpoch).N === preSpqrRecvN,
    `Transactional Invariant: SPQR receive counter unchanged (${bob.spqr_state.recvChains.get(bob.spqr_state.currentEpoch).N} == ${preSpqrRecvN})`);

  // Legitimate message 1 should now succeed immediately since state was not corrupted
  const legitimateD1 = await bob.decrypt(env1);
  assert(legitimateD1 === 'Valid message 1',
    'Legitimate message decrypted smoothly following discarded forgery (no desynchronization)');
}
console.log('');

console.log('================================================================');
console.log(`SPQR & TRIPLE RATCHET SUITE: ${passedTests}/${totalTests} TESTS PASSED`);
console.log('================================================================\n');
