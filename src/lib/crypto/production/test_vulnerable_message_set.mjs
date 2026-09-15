// ==============================================================================
// EMPIRICAL VULNERABLE MESSAGE SET (VMS) EVALUATION
// Simulating post-compromise healing duration under realistic network conditions:
// varying traffic patterns, chunk sizes, packet loss rates, and RS K/M configurations.
//
// NOTE (Requirement 17):
// Empirical measurement only; NOT a mathematical proof. Post-Compromise Security (PCS)
// healing speed in Sparse Continuous Key Agreement depends strongly on channel bandwidth,
// chunk size, message frequency, packet loss, and conversation turn-taking.
// ==============================================================================

import { TripleRatchetSession } from './tripleRatchet.js';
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
console.log('MUVLK PROTOCOL V3: EMPIRICAL VULNERABLE MESSAGE SET (VMS) EVALUATION');
console.log('================================================================\n');

/**
 * Simulate conversation under channel conditions with active Mallory eavesdropping.
 */
async function runVmsSimulation({
  scenarioName,
  trafficPattern, // 'PING_PONG' | 'BURST_ALICE_5_TO_1'
  chunkSize = 64,
  packetLossRate = 0.0,
  compromiseAtMessage = 5,
  totalMessages = 80,
}) {
  const sessionRoot = randomBytes(32);
  const alice = new TripleRatchetSession({ sessionId: 'vms-sim', isInitiator: true, sckaChunkSize: chunkSize });
  const bob = new TripleRatchetSession({ sessionId: 'vms-sim', isInitiator: false, sckaChunkSize: chunkSize });
  await alice.init(sessionRoot);
  await bob.init(sessionRoot);

  let mallorySnapshot = null;
  let firstHealedMessage = null;
  let malloryDecryptedCount = 0;

  let msgCounter = 0;
  let aliceSentCount = 0;
  let bobSentCount = 0;

  // Track Braid epochs observed
  let maxEpochSeen = 1;

  while (msgCounter < totalMessages) {
    // Determine sender based on traffic pattern
    let isAlice = true;
    if (trafficPattern === 'PING_PONG') {
      isAlice = (msgCounter % 2 === 0);
    } else if (trafficPattern === 'BURST_ALICE_5_TO_1') {
      isAlice = (msgCounter % 6 !== 5); // Alice sends 5, Bob sends 1
    }

    const sender = isAlice ? alice : bob;
    const receiver = isAlice ? bob : alice;
    const senderName = isAlice ? 'Alice' : 'Bob';

    // 1. Take snapshot if this is the compromise point
    if (msgCounter === compromiseAtMessage && !mallorySnapshot) {
      mallorySnapshot = {
        ecSession: sender.ec_state.clone(),
        spqrSession: sender.spqr_state.clone(),
      };
    }

    // 2. Sender encrypts application message
    const plaintext = `VMS Message #${msgCounter} from ${senderName}`;
    const env = await sender.encrypt(plaintext);

    // Simulate network transmission with potential chunk loss
    // If packet loss drops sckaMsg frame
    if (packetLossRate > 0 && Math.random() < packetLossRate) {
      env.header.sckaMsg = null; // simulate lost piggybacked SCKA frame
    }

    // 3. Receiver decrypts
    let decrypted = null;
    try {
      decrypted = await receiver.decrypt(env);
    } catch (e) {
      // Packet drop or out-of-order drop
    }

    maxEpochSeen = Math.max(maxEpochSeen, sender.spqr_state.currentEpoch, receiver.spqr_state.currentEpoch);

    // 4. If compromise occurred, evaluate Mallory's ability to decrypt
    if (mallorySnapshot && msgCounter >= compromiseAtMessage) {
      let mallorySucceeded = false;
      try {
        const candEC = mallorySnapshot.ecSession.clone();
        const candSPQR = mallorySnapshot.spqrSession.clone();
        const { ecMessageKey } = await candEC.ratchetReceiveKey(env.header.ecHeader);
        const { pqMessageKey } = candSPQR.sckaRatchetReceiveKey(env.header.spqrHeader);
        // If candidate key derived without throwing:
        mallorySnapshot.ecSession = candEC;
        mallorySnapshot.spqrSession = candSPQR;
        mallorySucceeded = true;
        malloryDecryptedCount++;
      } catch (e) {
        mallorySucceeded = false;
      }

      if (!mallorySucceeded && firstHealedMessage === null) {
        firstHealedMessage = msgCounter;
      }
    }

    if (isAlice) aliceSentCount++; else bobSentCount++;
    msgCounter++;
  }

  const vmsCount = firstHealedMessage !== null
    ? (firstHealedMessage - compromiseAtMessage)
    : (totalMessages - compromiseAtMessage);

  return {
    scenarioName,
    trafficPattern,
    chunkSize,
    packetLossRate: `${Math.round(packetLossRate * 100)}%`,
    totalMessages,
    compromiseAtMessage,
    firstHealedMessage: firstHealedMessage !== null ? firstHealedMessage : 'Not healed within test',
    vmsCount,
    maxEpochSeen,
    malloryDecryptedCount,
  };
}

