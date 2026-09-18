import { SignalingHub } from '../src/lib/signaling/signalingHub.js';
import { EventEmitter } from 'events';

class MockSocket extends EventEmitter {
  constructor(name) {
    super();
    this.name = name;
    this.readyState = 1;
    this.received = [];
  }
  send(data) {
    const parsed = typeof data === 'string' ? JSON.parse(data) : data;
    this.received.push(parsed);
  }
  close() {
    this.emit('close');
  }
}

async function run() {
  console.log('=== TESTING SIGNALING HUB CROSS-CLIENT PUBSUB & ISOLATION ===');
  const hub = new SignalingHub();

  const hostWs = new MockSocket('Host');
  const guestWs = new MockSocket('Guest');
  const otherWs = new MockSocket('Other');

  hub.handleConnection(hostWs, { headers: {}, socket: { remoteAddress: '127.0.0.1' } });
  hub.handleConnection(guestWs, { headers: {}, socket: { remoteAddress: '127.0.0.2' } });
  hub.handleConnection(otherWs, { headers: {}, socket: { remoteAddress: '127.0.0.3' } });

  const roomA = 'aaaa111122223333444455556666777788881111222233334444555566667777';
  const roomB = 'bbbb111122223333444455556666777788881111222233334444555566667777';

  const hostId = '11112222333344441111222233334444';
  const guestId = '99998888777766669999888877776666';
  const otherId = '55555555555555555555555555555555';

  // 1. Host joins room A
  console.log('1. Host joins room A');
  hostWs.emit('message', JSON.stringify({
    type: 'ROOM_JOIN',
    rendezvousId: roomA,
    peerId: hostId
  }));

  const hostFirst = hostWs.received.pop();
  if (!hostFirst || hostFirst.type !== 'PEER_LIST' || hostFirst.peers.length !== 0) {
    throw new Error('Host failed to get empty PEER_LIST: ' + JSON.stringify(hostFirst));
  }
  console.log('  PASS: Host received PEER_LIST: []');

  // 2. Client 3 joins room B
  console.log('2. Client 3 joins room B');
  otherWs.emit('message', JSON.stringify({
    type: 'ROOM_JOIN',
    rendezvousId: roomB,
    peerId: otherId
  }));
  const otherFirst = otherWs.received.pop();
  if (!otherFirst || otherFirst.type !== 'PEER_LIST' || otherFirst.peers.length !== 0) {
    throw new Error('Other failed to get empty PEER_LIST');
  }
  console.log('  PASS: Client 3 joined isolated room B');

  // 3. Guest joins room A
  console.log('3. Guest joins room A');
  guestWs.emit('message', JSON.stringify({
    type: 'ROOM_JOIN',
    rendezvousId: roomA,
    peerId: guestId
  }));

  const guestFirst = guestWs.received.pop();
  if (!guestFirst || guestFirst.type !== 'PEER_LIST' || guestFirst.peers[0] !== hostId) {
    throw new Error('Guest failed to get PEER_LIST containing Host: ' + JSON.stringify(guestFirst));
  }
  console.log('  PASS: Guest received PEER_LIST containing Host');

  const hostNotice = hostWs.received.pop();
  if (!hostNotice || hostNotice.type !== 'ROOM_JOIN' || hostNotice.peerId !== guestId) {
    throw new Error('Host failed to receive ROOM_JOIN notice for Guest: ' + JSON.stringify(hostNotice));
  }
  console.log('  PASS: Host received ROOM_JOIN notice for Guest');

  // Check room isolation: otherWs in room B must have received NOTHING from room A
  if (otherWs.received.length > 0) {
    throw new Error('Room isolation breached! Client 3 received data: ' + JSON.stringify(otherWs.received));
  }
  console.log('  PASS: Client 3 in room B received ZERO messages from room A (100% Isolated)');

  // 4. Host sends OFFER to Guest
  console.log('4. Host sends OFFER to Guest');
  hostWs.emit('message', JSON.stringify({
    type: 'OFFER',
    rendezvousId: roomA,
    to: guestId,
    payload: JSON.stringify({ sdp: 'mock_host_offer' })
  }));

  const guestOffer = guestWs.received.pop();
  if (!guestOffer || guestOffer.type !== 'OFFER' || guestOffer.from !== hostId) {
    throw new Error('Guest failed to receive OFFER: ' + JSON.stringify(guestOffer));
  }
  console.log('  PASS: Guest received OFFER addressed from Host');

  // 5. Guest sends ANSWER to Host
  console.log('5. Guest sends ANSWER to Host');
  guestWs.emit('message', JSON.stringify({
    type: 'ANSWER',
    rendezvousId: roomA,
    to: hostId,
    payload: JSON.stringify({ sdp: 'mock_guest_answer' })
  }));

  const hostAnswer = hostWs.received.pop();
  if (!hostAnswer || hostAnswer.type !== 'ANSWER' || hostAnswer.from !== guestId) {
    throw new Error('Host failed to receive ANSWER: ' + JSON.stringify(hostAnswer));
  }
  console.log('  PASS: Host received ANSWER addressed from Guest');

  // 6. ICE candidate exchange
  console.log('6. Bidirectional ICE candidate exchange');
  hostWs.emit('message', JSON.stringify({
    type: 'ICE_CANDIDATE',
    rendezvousId: roomA,
    to: guestId,
    payload: JSON.stringify({ candidate: 'host_cand_1' })
  }));
  const guestIce = guestWs.received.pop();
  if (!guestIce || guestIce.type !== 'ICE_CANDIDATE' || guestIce.from !== hostId) {
    throw new Error('Guest failed to receive ICE candidate');
  }

  guestWs.emit('message', JSON.stringify({
    type: 'ICE_CANDIDATE',
    rendezvousId: roomA,
    to: hostId,
    payload: JSON.stringify({ candidate: 'guest_cand_1' })
  }));
  const hostIce = hostWs.received.pop();
  if (!hostIce || hostIce.type !== 'ICE_CANDIDATE' || hostIce.from !== guestId) {
    throw new Error('Host failed to receive ICE candidate');
  }
  console.log('  PASS: ICE candidates exchanged successfully in both directions');

  // Check again room isolation
  if (otherWs.received.length > 0) {
    throw new Error('Room isolation breached during signaling exchange!');
  }
  console.log('  PASS: Room isolation strictly verified across entire lifecycle');

  console.log('\n============================================================');
  console.log('ALL SIGNALING HUB TESTS PASSED (100% SUCCESS)');
  console.log('============================================================\n');
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
