import crypto from 'crypto';

// Legacy JSON/Nitro diagnostic, not a test of the authenticated /v1 protocol.
// Require an explicit isolated target so running this file cannot create live rooms by default.
export function legacyTestEndpoint(value = process.env.SIGNAL_URL) {
  if (!value) throw new Error('Set SIGNAL_URL to an isolated legacy test service. No production target is selected by default.');
  let url;
  try { url = new URL(value); }
  catch { throw new Error('SIGNAL_URL must be a valid isolated ws/wss endpoint.'); }
  if (!['ws:', 'wss:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('SIGNAL_URL must be a ws/wss endpoint without credentials, query parameters or a fragment.');
  }
  return url.href;
}

function randomHex(bytes) {
  return crypto.randomBytes(bytes).toString('hex');
}

export async function runRendezvousAttempt(runIndex = 1) {
  const SIGNAL_URL = legacyTestEndpoint();
  const rendezvousId = randomHex(32); // 64 hex chars
  const hostPeerId = randomHex(16);   // 32 hex chars
  const guestPeerId = randomHex(16);  // 32 hex chars

  const startTime = Date.now();
  let hostConnectedAt = null;
  let guestConnectedAt = null;
  let guestDiscoveredAt = null;
  let offerReceivedAt = null;
  let answerReceivedAt = null;
  let hostInstanceId = null;
  let guestInstanceId = null;

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error(`Timeout after ${Date.now() - startTime}ms. HostInstance=${hostInstanceId}, GuestInstance=${guestInstanceId}, Discovered=${!!guestDiscoveredAt}`));
    }, 10000);

    let hostWs = null;
    let guestWs = null;

    function cleanup() {
      clearTimeout(timeout);
      try { hostWs?.close(); } catch (e) {}
      try { guestWs?.close(); } catch (e) {}
    }

    // Connect Host
    hostWs = new WebSocket(SIGNAL_URL);

    hostWs.onopen = () => {
      hostConnectedAt = Date.now();
      hostWs.send(JSON.stringify({
        type: 'ROOM_JOIN',
        rendezvousId,
        peerId: hostPeerId,
      }));
    };

    hostWs.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'PEER_LIST') {
          hostInstanceId = msg.instanceId || 'unknown';
          // Host is first peer, now connect Guest
          connectGuest();
        } else if (msg.type === 'ROOM_JOIN' && msg.peerId === guestPeerId) {
          guestDiscoveredAt = Date.now();
          // Host sends OFFER to Guest
          hostWs.send(JSON.stringify({
            type: 'OFFER',
            rendezvousId,
            from: hostPeerId,
            to: guestPeerId,
            payload: JSON.stringify({ sdp: 'dummy-offer-sdp', type: 'offer' }),
          }));
        } else if (msg.type === 'ANSWER' && msg.from === guestPeerId) {
          answerReceivedAt = Date.now();
          cleanup();
          resolve({
            runIndex,
            success: true,
            totalDurationMs: answerReceivedAt - startTime,
            discoveryDurationMs: guestDiscoveredAt - hostConnectedAt,
            offerAnswerDurationMs: answerReceivedAt - guestDiscoveredAt,
            hostInstanceId,
            guestInstanceId,
            crossInstance: hostInstanceId !== guestInstanceId,
          });
        }
      } catch (e) {
        console.error('[Host Msg Error]', e);
      }
    };

    hostWs.onerror = (err) => {
      console.error('[Host WS Error]', err);
    };

    function connectGuest() {
      guestWs = new WebSocket(SIGNAL_URL);

      guestWs.onopen = () => {
        guestConnectedAt = Date.now();
        guestWs.send(JSON.stringify({
          type: 'ROOM_JOIN',
          rendezvousId,
          peerId: guestPeerId,
        }));
      };

      guestWs.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'PEER_LIST') {
            guestInstanceId = msg.instanceId || 'unknown';
            if (msg.peers && msg.peers.includes(hostPeerId)) {
              guestDiscoveredAt = Date.now();
            }
          } else if (msg.type === 'ROOM_JOIN' && msg.peerId === hostPeerId) {
            guestDiscoveredAt = Date.now();
          } else if (msg.type === 'OFFER' && msg.from === hostPeerId) {
            offerReceivedAt = Date.now();
            // Guest replies with ANSWER
            guestWs.send(JSON.stringify({
              type: 'ANSWER',
              rendezvousId,
              from: guestPeerId,
              to: hostPeerId,
              payload: JSON.stringify({ sdp: 'dummy-answer-sdp', type: 'answer' }),
            }));
          }
        } catch (e) {
          console.error('[Guest Msg Error]', e);
        }
      };

      guestWs.onerror = (err) => {
        console.error('[Guest WS Error]', err);
      };
    }
  });
}

async function main() {
  const SIGNAL_URL = legacyTestEndpoint();
  console.log(`Starting rendezvous verification against: ${SIGNAL_URL}`);
  const runs = parseInt(process.argv[2] || '1', 10);
  const results = [];

  for (let i = 1; i <= runs; i++) {
    process.stdout.write(`Run ${i}/${runs}... `);
    try {
      const res = await runRendezvousAttempt(i);
      results.push(res);
      console.log(`PASS (${res.totalDurationMs}ms) [HostInst: ${res.hostInstanceId}, GuestInst: ${res.guestInstanceId}, CrossInstance: ${res.crossInstance}]`);
    } catch (err) {
      console.log(`FAIL: ${err.message}`);
      results.push({ runIndex: i, success: false, error: err.message });
    }
    if (i < runs) await new Promise(r => setTimeout(r, 500));
  }

  const passed = results.filter(r => r.success);
  console.log('\n============================================================');
  console.log(`SUMMARY: ${passed.length}/${runs} PASSED`);
  if (passed.length > 0) {
    const durations = passed.map(r => r.totalDurationMs).sort((a, b) => a - b);
    const median = durations[Math.floor(durations.length / 2)];
    const p95 = durations[Math.floor(durations.length * 0.95)];
    const max = durations[durations.length - 1];
    console.log(`Duration: Median=${median}ms, p95=${p95}ms, Max=${max}ms`);
  }
  console.log('============================================================');

  if (passed.length !== runs) {
    process.exit(1);
  }
}

if (process.argv[1] && process.argv[1].endsWith('test_prod_rendezvous.mjs')) {
  main();
}
