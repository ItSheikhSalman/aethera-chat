// ============================================================
// MUVLK Phase 6 — Signaling Security & Cryptographic Isolation Tests
// Verifies:
//   1. Low-entropy RoomAuthSecret rejection (Correction #1)
//   2. RoomInstanceID separation prevents linkability (Correction #2)
//   3. Canonical AAD binding: outer header tampering fails decryption (Correction #3)
//   4. Cross-room transplant rejection
//   5. Ciphertext tampering detection (Poly1305 AEAD integrity)
//   6. Replay protection: sequence window, duplicates, expiry, generation invalidation (Correction #4)
//   7. Nonce construction & uniqueness
// ============================================================

import { fileURLToPath } from 'node:url';
import { randomBytes } from '@noble/hashes/utils.js';
import {
  assertHighEntropySecret,
  generateRoomInstanceId,
  deriveRendezvousId,
  deriveSignalingKey,
  deriveSignalingRoot,
  deriveSignalingSessionKey,
  createSignalSession,
  nextSignalNonce,
  buildOuterHeader,
  parseOuterHeader,
  encryptSignalingPayload,
  decryptSignalingPayload,
  SignalingReplayGuard,
  generateTransportPeerId,
  SIGNALING_AAD_SIZE,
} from '../signalingCrypto.js';
import { SIGNALING_PROTOCOL_VERSION } from '../transportTypes.js';

let passed = 0;
let failed = 0;

function assert(name, condition, extra = '') {
  if (condition) {
    passed++;
    console.log(`  PASS  ${name}${extra ? ' (' + extra + ')' : ''}`);
  } else {
    failed++;
    console.error(`  FAIL  ${name} — ${extra}`);
  }
}

