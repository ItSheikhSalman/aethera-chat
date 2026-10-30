import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { randomBytes } from 'node:crypto';
import {
  attachPeerConnectionE2EE, detachPeerConnectionE2EE,
  setupSenderEncryption, setupReceiverDecryption,
} from '../src/lib/crypto/production/mediaEncryption.js';

// Run the actual ChatRoom attach callback with mock RTP endpoints, then pass
// encoded bytes through the production AES-GCM frame pipelines. No live call.
const source = await fs.readFile('src/components/ChatRoom.js', 'utf8');
const start = source.indexOf('const attachCallE2EE = useCallback(');
const end = source.indexOf(', [resolveCallId]);', start);
assert.ok(start >= 0 && end > start, 'ChatRoom attach callback must be found');
const callbackSource = source.slice(start + 'const attachCallE2EE = useCallback('.length, end);
const report = {
  createdAt: new Date().toISOString(),
  scope: 'actual ChatRoom gate and media attachment; mock RTP/Worker endpoints; production frame crypto',
  combinations: [], checks: [],
};
const check = (name, condition) => {
  assert.ok(condition, name);
  report.checks.push({ name, passed: true });
  console.log('PASS: ' + name);
};
const saved = Object.fromEntries(['window', 'Worker', 'RTCRtpSender', 'RTCRtpReceiver', 'RTCRtpScriptTransform'].map(key => [key, globalThis[key]]));
const workers = [];
globalThis.window = {};
globalThis.Worker = class {
  constructor(url) { this.url = String(url); workers.push(this); }
  terminate() { this.terminated = true; }
};
globalThis.RTCRtpSender = class {};
globalThis.RTCRtpReceiver = class {};
globalThis.RTCRtpSender.prototype.transform = null;
globalThis.RTCRtpReceiver.prototype.transform = null;
globalThis.RTCRtpScriptTransform = class {
  constructor(worker, options) { this.worker = worker; this.options = options; }
};

function connection() {
  const senders = ['audio', 'video'].map(kind => ({ track: { kind, enabled: true }, transform: null }));
  const receivers = ['audio', 'video'].map(kind => ({ track: { kind }, transform: null }));
  const events = new Map();
  return {
    connectionState: 'connected',
    getSenders: () => senders, getReceivers: () => receivers,
    addEventListener(name, callback) { events.set(name, callback); },
    removeEventListener(name) { events.delete(name); },
    events,
  };
}

function attachFor(local, remote, enabled, remoteEnabled, callRoot) {
  return vm.runInNewContext('(' + callbackSource + ')', {
    mediaE2EEEnabledRef: { current: enabled },
    remoteE2EEPrefRef: { current: new Map([[remote, remoteEnabled]]) },
    peerRef: { current: { peer: { id: local }, sharedKeys: new Map([[remote, { mediaCallRoot: callRoot }]]) } },
    resolveCallId: (_peer, id) => id || 'proof-call',
    attachPeerConnectionE2EE,
  });
}

async function pipeline(setup, frames, params) {
  const output = [];
  let input, finish;
  const done = new Promise(resolve => { finish = resolve; });
  const endpoint = { createEncodedStreams: () => ({
    readable: new ReadableStream({ start(controller) { input = controller; } }),
    writable: new WritableStream({
      write(frame) { output.push(new Uint8Array(frame.data)); }, close: finish, abort: finish,
    }),
  }) };
  await setup(endpoint, params);
  for (const data of frames) input.enqueue({ data: data.slice().buffer });
  input.close();
  let timer;
  try {
    await Promise.race([done, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Frame pipeline timeout')), 3000);
    })]);
  } finally { clearTimeout(timer); }
  return output;
}

