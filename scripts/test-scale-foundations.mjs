import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { NativeWebRTCTransport } from '../src/lib/transport/nativeWebRTC.js';
import { decodeTransportFrame, TransportFrameType, TRANSPORT_SEND_QUEUE_MAX_BYTES } from '../src/lib/transport/transportTypes.js';

const require = createRequire(import.meta.url);
const { RoomManager } = require('../services/signaling-server/room.js');
const WebSocket = require('../services/signaling-server/node_modules/ws');
const report = { createdAt: new Date().toISOString(), simulatedPeers: 50000, liveTestSockets: 2, checks: [] };
const check = (name, condition) => { assert.ok(condition, name); report.checks.push({ name, passed: true }); console.log('PASS: ' + name); };
const socket = () => ({ readyState: 1, bufferedAmount: 0, sent: [], send(value) { this.sent.push(value); }, close(code) { this.closeCode = code; this.readyState = 3; } });
const manager = new RoomManager({ maxPeers: 2, maxRoomsPerIp: 50000 });
let target;
try {
  const started = performance.now();
  for (let i = 0; i < 25000; i++) {
    const a = socket(), b = socket();
    assert.ok(manager.joinRoom('r' + i, 'a', a, 'test').ok);
    assert.ok(manager.joinRoom('r' + i, 'b', b, 'test').ok);
    if (i === 12345) target = a;
  }
  report.simulatedJoinMs = performance.now() - started;
  check('50,000 simulated socket memberships have exact aggregate accounting', manager.getStats().activeSockets === 50000);
  manager.rooms.values = () => { throw new Error('Global room scan is forbidden during disconnect/statistics'); };
  manager.rooms[Symbol.iterator] = manager.rooms.values;
  const removed = performance.now(); manager.removePeerBySocket(target);
  report.indexedDisconnectMs = performance.now() - removed;
  check('Disconnect finds membership without scanning other rooms', manager.getStats().activeSockets === 49999);
  const duplicate = socket();
  check('A duplicate ID cannot acquire another socket membership', Boolean(manager.joinRoom('r1', 'a', duplicate, 'test').error));
  manager.removePeerBySocket(duplicate);
  check('Closing a rejected socket leaves the legitimate participant registered', manager.rooms.get('r1').getPeerSocket('a')?.readyState === 1);
  const slow = manager.rooms.get('r1').getPeerSocket('b'); slow.bufferedAmount = manager.maxBufferedBytes;
  check('Slow signaling recipients are disconnected before unbounded buffering', !manager.forwardToPeer('r1', 'a', 'b', Buffer.from('opaque')) && slow.closeCode === 1013);
} finally { manager.destroy(); }

const transport = Object.create(NativeWebRTCTransport.prototype), sent = [];
const state = { pc: { sctp: { maxMessageSize: 16384 } }, dataChannel: { readyState: 'open', bufferedAmount: 2 * 1024 * 1024, send(buffer) { sent.push(new Uint8Array(buffer).slice()); } }, sendQueue: [], sendQueueHead: 0, sendQueueBytes: 0, sendPaused: false, sendRetryTimer: null, nextFrameId: 0n, transportSessionId: new Uint8Array(randomBytes(16)) };
try {
  for (let i = 0; i < 2000; i++) transport._sendWithFlowControl(state, new Uint8Array([i >> 8, i & 255]), TransportFrameType.CONTROL);
  check('Congestion queues 2,000 messages without dropping or reordering', sent.length === 0 && state.sendQueue.length === 2000);
  const queuedBytes = state.sendQueueBytes, frameId = state.nextFrameId;
  assert.throws(() => transport._sendWithFlowControl(state, new Uint8Array(TRANSPORT_SEND_QUEUE_MAX_BYTES), TransportFrameType.CONTROL), /queue is full/);
  check('Queue overflow is rejected atomically before frame IDs or queues change', state.sendQueueBytes === queuedBytes && state.nextFrameId === frameId);
  state.dataChannel.bufferedAmount = 0;
  transport._drainSendQueue(state);
  check('Recovered receiver drains exact original frame bytes in order', sent.length === 2000 && sent.every((bytes, i) => { const frame = decodeTransportFrame(bytes); return frame.frameId === BigInt(i) && frame.payload[0] === (i >> 8) && frame.payload[1] === (i & 255); }));
  check('Queue memory is released after recovery', state.sendQueueBytes === 0 && state.sendQueue.length === 0);
} finally { if (state.sendRetryTimer) clearTimeout(state.sendRetryTimer); }

const port = 8089, origin = 'http://127.0.0.1:3039';
const server = spawn(process.execPath, ['services/signaling-server/server.js'], { env: { ...process.env, NODE_ENV: 'development', PORT: String(port), SIGNALING_HOST: '127.0.0.1', ALLOWED_ORIGINS: origin }, stdio: 'ignore' });
const clients = [];
const open = () => new Promise((resolve, reject) => { const ws = new WebSocket('ws://127.0.0.1:' + port + '/v1', { origin }); clients.push(ws); ws.once('open', () => resolve(ws)); ws.once('error', reject); });
const waitMessage = (ws, type) => new Promise((resolve, reject) => { const timeout = setTimeout(() => { ws.off('message', onMessage); reject(new Error('Expected ' + type)); }, 3000); const onMessage = bytes => { const msg = JSON.parse(String(bytes)); if (msg.type === type) { clearTimeout(timeout); ws.off('message', onMessage); resolve(msg); } }; ws.on('message', onMessage); });
try {
  const deadline = Date.now() + 15000;
  while (true) { try { if ((await fetch('http://127.0.0.1:' + port + '/healthz', { signal: AbortSignal.timeout(1000) })).ok) break; } catch {} if (Date.now() > deadline || server.exitCode !== null) throw new Error('Isolated signaling startup failed'); await new Promise(resolve => setTimeout(resolve, 100)); }
  const legitimate = await open(), rejected = await open(), room = randomBytes(32).toString('hex'), peer = randomBytes(16).toString('hex');
  const joined = waitMessage(legitimate, 'PEER_LIST'); legitimate.send(JSON.stringify({ type: 'ROOM_JOIN', rendezvousId: room, peerId: peer, protocolVersion: 1 })); await joined;
  const failed = waitMessage(rejected, 'ERROR'); rejected.send(JSON.stringify({ type: 'ROOM_JOIN', rendezvousId: room, peerId: peer, protocolVersion: 1 })); await failed;
  rejected.close(); await new Promise(resolve => rejected.once('close', resolve));
  check('Production server retains the legitimate peer after a rejected duplicate closes', (await (await fetch('http://127.0.0.1:' + port + '/healthz')).json()).connections === 1);
} finally {
  await Promise.all(clients.map(ws => ws.readyState === WebSocket.CLOSED ? undefined : new Promise(resolve => { ws.once('close', resolve); ws.terminate(); })));
  if (server.exitCode === null) { const exited = new Promise(resolve => server.once('exit', resolve)); server.kill(); await exited; }
}
await fs.mkdir('artifacts', { recursive: true });
await fs.writeFile('artifacts/scale-foundations-proof.json', JSON.stringify(report, null, 2));
console.log('These are simulated metadata/queue checks plus two real WebSockets, not a 50,000-user or five-million-user capacity certification.');
