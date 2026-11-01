import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';

await fs.mkdir('artifacts', { recursive: true });
const folder = await fs.mkdtemp(path.resolve('artifacts/security-hardening-'));
Object.assign(process.env, { NODE_ENV: 'development', MUVLK_DATA_DIR: path.join(folder, 'data'), MUVLK_BOT_SETTINGS_FILE: path.join(folder, 'settings.json'), SESSION_SECRET: randomBytes(32).toString('hex') });
await fs.writeFile(process.env.MUVLK_BOT_SETTINGS_FILE, '{}');
const report = { createdAt: new Date().toISOString(), isolated: true, checks: [] };
const check = (name, condition) => {
  assert.ok(condition, name);
  report.checks.push({ name, passed: true }); console.log('PASS: ' + name);
};
const { signSession, verifySession, revokeSession, cookieOptions } = await import('../src/lib/server/session.js');
const { readStore, writeStore } = await import('../src/lib/server/store.js');
const { sameOrigin, requestOrigin } = await import('../src/lib/server/developerSession.js');
const { issueKey, verifyKey, revokeKey } = await import('../src/lib/server/apiKeys.js');
const { PeerManager } = await import('../src/lib/peer.js');
const { SignalingClient } = await import('../src/lib/transport/signalingClient.js');
const { NativeWebRTCTransport } = await import('../src/lib/transport/nativeWebRTC.js');
const { registerRoom, joinDirectoryRoom, manageDirectoryRoom } = await import('../src/lib/server/roomDirectory.js');
const { parseEnvelopeFromWire } = await import('../src/lib/crypto/production/messageEnvelope.js');
const { initRatchetSession, ratchetEncrypt } = await import('../src/lib/crypto/production/ratchet.js');
const { sendFileToPeers, decryptChunk } = await import('../src/lib/crypto/production/fileTransfer.js');
const { decryptData } = await import('../src/lib/crypto/production/encryption.js');
const { createMediaCounterAllocator, setupSenderEncryption, setupReceiverDecryption } = await import('../src/lib/crypto/production/mediaFrameCrypto.js');

const mail = '12025550199@whatsapp.muvlk.io';
const token = signSession({ phone: '12025550199', email: mail, authMethod: 'whatsapp' });
check('Encrypted session authenticates before logout', (await verifySession(token))?.email === mail);
await revokeSession(token);
check('Captured session cookie is rejected after logout', (await verifySession(token)) === null);
check('Revocation stores only hashes and expiry', !JSON.stringify(readStore('revoked_sessions')).includes(token) && !JSON.stringify(readStore('revoked_sessions')).includes(mail));
const restart = spawn(process.execPath, ['--input-type=module', '-e', "import {verifySession} from './src/lib/server/session.js';let value='';for await(const chunk of process.stdin)value+=chunk;console.log((await verifySession(value))===null);"], { env: process.env, stdio: ['pipe', 'pipe', 'pipe'] });
let restartOutput = ''; restart.stdout.on('data', data => { restartOutput += data; });
restart.stdin.end(token);
check('Logout revocation survives a fresh process', await new Promise(resolve => restart.on('exit', resolve)) === 0 && restartOutput.trim() === 'true');
check('Developer cookie is HttpOnly and SameSite Strict', cookieOptions().httpOnly && cookieOptions().sameSite === 'strict');
check('Cross-site credential mutations are rejected', !sameOrigin(new Request('https://service.test/api/v1/keys', { headers: { Origin: 'https://evil.test' } })));
check('Missing-origin same-site browser mutations are rejected', !sameOrigin(new Request('https://service.test/api/v1/keys', { headers: { 'Sec-Fetch-Site': 'same-site' } })));
assert.throws(() => requestOrigin(new Request('https://service.test/api', { headers: { Host: 'attacker@service.test' } })));
check('Malformed Host cannot influence private API URLs', true);
assert.throws(() => requestOrigin(new Request('https://service.test/api', { headers: { Host: 'bad".test' } })));
check('Quoted Host cannot inject an API-generated embed URL', true);

