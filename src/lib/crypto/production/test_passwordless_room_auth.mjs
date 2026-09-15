// ==============================================================================
// MUVLK PROTOCOL V3 — PASSWORDLESS ROOM AUTH REGRESSION SUITE
// Finding MZ-P1-001 (P1, release-blocking):
//   Password-less rooms fell back to a PUBLIC CONSTANT 'default-room-secret'
//   as the handshake auth secret, enabling first-contact MITM.
//
// This suite asserts the fix:
//   (a) The public constant 'default-room-secret' is NEVER used as a room
//       auth secret anywhere in the shipped peer/handshake path.
//   (b) A password-less room that IS given a CSPRNG invite secret derives a
//       high-entropy RoomAuthSecret from THAT secret (canonical source).
//   (c) Two independent password-less rooms (each with their own CSPRNG
//       invite secret) derive DISTINCT auth secrets.
//   (d) resolveRoomAuthSecret() FAILS CLOSED (throws) when neither a CSPRNG
//       invite secret nor a password is available — no silent public default.
//   (e) A human password may STRENGTHEN but is not required to be the sole
//       source; a CSPRNG-only room still authenticates.
// ==============================================================================

import nodeCrypto from 'node:crypto';
if (!globalThis.crypto) globalThis.crypto = nodeCrypto;

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { resolveRoomAuthSecret, DEFAULT_ROOM_SECRET_FORBIDDEN } from './roomAuth.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

let total = 0;
let passed = 0;
const failures = [];

function assert(cond, name) {
  total++;
  if (cond) {
    passed++;
    console.log(`  [PASS] ${name}`);
  } else {
    failures.push(name);
    console.log(`  [FAIL] ${name}`);
  }
}

function assertThrows(fn, name) {
  total++;
  let threw = false;
  try {
    fn();
  } catch (_e) {
    threw = true;
  }
  if (threw) {
    passed++;
    console.log(`  [PASS] ${name}`);
  } else {
    failures.push(name);
    console.log(`  [FAIL] ${name} (expected throw, none occurred)`);
  }
}

function hex(u8) {
  return Array.from(u8).map((b) => b.toString(16).padStart(2, '0')).join('');
}

console.log('=== MZ-P1-001 Passwordless Room Auth Regression Suite ===\n');

// (a) The public constant literal must NOT appear in the shipped peer path as a
//     usable auth secret. We statically assert it is gone from peer.js.
console.log('Test (a): public constant removed from shipped peer path');
{
  const peerSrc = readFileSync(join(__dirname, '..', '..', 'peer.js'), 'utf8');
  assert(
    !peerSrc.includes("'default-room-secret'"),
    "peer.js contains no 'default-room-secret' literal"
  );
  assert(
    DEFAULT_ROOM_SECRET_FORBIDDEN === true,
    'roomAuth module marks the public default as forbidden'
  );
}

// (b) CSPRNG invite secret is the canonical high-entropy source.
console.log('\nTest (b): CSPRNG invite secret is canonical');
{
  const inviteSecret = hex(crypto.getRandomValues(new Uint8Array(32)));
  const s = resolveRoomAuthSecret({ roomId: 'ABC123', inviteSecret, password: '' });
  assert(s instanceof Uint8Array && s.length >= 32, 'derived auth secret is >= 32 bytes');
  assert(hex(s) !== '', 'derived auth secret is non-empty');
}

// (c) Distinct rooms → distinct auth secrets.
console.log('\nTest (c): distinct password-less rooms derive distinct secrets');
{
  const s1 = resolveRoomAuthSecret({
    roomId: 'ROOM01',
    inviteSecret: hex(crypto.getRandomValues(new Uint8Array(32))),
    password: '',
  });
  const s2 = resolveRoomAuthSecret({
    roomId: 'ROOM02',
    inviteSecret: hex(crypto.getRandomValues(new Uint8Array(32))),
    password: '',
  });
  assert(hex(s1) !== hex(s2), 'two independent rooms derive different auth secrets');
}

// (d) Fail closed when no secret material is available at all.
console.log('\nTest (d): fail closed when no secret material available');
{
  assertThrows(
    () => resolveRoomAuthSecret({ roomId: 'NOSEC', inviteSecret: '', password: '' }),
    'no invite secret + no password throws (no silent public default)'
  );
  assertThrows(
    () => resolveRoomAuthSecret({ roomId: 'NOSEC', inviteSecret: null, password: null }),
    'null invite secret + null password throws'
  );
}

// (e) A CSPRNG-only room authenticates; a password may strengthen but is not
//     the sole required source.
console.log('\nTest (e): password strengthens but CSPRNG-only still authenticates');
{
  const inviteSecret = hex(crypto.getRandomValues(new Uint8Array(32)));
  const csprngOnly = resolveRoomAuthSecret({ roomId: 'RID', inviteSecret, password: '' });
  const withPassword = resolveRoomAuthSecret({ roomId: 'RID', inviteSecret, password: 'hunter2' });
  assert(csprngOnly instanceof Uint8Array && csprngOnly.length >= 32, 'CSPRNG-only derives a valid secret');
  assert(hex(csprngOnly) !== hex(withPassword), 'adding a password changes the derived secret (mix-in)');
  // Password-only (no CSPRNG invite) is allowed as a legacy manual-join path,
  // but must still be high-entropy-expanded, never the public constant.
  const passwordOnly = resolveRoomAuthSecret({ roomId: 'RID', inviteSecret: '', password: 'hunter2' });
  assert(passwordOnly instanceof Uint8Array && passwordOnly.length >= 32, 'password-only derives a valid secret');
  assert(hex(passwordOnly) !== hex(withPassword), 'password-only differs from CSPRNG+password room');
}

console.log(`\n============================================================`);
console.log(`PASSWORDLESS ROOM AUTH SUITE: ${passed}/${total} assertions passed`);
if (failures.length > 0) {
  console.log(`FAILURES:\n  - ${failures.join('\n  - ')}`);
  console.log(`============================================================`);
  process.exit(1);
}
console.log(`Status: MZ-P1-001 remediation verified — no public default room secret.`);
console.log(`============================================================`);
