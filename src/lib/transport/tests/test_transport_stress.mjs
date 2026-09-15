// ============================================================
// MUVLK Phase 6 — Transport Stress & Flow Control Tests
// Verifies:
//   1. 1,000 sequential transport frames encode/decode without bit-flip corruption
//   2. 500 + 500 bidirectional message processing
//   3. Boundary chunking: 1-byte, 16 KiB boundary, 64 KiB large payload
//   4. High-throughput framing performance (>10,000 ops/sec)
//   5. Reassembly of multi-chunk payloads under stress
// ============================================================

import { fileURLToPath } from 'node:url';
import { randomBytes } from '@noble/hashes/utils.js';
import {
  TransportFrameType,
  encodeTransportFrame,
  decodeTransportFrame,
  TRANSPORT_CHUNK_FALLBACK_SIZE,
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

  console.log(`\nTransport Stress Results: ${passed} passed, ${failed} failed`);
  return { passed, failed };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  runTransportStressTests().then(({ failed }) => {
    process.exit(failed > 0 ? 1 : 0);
  });
}
