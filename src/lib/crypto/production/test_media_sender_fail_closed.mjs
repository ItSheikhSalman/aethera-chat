// ============================================================
// MZ-P3-004 — MEDIA SENDER FAIL-CLOSED NEGATIVE TEST
//
// Adversarial regression guard for setupSenderEncryption() in mediaEncryption.js.
//
// THREAT: if per-frame AES-GCM encryption throws on the sender side, the transform
// MUST drop the frame (fail closed). A prior implementation called
// controller.enqueue(frame) inside the catch block, which emitted the ORIGINAL
// PLAINTEXT media frame onto the wire (frame.data is only replaced with ciphertext
// on the success path) — a confidentiality breach.
//
// This test forces a sender-side encryption failure by stubbing ONLY
// crypto.subtle.encrypt to reject (key derivation, which uses importKey + HMAC sign
// via keySchedule.hkdfExpand, is left intact so setup succeeds and the failure is
// isolated to the frame-encryption call). It then asserts:
//   (1) controller.enqueue is NEVER called for a frame whose encryption failed
//       (nothing reaches the writable / downstream transport);
//   (2) the original plaintext bytes are never emitted downstream;
//   (3) the failure is warned exactly once (fail-closed, not silent-forever spam);
//   (4) CONTROL: with real crypto, the same frame IS enqueued, and what is emitted
//       is header+ciphertext (protocol byte 2), NOT the plaintext — proving the
//       test would catch a regression that leaks plaintext on the success path too.
//
// It does NOT modify production behavior; it only observes it under fault injection.
// ============================================================

import assert from 'node:assert';
import { webcrypto } from 'node:crypto';
import { setupSenderEncryption } from './mediaEncryption.js';

if (!globalThis.crypto) globalThis.crypto = webcrypto;

let passed = 0;
let failed = 0;
function check(desc, cond) {
  if (cond) { passed++; console.log(`[PASS] ${desc}`); }
  else { failed++; console.log(`[FAIL] ${desc}`); }
}

