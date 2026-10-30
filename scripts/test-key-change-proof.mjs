import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import { PeerManager } from '../src/lib/peer.js';
import { ROOM_POLICIES } from '../src/lib/crypto/production/suiteRegistry.js';

// Test-owned peers exercise production encryption with an in-memory transport.
// No live room, account, browser state or server secret is modified.
const report = {
  createdAt: new Date().toISOString(),
  mode: process.argv.includes('--mitm') ? 'packet-interception' : 'endpoint-key-change',
  transport: 'simulated duplex channel; production PeerManager handshake and encryption',
  checks: [],
};
const fingerprint = key => createHash('sha256').update(key).digest('hex').slice(0, 16);
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const check = (name, condition, details = {}) => {
  assert.ok(condition, name);
  report.checks.push({ name, passed: true, ...details });
  console.log('PASS: ' + name);
};

async function establish() {
  const alice = new PeerManager(), bob = new PeerManager();
  const listeners = [{}, {}], wire = [[], []], inbox = [[], []], held = [false, false];
  const ready = [false, false], peers = [alice, bob];
  const roomPassword = randomBytes(32).toString('hex');
  const ids = ['proof_sender', 'proof_receiver'];
  const channels = peers.map((peer, index) => ({
    peer: ids[1 - index], open: true,
    on(event, callback) { (listeners[index][event] ||= []).push(callback); },
    send(data) {
      if (data.type === 'encrypted-message-v3') {
        wire[index].push(structuredClone(data));
        if (held[index]) return;
      }
      setImmediate(() => {
        for (const callback of listeners[1 - index].data || []) callback(structuredClone(data));
      });
    },
    close() { this.open = false; },
  }));
  try {
    for (const [index, peer] of peers.entries()) {
      peer.username = index ? 'Receiver' : 'Sender';
      peer.roomId = 'ISOLATED_KEY_PROOF';
      peer.password = roomPassword;
      peer.roomPolicy = ROOM_POLICIES.MAXIMUM_PQ;
      peer.peer = { id: ids[index] };
      peer.onEncryptionReady = () => { ready[index] = true; };
      peer.onMessage = (_id, message) => inbox[index].push(message.text);
      await peer.initializeKeys();
      peer.connections.set(ids[1 - index], channels[index]);
    }
    peers.forEach((peer, index) => peer._setupConnection(channels[index]));
    const deadline = Date.now() + 10000;
    while (!ready.every(Boolean)) {
      if (Date.now() > deadline) throw new Error('Production handshake timed out');
      await delay(20);
    }
    return {
      alice, bob, wire, inbox,
      sender: () => alice.ratchetSessions.get(ids[1]),
      receiver: () => bob.ratchetSessions.get(ids[0]),
      holdOutgoing(index) { held[index] = true; },
      async deliver(index, packet) {
        for (const callback of listeners[1 - index].data || []) callback(structuredClone(packet));
        await peers[1 - index]._decryptQueues.get(ids[index]);
      },
      async send(index, text) {
        const before = wire[index].length;
        assert.equal(await peers[index].sendMessage({ text }), true);
        assert.equal(wire[index].length, before + 1);
        await new Promise(resolve => setImmediate(resolve));
        await peers[1 - index]._decryptQueues.get(ids[index]);
        return wire[index].at(-1);
      },
      close() { peers.forEach(peer => peer.destroy()); },
    };
  } catch (error) { peers.forEach(peer => peer.destroy()); throw error; }
}

function receiveSnapshot(session) {
  return JSON.stringify({
    ecRoot: fingerprint(session.ecRatchetRoot),
    ecChain: fingerprint(session.ecReceiveChain),
    pqRoot: fingerprint(session.pqRatchetRoot),
    pqChain: fingerprint(session.pqReceiveChain),
    generation: session.ecGeneration,
    counter: session.ecRecvCounter,
    pqGeneration: session.pqGeneration,
    pqCounter: session.pqRecvCounter,
    remoteDH: session.remoteDHPublic && fingerprint(session.remoteDHPublic),
    skipped: [...session.skippedKeys.store].map(([id, entry]) => [id, fingerprint(entry.ecKey), fingerprint(entry.pqKey)]),
  });
}

