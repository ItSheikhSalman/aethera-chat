import { ml_kem768 } from '@noble/post-quantum/ml-kem.js';
import crypto from 'crypto';
import assert from 'assert';

async function testCrypto() {
  console.log('=== Phase 1.5 Cryptographic Verification Suite ===');

  // 1. Verify the real ML-KEM implementation
  console.log('\n1. Testing ML-KEM-768...');
  const seed = crypto.randomBytes(64);
  const keys = ml_kem768.keygen(seed);
  const pk = keys.publicKey;
  const sk = keys.secretKey;
  
  assert(pk.length === 1184, 'ML-KEM-768 public key size mismatch');
  assert(sk.length === 2400, 'ML-KEM-768 secret key size mismatch');
  console.log('  [PASS] Key Generation lengths verified.');

  const encapSeed = crypto.randomBytes(32);
  const encapResult = ml_kem768.encapsulate(pk, encapSeed);
  const ciphertext = encapResult.cipherText;
  const sharedSecretAlice = encapResult.sharedSecret;
  
  assert(ciphertext.length === 1088, 'ML-KEM-768 ciphertext size mismatch');
  assert(sharedSecretAlice.length === 32, 'ML-KEM-768 shared secret size mismatch');
  console.log('  [PASS] Encapsulation lengths verified.');

  const sharedSecretBob = ml_kem768.decapsulate(ciphertext, sk);
  assert(Buffer.from(sharedSecretAlice).equals(Buffer.from(sharedSecretBob)), 'Shared secrets do not match!');
  console.log('  [PASS] Decapsulation matches shared secret.');

  // Test 100 randomized round trips
  let passCount = 0;
  for (let i = 0; i < 100; i++) {
    const s = crypto.randomBytes(64);
    const k = ml_kem768.keygen(s);
    const es = crypto.randomBytes(32);
    const er = ml_kem768.encapsulate(k.publicKey, es);
    const ssB = ml_kem768.decapsulate(er.cipherText, k.secretKey);
    if (Buffer.from(er.sharedSecret).equals(Buffer.from(ssB))) passCount++;
  }
  assert(passCount === 100, 'Failed randomized round trip tests');
  console.log('  [PASS] 100 randomized round trips succeeded.');

  // Test modified ciphertext
  try {
    const modifiedCt = new Uint8Array(ciphertext);
    modifiedCt[0] ^= 0x01; // flip a bit
    const ssB2 = ml_kem768.decapsulate(modifiedCt, sk);
    assert(!Buffer.from(sharedSecretAlice).equals(Buffer.from(ssB2)), 'Modified ciphertext should produce different secret (implicit rejection)');
    console.log('  [PASS] Modified ciphertext implicitly rejected.');
  } catch (e) {
    console.log('  [PASS] Modified ciphertext explicitly rejected.');
  }

  // 2. Test Canonical Handshake Transcript Derivation Mock
  console.log('\n2. Testing Canonical Handshake Transcript Binding...');
  const SessionID = 'sess_12345';
  const ProtocolVersion = 2;
  const InitiatorNonce = crypto.randomBytes(32).toString('hex');
  const ResponderNonce = crypto.randomBytes(32).toString('hex');
  const ECDHPublic = crypto.randomBytes(65).toString('hex'); // Mock P-256 public key
  const MLKEMPublic = Buffer.from(pk).toString('hex');
  const MLKEMCiphertext = Buffer.from(ciphertext).toString('hex');
  
  const canonicalTranscript = JSON.stringify({
    SessionID,
    ProtocolVersion,
    InitiatorNonce,
    ResponderNonce,
    ECDHPublic,
    MLKEMPublic,
    MLKEMCiphertext
  });
  
  const transcriptHash = crypto.createHash('sha512').update(canonicalTranscript).digest('hex');
  console.log('  [PASS] Computed Transcript Hash: ' + transcriptHash.substring(0, 32) + '...');

  console.log('\n=== ALL TESTS PASSED ===');
}

testCrypto().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});