const connections = [];
try {
  const root = new Uint8Array(randomBytes(32));
  for (const [aliceOn, bobOn] of [[false, false], [true, false], [false, true], [true, true]]) {
    const pcs = [connection(), connection()];
    connections.push(...pcs);
    const attachAlice = attachFor('alice', 'bob', aliceOn, bobOn, root);
    const attachBob = attachFor('bob', 'alice', bobOn, aliceOn, root);
    if (aliceOn !== bobOn) {
      assert.throws(() => attachAlice(pcs[0], 'bob', 'proof-call'));
      assert.throws(() => attachBob(pcs[1], 'alice', 'proof-call'));
      check(`Alice ${aliceOn ? 'ON' : 'OFF'}, Bob ${bobOn ? 'ON' : 'OFF'}: mismatched call is rejected`, true);
      report.combinations.push({ aliceOn, bobOn, rejected: true });
      continue;
    }
    attachAlice(pcs[0], 'bob', 'proof-call');
    attachBob(pcs[1], 'alice', 'proof-call');
    const endpoints = pcs.flatMap(pc => [...pc.getSenders(), ...pc.getReceivers()]);
    const installed = endpoints.filter(endpoint => endpoint.transform).length;
    const label = `Alice ${aliceOn ? 'ON' : 'OFF'}, Bob ${bobOn ? 'ON' : 'OFF'}`;
    check(label + (aliceOn && bobOn ? ': extra transforms attach in both directions' : ': extra transforms do not attach'), installed === (aliceOn && bobOn ? 8 : 0));
    report.combinations.push({ aliceOn, bobOn, extraLayerAttached: installed > 0, installedTransforms: installed });
    if (!aliceOn || !bobOn) continue;

    const workerCount = workers.length;
    attachAlice(pcs[0], 'bob', 'proof-call');
    check('Repeated attachment does not stack extra encryption layers', workers.length === workerCount);
    for (const [from, to, senderId] of [[0, 1, 'alice'], [1, 0, 'bob']]) {
      for (const kind of ['audio', 'video']) {
        const send = pcs[from].getSenders().find(endpoint => endpoint.track.kind === kind).transform.options;
        const receive = pcs[to].getReceivers().find(endpoint => endpoint.track.kind === kind).transform.options;
        check(`${senderId} ${kind}: transform directions and sender identity agree`, send.operation === 'encrypt' && receive.operation === 'decrypt' && send.senderId === senderId && receive.senderId === senderId);
        const plain = new TextEncoder().encode(`${senderId} ${kind} encoded-frame test payload`);
        const [encrypted] = await pipeline(setupSenderEncryption, [plain], send);
        check(`${senderId} ${kind}: AES-GCM really changes frame bytes`, encrypted.length === plain.length + 26 && !Buffer.from(encrypted).includes(Buffer.from(plain)));
        const decoded = await pipeline(setupReceiverDecryption, [encrypted], receive);
        check(`${senderId} ${kind}: receiver recovers the exact frame`, decoded.length === 1 && Buffer.from(decoded[0]).equals(Buffer.from(plain)));
        const forged = encrypted.slice(); forged[forged.length - 1] ^= 1;
        const protectedFrames = await pipeline(setupReceiverDecryption, [forged, encrypted, encrypted], receive);
        check(`${senderId} ${kind}: changed and replayed frames are rejected`, protectedFrames.length === 1 && Buffer.from(protectedFrames[0]).equals(Buffer.from(plain)));
      }
    }
    workers.at(-1).onerror();
    check('Worker failure disables outgoing media and keeps transforms attached', pcs[1].getSenders().every(sender => !sender.track.enabled && sender.transform));
    assert.throws(() => attachBob(pcs[1], 'alice', 'proof-call'));
    check('A failed worker cannot silently resume the encrypted call', true);
  }
  const pending = connection(); connections.push(pending);
  attachFor('alice', 'bob', true, undefined, root)(pending, 'bob', 'pending-call');
  check('Encryption attaches while the authenticated remote preference is still pending', pending.getSenders().every(sender => sender.transform?.options.operation === 'encrypt'));
  const goodWorker = globalThis.Worker;
  globalThis.Worker = class { constructor() { throw new Error('Injected worker creation failure'); } };
  try {
    assert.throws(() => attachPeerConnectionE2EE(pending, root, { callId: 'replacement-context', localPeerId: 'alice', remotePeerId: 'bob' }));
    check('Failed context replacement preserves blocking transforms instead of exposing plaintext', pending.getSenders().every(sender => sender.transform));
  } finally { globalThis.Worker = goodWorker; }
  report.passed = true;
} catch (error) {
  report.passed = false;
  report.error = error.message;
  process.exitCode = 1;
  console.error('FAIL: ' + error.message);
} finally {
  for (const pc of connections) detachPeerConnectionE2EE(pc);
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
  }
  await fs.mkdir('artifacts', { recursive: true });
  await fs.writeFile('artifacts/call-encryption-proof.json', JSON.stringify(report, null, 2) + '\n');
}
console.log(`${report.checks.length} checks passed. Report: artifacts/call-encryption-proof.json`);
