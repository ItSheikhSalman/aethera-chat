// ==============================================================================
// MUVLK PROTOCOL V3 — EC RATCHET SKIP-BOUND REGRESSION SUITE
// Finding MZ-P2-007 (P2):
//   ECDoubleRatchetState.ratchetReceiveKey() fast-forwarded one HKDF per index
//   toward the attacker-controlled, UNAUTHENTICATED header counters N / PN,
//   BEFORE the AEAD tag authenticates the header. MAX_EC_SKIPPED bounded
//   skipped-key MEMORY in the main loop but NOT CPU; fastForward() had no cap.
//   A single forged header with a huge N/PN forced unbounded HKDF derivations
//   → pre-auth CPU/memory DoS. SPQR already caps this; the EC path did not.
//
// This suite asserts the fix: a header implying a skip distance greater than
// MAX_EC_SKIPPED is rejected fail-closed BEFORE any derivation, while a
// legitimate in-window skip still decrypts.
// ==============================================================================

import nodeCrypto from 'node:crypto';
if (!globalThis.crypto) globalThis.crypto = nodeCrypto.webcrypto;

import { ECDoubleRatchetState, MAX_EC_SKIPPED } from './tripleRatchet.js';

let total = 0;
let passed = 0;
const failures = [];
function assert(cond, name) {
  total++;
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failures.push(name); console.log(`  [FAIL] ${name}`); }
}
async function assertRejects(fn, name) {
  total++;
  let threw = false;
  try { await fn(); } catch { threw = true; }
  if (threw) { passed++; console.log(`  [PASS] ${name}`); }
  else { failures.push(name); console.log(`  [FAIL] ${name} (expected throw)`); }
}

console.log('=== MZ-P2-007 EC Ratchet Skip-Bound Regression Suite ===\n');

// Build a linked initiator/responder pair so the responder's recvChain matches
// the initiator's sendChain (same root key).
async function makePair() {
  const SKec = new Uint8Array(32).fill(42);
  const initiator = new ECDoubleRatchetState({ isInitiator: true });
  const responder = new ECDoubleRatchetState({ isInitiator: false });
  await initiator.init(SKec);
  await responder.init(SKec);
  // Align DH publics for a same-generation exchange.
  responder.remoteDHPublic = new Uint8Array(initiator.localDHPublic);
  initiator.remoteDHPublic = new Uint8Array(responder.localDHPublic);
  return { initiator, responder };
}

console.log('Test (a): MAX_EC_SKIPPED is exported and sane');
assert(typeof MAX_EC_SKIPPED === 'number' && MAX_EC_SKIPPED > 0 && MAX_EC_SKIPPED <= 10000, `MAX_EC_SKIPPED=${MAX_EC_SKIPPED}`);

console.log('\nTest (b): a legitimate in-window skip still decrypts');
{
  const { initiator, responder } = await makePair();
  // Initiator sends a few messages; responder receives out to a small skip.
  let lastHeader;
  for (let i = 0; i < 5; i++) {
    const { header } = await initiator.ratchetSendKey();
    lastHeader = header;
  }
  // Receive the 5th (skips 4) — well within MAX_EC_SKIPPED.
  const res = await responder.ratchetReceiveKey(lastHeader);
  assert(res && res.ecMessageKey instanceof Uint8Array, 'in-window skip (4) produced a message key');
}

console.log('\nTest (c): a forged huge-N header is rejected BEFORE derivation');
{
  const { initiator, responder } = await makePair();
  const { header } = await initiator.ratchetSendKey();
  // Forge N far beyond the cap. Header is UNAUTHENTICATED at this point.
  const forged = { ...header, N: MAX_EC_SKIPPED + 100000 };
  // Instrument: count HKDF-ish work by wrapping importKey.
  let importCalls = 0;
  const realImport = globalThis.crypto.subtle.importKey.bind(globalThis.crypto.subtle);
  globalThis.crypto.subtle.importKey = (...args) => { importCalls++; return realImport(...args); };
  await assertRejects(() => responder.ratchetReceiveKey(forged), 'forged huge-N header throws');
  globalThis.crypto.subtle.importKey = realImport;
  assert(importCalls < 10, `no unbounded derivation before rejection (importKey calls=${importCalls})`);
}

console.log('\nTest (d): a forged huge-PN across a DH step is rejected');
{
  const { initiator, responder } = await makePair();
  const { header } = await initiator.ratchetSendKey();
  // Simulate a new DH public with a massive PN (previous-chain length).
  const freshDH = new Uint8Array(header.dhPublic);
  freshDH[0] ^= 0xff; // make it "new"
  const forged = {
    generation: responder.generation + 1,
    N: 0,
    PN: MAX_EC_SKIPPED + 50000,
    dhPublic: freshDH,
  };
  await assertRejects(() => responder.ratchetReceiveKey(forged), 'forged huge-PN header throws');
}

console.log('\nTest (e): out-of-order delivery accepted once, then replay/rollback rejected');
{
  // A Double Ratchet MUST decrypt legitimately-reordered messages via its
  // bounded skipped-key cache, and MUST reject a REPLAY of an already-consumed
  // counter. Receiving h3 (N=2) first stores skipped keys for N=0 and N=1, so a
  // late h1 (N=0) is valid out-of-order delivery — NOT a rollback. The genuine
  // rollback/replay invariant (tripleRatchet.js:283-285) is that a *consumed*
  // counter cannot be used again. (Asserting "any N<recv.N throws" would be
  // false: it would forbid normal network reordering.)
  const { initiator, responder } = await makePair();
  const { header: h1 } = await initiator.ratchetSendKey();
  await initiator.ratchetSendKey();                 // N=1 (dropped in transit)
  const { header: h3 } = await initiator.ratchetSendKey();
  await responder.ratchetReceiveKey(h3);            // consumes N=2, caches skipped N=0,N=1

  // (e1) Legitimate out-of-order delivery of the late N=0 message decrypts.
  const outOfOrder = await responder.ratchetReceiveKey(h1);
  assert(outOfOrder && outOfOrder.ecMessageKey instanceof Uint8Array,
    'late out-of-order N=0 decrypts from the bounded skipped-key cache');

  // (e2) Replaying that same N=0 message — its skipped key now consumed and
  //      deleted — is rejected fail-closed (single-use skipped keys).
  await assertRejects(() => responder.ratchetReceiveKey(h1),
    'replay of the consumed N=0 message is rejected (Counter rollback)');

  // (e3) Replaying the consumed head message N=2 (never cached as a skip) hits
  //      the rollback guard directly: N < recvChain.N throws.
  await assertRejects(() => responder.ratchetReceiveKey(h3),
    'replay of the consumed N=2 head message is rejected (Counter rollback)');
}

console.log(`\n============================================================`);
console.log(`EC RATCHET SKIP-BOUND SUITE: ${passed}/${total} assertions passed`);
if (failures.length > 0) {
  console.log(`FAILURES:\n  - ${failures.join('\n  - ')}`);
  console.log(`============================================================`);
  process.exit(1);
}
console.log(`Status: MZ-P2-007 remediation verified — EC skip bounded pre-derivation.`);
console.log(`============================================================`);