export async function runSignalingSecurityTests() {
  console.log('=== MUVLK Phase 6 Signaling Security Suite ===\n');

  // Test 1: Low-entropy secret rejection (Correction #1)
  let rawPasswordRejected = false;
  try {
    assertHighEntropySecret('short-password');
  } catch (e) {
    rawPasswordRejected = true;
  }
  assert('Raw password string rejected by assertHighEntropySecret', rawPasswordRejected);

  let shortSecretRejected = false;
  try {
    assertHighEntropySecret(new Uint8Array(16)); // only 16 bytes, needs ≥ 32
  } catch (e) {
    shortSecretRejected = true;
  }
  assert('Under-entropy secret (<32 bytes) rejected', shortSecretRejected);

  const validSecret = randomBytes(32);
  let validSecretPassed = false;
  try {
    assertHighEntropySecret(validSecret);
    validSecretPassed = true;
  } catch (e) {
    validSecretPassed = false;
  }
  assert('High-entropy 32-byte secret accepted', validSecretPassed);

  // Test 2: RoomInstanceID uniqueness & linkability defense (Correction #2)
  const roomSecret = randomBytes(32);
  const instanceId1 = generateRoomInstanceId();
  const instanceId2 = generateRoomInstanceId();

  const rendezvousId1 = deriveRendezvousId(roomSecret, instanceId1);
  const rendezvousId2 = deriveRendezvousId(roomSecret, instanceId2);

  assert('RendezvousID derivation is deterministic for identical inputs',
    Buffer.from(deriveRendezvousId(roomSecret, instanceId1)).equals(Buffer.from(rendezvousId1)));

  assert('Different RoomInstanceIDs produce distinct RendezvousIDs for same secret',
    !Buffer.from(rendezvousId1).equals(Buffer.from(rendezvousId2)));

  // Test 3: Key separation — SignalingKey differs from RendezvousID and RoomSecret
  const signalingKey1 = deriveSignalingKey(roomSecret, rendezvousId1);
  assert('SignalingKey is 32 bytes', signalingKey1.length === 32);
  assert('SignalingKey differs from RendezvousID', !Buffer.from(signalingKey1).equals(Buffer.from(rendezvousId1)));
  assert('SignalingKey differs from RoomSecret', !Buffer.from(signalingKey1).equals(Buffer.from(roomSecret)));

  // Test 3b: HKDF Session Key Derivation & Domain Separation (Point 3)
  const signalingRoot = deriveSignalingRoot(roomSecret, instanceId1);
  assert('SignalingRoot is 32 bytes', signalingRoot.length === 32);
  assert('SignalingRoot differs from RoomSecret', !Buffer.from(signalingRoot).equals(Buffer.from(roomSecret)));

  const sessionAliceKey = deriveSignalingSessionKey(signalingRoot, instanceId1, 'alice-peer-id');
  assert('SignalingSessionKey is 32 bytes', sessionAliceKey.length === 32);
  assert('SignalingSessionKey differs from SignalingRoot', !Buffer.from(sessionAliceKey).equals(Buffer.from(signalingRoot)));

  const sessionAliceKey2 = deriveSignalingSessionKey(signalingRoot, instanceId2, 'alice-peer-id');
  assert('Distinct session IDs produce distinct SignalingSessionKeys',
    !Buffer.from(sessionAliceKey).equals(Buffer.from(sessionAliceKey2)));

  const sessionBobKey = deriveSignalingSessionKey(signalingRoot, instanceId1, 'bob-peer-id');
  assert('Distinct peer IDs produce distinct SignalingSessionKeys',
    !Buffer.from(sessionAliceKey).equals(Buffer.from(sessionBobKey)));

  // Test 4: Signaling envelope encrypt & decrypt roundtrip with 122-byte binary AAD
  const sessionAlice = createSignalSession();
  const peerAlice = generateTransportPeerId();
  const peerBob = generateTransportPeerId();

  const payloadText = JSON.stringify({ type: 'offer', sdp: 'v=0\r\no=alice 123 456 IN IP4 127.0.0.1...' });
  const plaintext = new TextEncoder().encode(payloadText);

  const headerFields = {
    protocolVersion: 3,
    signalingVersion: SIGNALING_PROTOCOL_VERSION,
    rendezvousId: rendezvousId1,
    senderTransportPeerId: peerAlice,
    recipientTransportPeerId: peerBob,
    messageType: 'OFFER',
    signalSessionId: sessionAlice.signalSessionId,
    expiry: Math.floor(Date.now() / 1000) + 300,
  };

  const { outerHeader, nonce, ciphertext } = encryptSignalingPayload(
    plaintext,
    sessionAliceKey,
    headerFields,
    sessionAlice
  );

  assert('Outer header AAD is exact fixed 122 bytes', outerHeader.length === 122);
  assert('SIGNALING_AAD_SIZE constant equals 122', SIGNALING_AAD_SIZE === 122);

  const decrypted = decryptSignalingPayload(ciphertext, sessionAliceKey, outerHeader, nonce);
  assert('Signaling envelope decrypts to exact original plaintext',
    new TextDecoder().decode(decrypted) === payloadText);

  // Test 5: Tamper detection — ciphertext modification fails Poly1305
  const tamperedCiphertext = new Uint8Array(ciphertext);
  tamperedCiphertext[0] ^= 0x01;
  let tamperDetected = false;
  try {
    decryptSignalingPayload(tamperedCiphertext, sessionAliceKey, outerHeader, nonce);
  } catch (e) {
    tamperDetected = true;
  }
  assert('Modified ciphertext fails AEAD authentication', tamperDetected);

  // Test 6: AAD tampering — modifying outer header fails Poly1305
  const tamperedHeader = new Uint8Array(outerHeader);
  tamperedHeader[tamperedHeader.length - 5] ^= 0x01;
  let headerTamperDetected = false;
  try {
    decryptSignalingPayload(ciphertext, sessionAliceKey, tamperedHeader, nonce);
  } catch (e) {
    headerTamperDetected = true;
  }
  assert('Modified outer header AAD fails AEAD authentication', headerTamperDetected);

  // Test 6b: Adversarial Canonical AAD Field-by-Field Tampering (Point 2)
  // Check critical field offsets in 122-byte header:
  // 0: protocolVersion, 2: signalingVersion, 4: rendezvousId, 36: sender,
  // 52: recipient, 68: messageTypeCode, 70: signalSessionId, 86: noncePrefix,
  // 102: sequenceNumber, 110: expiry, 118: ciphertextLength
  const criticalOffsets = [0, 2, 4, 36, 52, 68, 70, 86, 102, 110, 118];
  let allFieldTamperingsDetected = true;
  for (const offset of criticalOffsets) {
    const corrupt = new Uint8Array(outerHeader);
    corrupt[offset] ^= 0xFF;
    try {
      decryptSignalingPayload(ciphertext, sessionAliceKey, corrupt, nonce);
      allFieldTamperingsDetected = false;
      break;
    } catch (e) {
      // Expected failure
    }
  }
  assert('Every critical field offset in 122-byte binary AAD causes auth rejection on tamper', allFieldTamperingsDetected);

  // Test 6c: Adversarial Nonce Transplant Attack (Point 4)
  // An attacker substitutes a valid wire nonce with another nonce (or random nonce)
  const transplantedNonce = randomBytes(24);
  let nonceTransplantDetected = false;
  let nonceTransplantErrorMsg = '';
  try {
    decryptSignalingPayload(ciphertext, sessionAliceKey, outerHeader, transplantedNonce);
  } catch (e) {
    nonceTransplantDetected = true;
    nonceTransplantErrorMsg = e.message;
  }
  assert('Transplanted arbitrary nonce strictly rejected before cipher execution',
    nonceTransplantDetected && (nonceTransplantErrorMsg.includes('nonce mismatch') || nonceTransplantErrorMsg.includes('transplant detected')));

  // Test 7: Cross-room transplant rejection
  const otherRoomSecret = randomBytes(32);
  const otherInstanceId = generateRoomInstanceId();
  const otherRoot = deriveSignalingRoot(otherRoomSecret, otherInstanceId);
  const otherSessionKey = deriveSignalingSessionKey(otherRoot, instanceId1, 'alice-peer-id');

  let crossRoomRejected = false;
  try {
    decryptSignalingPayload(ciphertext, otherSessionKey, outerHeader, nonce);
  } catch (e) {
    crossRoomRejected = true;
  }
  assert('Payload from Room A cannot be decrypted under Room B key', crossRoomRejected);

  // Test 8: Nonce uniqueness — consecutive calls produce strictly incrementing nonces
  const n1 = nextSignalNonce(sessionAlice);
  const n2 = nextSignalNonce(sessionAlice);
  assert('Consecutive nonces are distinct', !Buffer.from(n1).equals(Buffer.from(n2)));
  assert('Nonce sequence increments correctly in big-endian uint64',
    n1.slice(0, 16).toString() === n2.slice(0, 16).toString() &&
    n1[23] + 1 === n2[23]);

  // Test 9: Replay Guard (Correction #4)
  const guard = new SignalingReplayGuard(256);
  const expiryFuture = Math.floor(Date.now() / 1000) + 120;
  const expiryPast = Math.floor(Date.now() / 1000) - 10;

  // Normal sequence
  assert('Seq 0 accepted', guard.check(peerAlice, sessionAlice.signalSessionId, sessionAlice.signalNoncePrefix, 0n, expiryFuture));
  assert('Seq 1 accepted', guard.check(peerAlice, sessionAlice.signalSessionId, sessionAlice.signalNoncePrefix, 1n, expiryFuture));
  assert('Seq 2 accepted', guard.check(peerAlice, sessionAlice.signalSessionId, sessionAlice.signalNoncePrefix, 2n, expiryFuture));

  // Replay of Seq 1 rejected
  assert('Duplicate Seq 1 rejected (replay attack)',
    !guard.check(peerAlice, sessionAlice.signalSessionId, sessionAlice.signalNoncePrefix, 1n, expiryFuture));

  // Expired message rejected
  assert('Expired message rejected',
    !guard.check(peerAlice, sessionAlice.signalSessionId, sessionAlice.signalNoncePrefix, 3n, expiryPast));

  // Out of order within window accepted
  assert('Seq 5 accepted (out-of-order jump)',
    guard.check(peerAlice, sessionAlice.signalSessionId, sessionAlice.signalNoncePrefix, 5n, expiryFuture));
  assert('Seq 4 accepted (late arrival within window)',
    guard.check(peerAlice, sessionAlice.signalSessionId, sessionAlice.signalNoncePrefix, 4n, expiryFuture));
  assert('Duplicate Seq 4 rejected',
    !guard.check(peerAlice, sessionAlice.signalSessionId, sessionAlice.signalNoncePrefix, 4n, expiryFuture));

  // New session invalidates old generation
  const sessionAlice2 = createSignalSession();
  assert('New session generation accepted',
    guard.check(peerAlice, sessionAlice2.signalSessionId, sessionAlice2.signalNoncePrefix, 0n, expiryFuture));

  // Attempt to send on old session now rejected as superseded
  assert('Old superseded session rejected after new generation established',
    !guard.check(peerAlice, sessionAlice.signalSessionId, sessionAlice.signalNoncePrefix, 6n, expiryFuture));

  console.log(`\nSignaling Security Results: ${passed} passed, ${failed} failed`);
  return { passed, failed };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  runSignalingSecurityTests().then(({ failed }) => {
    process.exit(failed > 0 ? 1 : 0);
  });
}

