// ============================================================
// MUVLK Phase 3 PeerManager Continuous Hybrid Ratchet E2E Tests
//
// Tests PeerManager instances with Simulated DataChannels:
//  1. Continuous symmetric ratchet: Alice -> Bob 100 messages
//  2. Continuous symmetric ratchet: Bob -> Alice 100 messages
//  3. Alternating bidirectional conversation with classical DH steps
//  4. Out-of-order message delivery with SkippedKeyStore recovery
//  5. Skipped / dropped message handling & delayed arrival
//  6. In-session Sparse Post-Quantum Rekey (ML-KEM-1024) during active chat
//  7. Subkey isolation: File transfer & media call keys invariant across ratchets
//  8. Reconnection creates fresh session and fresh ratchet (no stale reuse)
// ============================================================

import nodeCrypto from 'crypto';
if (!globalThis.crypto) globalThis.crypto = nodeCrypto;

import { PeerManager } from './src/lib/peer.js';
import { ROOM_POLICIES } from './src/lib/crypto/production/suiteRegistry.js';

// Simulated duplex DataChannel pair
function createChannelPair(peerAId, peerBId) {
  const listenersA = { data: [], close: [], open: [] };
  const listenersB = { data: [], close: [], open: [] };

  const connA = {
    peer: peerBId,
    open: true,
    on: (evt, cb) => { listenersA[evt]?.push(cb); },
    send: (msg) => {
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

async function establishV3Session(peerAId, peerBId, policy = ROOM_POLICIES.MAXIMUM_PQ) {
  const alice = new PeerManager();
  const bob = new PeerManager();

  alice.username = 'Alice';
  alice.roomId = 'ROOM_RATCHET';
  alice.password = 'shared-secret-ratchet';
  alice.roomPolicy = policy;
  alice.peer = { id: peerAId };

  bob.username = 'Bob';
  bob.roomId = 'ROOM_RATCHET';
  bob.password = 'shared-secret-ratchet';
  bob.roomPolicy = policy;
  bob.peer = { id: peerBId };

  await alice.initializeKeys();
  await bob.initializeKeys();

  const { connA, connB } = createChannelPair(peerAId, peerBId);

  let aliceReady = false;
  let bobReady = false;
  alice.onEncryptionReady = () => { aliceReady = true; };
  bob.onEncryptionReady = () => { bobReady = true; };

  alice.connections.set(peerBId, connA);
  bob.connections.set(peerAId, connB);

  alice._setupConnection(connA);
  bob._setupConnection(connB);

  const start = Date.now();
  while ((!aliceReady || !bobReady) && Date.now() - start < 5000) {
    await sleep(30);
  }

  if (!aliceReady || !bobReady) {
    throw new Error('establishV3Session timed out');
  }

  return { alice, bob, connA, connB };
}

async function main() {
  console.log('=== PeerManager Continuous Hybrid Ratchet E2E Test Suite ===\n');

  // ------------------------------------------------------------
  console.log('--- Test 1: Continuous Symmetric Ratchet (Alice -> Bob 100 Messages) ---');
  {
    const { alice, bob } = await establishV3Session('alice_100', 'bob_100');

    const receivedMessages = [];
    bob.onMessage = (fromPeerId, msg) => {
      receivedMessages.push(msg.text);
    };

    const aliceRatchet = alice.ratchetSessions.get('bob_100');
    const initialSendChain = new Uint8Array(aliceRatchet.ecSendChain);

    const total = 100;
    for (let i = 0; i < total; i++) {
      await alice.sendMessage({ text: `Message #${i}` });
    }

    // Wait for dispatch
    const start = Date.now();
    while (receivedMessages.length < total && Date.now() - start < 3000) {
      await sleep(20);
    }

    assert('Bob received all 100 messages', receivedMessages.length === total);
    let allInOrder = true;
    for (let i = 0; i < total; i++) {
      if (receivedMessages[i] !== `Message #${i}`) allInOrder = false;
    }
    assert('All 100 messages decrypted in exact order', allInOrder);

    const bobRatchet = bob.ratchetSessions.get('alice_100');
    assert('Alice send counter is 100', aliceRatchet.ecSendCounter === 100);
    assert('Bob receive counter is 100', bobRatchet.ecRecvCounter === 100);
    assert('Alice send chain advanced one-way 100 times',
      !Buffer.from(initialSendChain).equals(Buffer.from(aliceRatchet.ecSendChain)));

    alice.destroy();
    bob.destroy();
  }

  // ------------------------------------------------------------
  console.log('\n--- Test 2: Continuous Symmetric Ratchet (Bob -> Alice 100 Messages) ---');
  {
    const { alice, bob } = await establishV3Session('alice_rev', 'bob_rev');

    const receivedMessages = [];
    alice.onMessage = (fromPeerId, msg) => {
      receivedMessages.push(msg.text);
    };

    const total = 100;
    for (let i = 0; i < total; i++) {
      await bob.sendMessage({ text: `Reverse Msg #${i}` });
    }

    const start = Date.now();
    while (receivedMessages.length < total && Date.now() - start < 3000) {
      await sleep(20);
    }

    assert('Alice received all 100 messages from Bob', receivedMessages.length === total);
    let allInOrder = true;
    for (let i = 0; i < total; i++) {
      if (receivedMessages[i] !== `Reverse Msg #${i}`) allInOrder = false;
    }
    assert('All 100 reverse messages decrypted in exact order', allInOrder);

    alice.destroy();
    bob.destroy();
  }

  // ------------------------------------------------------------
  console.log('\n--- Test 3: Alternating Conversation with Classical DH Ratchet Steps ---');
  {
    const { alice, bob } = await establishV3Session('alice_dh', 'bob_dh');

    const aliceInbox = [];
    const bobInbox = [];
    alice.onMessage = (from, msg) => { aliceInbox.push(msg.text); };
    bob.onMessage = (from, msg) => { bobInbox.push(msg.text); };

    // Alice sends initial message in gen 0
    await alice.sendMessage({ text: 'Alice turn 1' });
    await sleep(30);

    // Bob steps his DH ratchet and replies
    await bob.stepDHRatchet('alice_dh');
    await bob.sendMessage({ text: 'Bob turn 1 with DH step' });
    await sleep(30);

    // Alice steps her DH ratchet and replies
    await alice.stepDHRatchet('bob_dh');
    await alice.sendMessage({ text: 'Alice turn 2 with DH step' });
    await sleep(30);

    // Bob steps again and replies
    await bob.stepDHRatchet('alice_dh');
    await bob.sendMessage({ text: 'Bob turn 2 with DH step' });
    await sleep(50);

    assert('Bob received Alice turn 1', bobInbox.includes('Alice turn 1'));
    assert('Alice received Bob turn 1', aliceInbox.includes('Bob turn 1 with DH step'));
    assert('Bob received Alice turn 2', bobInbox.includes('Alice turn 2 with DH step'));
    assert('Alice received Bob turn 2', aliceInbox.includes('Bob turn 2 with DH step'));

    const aliceRatchet = alice.ratchetSessions.get('bob_dh');
    const bobRatchet = bob.ratchetSessions.get('alice_dh');
    assert('DH generations advanced beyond 0', aliceRatchet.ecGeneration > 0 && bobRatchet.ecGeneration > 0);

    alice.destroy();
    bob.destroy();
  }

  // ------------------------------------------------------------
  console.log('\n--- Test 4: Out-of-Order Message Delivery (Sliding Window Recovery) ---');
  {
    const alice = new PeerManager();
    const bob = new PeerManager();

    alice.username = 'Alice';
    alice.roomId = 'ROOM_OOO';
    alice.password = 'shared-secret-ratchet';
    alice.roomPolicy = ROOM_POLICIES.MAXIMUM_PQ;
    alice.peer = { id: 'alice_ooo' };

    bob.username = 'Bob';
    bob.roomId = 'ROOM_OOO';
    bob.password = 'shared-secret-ratchet';
    bob.roomPolicy = ROOM_POLICIES.MAXIMUM_PQ;
    bob.peer = { id: 'bob_ooo' };

    await alice.initializeKeys();
    await bob.initializeKeys();

    // Custom intercepting channel pair
    const listenersA = { data: [] };
    const listenersB = { data: [] };
    const capturedEnvelopes = [];
    let interceptActive = false;

    const connA = {
      peer: 'bob_ooo',
      open: true,
      on: (evt, cb) => { listenersA[evt]?.push(cb); },
      send: (msg) => {
        if (interceptActive && msg.type === 'encrypted-message-v3') {
          capturedEnvelopes.push(msg);
        } else {
          setImmediate(() => {
            for (const cb of listenersB.data) cb(msg);
          });
        }
      },
      close: () => {},
    };

    const connB = {
      peer: 'alice_ooo',
      open: true,
      on: (evt, cb) => { listenersB[evt]?.push(cb); },
      send: (msg) => {
        setImmediate(() => {
          for (const cb of listenersA.data) cb(msg);
        });
      },
      close: () => {},
    };

    alice.connections.set('bob_ooo', connA);
    bob.connections.set('alice_ooo', connB);

    let aliceReady = false;
    let bobReady = false;
    alice.onEncryptionReady = () => { aliceReady = true; };
    bob.onEncryptionReady = () => { bobReady = true; };

    alice._setupConnection(connA);
    bob._setupConnection(connB);

    const start = Date.now();
    while ((!aliceReady || !bobReady) && Date.now() - start < 5000) {
      await sleep(30);
    }

    const bobDecrypted = [];
    bob.onMessage = (from, msg) => {
      bobDecrypted.push(msg.text);
    };

    // Activate interception: capture 10 messages from Alice
    interceptActive = true;
    for (let i = 0; i < 10; i++) {
      await alice.sendMessage({ text: `OOO Message #${i}` });
    }

    assert('Alice produced 10 envelopes', capturedEnvelopes.length === 10);

    // Deliver them out of order: [0, 8, 3, 1, 9, 4, 2, 7, 5, 6]
    const deliveryOrder = [0, 8, 3, 1, 9, 4, 2, 7, 5, 6];
    for (const idx of deliveryOrder) {
      for (const cb of listenersB.data) {
        cb(capturedEnvelopes[idx]);
      }
      await sleep(10);
    }

    assert('Bob received and decrypted all 10 out-of-order messages', bobDecrypted.length === 10);
    let allFound = true;
    for (let i = 0; i < 10; i++) {
      if (!bobDecrypted.includes(`OOO Message #${i}`)) allFound = false;
    }
    assert('All 10 message contents verified', allFound);

    const bobRatchet = bob.ratchetSessions.get('alice_ooo');
    assert('Skipped store emptied after consuming all out-of-order messages',
      bobRatchet.skippedKeys.size === 0);

    alice.destroy();
    bob.destroy();
  }

  // ------------------------------------------------------------
  console.log('\n--- Test 5: Dropped Message Handling & Delayed Arrival ---');
  {
    const alice = new PeerManager();
    const bob = new PeerManager();

    alice.username = 'Alice';
    alice.roomId = 'ROOM_DROP';
    alice.password = 'shared-secret-ratchet';
    alice.roomPolicy = ROOM_POLICIES.MAXIMUM_PQ;
    alice.peer = { id: 'alice_drop' };

    bob.username = 'Bob';
    bob.roomId = 'ROOM_DROP';
    bob.password = 'shared-secret-ratchet';
    bob.roomPolicy = ROOM_POLICIES.MAXIMUM_PQ;
    bob.peer = { id: 'bob_drop' };

    await alice.initializeKeys();
    await bob.initializeKeys();

    const listenersA = { data: [] };
    const listenersB = { data: [] };
    const capturedEnvelopes = [];
    let interceptActive = false;

    const connA = {
      peer: 'bob_drop',
      open: true,
      on: (evt, cb) => { listenersA[evt]?.push(cb); },
      send: (msg) => {
        if (interceptActive && msg.type === 'encrypted-message-v3') {
          capturedEnvelopes.push(msg);
        } else {
          setImmediate(() => {
            for (const cb of listenersB.data) cb(msg);
          });
        }
      },
      close: () => {},
    };

    const connB = {
      peer: 'alice_drop',
      open: true,
      on: (evt, cb) => { listenersB[evt]?.push(cb); },
      send: (msg) => {
        setImmediate(() => {
          for (const cb of listenersA.data) cb(msg);
        });
      },
      close: () => {},
    };

    alice.connections.set('bob_drop', connA);
    bob.connections.set('alice_drop', connB);

    let aliceReady = false;
    let bobReady = false;
    alice.onEncryptionReady = () => { aliceReady = true; };
    bob.onEncryptionReady = () => { bobReady = true; };

    alice._setupConnection(connA);
    bob._setupConnection(connB);

    const start = Date.now();
    while ((!aliceReady || !bobReady) && Date.now() - start < 5000) {
      await sleep(30);
    }

    const bobDecrypted = [];
    bob.onMessage = (from, msg) => {
      bobDecrypted.push(msg.text);
    };

    interceptActive = true;
    for (let i = 0; i < 6; i++) {
      await alice.sendMessage({ text: `DropMsg #${i}` });
    }

    // Deliver: 0, 1, 4, 5 (dropping 2 and 3)
    const deliverFirst = [0, 1, 4, 5];
    for (const idx of deliverFirst) {
      for (const cb of listenersB.data) {
        cb(capturedEnvelopes[idx]);
      }
      await sleep(10);
    }

    assert('Bob decrypted 4 non-dropped messages', bobDecrypted.length === 4);
    const bobRatchet = bob.ratchetSessions.get('alice_drop');
    assert('SkippedKeyStore cached dropped keys for messages 2 and 3', bobRatchet.skippedKeys.size === 2);

    // Delayed arrival of message 2
    for (const cb of listenersB.data) {
      cb(capturedEnvelopes[2]);
    }
    await sleep(10);
    assert('Bob decrypted delayed message 2 from cache', bobDecrypted.includes('DropMsg #2'));
    assert('Skipped store reduced to 1 key', bobRatchet.skippedKeys.size === 1);

    alice.destroy();
    bob.destroy();
  }

  // ------------------------------------------------------------
  console.log('\n--- Test 6: In-Session Sparse Post-Quantum Rekey (ML-KEM-1024) ---');
  {
    const { alice, bob } = await establishV3Session('alice_pq', 'bob_pq');

    const bobInbox = [];
    bob.onMessage = (from, msg) => { bobInbox.push(msg.text); };

    // Chat in PQ Gen 0
    await alice.sendMessage({ text: 'PQ Gen 0 message' });
    await sleep(30);
    assert('Bob received PQ Gen 0 message', bobInbox.includes('PQ Gen 0 message'));

    const aliceRatchet = alice.ratchetSessions.get('bob_pq');
    const bobRatchet = bob.ratchetSessions.get('alice_pq');
    assert('Initial PQ generation is 0', aliceRatchet.pqGeneration === 0 && bobRatchet.pqGeneration === 0);

    // Alice initiates PQ rekey
    const initiated = await alice.initiatePQRekey('bob_pq');
    assert('Alice initiated PQ rekey', initiated === true);

    // Rekey handshake runs over data channel
    const start = Date.now();
    while ((aliceRatchet.pqGeneration !== 1 || bobRatchet.pqGeneration !== 1) && Date.now() - start < 3000) {
      await sleep(30);
    }

    assert('Both peers reached PQ Generation 1',
      aliceRatchet.pqGeneration === 1 && bobRatchet.pqGeneration === 1);

    // Chat in PQ Gen 1
    await alice.sendMessage({ text: 'PQ Gen 1 post-rekey message' });
    await sleep(30);
    assert('Bob received PQ Gen 1 message after seamless rekey',
      bobInbox.includes('PQ Gen 1 post-rekey message'));

    alice.destroy();
    bob.destroy();
  }

  // ------------------------------------------------------------
  console.log('\n--- Test 7: Subkey Isolation (File & Media Invariant Across Ratchet Steps) ---');
  {
    const { alice, bob } = await establishV3Session('alice_iso', 'bob_iso');

    const aliceTree = alice.keyTrees.get('bob_iso');
    const bobTree = bob.keyTrees.get('alice_iso');

    const initialFileKek = new Uint8Array(aliceTree.fileKekBytes);
    const initialCallRoot = new Uint8Array(aliceTree.callRoot);
    const initialSasKey = new Uint8Array(aliceTree.sasKey);

    // Advance continuous ratchet through 20 messages and a DH step
    for (let i = 0; i < 20; i++) {
      await alice.sendMessage({ text: `Iso message ${i}` });
    }
    await sleep(50);
    await bob.sendMessage({ text: 'Bob hello to establish remote DH key' });
    await sleep(50);
    await alice.stepDHRatchet('bob_iso');
    await alice.sendMessage({ text: 'Post-step message' });
    await sleep(50);

    // Verify subkeys are completely unchanged
    assert('File KEK invariant across continuous ratchet steps',
      Buffer.from(initialFileKek).equals(Buffer.from(aliceTree.fileKekBytes)));
    assert('Media Call Root invariant across continuous ratchet steps',
      Buffer.from(initialCallRoot).equals(Buffer.from(aliceTree.callRoot)));
    assert('SAS key invariant across continuous ratchet steps',
      Buffer.from(initialSasKey).equals(Buffer.from(aliceTree.sasKey)));

    alice.destroy();
    bob.destroy();
  }

  // ------------------------------------------------------------
  console.log('\n--- Test 8: Reconnection Establishes Fresh Session & Fresh Ratchet ---');
  {
    const { alice, bob } = await establishV3Session('alice_rec', 'bob_rec');

    const initialRatchetRoot = new Uint8Array(alice.ratchetSessions.get('bob_rec').ecRatchetRoot);
    await alice.sendMessage({ text: 'Session 1 msg' });
    await sleep(30);

    // Disconnect
    alice.connections.get('bob_rec').close();
    await sleep(50);

    // Reconnect with new connection pair
    const { connA: reconA, connB: reconB } = createChannelPair('alice_rec', 'bob_rec');

    let aliceReady = false;
    let bobReady = false;
    alice.onEncryptionReady = () => { aliceReady = true; };
    bob.onEncryptionReady = () => { bobReady = true; };

    alice.connections.set('bob_rec', reconA);
    bob.connections.set('alice_rec', reconB);

    alice._setupConnection(reconA);
    bob._setupConnection(reconB);

    const start = Date.now();
    while ((!aliceReady || !bobReady) && Date.now() - start < 5000) {
      await sleep(30);
    }

    assert('Reconnection reaches encryption ready', aliceReady && bobReady);

    const newAliceRatchet = alice.ratchetSessions.get('bob_rec');
    assert('Fresh ratchet root derived on reconnect (no stale reuse)',
      !Buffer.from(initialRatchetRoot).equals(Buffer.from(newAliceRatchet.ecRatchetRoot)));
    assert('Fresh ratchet starts at counter 0', newAliceRatchet.ecSendCounter === 0);

    let bobGotReconMsg = false;
    bob.onMessage = (from, msg) => {
      if (msg.text === 'Post-reconnect msg') bobGotReconMsg = true;
    };
    await alice.sendMessage({ text: 'Post-reconnect msg' });
    await sleep(30);

    assert('Post-reconnect message decrypted under fresh ratchet session', bobGotReconMsg);

    alice.destroy();
    bob.destroy();
  }

  // ============================================================
  console.log('\n============================================================');
  console.log(`Results: ${passed} passed, ${failed} failed.`);
  if (failed === 0) {
    console.log('ALL PEERMANAGER CONTINUOUS HYBRID RATCHET FLOW TESTS PASSED');
  } else {
    console.log('SOME TESTS FAILED');
    process.exit(1);
  }
  console.log('============================================================');
}

main().catch(err => {
  console.error('Fatal error in ratchet flows test:', err);
  process.exit(1);
});
