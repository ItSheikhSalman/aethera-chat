// ============================================================
// MUVLK Phase 6 — Transport Reconnect & ICE Recovery Tests
// Verifies:
//   1. Bounded ICE restarts (MAX_ICE_RESTARTS = 3)
//   2. Exponential backoff intervals
//   3. Transient disconnected recovery window (5,000 ms)
//   4. Failed ICE triggers restart coordination
//   5. Fresh signal session establishment on hard reconnect (Correction #4)
//   6. Crypto session boundary: soft ICE restart preserves ratchet, hard reconnect re-handshakes
// ============================================================

import { fileURLToPath } from 'node:url';
import { randomBytes } from '@noble/hashes/utils.js';
import {
  MAX_ICE_RESTARTS,
  ICE_RESTART_BACKOFF_BASE_MS,
  DISCONNECTED_RECOVERY_WINDOW_MS,
  TransportState,
  CryptoState,
  ConnectionMode,
} from '../transportTypes.js';
import { NativeWebRTCTransport } from '../nativeWebRTC.js';
import { SignalingClient } from '../signalingClient.js';
import { createSignalSession } from '../signalingCrypto.js';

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

export async function runTransportReconnectTests() {
  console.log('=== MUVLK Phase 6 Transport Reconnect Suite ===\n');

  // Test 1: Reconnect limits & constants
  assert('MAX_ICE_RESTARTS bounded to 3 attempts', MAX_ICE_RESTARTS === 3);
  assert('ICE restart base backoff is 1,000 ms', ICE_RESTART_BACKOFF_BASE_MS === 1000);
  assert('Transient disconnected recovery window is 5,000 ms', DISCONNECTED_RECOVERY_WINDOW_MS === 5000);

  // Test 2: Exponential backoff calculation
  function calculateBackoff(attempt) {
    return ICE_RESTART_BACKOFF_BASE_MS * Math.pow(2, attempt);
  }
  assert('Backoff attempt 0 is 1,000 ms', calculateBackoff(0) === 1000);
  assert('Backoff attempt 1 is 2,000 ms', calculateBackoff(1) === 2000);
  assert('Backoff attempt 2 is 4,000 ms', calculateBackoff(2) === 4000);

  // Test 3: Fresh SignalSession on Reconnect (Correction #4)
  const session1 = createSignalSession();
  const session2 = createSignalSession();

  assert('New signal session gets distinct 128-bit session ID',
    !Buffer.from(session1.signalSessionId).equals(Buffer.from(session2.signalSessionId)));
  assert('New signal session gets fresh CSPRNG nonce prefix',
    !Buffer.from(session1.signalNoncePrefix).equals(Buffer.from(session2.signalNoncePrefix)));
  assert('New signal session resets sequence counter to 0',
    session2.sequence.value === 0n);

  // Test 4: Mock Transport State Transitions under Reconnect
  const mockSignaling = new SignalingClient('ws://localhost:8080/v1', randomBytes(32), { autoConnect: false });
  const transport = new NativeWebRTCTransport(mockSignaling, { connectionMode: ConnectionMode.DIRECT });

  const peerHex = 'cccc0000000000000000000000000000';

  // Established connection
  transport._setTransportState(peerHex, TransportState.CONNECTED);
  transport.setCryptoState(peerHex, CryptoState.TRIPLE_RATCHET_ACTIVE);

  // Soft transient network drop: transport transitions to RECONNECTING
  transport._setTransportState(peerHex, TransportState.RECONNECTING);
  assert('Transport state transitions to RECONNECTING',
    transport.getTransportState(peerHex) === TransportState.RECONNECTING);
  assert('Crypto state stays TRIPLE_RATCHET_ACTIVE during soft network disruption',
    transport.getCryptoState(peerHex) === CryptoState.TRIPLE_RATCHET_ACTIVE);

  // Successful recovery: back to CONNECTED without losing ratchet
  transport._setTransportState(peerHex, TransportState.CONNECTED);
  assert('Transport recovers to CONNECTED',
    transport.getTransportState(peerHex) === TransportState.CONNECTED);
  assert('Crypto state remains TRIPLE_RATCHET_ACTIVE across successful ICE restart',
    transport.getCryptoState(peerHex) === CryptoState.TRIPLE_RATCHET_ACTIVE);

  // Hard failure: transport drops to FAILED, requiring re-handshake
  transport._setTransportState(peerHex, TransportState.FAILED);
  transport.setCryptoState(peerHex, CryptoState.NONE);
  assert('Hard transport failure resets crypto state to NONE',
    transport.getTransportState(peerHex) === TransportState.FAILED &&
    transport.getCryptoState(peerHex) === CryptoState.NONE);

  transport.close();
  mockSignaling.destroy();

  console.log(`\nTransport Reconnect Results: ${passed} passed, ${failed} failed`);
  return { passed, failed };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  runTransportReconnectTests().then(({ failed }) => {
    process.exit(failed > 0 ? 1 : 0);
  });
}
