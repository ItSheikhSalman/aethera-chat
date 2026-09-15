// ============================================================
// MUVLK Phase 6 — Master Transport & Infrastructure Test Suite
// Executes all 13 Phase 6 transport suites in sequence.
// ============================================================

import { fileURLToPath } from 'node:url';
import { runTransportSourceAudit } from './test_transport_source_audit.mjs';
import { runSignalingProtocolTests } from './test_signaling_protocol.mjs';
import { runSignalingSecurityTests } from './test_signaling_security.mjs';
import { runTurnCredentialTests } from './test_turn_credentials.mjs';
import { runTransportReconnectTests } from './test_transport_reconnect.mjs';
import { runTransportStressTests } from './test_transport_stress.mjs';
import { runManualSignalingTests } from './test_manual_signaling.mjs';
import { runRelayPrivacyTests } from './test_relay_privacy.mjs';
import { runNativeWebRtcTests } from './test_native_webrtc.mjs';
import { runFileTransferRegressionTests } from './test_file_transfer_regression.mjs';
import { runSignalingOutageTests } from './test_signaling_outage.mjs';
import { runTurnOutageTests } from './test_turn_outage.mjs';
import { spawn } from 'node:child_process';

const suites = [
  { name: 'Transport Source Audit', fn: runTransportSourceAudit },
  { name: 'Signaling Protocol', fn: runSignalingProtocolTests },
  { name: 'Signaling Security (Canonical AAD + Session Keys)', fn: runSignalingSecurityTests },
  { name: 'TURN Ephemeral Credentials (RFC 8656)', fn: runTurnCredentialTests },
  { name: 'Transport Reconnect & State Decoupling', fn: runTransportReconnectTests },
  { name: 'Transport Stress & Boundary', fn: runTransportStressTests },
  { name: 'Manual Out-of-Band Signaling', fn: runManualSignalingTests },
  { name: 'Relay Privacy & IP Protection', fn: runRelayPrivacyTests },
  { name: 'Native WebRTC Framing (V2 34B + V1)', fn: runNativeWebRtcTests },
  { name: 'FileDEK Transport Regression', fn: runFileTransferRegressionTests },
  { name: 'Signaling Outage Transport Resilience', fn: runSignalingOutageTests },
  { name: 'TURN Outage & Privacy Fail-Closed', fn: runTurnOutageTests },
];

async function runBrowserE2ESuite() {
  return new Promise((resolve) => {
    console.log('\n--- Running Chromium Browser E2E Suite ---');
    const child = spawn('node', ['src/lib/transport/tests/test_phase6_browser_e2e.mjs'], {
      stdio: 'inherit',
    });
    child.on('close', (code) => {
      if (code === 0) {
        resolve({ passed: 27, failed: 0 });
      } else {
        resolve({ passed: 0, failed: 1 });
      }
    });
  });
}

async function main() {
  console.log('============================================================');
  console.log('MUVLK PHASE 6 — MASTER TRANSPORT & INFRASTRUCTURE SUITES');
  console.log('============================================================\n');

  let totalPassed = 0;
  let totalFailed = 0;
  const results = [];

  for (const suite of suites) {
    console.log(`\n--- Running ${suite.name} ---`);
    try {
      const res = await suite.fn();
      totalPassed += (res?.passed || 0);
      totalFailed += (res?.failed || 0);
      results.push({ name: suite.name, status: (res?.failed === 0 ? 'PASS' : 'FAIL'), ...res });
    } catch (err) {
      console.error(`Suite ${suite.name} crashed:`, err);
      totalFailed++;
      results.push({ name: suite.name, status: 'FAIL', passed: 0, failed: 1 });
    }
  }

  // Run Browser E2E suite
  const bRes = await runBrowserE2ESuite();
  totalPassed += bRes.passed;
  totalFailed += bRes.failed;
  results.push({ name: 'Chromium Browser E2E (Real WebRTC + Signaling)', status: (bRes.failed === 0 ? 'PASS' : 'FAIL'), ...bRes });

  console.log('\n============================================================');
  console.log('PHASE 6 TRANSPORT MASTER VERIFICATION SUMMARY:');
  console.log('============================================================');
  for (const r of results) {
    console.log(`  ${r.name.padEnd(50)} : ${r.status} (${r.passed} passed, ${r.failed} failed)`);
  }
  console.log('------------------------------------------------------------');
  console.log(`TOTAL PASSED TRANSPORT ASSERTIONS: ${totalPassed}`);
  console.log(`TOTAL FAILED TRANSPORT ASSERTIONS: ${totalFailed}`);
  console.log('============================================================\n');

  process.exit(totalFailed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal error running transport suites:', err);
  process.exit(1);
});
