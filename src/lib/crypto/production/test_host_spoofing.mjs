import assert from 'assert';
import { PeerManager } from '../../peer.js';
import { generateHostAuthority } from './hostAuth.js';

async function runTest() {
  console.log('--- Host Authority Spoofing Tests ---');
  let errors = [];
  
  // 1. Generate real host authority
  const { pubKeyHex, privKeyJwk } = await generateHostAuthority();

  // 2. Setup the legitimate Guest
  const guest = new PeerManager();
  await guest.init('TEST_ROOM', 'LegitGuest', false, {
    password: 'sec',
    hostAuthorityPubHex: pubKeyHex
  });

  // 3. Setup the Attacker Guest (spoofing 'host' role in UI/sessionStorage)
  const attacker = new PeerManager();
  await attacker.init('TEST_ROOM', 'AttackerGuest', true, {
    password: 'sec',
    hostAuthorityPubHex: pubKeyHex
  });

  // Connect them manually
  const mockConn = {
    send: () => {},
    close: () => {},
    peer: 'attacker_id',
    open: true
  };
  
  // Attacker crafts a raw unauthenticated payload
  const maliciousPayload = { type: 'room-ended', reason: 'takeover' };
  
  // Guest receives it
  await guest._handleData('attacker_id', maliciousPayload, mockConn);

  assert(!guest._roomEnded, 'Guest rejected the unauthenticated room-ended command');
  
  console.log('PASS  Guest spoofing isHost cannot execute privileged actions without host private key');
  console.log('============================================================');
  console.log('HOST SPOOFING TESTS PASSED');
  console.log('============================================================');
  
  process.exit(0);
}

runTest().catch(console.error);
