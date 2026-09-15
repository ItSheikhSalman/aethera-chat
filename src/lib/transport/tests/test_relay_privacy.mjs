// ============================================================
// MUVLK Phase 6 — Relay Privacy & IP Obfuscation Tests
// Verifies:
//   1. RELAY_ONLY mode sets iceTransportPolicy: 'relay'
//   2. Fail-closed invariant: relay mode without TURN credentials throws immediately
//   3. Direct mode vs Relay mode RTCConfiguration isolation
//   4. Connection type verification logic (RELAYED vs DIRECT via stats) (Correction #11)
//   5. LAN_ONLY mode zero-leakage invariant
// ============================================================

import { fileURLToPath } from 'node:url';
import { getIceConfig, verifyConnectionType } from '../iceConfig.js';
import { ConnectionMode } from '../transportTypes.js';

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

export async function runRelayPrivacyTests() {
  console.log('=== MUVLK Phase 6 Relay Privacy Suite ===\n');

  const mockTurnCreds = {
    username: '1700000000:testpeer',
    credential: 'mock-hmac-base64',
    urls: ['turn:turn.muvlk.internal:3478?transport=udp', 'turns:turn.muvlk.internal:5349?transport=tcp'],
    expiresAt: Date.now() + 3600000,
  };

  // Test 1: RELAY_ONLY mode sets iceTransportPolicy: 'relay'
  const relayConfig = getIceConfig(ConnectionMode.RELAY_ONLY, mockTurnCreds);
  assert('RELAY_ONLY sets iceTransportPolicy to relay',
    relayConfig.iceTransportPolicy === 'relay');
  assert('RELAY_ONLY includes TURN server in iceServers',
    relayConfig.iceServers.length > 0 && relayConfig.iceServers[0].username === mockTurnCreds.username);

  // Test 2: Fail-closed invariant — RELAY_ONLY without credentials MUST throw
  let threwWithoutCreds = false;
  try {
    getIceConfig(ConnectionMode.RELAY_ONLY, null);
  } catch (e) {
    threwWithoutCreds = true;
  }
  assert('RELAY_ONLY mode fails closed (throws) when TURN credentials missing', threwWithoutCreds);

  // Test 3: DIRECT mode sets iceTransportPolicy: 'all'
  const directConfig = getIceConfig(ConnectionMode.DIRECT, mockTurnCreds);
  assert('DIRECT mode sets iceTransportPolicy to all',
    directConfig.iceTransportPolicy === 'all');
  assert('DIRECT mode includes STUN and TURN',
    directConfig.iceServers.length >= 2);

  // Test 4: LAN_ONLY mode sets empty iceServers
  const lanConfig = getIceConfig(ConnectionMode.LAN_ONLY);
  assert('LAN_ONLY mode has exactly zero iceServers (no STUN, no TURN)',
    lanConfig.iceServers.length === 0);

  // Test 5: Connection type verification logic from mock WebRTC stats (Correction #11)
  const mockRelayedStatsPc = {
    getStats: async () => {
      const report = new Map();
      report.set('selected-pair', {
        type: 'candidate-pair',
        state: 'succeeded',
        nominated: true,
        localCandidateId: 'local-cand',
        remoteCandidateId: 'remote-cand',
        currentRoundTripTime: 0.042,
      });
      report.set('local-cand', {
        id: 'local-cand',
        candidateType: 'relay',
        ip: '198.51.100.1',
        protocol: 'udp',
      });
      report.set('remote-cand', {
        id: 'remote-cand',
        candidateType: 'relay',
        ip: '198.51.100.2',
        protocol: 'udp',
      });
      return report;
    },
  };

  const relayedResult = await verifyConnectionType(mockRelayedStatsPc);
  assert('Relayed connection detected as RELAYED', relayedResult.connectionType === 'RELAYED');
  assert('Candidate type is relay', relayedResult.localCandidateType === 'relay');
  assert('RTT reported from stats (42 ms)', relayedResult.rttMs === 42);

  // Test 6: Direct P2P connection detected as DIRECT
  const mockDirectStatsPc = {
    getStats: async () => {
      const report = new Map();
      report.set('selected-pair', {
        type: 'candidate-pair',
        state: 'succeeded',
        nominated: true,
        localCandidateId: 'local-cand-host',
        remoteCandidateId: 'remote-cand-srflx',
        currentRoundTripTime: 0.015,
      });
      report.set('local-cand-host', {
        id: 'local-cand-host',
        candidateType: 'host',
        ip: '192.168.1.100',
        protocol: 'udp',
      });
      report.set('remote-cand-srflx', {
        id: 'remote-cand-srflx',
        candidateType: 'srflx',
        ip: '203.0.113.50',
        protocol: 'udp',
      });
      return report;
    },
  };

  const directResult = await verifyConnectionType(mockDirectStatsPc);
  assert('Host/srflx connection detected as DIRECT', directResult.connectionType === 'DIRECT');
  assert('Candidate type is host', directResult.localCandidateType === 'host');
  assert('RTT reported from stats (15 ms)', directResult.rttMs === 15);

  console.log(`\nRelay Privacy Results: ${passed} passed, ${failed} failed`);
  return { passed, failed };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  runRelayPrivacyTests().then(({ failed }) => {
    process.exit(failed > 0 ? 1 : 0);
  });
}
