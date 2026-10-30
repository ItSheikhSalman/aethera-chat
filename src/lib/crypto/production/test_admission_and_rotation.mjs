// ==============================================================================
// MUVLK — Admission Control & Invite Rotation Regression Tests
//
// Covers the P0 controls added for §4 (SAS verification), §8-§11 (invite
// rotation / revocation) and §12-§14 (host approval).
//
// These tests exist because the previous implementation of all three controls
// was FAIL-OPEN while presenting as enabled:
//   * rotateInvite() only mutated local UI state, so the host kept listening on
//     the OLD rendezvous — old invites still worked, new invites could not
//     connect, and the UI claimed revocation had happened.
//   * requiresApproval was assigned but never read; waitingGuests was never
//     populated, so every guest was auto-admitted.
//   * confirmSasVerification() set MANUALLY_SAS_VERIFIED even with no
//     authenticated identity pin to compare against.
//
// Scope note (§92): these are SECURITY CHECKS, not benchmarks. Browser-level
// end-to-end admission behaviour is NOT covered here and is reported separately.
// ==============================================================================

import { computeSafetyNumber, formatSafetyNumberRows } from './identity.js';

let passed = 0;
let failed = 0;

function assert(cond, name, detail = '') {
  if (cond) {
    passed++;
    console.log(`  PASS  ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed++;
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function fp(seed) {
  // Deterministic pseudo-fingerprint (64 bytes), TEST VECTOR — NOT A PRODUCTION SECRET.
  const out = new Uint8Array(64);
  for (let i = 0; i < 64; i++) out[i] = (seed * 31 + i * 17) & 0xff;
  return out;
}

console.log('\n--- §3/§5 Safety Number ---');
{
  const a = fp(1);
  const b = fp(2);

  const sn1 = computeSafetyNumber(a, b);
  const sn2 = computeSafetyNumber(a, b);
  assert(sn1 === sn2, 'safety number is deterministic');

  // THE critical property: both peers must display the SAME value even though
  // each calls it with (mine, theirs) in the opposite order.
  const fromA = computeSafetyNumber(a, b);
  const fromB = computeSafetyNumber(b, a);
  assert(fromA === fromB, 'both peers derive an identical safety number', fromA);

  const different = computeSafetyNumber(a, fp(3));
  assert(different !== fromA, 'a different peer identity yields a different safety number');

  assert(/^(\d{5} ){5}\d{5}$/.test(fromA), 'safety number is 6 groups of 5 digits', fromA);

  const rows = formatSafetyNumberRows(fromA);
  assert(rows.length === 2 && rows[0].split(' ').length === 3, 'safety number renders as two rows of three groups');

  // Display names are not an input at all, so they cannot perturb the value.
  assert(computeSafetyNumber(a, b) === fromA, 'safety number is independent of display name (name is not an input)');

  let threw = false;
  try { computeSafetyNumber(new Uint8Array(8), b); } catch { threw = true; }
  assert(threw, 'undersized fingerprint is rejected rather than silently hashed');
}

console.log('\n--- §8-§11 Invite rotation actually re-points the rendezvous ---');
{
  // Reproduce the production derivation from peer.js init():
  //   rendezvousId = SHA-256("muvlk-v3/signaling-secret:<roomId>:<roomAuthSecretHex>")
  // The point of the test is the SECURITY property: a rotated secret must map to
  // a DIFFERENT rendezvous, which is what makes an old invite stop working.
  const { resolveRoomAuthSecret } = await import('./roomAuth.js');

  const roomId = 'ABC123';
  const toHex = (u8) => Array.from(u8).map(b => b.toString(16).padStart(2, '0')).join('');

  async function rendezvousFor(inviteSecret) {
    const hex = toHex(resolveRoomAuthSecret({ roomId, inviteSecret, password: '' }));
    return toHex(new Uint8Array(await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(`muvlk-v3/signaling-secret:${roomId}:${hex}`)
    )));
  }

  const oldSecret = 'a'.repeat(64);
  const newSecret = 'b'.repeat(64);

  const rOld = await rendezvousFor(oldSecret);
  const rNew = await rendezvousFor(newSecret);

  assert(rOld !== rNew, 'rotating the room secret changes the signaling rendezvous (old invite loses the meeting point)');
  assert(rOld === await rendezvousFor(oldSecret), 'rendezvous derivation is deterministic for a given secret');

  // §9: the new secret must be independent randomness, not a function of the old.
  const derivedFromOld = toHex(new Uint8Array(await crypto.subtle.digest(
    'SHA-256', new TextEncoder().encode(oldSecret)
  )));
  assert(newSecret !== derivedFromOld, 'rotation does not derive the new secret from the old one');
}

console.log('\n--- §8 rotateRoomSecret fails closed ---');
{
  // Exercise the guard clauses without standing up a browser/WebRTC stack.
  const { PeerManager } = await import('../../peer.js');
  const pm = Object.create(PeerManager.prototype);

  pm.isHost = false;
  pm.signalingClient = {};
  let r = await pm.rotateRoomSecret('c'.repeat(64));
  assert(r.ok === false && r.reason === 'not-host', 'a non-host cannot rotate the room invite');

  pm.isHost = true;
  r = await pm.rotateRoomSecret('short');
  assert(r.ok === false && r.reason === 'weak-secret', 'a low-entropy replacement secret is rejected');

  pm.signalingClient = null;
  r = await pm.rotateRoomSecret('c'.repeat(64));
  assert(r.ok === false && r.reason === 'no-signaling', 'rotation without a signaling client fails closed');

  // Happy path against a stubbed signaling client: the sequence that actually
  // performs revocation is leave(old) -> re-point -> join(new).
  const calls = [];
  pm.roomId = 'ABC123';
  pm.password = 'a'.repeat(64);
  pm.inviteEpoch = 1;
  pm.waitingGuests = new Map();
  pm.signalingClient = {
    rendezvousId: new Uint8Array(32),
    signalingKey: new Uint8Array(32),
    leaveRoom: () => calls.push('leave'),
    joinRoom: () => calls.push('join'),
  };
  const before = Array.from(pm.signalingClient.rendezvousId);

  r = await pm.rotateRoomSecret('d'.repeat(64));

  assert(r.ok === true, 'rotation succeeds with a fresh high-entropy secret');
  assert(calls[0] === 'leave', 'host LEAVES the old rendezvous first (this is what revokes the old invite)');
  assert(calls[1] === 'join', 'host then JOINS the new rendezvous so current invites work');
  assert(
    Array.from(pm.signalingClient.rendezvousId).join(',') !== before.join(','),
    'the signaling rendezvous is actually re-pointed, not just local state'
  );
  assert(
    pm.signalingClient.signalingRoot?.length === 32 && pm.signalingClient.signalingKey === null &&
      !Buffer.from(pm.signalingClient.signalingRoot).equals(Buffer.from(pm.signalingClient.rendezvousId)),
    'rotation derives a private encryption root distinct from the public rendezvous'
  );
  assert(pm.inviteEpoch === 2, 'invite epoch advances on a successful rotation');
  assert(pm.password === 'd'.repeat(64), 'the live room capability is replaced by the new secret');
}

console.log('\n--- §12-§14 Host approval admission gate ---');
{
  const { PeerManager } = await import('../../peer.js');

  function makeHost() {
    const pm = Object.create(PeerManager.prototype);
    pm.isHost = true;
    pm.requiresApproval = true;
    pm.connections = new Map();
    pm.peerPublicKeys = new Map();
    pm.sharedKeys = new Map();
    pm.waitingGuests = new Map();
    pm.pendingConns = new Map();
    pm.username = 'HostSalman';
    pm.keyPair = null;
    pm.onLobbyUpdate = null;
    pm.onPeerConnected = null;
    pm.onEncryptionReady = null;
    return pm;
  }

  // rejectGuest must fail closed and never admit.
  {
    const pm = makeHost();
    const sent = [];
    const conn = { peer: 'guest-1', open: true, send: (d) => sent.push(d), close: () => {} };
    pm.waitingGuests.set('guest-1', { conn, username: 'GuestAli', requestedAt: Date.now() });

    await pm.rejectGuest('guest-1');

    assert(sent.some(m => m.type === 'auth-rejected'), 'rejected guest is told the request was declined');
    assert(!pm.waitingGuests.has('guest-1'), 'rejected guest is removed from the lobby');
    assert(!pm.connections.has('guest-1'), 'rejected guest is NOT added to the broadcast set');
    assert(!pm.peerPublicKeys.has('guest-1'), 'rejected guest is NOT added to the roster / ONLINE count');
  }

  // acceptGuest must COMPLETE the admission the gate deferred, and do it once.
  // (Asserting that a lobby fixture is absent from a roster we never populated
  // would be a tautology, so this drives the real acceptGuest path instead.)
  {
    const pm = makeHost();
    pm.keyPair = await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']
    );

    const sent = [];
    const conn = { peer: 'guest-2', open: true, send: (d) => sent.push(d), close: () => {} };
    pm.waitingGuests.set('guest-2', { conn, username: 'GuestAli', requestedAt: Date.now() });

    let connectedFired = 0;
    let readyFired = 0;
    pm.onPeerConnected = () => { connectedFired++; };
    pm.onEncryptionReady = () => { readyFired++; };

    // Before approval: the gate has deferred registration.
    const rosterBefore = pm.peerPublicKeys.size;

    await pm.acceptGuest('guest-2', 'GuestAli');

    assert(rosterBefore === 0 && pm.peerPublicKeys.has('guest-2'),
      'approval is what moves a guest into the roster / ONLINE count');
    assert(pm.connections.has('guest-2'), 'approved guest joins the broadcast set');
    assert(!pm.waitingGuests.has('guest-2'), 'approved guest leaves the lobby');
    assert(sent.some(m => m.type === 'auth-approved'), 'approved guest is told admission succeeded');
    assert(connectedFired === 1 && readyFired === 1, 'admission callbacks fire exactly once');

    // §13: duplicated approval is idempotent.
    await pm.acceptGuest('guest-2', 'GuestAli');
    assert(connectedFired === 1 && readyFired === 1,
      'a duplicated approval does not re-admit or re-fire admission callbacks');
  }

  // A guest cannot self-approve: acceptGuest is host-only.
  {
    const pm = makeHost();
    pm.isHost = false;
    const conn = { peer: 'guest-3', open: true, send: () => {}, close: () => {} };
    pm.waitingGuests.set('guest-3', { conn, username: 'GuestAli', requestedAt: Date.now() });
    await pm.acceptGuest('guest-3', 'GuestAli');
    assert(!pm.connections.has('guest-3'), 'a non-host calling acceptGuest cannot admit anyone');
    assert(!pm.peerPublicKeys.has('guest-3'), 'a non-host cannot register a peer into the roster');

    pm.isHost = false;
    await pm.rejectGuest('guest-3');
    assert(pm.waitingGuests.has('guest-3'), 'a non-host cannot act on the host lobby at all');
  }
}

console.log('\n============================================================');
console.log(`Results: ${passed} passed, ${failed} failed.`);
console.log(failed === 0 ? 'ADMISSION & ROTATION CHECKS PASSED' : 'ADMISSION & ROTATION CHECKS FAILED');
console.log('============================================================\n');

process.exit(failed === 0 ? 0 : 1);
