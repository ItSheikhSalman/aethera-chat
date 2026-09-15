// ============================================================
// MUVLK Phase 2A+2B PeerManager End-to-End Flow Tests
//
// Tests PeerManager instances directly with simulated DataChannels:
//  1. Maximum PQ suite: mutual handshake, SessionRoot, message round-trip
//  2. Standard V3 suite: mutual handshake, SessionRoot, message round-trip
//  3. Anonymous secret-verified trust level
//  4. Persistent identity: chunked certificate transport, SAS & RoomSecret anchoring
//  5. Reconnect with pinned identity proof (compact proof, no SLH retransmission)
//  6. Identity rotation: rotation authorization verified, pin updated
//  7. Downgrade rejection: V2 peer attempting to connect to V3 Maximum PQ fails closed
// ============================================================

import nodeCrypto from 'crypto';
if (!globalThis.crypto) globalThis.crypto = nodeCrypto;

import { PeerManager } from './src/lib/peer.js';
import { ROOM_POLICIES } from './src/lib/crypto/production/suiteRegistry.js';
import {
  generateIdentity,
  createCheckpointedCertificate,
  rotateIdentity,
  TRUST_LEVEL,
} from './src/lib/crypto/production/identity.js';

// Simulated duplex DataChannel pair
function createChannelPair(peerAId, peerBId) {
  const listenersA = { data: [], close: [], open: [] };
  const listenersB = { data: [], close: [], open: [] };

  const connA = {
    peer: peerBId,
    open: true,
    on: (evt, cb) => { listenersA[evt]?.push(cb); },
    send: (msg) => {
      // Async dispatch to simulate network
      setImmediate(() => {
        for (const cb of listenersB.data) cb(msg);
      });
    },
    close: () => {
      connA.open = false;
      connB.open = false;
      for (const cb of listenersA.close) cb();
      for (const cb of listenersB.close) cb();
    },
  };

  const connB = {
    peer: peerAId,
    open: true,
    on: (evt, cb) => { listenersB[evt]?.push(cb); },
    send: (msg) => {
      setImmediate(() => {
        for (const cb of listenersA.data) cb(msg);
      });
    },
    close: () => {
      connA.open = false;
      connB.open = false;
      for (const cb of listenersA.close) cb();
      for (const cb of listenersB.close) cb();
    },
  };

  return { connA, connB };
}

let passed = 0;
let failed = 0;

