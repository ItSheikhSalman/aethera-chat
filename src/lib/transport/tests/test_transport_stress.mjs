// ============================================================
// MUVLK Phase 6 — Transport Stress & Flow Control Tests
// Verifies:
//   1. 1,000 sequential transport frames encode/decode without bit-flip corruption
//   2. 500 + 500 bidirectional message processing
//   3. Boundary chunking: 1-byte, 16 KiB boundary, 64 KiB large payload
//   4. Bounded queues, congestion recovery and retry ordering
//   5. Production chunking/reassembly with negotiated SCTP limits
// These use simulated channels; they do not certify live user capacity.
// ============================================================

import { fileURLToPath } from 'node:url';
import { randomBytes } from '@noble/hashes/utils.js';
import strictAssert from 'node:assert/strict';
import { NativeWebRTCTransport } from '../nativeWebRTC.js';
import {
  TransportFrameType,
  encodeTransportFrame,
  decodeTransportFrame,
  TRANSPORT_CHUNK_FALLBACK_SIZE,
  TRANSPORT_FRAME_HEADER_SIZE_V2,
  TRANSPORT_SEND_QUEUE_HIGH_WATERMARK,
  TRANSPORT_SEND_QUEUE_MAX_BYTES,
} from '../transportTypes.js';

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