const protectedRoom = await registerRoom({ hostPub: '04' + '11'.repeat(64), password: 'Isolated-room-password' });
const passwordBurst = await Promise.allSettled(Array.from({ length: 12 }, (_, i) => joinDirectoryRoom({ roomId: protectedRoom.roomId, password: 'Isolated-room-password', client: 'test-' + i })));
check('Password derivation concurrency is bounded before expensive work', passwordBurst.filter(item => item.status === 'fulfilled').length === 4 && passwordBurst.filter(item => item.status === 'rejected' && /busy/.test(item.reason.message)).length === 8);
check('Normal room access recovers after a bounded password burst', (await joinDirectoryRoom({ roomId: protectedRoom.roomId, password: 'Isolated-room-password' })).roomId === protectedRoom.roomId);
await assert.rejects(manageDirectoryRoom(protectedRoom.roomId, '\u00e9'.repeat(64), {}), /Invalid room management credentials/);
check('Malformed management tokens fail without timingSafeEqual length errors', true);

const transport = Object.create(NativeWebRTCTransport.prototype), senders = [], order = [];
const pc = { signalingState: 'stable', getSenders: () => senders, getTransceivers: () => [], addTrack(track) { order.push('add'); const sender = { track }; senders.push(sender); return sender; }, removeTrack(sender) { sender.track = null; } };
transport.peers = new Map([['bob', { peerIdHex: 'bob', pc, mediaSenders: new Map() }]]);
transport.onMediaEndpointReady = () => { order.push('protect'); if (senders.length) throw new Error('Injected transform failure'); };
assert.throws(() => transport.startCall('bob', { getTracks: () => [{ kind: 'video', readyState: 'live' }] }), /Injected transform failure/);
check('Media is gated before initial sender creation', order[0] === 'protect');
check('Transform failure immediately removes the newly added outgoing track', senders.length === 1 && senders[0].track === null);

writeStore('billing', { orders: [], subscriptions: { [mail]: { status: 'active', planId: 'developer', expiresAt: new Date(Date.now() + 60000).toISOString() } } });
const issued = await issueKey({ name: 'Isolated test', email: mail });
check('An active developer plan can issue and use its key', (await verifyKey(issued.raw))?.id === issued.record.id);
const keyFile = path.join(process.env.MUVLK_DATA_DIR, 'api_keys.json');
const beforeInvalid = await fs.readFile(keyFile, 'utf8');
assert.equal(await verifyKey('muvlk_sk_' + randomBytes(32).toString('hex')), null);
assert.equal(await verifyKey('x'.repeat(100000)), null);
check('Invalid keys cause no encrypted-store rewrite', await fs.readFile(keyFile, 'utf8') === beforeInvalid);
await verifyKey(issued.raw);
check('Repeated valid reads throttle last-used disk writes', await fs.readFile(keyFile, 'utf8') === beforeInvalid);
check('Stored developer keys are not readable credentials', !beforeInvalid.includes(issued.raw));
await revokeKey(issued.record.id, mail);
check('Revoked developer key is immediately rejected', await verifyKey(issued.raw) === null);

