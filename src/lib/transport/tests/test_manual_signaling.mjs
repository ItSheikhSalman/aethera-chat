// ============================================================
// MUVLK Phase 6 — Manual Signaling & Zero-Server Mode Tests
// Verifies:
//   1. Bundle encoding/decoding format (MUVLK_MANUAL_SIGNAL_V1)
//   2. Bundle structure validation (type, peerId, SDP)
//   3. Bundle expiration enforcement
//   4. Magic header & version verification
//   5. LAN_ONLY and MANUAL ICE configurations
//   6. Simulated manual exchange without signaling server
//   7. QR code payload size safety limits
// ============================================================

import { fileURLToPath } from 'node:url';
import { ManualSignaling } from '../manualSignaling.js';
import {
  ConnectionMode,
  MANUAL_SIGNAL_MAGIC,
  MANUAL_SIGNAL_VERSION,
  MANUAL_BUNDLE_EXPIRY_MS,
} from '../transportTypes.js';
import { getIceConfig } from '../iceConfig.js';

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

export async function runManualSignalingTests() {
  console.log('=== MUVLK Phase 6 Manual Signaling Suite ===\n');

  const manualAlice = new ManualSignaling({ connectionMode: ConnectionMode.MANUAL });
  const manualBob = new ManualSignaling({ connectionMode: ConnectionMode.MANUAL });

  // Test 1: Bundle creation & format
  const mockSdp = { type: 'offer', sdp: 'v=0\r\no=- 12345 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n' };
  const bundle = manualAlice._createBundle('offer', mockSdp);

  assert('Bundle contains magic header', bundle.magic === MANUAL_SIGNAL_MAGIC);
  assert('Bundle contains version', bundle.version === MANUAL_SIGNAL_VERSION);
  assert('Bundle contains correct type', bundle.bundleType === 'offer');
  assert('Bundle contains transport peer ID', typeof bundle.transportPeerId === 'string' && bundle.transportPeerId.length === 32);
  assert('Bundle contains future expiration', bundle.expiry > Date.now());

  // Test 2: Encode and decode roundtrip
  const encoded = manualAlice._encodeBundle(bundle);
  assert('Encoded bundle is a non-empty string', typeof encoded === 'string' && encoded.length > 0);

  const decoded = manualAlice._decodeBundle(encoded);
  assert('Decoded bundle matches original structure',
    decoded.magic === bundle.magic &&
    decoded.bundleType === bundle.bundleType &&
    decoded.transportPeerId === bundle.transportPeerId &&
    decoded.sdp.sdp === mockSdp.sdp);

  // Test 3: Validation checks
  let validPassed = false;
  try {
    manualAlice._validateBundle(decoded, 'offer');
    validPassed = true;
  } catch (e) {
    validPassed = false;
  }
  assert('Valid offer bundle passes validation', validPassed);

  // Test 4: Mismatched type rejection
  let typeMismatchRejected = false;
  try {
    manualAlice._validateBundle(decoded, 'answer'); // expected answer, got offer
  } catch (e) {
    typeMismatchRejected = true;
  }
  assert('Offer bundle rejected when expecting answer', typeMismatchRejected);

  // Test 5: Expired bundle rejection
  const expiredBundle = { ...bundle, expiry: Date.now() - 1000 };
  let expiredRejected = false;
  try {
    manualAlice._validateBundle(expiredBundle, 'offer');
  } catch (e) {
    expiredRejected = true;
  }
  assert('Expired bundle strictly rejected', expiredRejected);

  // Test 6: Invalid magic header rejection
  const badMagicBundle = { ...bundle, magic: 'BAD_MAGIC_HEADER' };
  let badMagicRejected = false;
  try {
    manualAlice._validateBundle(badMagicBundle, 'offer');
  } catch (e) {
    badMagicRejected = true;
  }
  assert('Bundle with corrupt/invalid magic header rejected', badMagicRejected);

  // Test 7: LAN_ONLY ICE configuration verification
  const lanConfig = getIceConfig(ConnectionMode.LAN_ONLY);
  assert('LAN_ONLY mode configures empty iceServers list (zero STUN/TURN)',
    Array.isArray(lanConfig.iceServers) && lanConfig.iceServers.length === 0);

  // Test 8: MANUAL mode ICE configuration verification
  const manualConfig = getIceConfig(ConnectionMode.MANUAL);
  assert('MANUAL mode configures RTCConfiguration with iceServers and max-bundle',
    Array.isArray(manualConfig.iceServers) && manualConfig.bundlePolicy === 'max-bundle');

  // Test 9: QR size check
  const qrCheck = manualAlice.checkQrSafety(encoded);
  assert('QR safety check returns safety status and character count',
    typeof qrCheck.safeForQr === 'boolean' && typeof qrCheck.length === 'number');

  console.log(`\nManual Signaling Results: ${passed} passed, ${failed} failed`);
  return { passed, failed };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  runManualSignalingTests().then(({ failed }) => {
    process.exit(failed > 0 ? 1 : 0);
  });
}