export async function runTransportStressTests() {
  passed = 0;
  failed = 0;
  console.log('=== MUVLK Phase 6 Transport Stress Suite ===\n');

  // Test 1: 1,000 sequential frames encode/decode without corruption
  let sequentialCorrupted = false;
  const startSeq = Date.now();
  for (let i = 0; i < 1000; i++) {
    const payload = randomBytes(64 + (i % 512));
    const encoded = encodeTransportFrame(TransportFrameType.CHAT_ENVELOPE, i, 0, 1, payload);
    const decoded = decodeTransportFrame(encoded);
    if (!Buffer.from(decoded.payload).equals(Buffer.from(payload)) || decoded.frameId !== BigInt(i)) {
      sequentialCorrupted = true;
      break;
    }
  }
  const elapsedSeq = Date.now() - startSeq;
  assert('1,000 sequential frames encoded and decoded with 0 bit corruptions',
    !sequentialCorrupted, `${elapsedSeq} ms`);

  // Test 2: 500 + 500 bidirectional simulated messages
  let bidiCorrupted = false;
  for (let i = 0; i < 500; i++) {
    // Alice -> Bob
    const payloadA = randomBytes(128);
    const frameA = encodeTransportFrame(TransportFrameType.CHAT_ENVELOPE, i, 0, 1, payloadA);
    const decA = decodeTransportFrame(frameA);

    // Bob -> Alice
    const payloadB = randomBytes(128);
    const frameB = encodeTransportFrame(TransportFrameType.CHAT_ENVELOPE, 500 + i, 0, 1, payloadB);
    const decB = decodeTransportFrame(frameB);

    if (!Buffer.from(decA.payload).equals(Buffer.from(payloadA)) ||
        !Buffer.from(decB.payload).equals(Buffer.from(payloadB))) {
      bidiCorrupted = true;
      break;
    }
  }
  assert('500 + 500 bidirectional messages verified with 100% data integrity', !bidiCorrupted);

  // Test 3: Boundary edge cases (1 byte, exact chunk size, oversized)
  // 1 byte
  const p1 = randomBytes(1);
  const f1 = encodeTransportFrame(TransportFrameType.CONTROL, 1, 0, 1, p1);
  const d1 = decodeTransportFrame(f1);
  assert('1-byte payload framed and recovered', Buffer.from(d1.payload).equals(Buffer.from(p1)));

  // Exact 16 KiB chunk boundary
  const p16k = randomBytes(TRANSPORT_CHUNK_FALLBACK_SIZE);
  const f16k = encodeTransportFrame(TransportFrameType.FILE_CHUNK, 2, 0, 1, p16k);
  const d16k = decodeTransportFrame(f16k);
  assert('Exact 16 KiB boundary payload framed and recovered',
    Buffer.from(d16k.payload).equals(Buffer.from(p16k)));

  // 64 KiB multi-chunk split and reassemble
  const p64k = randomBytes(65536);
  const chunkSize = 16384;
  const numChunks = Math.ceil(p64k.length / chunkSize);
  const chunks = [];

  for (let c = 0; c < numChunks; c++) {
    const slice = p64k.slice(c * chunkSize, (c + 1) * chunkSize);
    chunks.push(encodeTransportFrame(TransportFrameType.FILE_CHUNK, 999, c, numChunks, slice));
  }

  // Reassemble
  const reassembled = new Uint8Array(p64k.length);
  let offset = 0;
  for (const c of chunks) {
    const d = decodeTransportFrame(c);
    reassembled.set(d.payload, offset);
    offset += d.payload.length;
  }
  assert('64 KiB payload split across 4 chunks reassembles bit-for-bit',
    Buffer.from(reassembled).equals(Buffer.from(p64k)));

  const transport = Object.create(NativeWebRTCTransport.prototype);
  const states = [];
  const channelState = (maxMessageSize = TRANSPORT_CHUNK_FALLBACK_SIZE) => {
    const sent = [];
    const state = {
      peerIdHex: 'simulated-peer', pc: { sctp: { maxMessageSize } },
      dataChannel: { readyState: 'open', bufferedAmount: 0, send(buffer) { sent.push(new Uint8Array(buffer).slice()); } },
      sendQueue: [], sendQueueHead: 0, sendQueueBytes: 0, sendPaused: false, sendRetryTimer: null,
      nextFrameId: 0n, transportSessionId: randomBytes(16),
      activeReassemblies: new Map(), activeReassemblyBytes: 0,
      receivedFrameIds: new Set(), receivedFrameIdLimit: 10000,
    };
    states.push(state);
    return { state, sent };
  };
  try {
    const { state, sent } = channelState();
    state.dataChannel.bufferedAmount = TRANSPORT_SEND_QUEUE_HIGH_WATERMARK;
    for (let i = 0; i < 2000; i++) {
      transport._sendWithFlowControl(state, new Uint8Array([i >> 8, i & 255]), TransportFrameType.CONTROL);
    }
    assert('Congestion retains 2,000 messages without sending past the high watermark',
      sent.length === 0 && state.sendQueueBytes === 2000 * (2 + TRANSPORT_FRAME_HEADER_SIZE_V2));
    const before = { bytes: state.sendQueueBytes, length: state.sendQueue.length, id: state.nextFrameId };
    strictAssert.throws(() => transport._sendWithFlowControl(state,
      new Uint8Array(TRANSPORT_SEND_QUEUE_MAX_BYTES), TransportFrameType.CONTROL), /queue is full/);
    assert('An oversized enqueue changes neither the queue nor its frame counter',
      state.sendQueueBytes === before.bytes && state.sendQueue.length === before.length && state.nextFrameId === before.id);

    const send = state.dataChannel.send;
    state.dataChannel.send = buffer => {
      send(buffer);
      if (sent.length === 1200) state.dataChannel.bufferedAmount = TRANSPORT_SEND_QUEUE_HIGH_WATERMARK;
    };
    state.dataChannel.bufferedAmount = 0;
    transport._drainSendQueue(state);
    assert('A partial drain compacts consumed queue entries and retains pending bytes',
      sent.length === 1200 && state.sendQueueHead === 0 && state.sendQueue.length === 800 &&
      state.sendQueueBytes === 800 * (2 + TRANSPORT_FRAME_HEADER_SIZE_V2));
    transport._sendWithFlowControl(state, new Uint8Array([2000 >> 8, 2000 & 255]), TransportFrameType.CONTROL);
    state.dataChannel.bufferedAmount = 0;
    transport._drainSendQueue(state);
    assert('Recovery preserves every message in FIFO order, including later arrivals',
      sent.length === 2001 && sent.every((bytes, i) => {
        const frame = decodeTransportFrame(bytes);
        return frame.frameId === BigInt(i) && frame.payload[0] === (i >> 8) && frame.payload[1] === (i & 255);
      }));
    assert('Recovery releases pending buffers and cancels the retry timer',
      state.sendQueueBytes === 0 && state.sendQueue.length === 0 && !state.sendPaused && state.sendRetryTimer === null);

    const retry = channelState();
    let firstAttempt;
    retry.state.dataChannel.send = buffer => {
      const bytes = new Uint8Array(buffer).slice();
      if (!firstAttempt) { firstAttempt = bytes; throw new Error('Simulated temporary send failure'); }
      retry.sent.push(bytes);
    };
    transport._sendWithFlowControl(retry.state, new Uint8Array([241, 242]), TransportFrameType.CONTROL);
    const retryDone = await new Promise(resolve => {
      const deadline = Date.now() + 2000;
      const poll = () => {
        if (retry.sent.length || Date.now() > deadline) resolve(retry.sent.length === 1);
        else setTimeout(poll, 10);
      };
      poll();
    });
    assert('A temporary send failure automatically retries identical envelope bytes once',
      retryDone && Buffer.from(firstAttempt).equals(Buffer.from(retry.sent[0])) && retry.state.nextFrameId === 1n && retry.state.sendQueueBytes === 0);

    for (const max of [TRANSPORT_CHUNK_FALLBACK_SIZE, 256]) {
      const chunked = channelState(max), payload = randomBytes(65536), delivered = [];
      transport.onMessage = (_peer, data) => delivered.push(data);
      transport._sendWithFlowControl(chunked.state, payload, TransportFrameType.FILE_CHUNK);
      // Exercise the receiver with out-of-order chunks and identical duplicates.
      for (const bytes of [...chunked.sent].reverse()) {
        transport._handleDataChannelMessage(chunked.state, bytes.buffer);
        transport._handleDataChannelMessage(chunked.state, bytes.buffer);
      }
      assert(`Production chunking respects the ${max}-byte SCTP limit including headers`,
        chunked.sent.length > 1 && chunked.sent.every(bytes => bytes.length <= max));
      assert(`Production reassembly delivers one intact payload at SCTP limit ${max}`,
        delivered.length === 1 && Buffer.from(delivered[0]).equals(Buffer.from(payload)) &&
        chunked.state.activeReassemblies.size === 0 && chunked.state.activeReassemblyBytes === 0);
    }

    const tooSmall = channelState(TRANSPORT_FRAME_HEADER_SIZE_V2);
    strictAssert.throws(() => transport._sendWithFlowControl(tooSmall.state, new Uint8Array([1]), TransportFrameType.CONTROL), /too small/);
    assert('An unusable SCTP limit fails before any frame is accepted',
      tooSmall.sent.length === 0 && tooSmall.state.sendQueueBytes === 0 && tooSmall.state.nextFrameId === 0n);
    const empty = channelState();
    transport._sendWithFlowControl(empty.state, new Uint8Array(), TransportFrameType.CONTROL);
    assert('An empty payload emits one valid transport frame',
      empty.sent.length === 1 && decodeTransportFrame(empty.sent[0]).totalChunks === 1 && decodeTransportFrame(empty.sent[0]).payload.length === 0);
  } finally {
    for (const state of states) if (state.sendRetryTimer) clearTimeout(state.sendRetryTimer);
  }

  console.log(`\nTransport Stress Results: ${passed} passed, ${failed} failed`);
  return { passed, failed };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  runTransportStressTests().then(({ failed }) => {
    process.exit(failed > 0 ? 1 : 0);
  });
}