const manager = new PeerManager(); manager.roomId = 'TST123';
const material = await manager._deriveSignalingMaterial(randomBytes(32).toString('hex'));
check('Public signaling routing ID differs from secret encryption root', !Buffer.from(material.rendezvousId).equals(Buffer.from(material.signalingRoot)));
const aliceId = new Uint8Array(randomBytes(16)), bobId = new Uint8Array(randomBytes(16));
const sender = new SignalingClient('ws://127.0.0.1:8080/v1', { ...material, transportPeerId: aliceId });
const receiver = new SignalingClient('ws://127.0.0.1:8080/v1', { ...material, transportPeerId: bobId });
let intercepted; sender.ws = { readyState: 1, send: value => { intercepted = value; } };
let received = 0; receiver.onOffer = () => { received++; };
sender.sendOffer(Buffer.from(bobId).toString('hex'), { type: 'offer', sdp: 'PRIVATE-SDP-TEST' });
check('SDP is encrypted before signaling transmission', intercepted instanceof ArrayBuffer && !Buffer.from(intercepted).includes(Buffer.from('PRIVATE-SDP-TEST')));
const observer = new SignalingClient('ws://127.0.0.1:8080/v1', { rendezvousId: material.rendezvousId, signalingRoot: material.rendezvousId, transportPeerId: bobId });
assert.throws(() => observer._decryptIncomingEnvelope(new Uint8Array(intercepted)));
check('Knowing the public routing ID cannot decrypt SDP', true);
receiver._handleMessage(JSON.stringify({ type: 'OFFER', from: Buffer.from(aliceId).toString('hex'), payload: JSON.stringify({ sdp: 'FORGED-PLAINTEXT' }) }));
check('Plaintext SDP injection is rejected', received === 0);
receiver._handleMessage(intercepted);
check('The intended recipient decrypts authentic encrypted SDP', received === 1);
receiver._handleMessage(intercepted);
check('Encrypted signaling replay is rejected', received === 1);
assert.throws(() => new SignalingClient('ws://remote.example.test/v1'));
check('Remote signaling refuses unencrypted WebSocket URLs', true);
const unkeyed = new SignalingClient('ws://127.0.0.1:8080/v1'); unkeyed.ws = sender.ws;
assert.throws(() => unkeyed.sendOffer(Buffer.from(bobId).toString('hex'), {}));
check('SDP cannot fall back to plaintext without keys', true);

const ratchet = await initRatchetSession({ sessionRoot: randomBytes(32), isInitiator: true, suiteId: 'MUVLK_V3_MAXIMUM_PQ', sessionId: 'parser-test', myPeerId: 'alice', theirPeerId: 'bob' });
const envelope = await ratchetEncrypt(ratchet, 'parser test');
for (const [label, fields] of [
  ['negative generation', { rg: -1 }], ['fractional generation', { rg: 0.5 }],
  ['unsafe integer counter', { ctr: Number.MAX_SAFE_INTEGER + 1 }], ['oversized previous-chain length', { pcl: 0x100000000 }],
  ['unknown message type', { mtype: 999 }], ['oversized ciphertext', { ct: 'A'.repeat(700000) }],
  ['invalid base64 ciphertext', { ct: '*'.repeat(24) }], ['oversized peer identifier', { from: 'a'.repeat(257) }],
]) {
  assert.throws(() => parseEnvelopeFromWire({ ...envelope, ...fields }));
  check('Packet parser rejects ' + label, true);
}

