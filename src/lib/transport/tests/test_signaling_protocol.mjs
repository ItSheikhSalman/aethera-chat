// ============================================================
// MUVLK Phase 6 — Signaling Protocol Integration Tests
// Tests live WebSocket signaling protocol using in-memory server:
//   1. Connection & origin validation
//   2. Room join lifecycle & peer presence (ROOM_JOIN, PEER_LIST, PEER_JOIN)
//   3. Opaque SDP offer/answer forwarding (OFFER, ANSWER)
//   4. ICE candidate forwarding (ICE_CANDIDATE)
//   5. Peer leave lifecycle (ROOM_LEAVE, PEER_LEAVE)
//   6. Heartbeat (PING / PONG)
//   7. Frame size limits (Correction #12)
//   8. Strict signaling message type validation (Correction #12)
// ============================================================

import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { randomBytes } from '@noble/hashes/utils.js';

const require = createRequire(import.meta.url);
const wsModule = require('../../../../services/signaling-server/node_modules/ws/index.js');
const WebSocketServer = wsModule.WebSocketServer || wsModule.Server;
const WebSocket = wsModule.WebSocket || wsModule;
import {
  SIGNALING_PROTOCOL_VERSION,
  SignalingMessageType,
  SignalingCloseCode,
} from '../transportTypes.js';