async function mitmProof(pair) {
  await Promise.all([
    pair.send(0, 'BASELINE: secure hello'),
    pair.send(1, 'BASELINE: secure reply'),
  ]);
  check('Baseline messages decrypt in both directions', pair.inbox[0].at(-1) === 'BASELINE: secure reply' && pair.inbox[1].at(-1) === 'BASELINE: secure hello');
  pair.holdOutgoing(0);
  const original = await pair.send(0, 'ORIGINAL-001: ye asli message hai');
  console.log('INTERCEPT: encrypted packet held before receiver; endpoint keys unchanged.');
  check('Intercepted packet contains no readable message text', !JSON.stringify(original).includes('ye asli message hai'));
  const rejected = async (label, packet, receiver = pair.receiver, receiverIndex = 1, senderIndex = 0) => {
    const before = receiveSnapshot(receiver());
    const count = pair.inbox[receiverIndex].length;
    await pair.deliver(senderIndex, packet);
    check(label + ': receiver displays no message', pair.inbox[receiverIndex].length === count);
    check(label + ': receiver key/counter state remains intact', receiveSnapshot(receiver()) === before);
  };
  const mutateByte = (packet, field) => {
    const changed = structuredClone(packet);
    const bytes = Buffer.from(changed.envelope[field], 'base64');
    bytes[0] ^= 1;
    changed.envelope[field] = bytes.toString('base64');
    return changed;
  };
  await rejected('ATTACK ciphertext byte changed', mutateByte(original, 'ct'));
  await rejected('ATTACK nonce changed', mutateByte(original, 'nonce'));
  await rejected('ATTACK message ID changed', mutateByte(original, 'mid'));
  await rejected('ATTACK claimed sender changed', { ...original, envelope: { ...original.envelope, from: 'attacker' } });
  await rejected('ATTACK recipient changed', { ...original, envelope: { ...original.envelope, to: 'attacker' } });
  await rejected('ATTACK message counter changed', { ...original, envelope: { ...original.envelope, ctr: original.envelope.ctr + 2 } });
  await pair.deliver(0, original);
  check('Original unmodified packet still decrypts exactly after attacks', pair.inbox[1].at(-1) === 'ORIGINAL-001: ye asli message hai');
  await rejected('ATTACK accepted packet replayed', original);

  const delayed = await pair.send(0, 'DELAYED-002: arrives later');
  const later = await pair.send(0, 'LATER-003: arrives first');
  await pair.deliver(0, later);
  check('A dropped/delayed packet does not block a later valid message', pair.inbox[1].at(-1) === 'LATER-003: arrives first');
  await rejected('ATTACK delayed ciphertext changed', mutateByte(delayed, 'ct'));
  await pair.deliver(0, delayed);
  check('Authentic delayed packet survives a forged copy', pair.inbox[1].at(-1) === 'DELAYED-002: arrives later');

  pair.holdOutgoing(1);
  await pair.bob.stepDHRatchet('proof_sender');
  const rotated = await pair.send(1, 'ROTATED-004: genuine new key');
  await rejected('ATTACK ciphertext changed during DH rotation', mutateByte(rotated, 'ct'), pair.sender, 0, 1);
  await rejected('ATTACK DH public key changed', mutateByte(rotated, 'rpk'), pair.sender, 0, 1);
  await rejected('ATTACK previous chain length changed', { ...rotated, envelope: { ...rotated.envelope, pcl: rotated.envelope.pcl + 2 } }, pair.sender, 0, 1);
  await rejected('ATTACK oversized previous chain length', { ...rotated, envelope: { ...rotated.envelope, pcl: 1000000 } }, pair.sender, 0, 1);
  await pair.deliver(1, rotated);
  check('Genuine DH rotation packet still decrypts after its forged copy', pair.inbox[0].at(-1) === 'ROTATED-004: genuine new key');
}