const savedReader = globalThis.FileReader;
globalThis.FileReader = class { readAsDataURL(file) { this.result = file.dataUrl; queueMicrotask(() => this.onload()); } };
try {
  const packets = [[], []], keys = new Map(), channels = new Map();
  for (const [index, id] of ['bob', 'carol'].entries()) {
    keys.set(id, { fileKek: await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']) });
    channels.set(id, { peer: id, open: true, send: packet => packets[index].push(structuredClone(packet)) });
  }
  const dataUrl = 'data:text/plain;base64,' + Buffer.from('Private file contents. '.repeat(500)).toString('base64');
  await sendFileToPeers(channels, 'alice', { name: 'private.txt', type: 'text/plain', size: 11500, dataUrl }, null, 'file-message', keys, new Map());
  const rawKeys = [], prefixes = [], decryptKeys = [];
  for (const [index, id] of ['bob', 'carol'].entries()) {
    const start = packets[index].find(packet => packet.type === 'file-start');
    const raw = await decryptData(new Uint8Array(Buffer.from(start.wrappedDek, 'base64')), keys.get(id).fileKek);
    rawKeys.push(Buffer.from(raw)); prefixes.push(start.prefix64);
    const dek = await crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['decrypt']); decryptKeys.push(dek); raw.fill(0);
    const chunks = packets[index].filter(packet => packet.type === 'file-chunk');
    let recovered = '';
    for (const chunk of chunks) {
      const plain = await decryptChunk(new Uint8Array(Buffer.from(chunk.data, 'base64')), dek, start.fileId, new Uint8Array(Buffer.from(start.prefix64, 'base64')), chunk.index, { protocol: 2, sessionId: ['alice', id].sort().join('_'), senderId: 'alice', recipientId: id, totalChunks: start.totalChunks, cryptoVersion: 2 });
      recovered += new TextDecoder().decode(plain);
    }
    check(id + ' independently decrypts the complete file', recovered === dataUrl);
  }
  check('File recipients get distinct DEKs and nonce prefixes', !rawKeys[0].equals(rawKeys[1]) && prefixes[0] !== prefixes[1]);
  rawKeys.forEach(key => key.fill(0));
  const carolStart = packets[1][0], carolChunk = packets[1].find(packet => packet.type === 'file-chunk');
  await assert.rejects(decryptChunk(new Uint8Array(Buffer.from(carolChunk.data, 'base64')), decryptKeys[0], carolStart.fileId, new Uint8Array(Buffer.from(carolStart.prefix64, 'base64')), 0, { protocol: 2, sessionId: 'alice_carol', senderId: 'alice', recipientId: 'carol', totalChunks: carolStart.totalChunks, cryptoVersion: 2 }));
  check('One recipient file key cannot decrypt another recipient packet', true);
} finally { if (savedReader === undefined) delete globalThis.FileReader; else globalThis.FileReader = savedReader; }

async function pipeline(setup, frames, params) {
  const output = []; let input, finish;
  const done = new Promise(resolve => { finish = resolve; });
  await setup({ createEncodedStreams: () => ({ readable: new ReadableStream({ start(controller) { input = controller; } }), writable: new WritableStream({ write(frame) { output.push(new Uint8Array(frame.data)); }, close: finish, abort: finish }) }) }, params);
  frames.forEach(data => input.enqueue({ data: data.slice().buffer })); input.close();
  let timer;
  try { await Promise.race([done, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Media pipeline timeout')), 3000); })]); } finally { clearTimeout(timer); }
  return output;
}
const allocate = createMediaCounterAllocator(), media = { callRoot: new Uint8Array(randomBytes(32)), callId: 'call-proof', senderId: 'alice', streamId: 'video', mediaKind: 'video', keyEpoch: 1, currentEpoch: 1 };
const plainFrame = new TextEncoder().encode('encoded-frame-proof');
const [originalFrame] = await pipeline(setupSenderEncryption, [plainFrame], { ...media, nextFrameCounter: allocate(media) });
const [replacementFrame] = await pipeline(setupSenderEncryption, [plainFrame], { ...media, nextFrameCounter: allocate(media) });
check('Replacement RTP sender continues counters without nonce reuse', new DataView(originalFrame.buffer).getUint32(6) === 0 && new DataView(replacementFrame.buffer).getUint32(6) === 1);
const recoveredFrames = await pipeline(setupReceiverDecryption, [originalFrame, replacementFrame], media);
check('Frames from original and replacement senders both decrypt', recoveredFrames.length === 2 && recoveredFrames.every(frame => Buffer.from(frame).equals(Buffer.from(plainFrame))));
ratchet.destroy(); manager.destroy();
report.passed = true;
await fs.writeFile(path.join(folder, 'result.json'), JSON.stringify(report, null, 2));
await fs.writeFile('artifacts/security-hardening-proof.json', JSON.stringify(report, null, 2));
console.log(`${report.checks.length} security checks passed. Report: artifacts/security-hardening-proof.json`);
