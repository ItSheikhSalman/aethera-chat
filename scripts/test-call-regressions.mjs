import assert from 'node:assert/strict';
import { PeerManager } from '../src/lib/peer.js';
import { generateHostAuthority, importHostPrivateKey, importHostPublicKey } from '../src/lib/crypto/production/hostAuth.js';
import { setupSenderEncryption, setupReceiverDecryption } from '../src/lib/crypto/production/mediaEncryption.js';

const authority = await generateHostAuthority();
const host = new PeerManager();
host.isHost = true;
host._hostAuthorityPrivateKey = await importHostPrivateKey(authority.privKeyJwk);
const guest = new PeerManager();
guest._hostAuthorityPublicKey = await importHostPublicKey(authority.pubKeyHex);
const commands = [];
host.connections.set('guest', { open: true, send: command => commands.push(command) });
await host.remoteMutePeer('guest');
await host.remoteCameraOffPeer('guest');
host.endCall();
await new Promise((resolve, reject) => {
  const start = Date.now();
  const timer = setInterval(() => {
    if (commands.some(command => command.type === 'call-ended-by-host')) { clearInterval(timer); resolve(); }
    else if (Date.now() - start > 3000) { clearInterval(timer); reject(new Error('Missing signed call-end command')); }
  }, 10);
});
for (const [type, callback] of [
  ['remote-mute', 'onRemoteMute'], ['remote-cam-off', 'onRemoteCamOff'], ['call-ended-by-host', 'onCallEndedByHost'],
]) {
  let accepted = 0;
  guest[callback] = () => accepted++;
  await guest._handleData('attacker', { type });
  assert.equal(accepted, 0, `${type}: unsigned command rejected`);
  const command = commands.find(item => item.type === type);
  assert.ok(command?._hostSignature, `${type}: sender signs the command`);
  await guest._handleData('host', command);
  assert.equal(accepted, 1, `${type}: authentic command accepted`);
  await guest._handleData('attacker', command);
  assert.equal(accepted, 1, `${type}: replay rejected`);
  await guest._handleData('attacker', { ...command, nonce: 'forged' });
  assert.equal(accepted, 1, `${type}: tampering rejected`);
}
console.log('PASS: signed moderation/call-end, unsigned rejection, tamper and replay protection.');

const pendingHost = new PeerManager();
pendingHost.isHost = true;
let pendingActions = 0;
pendingHost.onTyping = () => pendingActions++;
pendingHost.onCallInitiate = () => pendingActions++;
pendingHost.connectToPeer = () => pendingActions++;
pendingHost.sharedKeys.set('pending', { version: 3 });
pendingHost.waitingGuests.set('pending', { state: 'PENDING' });
await pendingHost._handleData('pending', { type: 'typing', isTyping: true }, undefined, true);
await pendingHost._handleData('pending', { type: 'call-initiate', username: 'Pending' }, undefined, true);
await pendingHost._handleData('pending', { type: 'peer-list', peers: ['another-guest'] }, undefined, true);
assert.equal(pendingActions, 0, 'A completed handshake does not let a pending guest send room actions');
pendingHost.peerPublicKeys.set('pending', { username: 'Admitted' });
await pendingHost._handleData('pending', { type: 'typing', isTyping: true }, undefined, true);
assert.equal(pendingActions, 1, 'Admitted guests can send room actions');
console.log('PASS: pending guest actions rejected until admission.');

async function pipeline(setup, frames, params) {
  const emitted = [];
  let read;
  let finish;
  const done = new Promise(resolve => { finish = resolve; });
  const endpoint = { createEncodedStreams: () => ({
    readable: new ReadableStream({ start(controller) { read = controller; } }),
    writable: new WritableStream({ write(frame) { emitted.push(new Uint8Array(frame.data)); }, close: finish, abort: finish }),
  }) };
  await setup(endpoint, params);
  for (const data of frames) read.enqueue({ data: data.slice().buffer });
  read.close();
  let timeout;
  try {
    await Promise.race([done, new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('Media pipeline timeout')), 3000); })]);
  } finally { clearTimeout(timeout); }
  return emitted;
}
const params = { callRoot: new Uint8Array(32).fill(9), callId: 'call-a', senderId: 'alice', streamId: 'track', mediaKind: 'video', keyEpoch: 1, currentEpoch: 1 };
const plain = new Uint8Array([12, 34, 56, 78, 90]);
const [video] = await pipeline(setupSenderEncryption, [plain], params);
const [audio] = await pipeline(setupSenderEncryption, [plain], { ...params, mediaKind: 'audio' });
// GCM AAD changes only the tag. Different ciphertext proves audio/video do not
// share a key/nonce keystream even when both streams start at frame counter 0.
assert.notDeepEqual(video.slice(10, 10 + plain.length), audio.slice(10, 10 + plain.length));
const future = video.slice();
new DataView(future.buffer).setUint32(2, 5, false);
const decoded = await pipeline(setupReceiverDecryption, [future, video, video], params);
assert.equal(decoded.length, 1, 'Unauthenticated future epoch cannot block valid frames; duplicates rejected');
assert.deepEqual(decoded[0], plain);
const wrongKind = await pipeline(setupReceiverDecryption, [audio], params);
assert.equal(wrongKind.length, 0, 'Audio ciphertext cannot be transplanted into video');
const wrongCall = await pipeline(setupReceiverDecryption, [video], { ...params, callId: 'call-b' });
assert.equal(wrongCall.length, 0, 'Prior call ciphertext cannot be replayed into a new call');
console.log('PASS: audio/video key separation, future-epoch forgery, duplicate and cross-call replay protection.');