// ---- Fault injection: swap in a crypto whose subtle.encrypt always rejects ----
// keySchedule.hkdfExpand + deriveMediaKeyAndSalt use importKey/sign/digest only, so
// they keep working; only the per-frame encrypt() inside the sender transform fails.
function installFailingEncrypt() {
  const realCrypto = globalThis.crypto;
  const realSubtle = realCrypto.subtle;
  const originalDesc = Object.getOwnPropertyDescriptor(globalThis, 'crypto');

  const failingSubtle = new Proxy(realSubtle, {
    get(target, prop) {
      if (prop === 'encrypt') {
        return () => Promise.reject(new Error('FORCED_ENCRYPT_FAILURE'));
      }
      const v = Reflect.get(target, prop);
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
  const fakeCrypto = new Proxy(realCrypto, {
    get(target, prop) {
      if (prop === 'subtle') return failingSubtle;
      const v = Reflect.get(target, prop);
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });

  Object.defineProperty(globalThis, 'crypto', { value: fakeCrypto, configurable: true });
  return function restore() {
    if (originalDesc) Object.defineProperty(globalThis, 'crypto', originalDesc);
    else Object.defineProperty(globalThis, 'crypto', { value: realCrypto, configurable: true });
  };
}

// ---- Harness: drive one or more frames through a single real sender pipeline ----
// Builds a fake RTCRtpSender exposing createEncodedStreams() (Chrome's path). The
// production code wires readable.pipeThrough(transform).pipeTo(writable) ONCE per
// setupSenderEncryption() call; we feed the given frames into `readable` and collect
// everything that reaches `writable`. Passing multiple frames exercises the
// per-sender warn-once guard within a single transform closure.
async function runFrames(frameByteList) {
  const emitted = [];
  let readController;
  const readable = new ReadableStream({ start(c) { readController = c; } });
  let resolveDone;
  const done = new Promise((r) => { resolveDone = r; });
  const writable = new WritableStream({
    write(chunk) { emitted.push(chunk); },
    close() { resolveDone('closed'); },
    abort(reason) { resolveDone('aborted:' + String(reason)); },
  });

  const sender = {
    track: { kind: 'video' },
    createEncodedStreams() { return { readable, writable }; },
  };

  const params = {
    callRoot: new Uint8Array(32).fill(7), // valid 32-byte call root
    callId: 'call-negtest',
    senderId: 'sender-negtest',
    streamId: 'stream-1',
    mediaKind: 'video',
    keyEpoch: 1,
  };

  await setupSenderEncryption(sender, params);

  // Each frame mimics RTCEncodedVideoFrame: only `.data` (ArrayBuffer) is touched.
  for (const bytes of frameByteList) {
    readController.enqueue({ type: 'key', data: bytes.buffer.slice(0) });
  }
  readController.close();

  const outcome = await Promise.race([
    done,
    new Promise((r) => setTimeout(() => r('timeout'), 5000)),
  ]);
  return { emitted, outcome };
}

// Does any emitted chunk's data contain the plaintext marker run?
function anyEmittedContainsPlaintext(emitted, plaintextBytes) {
  for (const chunk of emitted) {
    if (!chunk || !chunk.data) continue;
    const bytes = new Uint8Array(chunk.data);
    outer: for (let i = 0; i + plaintextBytes.length <= bytes.length; i++) {
      for (let j = 0; j < plaintextBytes.length; j++) {
        if (bytes[i + j] !== plaintextBytes[j]) continue outer;
      }
      return true; // found contiguous plaintext run
    }
  }
  return false;
}

async function main() {
  console.log('============================================================');
  console.log('MZ-P3-004 MEDIA SENDER FAIL-CLOSED NEGATIVE TEST');
  console.log('============================================================\n');

  // Distinctive plaintext so a leak is unambiguously detectable downstream.
  const plaintext = new Uint8Array(64);
  for (let i = 0; i < plaintext.length; i++) plaintext[i] = (0xa0 + (i % 16)) & 0xff;

  // ---------- CASE 1: encryption FAILS -> frame must be dropped ----------
  const warnCalls = [];
  const realWarn = console.warn;
  console.warn = (...args) => { warnCalls.push(args.join(' ')); };

  let failResult;
  const restore = installFailingEncrypt();
  try {
    // Confirm the fault is actually installed.
    let encryptRejected = false;
    try {
      await globalThis.crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: new Uint8Array(12) },
        await globalThis.crypto.subtle.importKey('raw', new Uint8Array(32), { name: 'AES-GCM' }, false, ['encrypt']),
        new Uint8Array(8),
      );
    } catch { encryptRejected = true; }
    check('fault injection active: crypto.subtle.encrypt rejects', encryptRejected);

    // Three failing frames through ONE sender pipeline: exercises drop + warn-once.
    failResult = await runFrames([plaintext, plaintext, plaintext]);
  } finally {
    restore();
    console.warn = realWarn;
  }

  check('pipeline settled without hanging on encryption failure', failResult.outcome === 'closed');
  check('FAIL-CLOSED: controller.enqueue NEVER called -> 0 frames emitted downstream',
    failResult.emitted.length === 0);
  check('FAIL-CLOSED: original plaintext frame never forwarded downstream',
    !anyEmittedContainsPlaintext(failResult.emitted, plaintext));
  check('failure is surfaced via a warning (fail-closed, observable)',
    warnCalls.some((w) => /encryption failed/i.test(w) && /fail-closed|no plaintext/i.test(w)));
  check('warning emitted exactly once across 3 failing frames in one sender (warn-once guard)',
    warnCalls.filter((w) => /frame encryption failed/i.test(w)).length === 1);

  // ---------- CASE 2 (CONTROL): real crypto -> frame IS encrypted & enqueued ----------
  const okResult = await runFrames([plaintext]);
  check('CONTROL: pipeline settled with real crypto', okResult.outcome === 'closed');
  check('CONTROL: successful frame IS enqueued (exactly 1 emitted)', okResult.emitted.length === 1);

  const outData = okResult.emitted[0] ? new Uint8Array(okResult.emitted[0].data) : new Uint8Array(0);
  // Header is 10 bytes (protocol u16=2, epoch u32, counter u32); GCM adds a 16-byte tag.
  check('CONTROL: emitted frame carries 10-byte header + ciphertext + 16-byte GCM tag',
    outData.length === 10 + plaintext.length + 16);
  check('CONTROL: emitted header protocol version byte == 2',
    outData.length >= 2 && ((outData[0] << 8) | outData[1]) === 2);
  check('CONTROL: emitted payload is ciphertext, NOT the plaintext',
    !anyEmittedContainsPlaintext(okResult.emitted, plaintext));

  console.log(`\n============================================================`);
  console.log(`RESULT: ${passed} passed, ${failed} failed`);
  console.log('============================================================');
  if (failed > 0) {
    console.log(`FAILED: ${failed}`);
    process.exit(1);
  } else {
    console.log('MEDIA SENDER FAIL-CLOSED: ALL CHECKS PASSED');
    process.exit(0);
  }
}

main().catch((err) => {
  console.error('Test harness error:', err);
  process.exit(1);
});