let pair;
try {
  pair = await establish();
  if (report.mode === 'packet-interception') {
    await mitmProof(pair);
  } else {
  const initial = fingerprint(pair.sender().ecSendChain);
  check('Initial sender/receiver chain fingerprints match', initial === fingerprint(pair.receiver().ecReceiveChain), { fingerprint: initial });
  const first = await pair.send(0, 'NORMAL-001: bhai message sahi mila');
  check('Normal message arrives exactly', pair.inbox[1].at(-1) === 'NORMAL-001: bhai message sahi mila');
  const next = fingerprint(pair.sender().ecSendChain);
  const second = await pair.send(0, 'NORMAL-001: bhai message sahi mila');
  check('Every message advances the key and has different ciphertext', next !== initial && next !== fingerprint(pair.sender().ecSendChain) && first.envelope.ct !== second.envelope.ct);
  check('Wire contains ciphertext without message plaintext', !JSON.stringify(first).includes('bhai message sahi mila'));

  const before = fingerprint(pair.sender().ecSendChain);
  const receiverBefore = fingerprint(pair.receiver().ecReceiveChain);
  pair.sender().ecSendChain.fill(0);
  pair.sender().ecSendChain = new Uint8Array(randomBytes(32));
  const changed = fingerprint(pair.sender().ecSendChain);
  check('Sender-only random key change produces a mismatch', before !== changed && changed !== receiverBefore, { senderBefore: before, senderAfter: changed, receiver: receiverBefore });
  const count = pair.inbox[1].length;
  await pair.send(0, 'BLOCKED-SENDER: this must never display');
  check('Wrong sender key: receiver displays no message', pair.inbox[1].length === count);
  check('Failed authentication preserves the current receiver chain', fingerprint(pair.receiver().ecReceiveChain) === receiverBefore);
  pair.close(); pair = await establish();
  await pair.send(0, 'RECOVERED-001: fresh handshake works');
  check('A fresh handshake restores correct delivery', pair.inbox[1].at(-1) === 'RECOVERED-001: fresh handshake works');

  pair.receiver().ecReceiveChain.fill(0);
  pair.receiver().ecReceiveChain = new Uint8Array(randomBytes(32));
  const receivedCount = pair.inbox[1].length;
  await pair.send(0, 'BLOCKED-RECEIVER: this must never display');
  check('Wrong receiver key: receiver displays no message', pair.inbox[1].length === receivedCount);
  pair.close(); pair = await establish();
  await pair.send(0, 'ROTATION-BASELINE');
  const oldGeneration = pair.receiver().ecGeneration;
  const oldPublic = fingerprint(pair.receiver().localDHPublic);
  await pair.bob.stepDHRatchet('proof_sender');
  await pair.send(1, 'ROTATED-RECEIVER: proper DH rotation works');
  check('Receiver rotates its DH key and sender decrypts its reply', oldPublic !== fingerprint(pair.receiver().localDHPublic) && pair.receiver().ecGeneration > oldGeneration && pair.inbox[0].at(-1) === 'ROTATED-RECEIVER: proper DH rotation works');
  await pair.alice.stepDHRatchet('proof_receiver');
  await pair.send(0, 'ROTATED-SENDER: proper DH rotation works');
  check('Sender rotates its DH key and receiver decrypts exactly', pair.inbox[1].at(-1) === 'ROTATED-SENDER: proper DH rotation works');
  check('Both peers reach the same new DH generation', pair.sender().ecGeneration === pair.receiver().ecGeneration && pair.sender().ecGeneration > 0, { generation: pair.sender().ecGeneration });
  }
  report.passed = true;
} catch (error) {
  report.passed = false;
  report.error = error.message;
  process.exitCode = 1;
  console.error('FAIL: ' + error.message);
} finally {
  pair?.close();
  await fs.mkdir('artifacts', { recursive: true });
  await fs.writeFile(`artifacts/${report.mode === 'packet-interception' ? 'mitm-packet-proof' : 'key-change-proof'}.json`, JSON.stringify(report, null, 2) + '\n');
}
console.log(`${report.checks.length} checks passed. Report: artifacts/${report.mode === 'packet-interception' ? 'mitm-packet-proof' : 'key-change-proof'}.json`);