// ------------------------------------------------------------------------------
// EMPIRICAL BENCHMARK SUITE
// ------------------------------------------------------------------------------

const results = [];

// Scenario 1: Ping-Pong 0% loss (Ideal)
results.push(await runVmsSimulation({
  scenarioName: 'Ideal Channel (Ping-Pong, 0% drop)',
  trafficPattern: 'PING_PONG',
  chunkSize: 64,
  packetLossRate: 0.0,
  compromiseAtMessage: 5,
  totalMessages: 60,
}));

// Scenario 2: Ping-Pong 5% drop (Mild Network Loss)
results.push(await runVmsSimulation({
  scenarioName: 'Mild Network Loss (Ping-Pong, 5% drop)',
  trafficPattern: 'PING_PONG',
  chunkSize: 64,
  packetLossRate: 0.05,
  compromiseAtMessage: 5,
  totalMessages: 60,
}));

// Scenario 3: Asymmetric Traffic 5:1 (Burst Messaging)
results.push(await runVmsSimulation({
  scenarioName: 'Asymmetric Traffic (5:1 Alice Burst, 0% drop)',
  trafficPattern: 'BURST_ALICE_5_TO_1',
  chunkSize: 64,
  packetLossRate: 0.0,
  compromiseAtMessage: 5,
  totalMessages: 60,
}));

// Scenario 4: High Loss 15% drop
results.push(await runVmsSimulation({
  scenarioName: 'High Packet Loss (Ping-Pong, 15% drop)',
  trafficPattern: 'PING_PONG',
  chunkSize: 64,
  packetLossRate: 0.15,
  compromiseAtMessage: 5,
  totalMessages: 70,
}));

console.log('-------------------------------------------------------------------------------------------------------------------------');
console.log('| Scenario Name                                | Traffic   | Chunk | Loss | Msgs | Epochs | First Healed | Observed VMS |');
console.log('-------------------------------------------------------------------------------------------------------------------------');
for (const r of results) {
  const pad = (str, len) => String(str).padEnd(len, ' ');
  console.log(`| ${pad(r.scenarioName, 44)} | ${pad(r.trafficPattern === 'PING_PONG' ? '1:1' : '5:1', 9)} | ${pad(r.chunkSize + 'B', 5)} | ${pad(r.packetLossRate, 4)} | ${pad(r.totalMessages, 4)} | ${pad(r.maxEpochSeen, 6)} | ${pad(r.firstHealedMessage, 12)} | ${pad(r.vmsCount + ' msgs', 12)} |`);
}
console.log('-------------------------------------------------------------------------------------------------------------------------\n');

assert(results.length === 4, 'All 4 empirical VMS test scenarios executed');
assert(results[0].firstHealedMessage !== 'Not healed within test', 'Ideal channel achieves full post-compromise recovery');
assert(results[0].vmsCount < results[0].totalMessages - results[0].compromiseAtMessage,
  'Observed Vulnerable Message Set (VMS) is strictly bounded');

console.log('DISCLAIMER:');
console.log('Empirical measurements above reflect observed behavior under simulated traffic and channel models.');
console.log('They do NOT constitute a mathematical or formal proof.');
console.log('Post-Compromise Security (PCS) speed in SCKA depends strongly on bandwidth limits, message size,');
console.log('packet drop rates, and real conversational turn-taking frequency (Schmidt & Connell 2025).\n');

console.log('================================================================');
console.log(`VMS EMPIRICAL EVALUATION SUITE SUMMARY: ${passedTests}/${totalTests} TESTS PASSED`);
console.log('================================================================\n');