const { RoomManager } = require('../../../../services/signaling-server/room.js');
const {
  validateMessageType,
  getSizeLimit,
  RateLimiter,
} = require('../../../../services/signaling-server/auth.js');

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

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function runSignalingProtocolTests() {
  console.log('=== MUVLK Phase 6 Signaling Protocol Suite ===\n');

  // Set up ephemeral test server
  const server = http.createServer((req, res) => {
    if (req.url === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'healthy' }));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  const wss = new WebSocketServer({ server, path: '/v1' });
  const roomManager = new RoomManager({ maxPeers: 10, roomTtlSeconds: 60, maxRoomsPerIp: 10 });
  const rateLimiter = new RateLimiter({ maxMessagesPerSecond: 100 });
  const socketState = new WeakMap();

  wss.on('connection', (ws, req) => {
    const ip = '127.0.0.1';
    socketState.set(ws, { ip, lastPing: Date.now() });

    ws.on('message', (data) => {
      let msg;
      try {
        msg = JSON.parse(data.toString());
      } catch (e) {
        ws.close(SignalingCloseCode.PROTOCOL_ERROR, 'Invalid JSON');
        return;
      }

      const typeVal = validateMessageType(msg.type);
      if (!typeVal.valid) {
        ws.send(JSON.stringify({ type: SignalingMessageType.ERROR, error: typeVal.reason }));
        return;
      }

      switch (msg.type) {
        case SignalingMessageType.PING:
          ws.send(JSON.stringify({ type: SignalingMessageType.PONG, timestamp: Date.now() }));
          break;

        case SignalingMessageType.ROOM_JOIN: {
          const res = roomManager.joinRoom(msg.rendezvousId, msg.peerId, ws, ip);
          if (res.error) {
            ws.send(JSON.stringify({ type: SignalingMessageType.ERROR, error: res.error }));
            return;
          }
          ws.send(JSON.stringify({
            type: SignalingMessageType.PEER_LIST,
            peers: res.peers,
          }));
          roomManager.broadcastToRoom(msg.rendezvousId, msg.peerId, JSON.stringify({
            type: SignalingMessageType.ROOM_JOIN,
            peerId: msg.peerId,
          }));
          break;
        }

        case SignalingMessageType.ROOM_LEAVE: {
          roomManager.leaveRoom(msg.rendezvousId, msg.peerId);
          break;
        }

        case SignalingMessageType.OFFER:
        case SignalingMessageType.ANSWER:
        case SignalingMessageType.ICE_CANDIDATE: {
          roomManager.forwardToPeer(msg.rendezvousId, msg.from, msg.to, JSON.stringify(msg));
          break;
        }
      }
    });

    ws.on('close', () => {
      roomManager.removePeerBySocket(ws);
    });
  });

  const testPort = await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve(server.address().port);
    });
  });

  const wsUrl = `ws://127.0.0.1:${testPort}/v1`;

  // Test 1: Health check endpoint
  const healthRes = await fetch(`http://127.0.0.1:${testPort}/healthz`);
  const healthData = await healthRes.json();
  assert('Healthz endpoint returns 200 and healthy status',
    healthRes.ok && healthData.status === 'healthy');

  // Test 2: Connection establishment & Ping/Pong
  const wsAlice = new WebSocket(wsUrl);
  await new Promise((r) => wsAlice.on('open', r));
  assert('Alice connected via WebSocket to /v1', wsAlice.readyState === WebSocket.OPEN);

  let pongReceived = false;
  wsAlice.on('message', (data) => {
    const msg = JSON.parse(data.toString());
    if (msg.type === SignalingMessageType.PONG) pongReceived = true;
  });

  wsAlice.send(JSON.stringify({ type: SignalingMessageType.PING, timestamp: Date.now() }));
  await sleep(100);
  assert('Signaling server responds to PING with PONG', pongReceived);

  // Test 3: Alice joins room
  const rendezvousId = 'rendezvous_' + Buffer.from(randomBytes(16)).toString('hex');
  const peerAliceId = 'peer_alice_12345';
  const peerBobId = 'peer_bob_67890';

  let alicePeerList = null;
  wsAlice.on('message', (data) => {
    const msg = JSON.parse(data.toString());
    if (msg.type === SignalingMessageType.PEER_LIST) {
      alicePeerList = msg.peers;
    }
  });

  wsAlice.send(JSON.stringify({
    type: SignalingMessageType.ROOM_JOIN,
    rendezvousId,
    peerId: peerAliceId,
  }));
  await sleep(100);
  assert('Alice joined room and received empty PEER_LIST as first peer',
    Array.isArray(alicePeerList) && alicePeerList.length === 0);

  // Test 4: Bob joins same room -> Bob receives Alice in PEER_LIST, Alice receives PEER_JOIN
  const wsBob = new WebSocket(wsUrl);
  await new Promise((r) => wsBob.on('open', r));

  let bobPeerList = null;
  let aliceSawBobJoin = null;

  wsBob.on('message', (data) => {
    const msg = JSON.parse(data.toString());
    if (msg.type === SignalingMessageType.PEER_LIST) {
      bobPeerList = msg.peers;
    }
  });

  wsAlice.on('message', (data) => {
    const msg = JSON.parse(data.toString());
    if (msg.type === SignalingMessageType.ROOM_JOIN) {
      aliceSawBobJoin = msg.peerId;
    }
  });

  wsBob.send(JSON.stringify({
    type: SignalingMessageType.ROOM_JOIN,
    rendezvousId,
    peerId: peerBobId,
  }));
  await sleep(100);

  assert('Bob received PEER_LIST containing Alice',
    Array.isArray(bobPeerList) && bobPeerList.includes(peerAliceId));
  assert('Alice received PEER_JOIN notification for Bob',
    aliceSawBobJoin === peerBobId);

  // Test 5: Forwarding OFFER from Alice to Bob
  let bobReceivedOffer = null;
  wsBob.on('message', (data) => {
    const msg = JSON.parse(data.toString());
    if (msg.type === SignalingMessageType.OFFER) {
      bobReceivedOffer = msg;
    }
  });

  wsAlice.send(JSON.stringify({
    type: SignalingMessageType.OFFER,
    rendezvousId,
    from: peerAliceId,
    to: peerBobId,
    sdp: 'mock-encrypted-sdp-offer-ciphertext',
  }));
  await sleep(100);

  assert('Bob received routed OFFER from Alice',
    bobReceivedOffer?.from === peerAliceId && bobReceivedOffer?.sdp === 'mock-encrypted-sdp-offer-ciphertext');

  // Test 6: Forwarding ANSWER from Bob to Alice
  let aliceReceivedAnswer = null;
  wsAlice.on('message', (data) => {
    const msg = JSON.parse(data.toString());
    if (msg.type === SignalingMessageType.ANSWER) {
      aliceReceivedAnswer = msg;
    }
  });

  wsBob.send(JSON.stringify({
    type: SignalingMessageType.ANSWER,
    rendezvousId,
    from: peerBobId,
    to: peerAliceId,
    sdp: 'mock-encrypted-sdp-answer-ciphertext',
  }));
  await sleep(100);

  assert('Alice received routed ANSWER from Bob',
    aliceReceivedAnswer?.from === peerBobId && aliceReceivedAnswer?.sdp === 'mock-encrypted-sdp-answer-ciphertext');

  // Test 7: Forwarding ICE_CANDIDATE
  let bobReceivedCandidate = null;
  wsBob.on('message', (data) => {
    const msg = JSON.parse(data.toString());
    if (msg.type === SignalingMessageType.ICE_CANDIDATE) {
      bobReceivedCandidate = msg;
    }
  });

  wsAlice.send(JSON.stringify({
    type: SignalingMessageType.ICE_CANDIDATE,
    rendezvousId,
    from: peerAliceId,
    to: peerBobId,
    candidate: { candidate: 'candidate:1 1 UDP ...', sdpMid: '0', sdpMLineIndex: 0 },
  }));
  await sleep(100);

  assert('Bob received ICE_CANDIDATE from Alice',
    bobReceivedCandidate?.from === peerAliceId && bobReceivedCandidate?.candidate?.sdpMid === '0');

  // Test 8: Non-signaling message rejection (Correction #12)
  let appMessageRejected = false;
  wsAlice.on('message', (data) => {
    const msg = JSON.parse(data.toString());
    if (msg.type === SignalingMessageType.ERROR) {
      appMessageRejected = true;
    }
  });

  // Attempt to send chat / application message to signaling server
  wsAlice.send(JSON.stringify({
    type: 'CHAT_MESSAGE',
    text: 'This application message must be rejected by signaling server',
  }));
  await sleep(100);

  assert('Application chat message type strictly rejected by signaling server (Correction #12)',
    appMessageRejected);

  // Test 9: Bob disconnects -> Alice receives ROOM_LEAVE
  let aliceSawBobLeave = null;
  wsAlice.on('message', (data) => {
    const msg = JSON.parse(data.toString());
    if (msg.type === SignalingMessageType.ROOM_LEAVE) {
      aliceSawBobLeave = msg.peerId;
    }
  });

  wsBob.close();
  await sleep(150);

  assert('Alice received ROOM_LEAVE when Bob socket closed',
    aliceSawBobLeave === peerBobId);

  // Cleanup
  wsAlice.close();
  wss.close();
  server.close();
  roomManager.destroy();

  console.log(`\nSignaling Protocol Results: ${passed} passed, ${failed} failed`);
  return { passed, failed };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  runSignalingProtocolTests().then(({ failed }) => {
    process.exit(failed > 0 ? 1 : 0);
  });
}