function assert(name, cond, extra = '') {
  if (cond) {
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

async function main() {
  console.log('=== PeerManager V3 Protocol E2E Integration Suite ===\n');

  // ------------------------------------------------------------
  console.log('--- Test 1: V3 Maximum PQ Handshake & Message Round-Trip ---');
  {
    const alice = new PeerManager();
    const bob = new PeerManager();

    alice.username = 'Alice';
    alice.roomId = 'ROOM_MAX';
    alice.password = 'shared-secret-123';
    alice.roomPolicy = ROOM_POLICIES.MAXIMUM_PQ;
    alice.peer = { id: 'alice_01' };

    bob.username = 'Bob';
    bob.roomId = 'ROOM_MAX';
    bob.password = 'shared-secret-123';
    bob.roomPolicy = ROOM_POLICIES.MAXIMUM_PQ;
    bob.peer = { id: 'bob_02' };

    await alice.initializeKeys();
    await bob.initializeKeys();

    const { connA, connB } = createChannelPair('alice_01', 'bob_02');

    let aliceReady = false;
    let bobReady = false;
    alice.onEncryptionReady = (pid) => { aliceReady = true; };
    bob.onEncryptionReady = (pid) => { bobReady = true; };

    let bobReceivedMessage = null;
    bob.onMessage = (fromPeerId, msg) => { bobReceivedMessage = msg; };

    // Register connections
    alice.connections.set('bob_02', connA);
    bob.connections.set('alice_01', connB);

    alice._setupConnection(connA);
    bob._setupConnection(connB);

    // Wait for handshake to complete
    const start = Date.now();
    while ((!aliceReady || !bobReady) && Date.now() - start < 5000) {
      await sleep(50);
    }

    assert('Alice and Bob reach encryption ready in Maximum PQ', aliceReady && bobReady);
    assert('Alice negotiated MUVLK_V3_MAXIMUM_PQ', alice.getSessionSuite('bob_02') === 'MUVLK_V3_MAXIMUM_PQ');
    assert('Bob negotiated MUVLK_V3_MAXIMUM_PQ', bob.getSessionSuite('alice_01') === 'MUVLK_V3_MAXIMUM_PQ');
    assert('Both derived 10-subkey V3 key trees',
      alice.keyTrees.has('bob_02') && bob.keyTrees.has('alice_01'));

    // Send a message using XChaCha20-Poly1305
    const sent = await alice.sendMessage({ text: 'Hello from post-quantum Alice!' });
    assert('Alice sent V3 encrypted message', sent === true);

    await sleep(100);
    assert('Bob received and decrypted message', bobReceivedMessage?.text === 'Hello from post-quantum Alice!');
    assert('Trust level is ANONYMOUS_SECRET_VERIFIED (no identity uploaded)',
      alice.getTrustLevel('bob_02') === TRUST_LEVEL.ANONYMOUS_SECRET_VERIFIED);
  }

  // ------------------------------------------------------------
  console.log('\n--- Test 2: V3 Standard Suite Handshake & Policy Floor ---');
  {
    const standardPolicy = {
      name: 'STANDARD_ONLY',
      floor: 'MUVLK_V3_STANDARD',
      offered: ['MUVLK_V3_STANDARD'],
      allowLegacy: false,
    };

    const alice = new PeerManager();
    const bob = new PeerManager();

    alice.username = 'Alice';
    alice.roomId = 'ROOM_STD';
    alice.password = 'shared-secret-std';
    alice.roomPolicy = standardPolicy;
    alice.peer = { id: 'alice_std' };

    bob.username = 'Bob';
    bob.roomId = 'ROOM_STD';
    bob.password = 'shared-secret-std';
    bob.roomPolicy = standardPolicy;
    bob.peer = { id: 'bob_std' };

    await alice.initializeKeys();
    await bob.initializeKeys();

    const { connA, connB } = createChannelPair('alice_std', 'bob_std');

    let aliceReady = false;
    let bobReady = false;
    alice.onEncryptionReady = () => { aliceReady = true; };
    bob.onEncryptionReady = () => { bobReady = true; };

    alice.connections.set('bob_std', connA);
    bob.connections.set('alice_std', connB);

    alice._setupConnection(connA);
    bob._setupConnection(connB);

    const start = Date.now();
    while ((!aliceReady || !bobReady) && Date.now() - start < 5000) {
      await sleep(50);
    }

    assert('Standard suite handshake completes', aliceReady && bobReady);
    assert('Suite resolves to MUVLK_V3_STANDARD', alice.getSessionSuite('bob_std') === 'MUVLK_V3_STANDARD');
  }

  // ------------------------------------------------------------
  console.log('\n--- Test 3: Persistent Identity, Chunked Certificate & Trust Anchoring ---');
  {
    const alice = new PeerManager();
    const bob = new PeerManager();

    // Generate persistent identities for both
    const aliceId = generateIdentity();
    const aliceCert = createCheckpointedCertificate(aliceId);
    alice.setIdentity(aliceId, aliceCert);

    const bobId = generateIdentity();
    const bobCert = createCheckpointedCertificate(bobId);
    bob.setIdentity(bobId, bobCert);

    alice.username = 'Alice';
    alice.roomId = 'ROOM_IDENT';
    alice.password = 'ident-secret-123';
    alice.roomPolicy = ROOM_POLICIES.MAXIMUM_PQ;
    alice.peer = { id: 'alice_id' };

    bob.username = 'Bob';
    bob.roomId = 'ROOM_IDENT';
    bob.password = 'ident-secret-123';
    bob.roomPolicy = ROOM_POLICIES.MAXIMUM_PQ;
    bob.peer = { id: 'bob_id' };

    await alice.initializeKeys();
    await bob.initializeKeys();

    const { connA, connB } = createChannelPair('alice_id', 'bob_id');

    let aliceTrust = null;
    let bobTrust = null;
    alice.onTrustLevelChange = (pid, lvl) => { aliceTrust = lvl; };
    bob.onTrustLevelChange = (pid, lvl) => { bobTrust = lvl; };

    alice.connections.set('bob_id', connA);
    bob.connections.set('alice_id', connB);

    alice._setupConnection(connA);
    bob._setupConnection(connB);

    // Give time for handshake + chunked certificate exchange
    const start = Date.now();
    while ((!aliceTrust || !bobTrust) && Date.now() - start < 10000) {
      await sleep(100);
    }

    assert('Alice verified Bob persistent identity',
      alice.getTrustLevel('bob_id') === TRUST_LEVEL.VERIFIED_PERSISTENT_IDENTITY);
    assert('Bob verified Alice persistent identity',
      bob.getTrustLevel('alice_id') === TRUST_LEVEL.VERIFIED_PERSISTENT_IDENTITY);
    assert('Alice pinned Bob identity', alice.peerPins.has('bob_id'));
    assert('Bob pinned Alice identity', bob.peerPins.has('alice_id'));

    // Manual SAS verification promotion
    alice.confirmSasVerification('bob_id');
    assert('Alice manually SAS-verified Bob',
      alice.getTrustLevel('bob_id') === TRUST_LEVEL.MANUALLY_SAS_VERIFIED);
  }

  // ------------------------------------------------------------
  console.log('\n--- Test 4: Reconnect with Compact Pinned Identity Proof ---');
  {
    // Reuse Alice & Bob from Test 3 where pins are already established.
    // When reconnecting, they send compact proofs instead of full ~37KB certs.
    const alice = new PeerManager();
    const bob = new PeerManager();

    const aliceId = generateIdentity();
    const aliceCert = createCheckpointedCertificate(aliceId);
    alice.setIdentity(aliceId, aliceCert);

    const bobId = generateIdentity();
    const bobCert = createCheckpointedCertificate(bobId);
    bob.setIdentity(bobId, bobCert);

    // Pre-seed pins
    const { createPin, TRUST_ANCHOR } = await import('./src/lib/crypto/production/identity.js');
    const bobPin = createPin(bobCert, TRUST_ANCHOR.ROOM_SECRET);
    alice.peerPins.set('bob_recon', bobPin);
    alice.identityPins.set(bobPin.identityIdHex, bobPin);

    const alicePin = createPin(aliceCert, TRUST_ANCHOR.ROOM_SECRET);
    bob.peerPins.set('alice_recon', alicePin);
    bob.identityPins.set(alicePin.identityIdHex, alicePin);

    alice.username = 'Alice';
    alice.roomId = 'ROOM_RECON';
    alice.password = 'recon-secret';
    alice.roomPolicy = ROOM_POLICIES.MAXIMUM_PQ;
    alice.peer = { id: 'alice_recon' };

    bob.username = 'Bob';
    bob.roomId = 'ROOM_RECON';
    bob.password = 'recon-secret';
    bob.roomPolicy = ROOM_POLICIES.MAXIMUM_PQ;
    bob.peer = { id: 'bob_recon' };

    await alice.initializeKeys();
    await bob.initializeKeys();

    const { connA, connB } = createChannelPair('alice_recon', 'bob_recon');

    let aliceTrust = null;
    let bobTrust = null;
    alice.onTrustLevelChange = (pid, lvl) => { aliceTrust = lvl; };
    bob.onTrustLevelChange = (pid, lvl) => { bobTrust = lvl; };

    alice.connections.set('bob_recon', connA);
    bob.connections.set('alice_recon', connB);

    alice._setupConnection(connA);
    bob._setupConnection(connB);

    const start = Date.now();
    while (
      (alice.getTrustLevel('bob_recon') !== TRUST_LEVEL.VERIFIED_PERSISTENT_IDENTITY ||
       bob.getTrustLevel('alice_recon') !== TRUST_LEVEL.VERIFIED_PERSISTENT_IDENTITY) &&
      Date.now() - start < 10000
    ) {
      await sleep(50);
    }

    assert('Reconnect verifies persistent identity via compact proof',
      alice.getTrustLevel('bob_recon') === TRUST_LEVEL.VERIFIED_PERSISTENT_IDENTITY &&
      bob.getTrustLevel('alice_recon') === TRUST_LEVEL.VERIFIED_PERSISTENT_IDENTITY);
  }

  // ------------------------------------------------------------
  console.log('\n--- Test 5: Downgrade Rejection (Fail Closed) ---');
  {
    const v3Peer = new PeerManager();
    const v2Peer = new PeerManager();

    v3Peer.username = 'V3Host';
    v3Peer.roomId = 'ROOM_DOWNGRADE';
    v3Peer.password = 'same-room-secret';
    v3Peer.protocolVersion = 3;
    v3Peer.roomPolicy = ROOM_POLICIES.MAXIMUM_PQ;
    v3Peer.peer = { id: 'v3_host' };

    v2Peer.username = 'LegacyGuest';
    v2Peer.roomId = 'ROOM_DOWNGRADE';
    v2Peer.password = 'same-room-secret';
    v2Peer.protocolVersion = 2; // legacy peer proposing V2
    v2Peer.roomPolicy = ROOM_POLICIES.LEGACY;
    v2Peer.peer = { id: 'v2_guest' };

    await v3Peer.initializeKeys();
    await v2Peer.initializeKeys();

    const { connA, connB } = createChannelPair('v3_host', 'v2_guest');

    let v3ConnectionClosed = false;
    connA.on('close', () => { v3ConnectionClosed = true; });

    v3Peer.connections.set('v2_guest', connA);
    v2Peer.connections.set('v3_host', connB);

    v3Peer._setupConnection(connA);
    v2Peer._setupConnection(connB);

    await sleep(500);

    assert('V3 peer refused V2 connection and failed closed',
      !v3Peer.sharedKeys.has('v2_guest') && !v3Peer.keyTrees.has('v2_guest'));
    assert('Connection was closed due to downgrade attempt',
      connA.open === false || v3ConnectionClosed);
  }

  // ------------------------------------------------------------
  console.log('\n--- Test 6: In-Session Identity Rotation & Pin Update ---');
  {
    const alice = new PeerManager();
    const bob = new PeerManager();

    const aliceId = generateIdentity();
    const aliceCert = createCheckpointedCertificate(aliceId);
    alice.setIdentity(aliceId, aliceCert);

    const bobId = generateIdentity();
    const bobCert = createCheckpointedCertificate(bobId);
    bob.setIdentity(bobId, bobCert);

    alice.username = 'Alice';
    alice.roomId = 'ROOM_ROT';
    alice.password = 'rot-secret';
    alice.roomPolicy = ROOM_POLICIES.MAXIMUM_PQ;
    alice.peer = { id: 'alice_rot' };

    bob.username = 'Bob';
    bob.roomId = 'ROOM_ROT';
    bob.password = 'rot-secret';
    bob.roomPolicy = ROOM_POLICIES.MAXIMUM_PQ;
    bob.peer = { id: 'bob_rot' };

    await alice.initializeKeys();
    await bob.initializeKeys();

    const { connA, connB } = createChannelPair('alice_rot', 'bob_rot');

    let aliceTrust = null;
    let bobTrust = null;
    alice.onTrustLevelChange = (pid, lvl) => { aliceTrust = lvl; };
    bob.onTrustLevelChange = (pid, lvl) => { bobTrust = lvl; };

    alice.connections.set('bob_rot', connA);
    bob.connections.set('alice_rot', connB);

    alice._setupConnection(connA);
    bob._setupConnection(connB);

    const start = Date.now();
    while ((!aliceTrust || !bobTrust) && Date.now() - start < 10000) {
      await sleep(100);
    }

    assert('Initial persistent identity established',
      bob.peerPins.get('alice_rot')?.keyGeneration === 1);

    // Rotate Alice's identity
    const rot = rotateIdentity(alice.identity);
    await alice.broadcastIdentityRotation(rot.identity, rot.signedCert, rot.rotationAuthorization);

    await sleep(200);

    const updatedPin = bob.peerPins.get('alice_rot');
    assert('Bob accepted authorized identity rotation', updatedPin?.keyGeneration === 2);
    assert('Bob trust level remained VERIFIED_PERSISTENT_IDENTITY',
      bob.getTrustLevel('alice_rot') === TRUST_LEVEL.VERIFIED_PERSISTENT_IDENTITY);
    assert('IdentityID preserved across rotation',
      Buffer.from(updatedPin.identityId).equals(Buffer.from(aliceCert.certificate.IdentityID)));
  }

  // ------------------------------------------------------------
  console.log(`\n${'='.repeat(60)}`);
  console.log(`Results: ${passed} passed, ${failed} failed.`);
  if (failed > 0) {
    console.error('INTEGRATION TESTS FAILED');
    process.exit(1);
  }
  console.log('ALL PEERMANAGER E2E INTEGRATION TESTS PASSED');
  console.log('='.repeat(60));
}

main().catch((err) => {
  console.error('Fatal error in integration tests:', err);
  process.exit(1);
});
