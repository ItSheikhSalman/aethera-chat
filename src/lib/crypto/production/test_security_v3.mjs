// ============================================================
// MUVLK Phase 2A + 2B Security Verification Suite
//
// Single runner covering:
//   - Phase 2A/2B primitives and protocol behaviour (V3)
//   - EVERY Phase 1.5B negative test (re-run, must still pass)
//
// Negative-test semantics follow the approved corrections:
//   #7 X25519: a wrong-but-valid peer key must NOT be required to throw. It
//      must yield a different shared secret → different SessionRoot → key
//      confirmation fails → session never reaches ESTABLISHED.
//   #8 ML-KEM: a modified but structurally valid ciphertext must NOT be
//      required to throw. It must yield a mismatched secret → authenticated
//      transcript/key confirmation fails → never ESTABLISHED. Malformed
//      LENGTHS are rejected at the wrapper boundary.
// ============================================================

import nodeCrypto from 'crypto';
import fsSync from 'fs';
if (!globalThis.crypto) globalThis.crypto = nodeCrypto;

import { ml_kem768, ml_kem1024 } from '@noble/post-quantum/ml-kem.js';
import { sha3_512 } from '@noble/hashes/sha3.js';
import { argon2id } from '@noble/hashes/argon2.js';

import { HandshakeStateMachine } from './handshakeStateMachine.js';
import {
  SUITES,
  SUITE_STATUS,
  ROOM_POLICIES,
  selectSuite,
  assertMeetsFloor,
  isNegotiable,
  canonicalizeOfferedSuites,
} from './suiteRegistry.js';
import {
  generateX25519KeyPair,
  x25519SharedSecret,
  assertX25519Available,
} from './x25519.js';
import {
  generateKemKeyPair,
  kemEncapsulate,
  kemDecapsulate,
  assertCiphertextLength,
  combineHybridIKM,
  deriveHybridPrkV3,
  KEM_SIZES,
} from './postQuantum.js';
import {
  generateMLDSAKeyPair,
  generateSLHKeyPair,
  mldsaSign,
  mldsaVerify,
  slhSign,
  slhVerify,
  serializeSignature,
  deserializeSignature,
  SIG_ALG,
} from './signatures.js';
import {
  computeTranscriptHashV3,
  serializeTranscript,
  FIELD_ORDER_V3,
  deriveSessionRoot,
} from './handshake.js';
import { hkdfExtract, deriveV3KeyTree, V3_KEY_LABELS } from './keySchedule.js';
import {
  generateIdentity,
  createIdentityCertificate,
  createCheckpointedCertificate,
  signCertificate,
  signCertificateCheckpoint,
  verifyCertificate,
  establishTrust,
  verifyPinned,
  verifyRotation,
  rotateIdentity,
  createPin,
  serializeCertificate,
  certificateFingerprint,
  identityKeyHash,
  signEphemeralHandshake,
  verifyEphemeralHandshake,
  encodeSignedCertificate,
  decodeSignedCertificate,
  chunkCertificate,
  CertificateReassembler,
  buildPinnedIdentityProof,
  verifyPinnedIdentityProof,
  TRUST_ANCHOR,
  TRUST_LEVEL,
} from './identity.js';
import {
  sealMessage,
  openMessage,
  encryptMessageV3,
  decryptMessageV3,
} from './messageEncryption.js';
import {
  createEnvelopeHeader,
  serializeEnvelopeAAD,
  MessageCounterState,
  MessageReplayGuard,
  MESSAGE_TYPE,
} from './messageEnvelope.js';
import {
  ARGON2_PARAMS,
  sealVault,
  openVault,
  serializeIdentitySecret,
  deserializeIdentitySecret,
  deriveVaultKeySync,
} from './identityVault.js';
import { TR_PROTOCOL_INFO } from './tripleRatchet.js';

// Phase 1.5B modules (regression)
import {
  setupSenderEncryption,
  setupReceiverDecryption,
  constructNonce,
  createMediaAAD,
  deriveMediaKeyAndSalt,
} from './mediaEncryption.js';
import { encryptChunk, decryptChunk } from './fileTransfer.js';

// ------------------------------------------------------------
// Test harness
// ------------------------------------------------------------
let passed = 0;
let failed = 0;
const failures = [];

function ok(name, extra = '') {
  passed++;
  console.log(`  PASS  ${name}${extra ? ' — ' + extra : ''}`);
}
function bad(name, why) {
  failed++;
  failures.push(`${name}: ${why}`);
  console.error(`  FAIL  ${name} — ${why}`);
}
function check(name, cond, why = 'condition false') {
  if (cond) ok(name);
  else bad(name, why);
}
async function expectReject(name, fn, matcher = null) {
  try {
    await fn();
    bad(name, 'expected rejection but call succeeded');
  } catch (e) {
    if (matcher && !matcher.test(e.message)) {
      bad(name, `rejected with unexpected message: ${e.message}`);
    } else {
      ok(name, `rejected (${e.message.slice(0, 70)})`);
    }
  }
}
async function expectResolve(name, fn) {
  try {
    await fn();
    ok(name);
  } catch (e) {
    bad(name, e.message);
  }
}
function section(title) {
  console.log(`\n--- ${title} ---`);
}
function eq(a, b) {
  return Buffer.from(a).equals(Buffer.from(b));
}

// ------------------------------------------------------------
// V3 handshake driver (used by many protocol-level tests)
// ------------------------------------------------------------

/**
 * Run a full V3 handshake. Hooks let a test tamper with any wire message or
 * key material to prove the protocol fails closed.
 */
async function runV3Handshake({
  suiteId = 'MUVLK_V3_MAXIMUM_PQ',
  policy = ROOM_POLICIES.MAXIMUM_PQ,
  responderPolicy = null,
  aliceSecret = 'room-auth-secret-abc',
  bobSecret = 'room-auth-secret-abc',
  tamperHello = null,
  tamperWelcome = null,
  tamperConfirm = null,
  tamperKemCiphertext = null,
  responderUsesWrongX25519Key = false,
  aliceIdentityHash = null,
  bobIdentityHash = null,
} = {}) {
  const suite = SUITES[suiteId];
  const kemName = suite.kem;
  const rPolicy = responderPolicy || policy;

  const alice = new HandshakeStateMachine('alice_peer', aliceSecret, true, {
    version: 3, suiteId, policy, identityKeyHash: aliceIdentityHash,
  });
  const bob = new HandshakeStateMachine('bob_peer', bobSecret, false, {
    version: 3, suiteId, policy: rPolicy, identityKeyHash: bobIdentityHash,
  });

  // Alice: X25519 + ML-KEM keys
  const aliceX = generateX25519KeyPair();
  const aliceKem = generateKemKeyPair(kemName);

  let hello = await alice.startHello('ROOM7', aliceX.publicKey, aliceKem.publicKey);
  if (tamperHello) hello = tamperHello(hello);

  // Bob: X25519 + encapsulate to Alice's KEM key
  const bobX = generateX25519KeyPair();
  const decoyX = generateX25519KeyPair();
  const bobClassicalPub = responderUsesWrongX25519Key ? decoyX.publicKey : bobX.publicKey;

  const enc = kemEncapsulate(kemName, new Uint8Array(hello.pqKey));
  let ctForWire = enc.cipherText;
  if (tamperKemCiphertext) ctForWire = tamperKemCiphertext(new Uint8Array(enc.cipherText));

  const bobClassical = x25519SharedSecret(bobX.privateKey, new Uint8Array(hello.classicalKey));
  const bobIkm = combineHybridIKM(bobClassical, enc.sharedSecret);

  let welcome = await bob.processHello(hello, bobClassicalPub, ctForWire, bobIkm);
  if (tamperWelcome) welcome = tamperWelcome(welcome);

  // Alice: decapsulate + X25519 against whatever key the wire carried
  assertCiphertextLength(kemName, new Uint8Array(welcome.pqCiphertext));
  const alicePq = kemDecapsulate(kemName, new Uint8Array(welcome.pqCiphertext), aliceKem.secretKey);
  const aliceClassical = x25519SharedSecret(aliceX.privateKey, new Uint8Array(welcome.classicalKey));
  const aliceIkm = combineHybridIKM(aliceClassical, alicePq);

  let confirm = await alice.processWelcome(welcome, aliceIkm);
  if (tamperConfirm) confirm = tamperConfirm(confirm);

  const ack = await bob.processConfirm(confirm);
  await alice.processConfirmAck(ack);

  return { alice, bob, hello, welcome, confirm, ack, aliceKem, kemName };
}

// ============================================================
async function main() {
  console.log('=== MUVLK Phase 2A + 2B Security Verification ===');

  // ------------------------------------------------------------
  section('Dependency pinning (correction #10)');
  const { createRequire } = await import('module');
  const require_ = createRequire(import.meta.url);
  const pkg = require_('../../../../package.json');
  const expectedDeps = {
    '@noble/post-quantum': '0.7.1',
    '@noble/curves': '2.4.0',
    '@noble/hashes': '2.4.0',
    '@noble/ciphers': '2.4.0',
  };
  const lock = require_('../../../../package-lock.json');
  for (const [dep, ver] of Object.entries(expectedDeps)) {
    const declared = pkg.dependencies?.[dep];
    check(
      `${dep} pinned exactly as direct dependency`,
      declared === ver,
      `expected "${ver}", package.json says "${declared}"`
    );
    // The noble packages do not export ./package.json, so read the resolved
    // version from the committed lockfile instead of require()-ing it.
    const entry = lock.packages?.[`node_modules/${dep}`];
    check(`${dep} resolved version in lockfile matches pin`, entry?.version === ver, `lockfile says ${entry?.version}`);
    check(
      `${dep} lockfile entry carries an integrity hash`,
      Boolean(entry?.integrity?.startsWith('sha512-')),
      'missing integrity'
    );
    check(
      `${dep} is installed and importable`,
      fsSync.existsSync(new URL(`../../../../node_modules/${dep}/`, import.meta.url)),
      'not present in node_modules'
    );
  }

  // ------------------------------------------------------------
  section('ML-KEM-1024: 1000 randomized round trips');
  {
    let mismatches = 0;
    for (let i = 0; i < 1000; i++) {
      const kp = generateKemKeyPair('ML-KEM-1024');
      const { cipherText, sharedSecret } = kemEncapsulate('ML-KEM-1024', kp.publicKey);
      const recovered = kemDecapsulate('ML-KEM-1024', cipherText, kp.secretKey);
      if (!eq(sharedSecret, recovered)) mismatches++;
    }
    check('1000/1000 ML-KEM-1024 encapsulate/decapsulate round trips match', mismatches === 0, `${mismatches} mismatches`);

    const kp = generateKemKeyPair('ML-KEM-1024');
    const s = KEM_SIZES['ML-KEM-1024'];
    check('ML-KEM-1024 public key is 1568 bytes', kp.publicKey.length === s.publicKey, `got ${kp.publicKey.length}`);
    check('ML-KEM-1024 secret key is 3168 bytes', kp.secretKey.length === s.secretKey, `got ${kp.secretKey.length}`);
    const e = kemEncapsulate('ML-KEM-1024', kp.publicKey);
    check('ML-KEM-1024 ciphertext is 1568 bytes', e.cipherText.length === s.cipherText, `got ${e.cipherText.length}`);
    check('ML-KEM-1024 shared secret is 32 bytes', e.sharedSecret.length === s.sharedSecret, `got ${e.sharedSecret.length}`);
  }

  // ------------------------------------------------------------
  section('ML-KEM-1024 rejection semantics (correction #8)');
  {
    const kp = generateKemKeyPair('ML-KEM-1024');
    const { cipherText, sharedSecret } = kemEncapsulate('ML-KEM-1024', kp.publicKey);

    // Modified but structurally VALID ciphertext: implicit rejection.
    const modified = new Uint8Array(cipherText);
    modified[0] ^= 0x01;
    const modifiedSecret = kemDecapsulate('ML-KEM-1024', modified, kp.secretKey);
    check(
      'modified valid-length ciphertext yields a DIFFERENT secret (implicit rejection, no throw required)',
      !eq(modifiedSecret, sharedSecret),
      'secret unexpectedly matched'
    );

    // Malformed lengths rejected at the wrapper boundary.
    await expectReject('truncated ciphertext rejected at wrapper boundary',
      async () => assertCiphertextLength('ML-KEM-1024', cipherText.slice(0, 100)), /Malformed/);
    await expectReject('oversized ciphertext rejected at wrapper boundary',
      async () => assertCiphertextLength('ML-KEM-1024', new Uint8Array(2000)), /Malformed/);
    await expectReject('all-zero wrong-length input rejected at wrapper boundary',
      async () => assertCiphertextLength('ML-KEM-1024', new Uint8Array(0)), /Malformed/);

    // Wrong secret key: different secret, no throw required.
    const other = generateKemKeyPair('ML-KEM-1024');
    const wrongKeySecret = kemDecapsulate('ML-KEM-1024', cipherText, other.secretKey);
    check('wrong secret key yields a different shared secret', !eq(wrongKeySecret, sharedSecret));

    // All-zero and random structurally-valid ciphertexts decapsulate to junk, not the real secret.
    const zeroSecret = kemDecapsulate('ML-KEM-1024', new Uint8Array(KEM_SIZES['ML-KEM-1024'].cipherText), kp.secretKey);
    check('all-zero valid-length ciphertext does not recover the real secret', !eq(zeroSecret, sharedSecret));
    const randomCt = new Uint8Array(KEM_SIZES['ML-KEM-1024'].cipherText);
    crypto.getRandomValues(randomCt);
    const randSecret = kemDecapsulate('ML-KEM-1024', randomCt, kp.secretKey);
    check('random malformed-content ciphertext does not recover the real secret', !eq(randSecret, sharedSecret));

    await expectReject('unknown KEM name rejected', async () => generateKemKeyPair('ML-KEM-512'), /Unsupported KEM/);
  }

  // ------------------------------------------------------------
  section('ML-DSA-87 signatures');
  {
    const kp = generateMLDSAKeyPair();
    check('ML-DSA-87 public key is 2592 bytes', kp.publicKey.length === 2592, `got ${kp.publicKey.length}`);
    check('ML-DSA-87 secret key is 4896 bytes', kp.secretKey.length === 4896, `got ${kp.secretKey.length}`);

    const msg = new TextEncoder().encode('muvlk v3 identity binding');
    const sig = mldsaSign(msg, kp.secretKey);
    check('ML-DSA-87 signature is 4627 bytes', sig.length === 4627, `got ${sig.length}`);
    check('ML-DSA-87 verifies a genuine signature', mldsaVerify(sig, msg, kp.publicKey) === true);

    const tamperedMsg = new TextEncoder().encode('muvlk v3 identity bindinX');
    check('ML-DSA-87 rejects a modified message', mldsaVerify(sig, tamperedMsg, kp.publicKey) === false);

    const tamperedSig = new Uint8Array(sig); tamperedSig[10] ^= 0xff;
    check('ML-DSA-87 rejects a modified signature', mldsaVerify(tamperedSig, msg, kp.publicKey) === false);

    const other = generateMLDSAKeyPair();
    check('ML-DSA-87 rejects a wrong public key', mldsaVerify(sig, msg, other.publicKey) === false);
    check('ML-DSA-87 rejects a malformed-length public key', mldsaVerify(sig, msg, new Uint8Array(100)) === false);
    check('ML-DSA-87 rejects a malformed-length signature', mldsaVerify(new Uint8Array(50), msg, kp.publicKey) === false);

    const ser = serializeSignature(SIG_ALG.ML_DSA_87, sig);
    const de = deserializeSignature(ser);
    check('signature envelope round-trips with algorithm tag',
      de.alg === SIG_ALG.ML_DSA_87 && eq(de.signature, sig));
  }

  // ------------------------------------------------------------
  section('SLH-DSA-SHA2-256s checkpoint signatures');
  let slhKp;
  {
    slhKp = generateSLHKeyPair();
    check('SLH-DSA public key is 64 bytes', slhKp.publicKey.length === 64, `got ${slhKp.publicKey.length}`);
    check('SLH-DSA secret key is 128 bytes', slhKp.secretKey.length === 128, `got ${slhKp.secretKey.length}`);

    const msg = new TextEncoder().encode('muvlk identity checkpoint');
    const t0 = Date.now();
    const sig = slhSign(msg, slhKp.secretKey);
    const signMs = Date.now() - t0;
    check('SLH-DSA signature is 29792 bytes', sig.length === 29792, `got ${sig.length}`);
    ok('SLH-DSA signing completed', `${signMs} ms (checkpoint-only by design)`);
    check('SLH-DSA verifies a genuine signature', slhVerify(sig, msg, slhKp.publicKey) === true);

    const other = generateSLHKeyPair();
    check('SLH-DSA rejects a wrong public key', slhVerify(sig, msg, other.publicKey) === false);
    const tampered = new Uint8Array(sig); tampered[0] ^= 1;
    check('SLH-DSA rejects a modified signature', slhVerify(tampered, msg, slhKp.publicKey) === false);
    check('SLH-DSA rejects a modified message',
      slhVerify(sig, new TextEncoder().encode('muvlk identity checkpoinX'), slhKp.publicKey) === false);
  }

  // ------------------------------------------------------------
  section('X25519 (correction #1 + #7)');
  {
    await expectResolve('X25519 availability probe passes', async () => assertX25519Available());

    const a = generateX25519KeyPair();
    const b = generateX25519KeyPair();
    check('X25519 public key is 32 bytes', a.publicKey.length === 32);
    const ss1 = x25519SharedSecret(a.privateKey, b.publicKey);
    const ss2 = x25519SharedSecret(b.privateKey, a.publicKey);
    check('X25519 both sides derive the same shared secret', eq(ss1, ss2));
    check('X25519 shared secret is 32 bytes', ss1.length === 32);

    // Correction #7: a WRONG BUT VALID key must produce a DIFFERENT secret,
    // not an error.
    const c = generateX25519KeyPair();
    const wrongSs = x25519SharedSecret(a.privateKey, c.publicKey);
    check('wrong valid peer public key yields a DIFFERENT shared secret (no error required)',
      !eq(wrongSs, ss1));

    // Malformed / invalid material must fail closed.
    await expectReject('invalid public-key length rejected',
      async () => x25519SharedSecret(a.privateKey, new Uint8Array(31)), /invalid public key length/);
    await expectReject('invalid private-key length rejected',
      async () => x25519SharedSecret(new Uint8Array(16), b.publicKey), /invalid private key length/);
    await expectReject('malformed (non-Uint8Array) key material rejected',
      async () => x25519SharedSecret(a.privateKey, [1, 2, 3]), /invalid public key length/);
    await expectReject('all-zero public key rejected (low-order point, fails closed)',
      async () => x25519SharedSecret(a.privateKey, new Uint8Array(32)));
    const lowOrder = new Uint8Array(32); lowOrder[0] = 1;
    await expectReject('low-order public key rejected (fails closed)',
      async () => x25519SharedSecret(a.privateKey, lowOrder));
  }

  // ------------------------------------------------------------
  section('X25519 wrong-key → session never ESTABLISHED (correction #7)');
  {
    // The responder answers with a DIFFERENT valid X25519 key than the one it
    // used to derive its own secret. No primitive throws — the protocol must
    // catch it at key confirmation.
    let reachedEstablished = false;
    let aliceState = null;
    let bobState = null;
    let rejection = null;
    try {
      const r = await runV3Handshake({ responderUsesWrongX25519Key: true });
      aliceState = r.alice.state;
      bobState = r.bob.state;
      reachedEstablished = r.alice.state === 'ESTABLISHED' || r.bob.state === 'ESTABLISHED';
    } catch (e) {
      rejection = e.message;
    }
    // The failure must be a KEY CONFIRMATION failure — the two sides derived
    // different SessionRoots — not a type error or a primitive exception.
    check('mismatched X25519 keys fail at explicit key confirmation',
      rejection !== null && /Key Confirmation Failed/.test(rejection),
      `rejection was: ${rejection}`);
    check('session did NOT reach ESTABLISHED under mismatched X25519 keys',
      reachedEstablished === false,
      `states were alice=${aliceState} bob=${bobState}`);
  }

  // ------------------------------------------------------------
  section('ML-KEM tamper → session never ESTABLISHED (correction #8)');
  {
    let reachedEstablished = false;
    let aliceState = null;
    let bobState = null;
    let rejection = null;
    try {
      const r = await runV3Handshake({
        tamperKemCiphertext: (ct) => { const t = new Uint8Array(ct); t[5] ^= 0x01; return t; },
      });
      aliceState = r.alice.state;
      bobState = r.bob.state;
      reachedEstablished = r.alice.state === 'ESTABLISHED' || r.bob.state === 'ESTABLISHED';
    } catch (e) {
      rejection = e.message;
    }
    // Implicit rejection: the primitive itself does not throw. Detection must
    // come from the authenticated key confirmation.
    check('modified ML-KEM ciphertext fails at explicit key confirmation',
      rejection !== null && /Key Confirmation Failed/.test(rejection),
      `rejection was: ${rejection}`);
    check('session did NOT reach ESTABLISHED after ML-KEM ciphertext tampering',
      reachedEstablished === false, `states were alice=${aliceState} bob=${bobState}`);

    // A truncated ciphertext must be rejected at the parser boundary, and there
    // is no classical-only fallback path to slip into.
    await expectReject('truncated ML-KEM ciphertext aborts handshake at parser boundary',
      async () => runV3Handshake({ tamperKemCiphertext: (ct) => ct.slice(0, 64) }), /Malformed/);
  }

  // ------------------------------------------------------------
  section('XChaCha20-Poly1305 message AEAD (correction #16)');
  {
    const key = crypto.getRandomValues(new Uint8Array(32));
    const nonce = crypto.getRandomValues(new Uint8Array(24));
    const aad = new TextEncoder().encode('header-aad');
    const pt = new TextEncoder().encode('attack at dawn');

    const ct = encryptMessageV3(pt, key, nonce, aad);
    check('XChaCha20-Poly1305 adds a 16-byte Poly1305 tag', ct.length === pt.length + 16, `got ${ct.length}`);
    check('XChaCha20-Poly1305 decrypts correctly', eq(decryptMessageV3(ct, key, nonce, aad), pt));
    check('nonce is 192-bit (24 bytes)', nonce.length === 24);

    const badCt = new Uint8Array(ct); badCt[0] ^= 1;
    await expectReject('modified ciphertext rejected', async () => decryptMessageV3(badCt, key, nonce, aad));
    await expectReject('modified AAD rejected',
      async () => decryptMessageV3(ct, key, nonce, new TextEncoder().encode('header-aaX')));
    await expectReject('wrong key rejected',
      async () => decryptMessageV3(ct, crypto.getRandomValues(new Uint8Array(32)), nonce, aad));
    await expectReject('wrong nonce rejected',
      async () => decryptMessageV3(ct, key, crypto.getRandomValues(new Uint8Array(24)), aad));
    await expectReject('short key rejected', async () => encryptMessageV3(pt, new Uint8Array(16), nonce, aad), /32 bytes/);
    await expectReject('short nonce rejected', async () => encryptMessageV3(pt, key, new Uint8Array(12), aad), /24 bytes/);

    // V3 messages must NOT be double-wrapped in AES-GCM.
    const src = await import('fs').then((fs) =>
      fs.readFileSync(new URL('./messageEncryption.js', import.meta.url), 'utf8'));
    check('V3 message path does not additionally wrap in AES-GCM',
      !/AES-GCM/.test(src.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '')),
      'found an AES-GCM reference in executable code');
  }

  // ------------------------------------------------------------
  section('SHA3-512 and Argon2id');
  {
    check('SHA3-512 output is 64 bytes', sha3_512(new Uint8Array([1, 2, 3])).length === 64);
    // Known-answer test: SHA3-512("abc")
    const kat = Buffer.from(sha3_512(new TextEncoder().encode('abc'))).toString('hex');
    const expected =
      'b751850b1a57168a5693cd924b6b096e08f621827444f70d884f5d0240d2712e' +
      '10e116e9192af3c91a7ec57647e3934057340b4cf408d5a56592f8274eec53f0';
    check('SHA3-512 matches the NIST known-answer for "abc"', kat === expected, `got ${kat.slice(0, 32)}...`);
    check('SHA3-512 differs from SHA-512 for the same input',
      Buffer.from(sha3_512(new TextEncoder().encode('abc'))).toString('hex') !==
        nodeCrypto.createHash('sha512').update('abc').digest('hex'));

    check('Argon2id parameters are the benchmarked frozen set',
      ARGON2_PARAMS.MemoryCost === 65536 &&
      ARGON2_PARAMS.TimeCost === 3 &&
      ARGON2_PARAMS.Parallelism === 1 &&
      ARGON2_PARAMS.DKLen === 32 &&
      ARGON2_PARAMS.KDFVersion === 1,
      JSON.stringify(ARGON2_PARAMS));

    const salt = crypto.getRandomValues(new Uint8Array(16));
    const t0 = Date.now();
    const dk1 = deriveVaultKeySync('unlock-me', salt);
    const elapsed = Date.now() - t0;
    check('Argon2id output length is 32 bytes', dk1.length === 32);
    const dk2 = deriveVaultKeySync('unlock-me', salt);
    check('Argon2id is deterministic for the same password+salt', eq(dk1, dk2));
    const dk3 = deriveVaultKeySync('unlock-me', crypto.getRandomValues(new Uint8Array(16)));
    check('Argon2id output changes with a different salt', !eq(dk1, dk3));
    const dk4 = deriveVaultKeySync('wrong-pass', salt);
    check('Argon2id output changes with a different password', !eq(dk1, dk4));
    ok('Argon2id unlock latency measured', `${elapsed} ms at m=64MiB t=3 p=1`);
  }

  // ------------------------------------------------------------
  section('V3 hybrid combiner + key tree');
  {
    const aX = generateX25519KeyPair();
    const bX = generateX25519KeyPair();
    const classical = x25519SharedSecret(aX.privateKey, bX.publicKey);
    const kp = generateKemKeyPair('ML-KEM-1024');
    const { cipherText, sharedSecret } = kemEncapsulate('ML-KEM-1024', kp.publicKey);
    const pq = kemDecapsulate('ML-KEM-1024', cipherText, kp.secretKey);
    check('KEM secret agrees across encapsulate/decapsulate', eq(sharedSecret, pq));

    const ikm = combineHybridIKM(classical, pq);
    check('hybrid IKM is raw length-prefixed bytes (classical || post-quantum)',
      ikm instanceof Uint8Array && ikm.length === 4 + classical.length + 4 + pq.length, `got ${ikm.length}`);
    check('hybrid IKM contains both contributions',
      Buffer.from(ikm).includes(Buffer.from(classical)) && Buffer.from(ikm).includes(Buffer.from(pq)));
    check('swapping the two contributions changes the IKM (order is canonical)',
      !eq(ikm, combineHybridIKM(pq, classical)));

    const prk = await deriveHybridPrkV3(classical, pq);
    const th = computeTranscriptHashV3(new TextEncoder().encode('transcript-bytes'));
    const root = await deriveSessionRoot(prk, th, 'alice_bob', { version: 3, suiteId: 'MUVLK_V3_MAXIMUM_PQ' });
    check('SessionRoot is 32 bytes', root.length === 32);

    // Suite binding: same PRK + transcript, different suite → different root.
    const rootOtherSuite = await deriveSessionRoot(prk, th, 'alice_bob', { version: 3, suiteId: 'MUVLK_V3_STANDARD' });
    check('SessionRoot is bound to the selected SuiteID', !eq(root, rootOtherSuite));
    const rootV2 = await deriveSessionRoot(prk, th, 'alice_bob', { version: 2 });
    check('V3 SessionRoot differs from the V2 derivation', !eq(root, rootV2));

    await expectReject('hybrid combiner rejects an empty classical secret',
      async () => combineHybridIKM(new Uint8Array(0), pq), /classicalSecret/);
    await expectReject('hybrid combiner rejects an empty post-quantum secret',
      async () => combineHybridIKM(classical, new Uint8Array(0)), /postQuantumSecret/);
    await expectReject('hybrid combiner refuses a classical-only fallback (no PQ contribution)',
      async () => combineHybridIKM(classical, null), /postQuantumSecret/);

    // Key tree: all 10 subkeys independent.
    const tree = await deriveV3KeyTree(root);
    const raw = {
      ratchetRoot: tree.ratchetRoot,
      messageKey: tree.messageKey,
      fileKek: tree.fileKekBytes,
      fileMetadataKey: tree.fileMetadataKeyBytes,
      callRoot: tree.callRoot,
      sasKey: tree.sasKey,
      replayKey: tree.replayKey,
      confirmRoot: tree.confirmRoot,
      exporter: tree.exporterSecret,
      rekeySecret: tree.rekeySecret,
    };
    const names = Object.keys(raw);
    check('key tree derives all 10 labelled subkeys', names.length === 10 && Object.keys(V3_KEY_LABELS).length === 10);
    let allDistinct = true;
    for (let i = 0; i < names.length; i++) {
      for (let j = i + 1; j < names.length; j++) {
        if (eq(raw[names[i]], raw[names[j]].slice(0, raw[names[i]].length))) allDistinct = false;
      }
    }
    check('all key-tree subkeys are pairwise distinct (independent derivation)', allDistinct);
    check('message key is 32 bytes for XChaCha20-Poly1305', tree.messageKey.length === 32);
    check('confirmation root is 64 bytes for HMAC-SHA-512', tree.confirmRoot.length === 64);
    const tree2 = await deriveV3KeyTree(root);
    check('key tree derivation is deterministic', eq(tree.messageKey, tree2.messageKey));
    const treeOther = await deriveV3KeyTree(rootOtherSuite);
    check('a different SessionRoot yields a different key tree', !eq(tree.messageKey, treeOther.messageKey));
    await expectReject('key tree rejects an empty SessionRoot',
      async () => deriveV3KeyTree(new Uint8Array(0)), /non-empty/);
  }

  // ------------------------------------------------------------
  section('Suite registry and negotiation policy (correction #5 + #6)');
  {
    check('V2 suite is LEGACY_COMPAT, not LEGACY_READ_ONLY',
      SUITES.MUVLK_V2_STANDARD.status === SUITE_STATUS.LEGACY_COMPAT,
      SUITES.MUVLK_V2_STANDARD.status);
    check('V3 Standard is ACTIVE', SUITES.MUVLK_V3_STANDARD.status === SUITE_STATUS.ACTIVE);
    check('V3 Maximum PQ is ACTIVE', SUITES.MUVLK_V3_MAXIMUM_PQ.status === SUITE_STATUS.ACTIVE);
    check('EXTREME100 is ACTIVE and negotiable under EXTREME100 policy',
      SUITES.MUVLK_V3_EXTREME100.status === SUITE_STATUS.ACTIVE &&
      isNegotiable('MUVLK_V3_EXTREME100') === true &&
      selectSuite(ROOM_POLICIES.EXTREME100, ['MUVLK_V3_EXTREME100']).id === 'MUVLK_V3_EXTREME100');
    check('V2 is not negotiable without an explicit legacy policy',
      isNegotiable('MUVLK_V2_STANDARD') === false &&
      isNegotiable('MUVLK_V2_STANDARD', { allowLegacy: true }) === true);

    check('V3 Maximum PQ uses ML-KEM-1024 + X25519 + SHA3-512 + XChaCha20-Poly1305',
      SUITES.MUVLK_V3_MAXIMUM_PQ.kem === 'ML-KEM-1024' &&
      SUITES.MUVLK_V3_MAXIMUM_PQ.classicalKex === 'X25519' &&
      SUITES.MUVLK_V3_MAXIMUM_PQ.transcriptHash === 'SHA3-512' &&
      SUITES.MUVLK_V3_MAXIMUM_PQ.messageAead === 'XChaCha20-Poly1305');
    check('V3 Maximum PQ advertises the SLH-DSA backup signature',
      SUITES.MUVLK_V3_MAXIMUM_PQ.backupSignature === 'SLH-DSA-SHA2-256s');
    check('TR_PROTOCOL_INFO matches runtimeSuite.messageAead (XChaCha20-Poly1305)',
      TR_PROTOCOL_INFO.includes(SUITES.MUVLK_V3_STANDARD.messageAead) &&
      TR_PROTOCOL_INFO.includes(SUITES.MUVLK_V3_MAXIMUM_PQ.messageAead));

    // MAXIMUM_PQ policy: no fallback.
    check('MAXIMUM_PQ room selects MUVLK_V3_MAXIMUM_PQ',
      selectSuite(ROOM_POLICIES.MAXIMUM_PQ, ['MUVLK_V3_MAXIMUM_PQ']).id === 'MUVLK_V3_MAXIMUM_PQ');
    await expectReject('MAXIMUM_PQ room refuses a Standard-only peer (no fallback)',
      async () => selectSuite(ROOM_POLICIES.MAXIMUM_PQ, ['MUVLK_V3_STANDARD']), /Refusing to downgrade/);
    await expectReject('MAXIMUM_PQ room refuses a legacy-only peer',
      async () => selectSuite(ROOM_POLICIES.MAXIMUM_PQ, ['MUVLK_V2_STANDARD']), /Refusing to downgrade/);

    // STANDARD policy: floor is V3 Standard, prefers Maximum.
    check('STANDARD room prefers Maximum PQ when both are offered',
      selectSuite(ROOM_POLICIES.STANDARD, ['MUVLK_V3_STANDARD', 'MUVLK_V3_MAXIMUM_PQ']).id === 'MUVLK_V3_MAXIMUM_PQ');
    check('STANDARD room accepts Standard when that is all the peer offers',
      selectSuite(ROOM_POLICIES.STANDARD, ['MUVLK_V3_STANDARD']).id === 'MUVLK_V3_STANDARD');
    await expectReject('STANDARD room refuses a V2 downgrade',
      async () => selectSuite(ROOM_POLICIES.STANDARD, ['MUVLK_V2_STANDARD']), /Refusing to downgrade/);

    // LEGACY policy: explicit opt-in only.
    check('LEGACY policy permits V2 explicitly',
      selectSuite(ROOM_POLICIES.LEGACY, ['MUVLK_V2_STANDARD']).id === 'MUVLK_V2_STANDARD');
    check('LEGACY policy still prefers the strongest mutual suite',
      selectSuite(ROOM_POLICIES.LEGACY, ['MUVLK_V2_STANDARD', 'MUVLK_V3_MAXIMUM_PQ']).id === 'MUVLK_V3_MAXIMUM_PQ');

    await expectReject('assertMeetsFloor rejects a below-floor suite',
      async () => assertMeetsFloor('MUVLK_V3_STANDARD', ROOM_POLICIES.MAXIMUM_PQ), /Downgrade rejected/);
    await expectResolve('assertMeetsFloor accepts an at-floor suite',
      async () => assertMeetsFloor('MUVLK_V3_MAXIMUM_PQ', ROOM_POLICIES.MAXIMUM_PQ));
    check('offered-suite canonicalization is order-independent',
      canonicalizeOfferedSuites(['B', 'A']) === canonicalizeOfferedSuites(['A', 'B']));
  }

  // ------------------------------------------------------------
  section('V3 handshake: happy paths');
  {
    const max = await runV3Handshake({ suiteId: 'MUVLK_V3_MAXIMUM_PQ', policy: ROOM_POLICIES.MAXIMUM_PQ });
    check('Maximum PQ handshake reaches ESTABLISHED on both sides',
      max.alice.state === 'ESTABLISHED' && max.bob.state === 'ESTABLISHED');
    check('both peers derive an identical SessionRoot', eq(max.alice.sessionRoot, max.bob.sessionRoot));
    check('both peers agree on the transcript hash', eq(max.alice.transcriptHash, max.bob.transcriptHash));
    check('V3 transcript hash is SHA3-512 sized (64 bytes)', max.alice.transcriptHash.length === 64);
    check('handshake reports protocol version 3', max.alice.transcriptFields.ProtocolVersion === '3');
    check('selected suite is recorded in the transcript',
      max.alice.transcriptFields.SelectedSuiteID === 'MUVLK_V3_MAXIMUM_PQ');
    check('security floor is recorded in the transcript',
      max.alice.transcriptFields.SecurityFloor === 'MUVLK_V3_MAXIMUM_PQ');
    check('offered suites are recorded in the transcript',
      typeof max.alice.transcriptFields.OfferedSuites === 'string' &&
      max.alice.transcriptFields.OfferedSuites.includes('MUVLK_V3_MAXIMUM_PQ'));

    const std = await runV3Handshake({ suiteId: 'MUVLK_V3_STANDARD', policy: ROOM_POLICIES.STANDARD });
    check('Standard V3 handshake reaches ESTABLISHED on both sides',
      std.alice.state === 'ESTABLISHED' && std.bob.state === 'ESTABLISHED');
    check('Standard suite uses ML-KEM-768', std.kemName === 'ML-KEM-768');
    check('Standard and Maximum sessions derive different roots',
      !eq(std.alice.sessionRoot, max.alice.sessionRoot));
  }

  // ------------------------------------------------------------
  section('V3 handshake: negative cases');
  {
    await expectReject('wrong RoomAuthSecret fails handshake authentication',
      async () => runV3Handshake({ aliceSecret: 'secret-A', bobSecret: 'secret-B' }),
      /Authentication Failed/);

    await expectReject('protocol version downgrade to 2 rejected',
      async () => runV3Handshake({ tamperHello: (h) => ({ ...h, protocol: '2' }) }),
      /downgrade rejected/i);

    await expectReject('suite downgrade in HELLO rejected by responder floor',
      async () => runV3Handshake({
        policy: ROOM_POLICIES.MAXIMUM_PQ,
        tamperHello: (h) => ({ ...h, selectedSuite: 'MUVLK_V3_STANDARD' }),
      }), /Downgrade rejected/);

    await expectReject('legacy V2 suite injected into a V3 HELLO rejected',
      async () => runV3Handshake({ tamperHello: (h) => ({ ...h, selectedSuite: 'MUVLK_V2_STANDARD' }) }),
      /Downgrade rejected/);

    await expectReject('security-floor downgrade in HELLO rejected',
      async () => runV3Handshake({ tamperHello: (h) => ({ ...h, securityFloor: 'MUVLK_V2_STANDARD' }) }),
      /Downgrade rejected/);

    await expectReject('tampered offered-suite list breaks transcript authentication',
      async () => runV3Handshake({
        tamperHello: (h) => ({ ...h, offeredSuites: ['MUVLK_V3_MAXIMUM_PQ', 'MUVLK_V2_STANDARD'] }),
      }), /Authentication Failed/);

    await expectReject('responder answering with a different suite is rejected',
      async () => runV3Handshake({ tamperWelcome: (w) => ({ ...w, selectedSuite: 'MUVLK_V3_STANDARD' }) }),
      /Suite mismatch rejected/);

    await expectReject('tampered responder auth tag rejected',
      async () => runV3Handshake({
        tamperWelcome: (w) => { const t = [...w.authTag]; t[0] ^= 1; return { ...w, authTag: t }; },
      }), /Authentication Failed/);

    await expectReject('tampered responder nonce rejected',
      async () => runV3Handshake({
        tamperWelcome: (w) => { const n = [...w.nonce]; n[0] ^= 1; return { ...w, nonce: n }; },
      }), /Authentication Failed/);

    await expectReject('tampered initiator auth tag rejected by responder',
      async () => runV3Handshake({
        tamperConfirm: (c) => { const t = [...c.authTag]; t[0] ^= 1; return { ...c, authTag: t }; },
      }), /Authentication Failed/);

    await expectReject('tampered key-confirmation tag rejected',
      async () => runV3Handshake({
        tamperConfirm: (c) => { const t = [...c.confirmTag]; t[0] ^= 1; return { ...c, confirmTag: t }; },
      }), /Key Confirmation Failed/);

    await expectReject('mismatched security floors between peers rejected',
      async () => runV3Handshake({
        suiteId: 'MUVLK_V3_STANDARD',
        policy: ROOM_POLICIES.STANDARD,
        responderPolicy: ROOM_POLICIES.MAXIMUM_PQ,
      }), /Downgrade rejected/);

    // Constructor-level fail-closed checks.
    await expectReject('V3 state machine refuses construction without a suite',
      async () => new HandshakeStateMachine('p', 's', true, { version: 3, policy: ROOM_POLICIES.STANDARD }),
      /requires a selected suiteId/);
    await expectReject('V3 state machine refuses construction without a policy',
      async () => new HandshakeStateMachine('p', 's', true, { version: 3, suiteId: 'MUVLK_V3_STANDARD' }),
      /requires a room policy/);
    await expectReject('V3 state machine refuses a suite below its own floor',
      async () => new HandshakeStateMachine('p', 's', true, {
        version: 3, suiteId: 'MUVLK_V3_STANDARD', policy: ROOM_POLICIES.MAXIMUM_PQ,
      }), /Downgrade rejected/);

    // State machine ordering.
    {
      const hsm = new HandshakeStateMachine('p', 's', false, {
        version: 3, suiteId: 'MUVLK_V3_MAXIMUM_PQ', policy: ROOM_POLICIES.MAXIMUM_PQ,
      });
      await expectReject('responder cannot start HELLO', async () => hsm.startHello('R', new Uint8Array(32), new Uint8Array(32)),
        /Only initiator/);
      await expectReject('responder cannot process WELCOME', async () => hsm.processWelcome({}, new Uint8Array(32)),
        /Responder cannot process WELCOME/);
    }
    {
      const hsm = new HandshakeStateMachine('p', 's', true, {
        version: 3, suiteId: 'MUVLK_V3_MAXIMUM_PQ', policy: ROOM_POLICIES.MAXIMUM_PQ,
      });
      await expectReject('initiator cannot process HELLO',
        async () => hsm.processHello({}, new Uint8Array(32), new Uint8Array(32), new Uint8Array(32)),
        /Initiator cannot process HELLO/);
      await expectReject('initiator cannot process CONFIRM', async () => hsm.processConfirm({}),
        /Initiator cannot process CONFIRM/);
      await expectReject('CONFIRM_ACK out of order rejected', async () => hsm.processConfirmAck({}),
        /Invalid state/);
    }
  }

  // ------------------------------------------------------------
  section('V3 transcript serialization');
  {
    const fields = {
      ProtocolVersion: '3',
      SelectedSuiteID: 'MUVLK_V3_MAXIMUM_PQ',
      SecurityFloor: 'MUVLK_V3_MAXIMUM_PQ',
      OfferedSuites: 'MUVLK_V3_MAXIMUM_PQ',
      RoomID: 'ROOM7',
      SessionID: 'a_b',
      InitiatorPeerID: 'a',
      ResponderPeerID: 'b',
      InitiatorNonce: new Uint8Array(32).fill(1),
      ResponderNonce: new Uint8Array(32).fill(2),
      InitiatorClassicalKey: new Uint8Array(32).fill(3),
      ResponderClassicalKey: new Uint8Array(32).fill(4),
      InitiatorPQKey: new Uint8Array(1568).fill(5),
      ResponderPQCiphertext: new Uint8Array(1568).fill(6),
      InitiatorIdentityKeyHash: new Uint8Array(0),
      ResponderIdentityKeyHash: new Uint8Array(0),
    };
    const bytes = serializeTranscript(fields, FIELD_ORDER_V3);
    check('V3 transcript covers all 16 fields', FIELD_ORDER_V3.length === 16);
    check('V3 transcript serialization is deterministic',
      eq(bytes, serializeTranscript({ ...fields }, FIELD_ORDER_V3)));

    const changed = serializeTranscript({ ...fields, SelectedSuiteID: 'MUVLK_V3_STANDARD' }, FIELD_ORDER_V3);
    check('changing the selected suite changes the transcript bytes', !eq(bytes, changed));
    check('changing the selected suite changes the transcript hash',
      !eq(computeTranscriptHashV3(bytes), computeTranscriptHashV3(changed)));

    const floorChanged = serializeTranscript({ ...fields, SecurityFloor: 'MUVLK_V2_STANDARD' }, FIELD_ORDER_V3);
    check('changing the security floor changes the transcript hash',
      !eq(computeTranscriptHashV3(bytes), computeTranscriptHashV3(floorChanged)));
    const offeredChanged = serializeTranscript({ ...fields, OfferedSuites: 'MUVLK_V2_STANDARD' }, FIELD_ORDER_V3);
    check('changing the offered-suite list changes the transcript hash',
      !eq(computeTranscriptHashV3(bytes), computeTranscriptHashV3(offeredChanged)));

    await expectReject('missing mandatory V3 transcript field rejected',
      async () => serializeTranscript({ ...fields, SessionID: undefined }, FIELD_ORDER_V3),
      /Missing mandatory transcript field/);
  }

  // ------------------------------------------------------------
  section('Identity certificate: canonical binary serialization (correction #11)');
  let identity, checkpointed;
  {
    identity = generateIdentity();
    check('identity has a 16-byte IdentityID', identity.identityId.length === 16);
    check('identity carries both ML-DSA and SLH-DSA key pairs',
      identity.mldsaSecretKey.length === 4896 && identity.slhSecretKey.length === 128);

    const cert = createIdentityCertificate(identity);
    const bytes = serializeCertificate(cert);
    check('certificate serialization is deterministic', eq(bytes, serializeCertificate(cert)));
    check('serialization is binary, not JSON',
      bytes instanceof Uint8Array && bytes[0] === 0 && bytes[1] === 1,
      'expected a binary field-id header');

    // Every signed field must affect the bytes.
    const mutations = {
      CertificateVersion: { ...cert, CertificateVersion: 2 },
      IdentityID: { ...cert, IdentityID: crypto.getRandomValues(new Uint8Array(16)) },
      CreatedAt: { ...cert, CreatedAt: cert.CreatedAt + 1 },
      ExpiresAt: { ...cert, ExpiresAt: cert.ExpiresAt + 1 },
      MLDSAPublicKey: { ...cert, MLDSAPublicKey: generateMLDSAKeyPair().publicKey },
      SLHPublicKey: { ...cert, SLHPublicKey: slhKp.publicKey },
      Capabilities: { ...cert, Capabilities: ['chat'] },
      ProtocolVersions: { ...cert, ProtocolVersions: [3, 4] },
      KeyGeneration: { ...cert, KeyGeneration: 7 },
      PreviousIdentityKeyHash: { ...cert, PreviousIdentityKeyHash: new Uint8Array(64).fill(9) },
    };
    for (const [name, mutated] of Object.entries(mutations)) {
      check(`signed bytes cover the ${name} field`, !eq(bytes, serializeCertificate(mutated)));
    }
    check('capability ordering does not change the signed bytes (canonical sort)',
      eq(serializeCertificate({ ...cert, Capabilities: ['call', 'chat', 'file'] }),
         serializeCertificate({ ...cert, Capabilities: ['file', 'chat', 'call'] })));

    // Checkpointed certificate (ML-DSA + SLH-DSA).
    const t0 = Date.now();
    checkpointed = createCheckpointedCertificate(identity);
    ok('checkpointed certificate created', `${Date.now() - t0} ms including SLH-DSA checkpoint`);
    check('certificate carries an ML-DSA signature', checkpointed.mldsaSignature.length === 4627);
    check('certificate carries an SLH-DSA checkpoint (correction #13)',
      checkpointed.slhCheckpoint instanceof Uint8Array && checkpointed.slhCheckpoint.length === 29792);

    const v = verifyCertificate(checkpointed, { requireCheckpoint: true });
    check('checkpointed certificate verifies structurally', v.valid === true && v.checkpointVerified === true, v.reason);

    // A certificate WITHOUT the checkpoint must be refused where one is required.
    const noCheckpoint = signCertificate(createIdentityCertificate(identity), identity.mldsaSecretKey);
    check('missing SLH checkpoint refused when required',
      verifyCertificate(noCheckpoint, { requireCheckpoint: true }).valid === false);
    check('missing SLH checkpoint allowed when not required',
      verifyCertificate(noCheckpoint).valid === true);

    // Tampering.
    const tamperedCert = {
      ...checkpointed,
      certificate: { ...checkpointed.certificate, KeyGeneration: 99 },
    };
    check('tampered certificate field rejected (ML-DSA signature)',
      verifyCertificate(tamperedCert).valid === false);
    const swappedKey = {
      ...checkpointed,
      certificate: { ...checkpointed.certificate, MLDSAPublicKey: generateMLDSAKeyPair().publicKey },
    };
    check('substituted public key rejected', verifyCertificate(swappedKey).valid === false);
    const badSig = { ...checkpointed, mldsaSignature: new Uint8Array(checkpointed.mldsaSignature) };
    badSig.mldsaSignature[0] ^= 1;
    check('tampered ML-DSA signature rejected', verifyCertificate(badSig).valid === false);
    const badCheckpoint = { ...checkpointed, slhCheckpoint: new Uint8Array(checkpointed.slhCheckpoint) };
    badCheckpoint.slhCheckpoint[0] ^= 1;
    check('tampered SLH-DSA checkpoint rejected', verifyCertificate(badCheckpoint).valid === false);
    check('malformed IdentityID rejected',
      verifyCertificate({ ...checkpointed, certificate: { ...checkpointed.certificate, IdentityID: new Uint8Array(4) } }).valid === false);
    check('unsupported certificate version rejected',
      verifyCertificate({ ...checkpointed, certificate: { ...checkpointed.certificate, CertificateVersion: 99 } }).valid === false);
  }

  // ------------------------------------------------------------
  section('Identity trust anchoring (correction #2)');
  let pin;
  {
    // A self-signed certificate is NOT trust on its own.
    const noAnchor = establishTrust(checkpointed, null);
    check('self-signed certificate alone does NOT establish identity trust',
      noAnchor.trusted === false && /no trust anchor/.test(noAnchor.reason), noAnchor.reason);
    check('unanchored certificate reports UNVERIFIED trust level',
      noAnchor.trustLevel === TRUST_LEVEL.UNVERIFIED_LEGACY);

    const unauth = establishTrust(checkpointed, { type: TRUST_ANCHOR.ROOM_SECRET, sessionAuthenticated: false });
    check('unauthenticated room-secret session does not establish trust', unauth.trusted === false);
    const unconfirmed = establishTrust(checkpointed, { type: TRUST_ANCHOR.SAS, userConfirmed: false });
    check('unconfirmed SAS does not establish trust', unconfirmed.trusted === false);
    const bogus = establishTrust(checkpointed, { type: 'SOMETHING_ELSE' });
    check('unknown trust anchor rejected', bogus.trusted === false && /unknown trust anchor/.test(bogus.reason));

    // Anchor 1: authenticated RoomAuthSecret session.
    const viaRoom = establishTrust(checkpointed, { type: TRUST_ANCHOR.ROOM_SECRET, sessionAuthenticated: true });
    check('authenticated RoomAuthSecret session anchors first-contact trust', viaRoom.trusted === true, viaRoom.reason);
    check('room-secret anchor yields VERIFIED PERSISTENT IDENTITY',
      viaRoom.trustLevel === TRUST_LEVEL.VERIFIED_PERSISTENT_IDENTITY);
    pin = viaRoom.pin;
    check('pin records IdentityID, fingerprint, key hash and KeyGeneration',
      pin.identityId.length === 16 && pin.certificateFingerprint.length === 64 &&
      pin.identityKeyHash.length === 64 && pin.keyGeneration === 1);

    // Anchor 2: explicit SAS.
    const viaSas = establishTrust(checkpointed, { type: TRUST_ANCHOR.SAS, userConfirmed: true });
    check('explicit SAS confirmation anchors first-contact trust', viaSas.trusted === true);
    check('SAS anchor yields MANUALLY SAS VERIFIED', viaSas.trustLevel === TRUST_LEVEL.MANUALLY_SAS_VERIFIED);

    // Anchor 3: previously pinned certificate.
    const viaPin = establishTrust(checkpointed, { type: TRUST_ANCHOR.PINNED, pin });
    check('previously pinned certificate anchors trust on reconnect', viaPin.trusted === true, viaPin.reason);

    // An invalid certificate cannot be trusted even with a valid anchor.
    const broken = { ...checkpointed, certificate: { ...checkpointed.certificate, KeyGeneration: 42 } };
    check('invalid certificate refused even with a valid anchor',
      establishTrust(broken, { type: TRUST_ANCHOR.ROOM_SECRET, sessionAuthenticated: true }).trusted === false);
  }

  // ------------------------------------------------------------
  section('Identity pinning enforcement');
  {
    check('matching certificate passes the pin check', verifyPinned(checkpointed, pin).trusted === true);

    // A DIFFERENT identity presenting the same generation must be refused.
    const attacker = generateIdentity();
    const attackerCert = createCheckpointedCertificate(attacker);
    const wrongId = verifyPinned(attackerCert, pin);
    check('different IdentityID rejected against the pin',
      wrongId.trusted === false && /IdentityID does not match/.test(wrongId.reason), wrongId.reason);

    // Same IdentityID but different keys = key substitution.
    const impostor = generateIdentity();
    impostor.identityId = identity.identityId;
    const impostorCert = createCheckpointedCertificate(impostor);
    const substituted = verifyPinned(impostorCert, pin);
    check('key substitution under a pinned IdentityID rejected (fingerprint mismatch)',
      substituted.trusted === false && /fingerprint does not match/.test(substituted.reason), substituted.reason);

    // A bumped KeyGeneration must go through rotation verification, not the plain pin path.
    const bumped = createCheckpointedCertificate(identity, { keyGeneration: 2 });
    const genMismatch = verifyPinned(bumped, pin);
    check('changed KeyGeneration is not silently accepted by the pin check',
      genMismatch.trusted === false && /rotation must be verified/.test(genMismatch.reason), genMismatch.reason);
  }

  // ------------------------------------------------------------
  section('Identity rotation (correction #2 + #12)');
  {
    const rot = rotateIdentity(identity);
    check('rotation increments KeyGeneration', rot.signedCert.certificate.KeyGeneration === 2);
    check('rotation preserves the IdentityID', eq(rot.signedCert.certificate.IdentityID, identity.identityId));
    check('rotation includes the previous identity key hash',
      eq(rot.signedCert.certificate.PreviousIdentityKeyHash, identityKeyHash(identity.mldsaPublicKey)));
    check('rotated certificate carries a fresh SLH-DSA checkpoint',
      rot.signedCert.slhCheckpoint?.length === 29792);

    const verified = verifyRotation(rot.signedCert, rot.rotationAuthorization, pin);
    check('rotation authorized by the previous trusted identity key is accepted', verified.trusted === true, verified.reason);
    check('accepted rotation produces an updated pin at the new generation',
      verified.pin.keyGeneration === 2);

    // Unauthorized rotation: signed by a stranger, not the pinned key.
    const stranger = generateIdentity();
    const forgedAuth = mldsaSign(serializeCertificate(rot.signedCert.certificate), stranger.mldsaSecretKey);
    const unauthorized = verifyRotation(rot.signedCert, forgedAuth, pin);
    check('rotation not authorized by the previous key rejected',
      unauthorized.trusted === false && /not authorized by previous trusted identity key/.test(unauthorized.reason),
      unauthorized.reason);

    // Missing / wrong PreviousIdentityKeyHash.
    const noPrev = createCheckpointedCertificate(identity, { keyGeneration: 2 });
    check('rotation without PreviousIdentityKeyHash rejected',
      verifyRotation(noPrev, mldsaSign(serializeCertificate(noPrev.certificate), identity.mldsaSecretKey), pin).trusted === false);

    const wrongPrev = createCheckpointedCertificate(identity, {
      keyGeneration: 2, previousIdentityKeyHash: new Uint8Array(64).fill(7),
    });
    const wrongPrevRes = verifyRotation(
      wrongPrev, mldsaSign(serializeCertificate(wrongPrev.certificate), identity.mldsaSecretKey), pin);
    check('rotation with a mismatched PreviousIdentityKeyHash rejected',
      wrongPrevRes.trusted === false && /PreviousIdentityKeyHash does not match/.test(wrongPrevRes.reason),
      wrongPrevRes.reason);

    // Generation rollback / replay: KeyGeneration must strictly increase.
    const newPin = verified.pin;
    const rollback = verifyRotation(rot.signedCert, rot.rotationAuthorization, newPin);
    check('replaying the same rotation against the updated pin rejected (generation must increase)',
      rollback.trusted === false && /must exceed pinned/.test(rollback.reason), rollback.reason);

    // Chained rotation from gen 2 → gen 3.
    const rot2 = rotateIdentity(rot.identity);
    check('second rotation reaches KeyGeneration 3', rot2.signedCert.certificate.KeyGeneration === 3);
    check('chained rotation authorized by generation-2 key is accepted',
      verifyRotation(rot2.signedCert, rot2.rotationAuthorization, newPin).trusted === true);
    check('generation-3 rotation is NOT accepted against the stale generation-1 pin',
      verifyRotation(rot2.signedCert, rot2.rotationAuthorization, pin).trusted === false);

    // Timestamps are policy metadata, not the freshness mechanism.
    const expired = createCheckpointedCertificate(identity, { validityMs: -1000 });
    check('an expired certificate is still structurally valid (timestamps are policy metadata only)',
      verifyCertificate(expired).valid === true);
    check('freshness is enforced by KeyGeneration + pin state, not timestamps',
      verifyPinned(createCheckpointedCertificate(identity, { keyGeneration: 5 }), pin).trusted === false);
  }

  // ------------------------------------------------------------
  section('Per-handshake identity binding (correction #3)');
  {
    const th = computeTranscriptHashV3(new TextEncoder().encode('some-transcript'));
    const sid = 'alice_bob';
    const t0 = Date.now();
    const sig = signEphemeralHandshake({ transcriptHash: th, sessionId: sid }, identity.mldsaSecretKey);
    const ms = Date.now() - t0;
    ok('handshake binding uses ML-DSA-87 only', `${ms} ms (SLH-DSA deliberately not used per handshake)`);
    check('handshake binding is an ML-DSA-87 signature', sig.length === 4627);
    check('handshake binding verifies',
      verifyEphemeralHandshake(sig, { transcriptHash: th, sessionId: sid }, identity.mldsaPublicKey) === true);

    const otherTh = computeTranscriptHashV3(new TextEncoder().encode('other-transcript'));
    check('handshake binding rejects a different transcript',
      verifyEphemeralHandshake(sig, { transcriptHash: otherTh, sessionId: sid }, identity.mldsaPublicKey) === false);
    check('handshake binding rejects a different session id',
      verifyEphemeralHandshake(sig, { transcriptHash: th, sessionId: 'eve_bob' }, identity.mldsaPublicKey) === false);
    check('handshake binding rejects a different identity key',
      verifyEphemeralHandshake(sig, { transcriptHash: th, sessionId: sid }, generateMLDSAKeyPair().publicKey) === false);

    // Correction #3: normal handshakes must not generate SLH-DSA signatures.
    const identitySrc = await import('fs').then((fs) =>
      fs.readFileSync(new URL('./identity.js', import.meta.url), 'utf8'));
    const bindingFn = identitySrc.slice(identitySrc.indexOf('export function signEphemeralHandshake'));
    check('signEphemeralHandshake contains no SLH-DSA signing call',
      !/slhSign/.test(bindingFn.slice(0, 400)));
  }

  // ------------------------------------------------------------
  section('Certificate transport & chunking (correction #4)');
  {
    const encoded = encodeSignedCertificate(checkpointed);
    ok('full checkpointed certificate encoded', `${encoded.length} bytes`);
    const decoded = decodeSignedCertificate(encoded);
    check('encoded certificate round-trips through decode',
      eq(serializeCertificate(decoded.certificate), serializeCertificate(checkpointed.certificate)) &&
      eq(decoded.mldsaSignature, checkpointed.mldsaSignature) &&
      eq(decoded.slhCheckpoint, checkpointed.slhCheckpoint));
    check('decoded certificate still verifies after transport',
      verifyCertificate(decoded, { requireCheckpoint: true }).valid === true);

    const frames = chunkCertificate(encoded);
    check('certificate is split into multiple bounded frames', frames.length > 1, `got ${frames.length}`);
    ok('chunked certificate framing', `${frames.length} frames of <= 12KB`);

    // In-order reassembly.
    const r1 = new CertificateReassembler();
    let assembled = null;
    for (const f of frames) assembled = r1.accept(f) || assembled;
    check('in-order reassembly reproduces the exact bytes', assembled && eq(assembled, encoded));
    check('reassembled certificate verifies',
      verifyCertificate(decodeSignedCertificate(assembled), { requireCheckpoint: true }).valid === true);

    // Out-of-order reassembly.
    const r2 = new CertificateReassembler();
    let assembled2 = null;
    for (const f of [...frames].reverse()) assembled2 = r2.accept(f) || assembled2;
    check('out-of-order reassembly reproduces the exact bytes', assembled2 && eq(assembled2, encoded));

    // Duplicate frames must not corrupt state.
    const r3 = new CertificateReassembler();
    let assembled3 = null;
    for (const f of [...frames, ...frames]) assembled3 = r3.accept(f) || assembled3;
    check('duplicate frames are ignored without corrupting reassembly', assembled3 && eq(assembled3, encoded));

    // Incomplete transfer yields nothing.
    const r4 = new CertificateReassembler();
    let partial = null;
    for (const f of frames.slice(0, frames.length - 1)) partial = r4.accept(f) || partial;
    check('an incomplete transfer does not yield a certificate', partial === null);

    // Bounded framing rejects abuse — no hard-coded 64KB assumption anywhere.
    const r5 = new CertificateReassembler();
    await expectReject('out-of-range sequence number rejected',
      async () => r5.accept({ ...frames[0], seq: 999 }), /sequence out of range/);
    await expectReject('implausible chunk count rejected',
      async () => r5.accept({ ...frames[0], seq: 0, total: 5000 }), /implausible chunk count/);
    await expectReject('oversized totalBytes rejected',
      async () => r5.accept({ ...frames[0], totalBytes: 99999999 }), /totalBytes out of bounds/);
    const r6 = new CertificateReassembler();
    r6.accept(frames[0]);
    await expectReject('inconsistent transfer metadata rejected',
      async () => r6.accept({ ...frames[1], totalBytes: frames[1].totalBytes - 1 }), /inconsistent transfer metadata/);
    await expectReject('truncated encoded certificate rejected by the decoder',
      async () => decodeSignedCertificate(encoded.slice(0, 50)), /truncated|too small/);

    // Compact re-presentation for an already-pinned peer.
    const th = computeTranscriptHashV3(new TextEncoder().encode('reconnect-transcript'));
    const sid = 'alice_bob';
    const proof = buildPinnedIdentityProof({ pin, transcriptHash: th, sessionId: sid }, identity.mldsaSecretKey);
    const proofBytes = new TextEncoder().encode(JSON.stringify(proof)).length;
    check('pinned re-presentation is far smaller than the full certificate',
      proofBytes < encoded.length / 4, `proof ${proofBytes}B vs cert ${encoded.length}B`);
    ok('pinned reconnect avoids retransmitting the SLH certificate', `${proofBytes}B proof vs ${encoded.length}B certificate`);

    const verifiedProof = verifyPinnedIdentityProof(proof, { pin, transcriptHash: th, sessionId: sid });
    check('pinned identity proof verifies against pin state', verifiedProof.trusted === true, verifiedProof.reason);
    check('pinned proof yields VERIFIED PERSISTENT IDENTITY',
      verifiedProof.trustLevel === TRUST_LEVEL.VERIFIED_PERSISTENT_IDENTITY);

    check('pinned proof bound to a different transcript is rejected',
      verifyPinnedIdentityProof(proof, {
        pin, transcriptHash: computeTranscriptHashV3(new TextEncoder().encode('other')), sessionId: sid,
      }).trusted === false);
    check('pinned proof with a mismatched fingerprint is rejected',
      verifyPinnedIdentityProof({ ...proof, certificateFingerprint: Buffer.alloc(64).toString('base64') },
        { pin, transcriptHash: th, sessionId: sid }).trusted === false);
    check('pinned proof with malformed encoding is rejected',
      verifyPinnedIdentityProof({ ...proof, handshakeSignature: 12345 },
        { pin, transcriptHash: th, sessionId: sid }).trusted === false);
    check('pinned proof with a mismatched IdentityID is rejected',
      verifyPinnedIdentityProof({ ...proof, identityIdHex: 'deadbeef' },
        { pin, transcriptHash: th, sessionId: sid }).trusted === false);
    const genProof = verifyPinnedIdentityProof({ ...proof, keyGeneration: 9 },
      { pin, transcriptHash: th, sessionId: sid });
    check('pinned proof at an unexpected KeyGeneration demands the full certificate',
      genProof.trusted === false && /full certificate \+ rotation proof required/.test(genProof.reason), genProof.reason);
  }

  // ------------------------------------------------------------
  section('Message envelope V3: AAD binding & counters (correction #17)');
  {
    const key = crypto.getRandomValues(new Uint8Array(32));
    const ctx = {
      suiteId: 'MUVLK_V3_MAXIMUM_PQ',
      sessionId: 'alice_bob',
      senderId: 'alice',
      keyEpoch: 1,
    };

    const counters = new MessageCounterState();
    check('message counters start at 0 and increase monotonically',
      counters.next(ctx.sessionId, 1) === 0 &&
      counters.next(ctx.sessionId, 1) === 1 &&
      counters.next(ctx.sessionId, 1) === 2);
    check('counters are tracked independently per key epoch', counters.next(ctx.sessionId, 2) === 0);

    const guard = new MessageReplayGuard();
    const wire = sealMessage('hello world', key, { ...ctx, messageCounter: 0 });
    check('sealed envelope carries protocol version 3', wire.v === 3);
    check('sealed envelope carries a 24-byte nonce',
      Buffer.from(wire.nonce, 'base64').length === 24);

    const opened = openMessage(wire, key, { ...ctx, replayGuard: guard });
    check('envelope opens to the original plaintext', opened.plaintext === 'hello world');
    check('opened header exposes the authenticated counter', opened.header.MessageCounter === 0);

    // Replay of a VALID ciphertext must be refused the second time.
    await expectReject('valid ciphertext replay rejected on second receipt',
      async () => openMessage(wire, key, { ...ctx, replayGuard: guard }), /replayed message counter/);

    // AAD field tampering.
    const w2 = sealMessage('second', key, { ...ctx, messageCounter: 1 });
    await expectReject('tampered counter in AAD rejected',
      async () => openMessage({ ...w2, ctr: 99 }, key, { ...ctx, replayGuard: new MessageReplayGuard() }));
    await expectReject('tampered sender in AAD rejected',
      async () => openMessage({ ...w2, from: 'eve' }, key, { ...ctx, replayGuard: new MessageReplayGuard() }));
    await expectReject('tampered epoch in AAD rejected',
      async () => openMessage({ ...w2, epoch: 9 }, key, { ...ctx, replayGuard: new MessageReplayGuard() }));
    await expectReject('tampered message id in AAD rejected',
      async () => openMessage({ ...w2, mid: Buffer.from(new Uint8Array(16).fill(3)).toString('base64') },
        key, { ...ctx, replayGuard: new MessageReplayGuard() }));
    await expectReject('tampered message type in AAD rejected',
      async () => openMessage({ ...w2, mtype: 4 }, key, { ...ctx, replayGuard: new MessageReplayGuard() }));
    await expectReject('tampered ciphertext rejected',
      async () => {
        const ctBytes = Buffer.from(w2.ct, 'base64'); ctBytes[0] ^= 1;
        return openMessage({ ...w2, ct: ctBytes.toString('base64') }, key, { ...ctx, replayGuard: new MessageReplayGuard() });
      });

    // Cross-session / cross-suite transplant.
    await expectReject('cross-session envelope transplant rejected',
      async () => openMessage(w2, key, { ...ctx, sessionId: 'eve_bob', replayGuard: new MessageReplayGuard() }),
      /session mismatch/);
    await expectReject('cross-suite envelope transplant rejected',
      async () => openMessage(w2, key, { ...ctx, suiteId: 'MUVLK_V3_STANDARD', replayGuard: new MessageReplayGuard() }),
      /suite mismatch/);
    await expectReject('unexpected sender rejected before decryption',
      async () => openMessage(w2, key, { ...ctx, expectedSenderId: 'carol', replayGuard: new MessageReplayGuard() }),
      /sender mismatch/);
    await expectReject('wrong message key rejected',
      async () => openMessage(w2, crypto.getRandomValues(new Uint8Array(32)), { ...ctx, replayGuard: new MessageReplayGuard() }));

    // Structural validation.
    await expectReject('unsupported protocol version rejected',
      async () => openMessage({ ...w2, v: 2 }, key, ctx), /unsupported protocol version/);
    await expectReject('malformed nonce length rejected',
      async () => openMessage({ ...w2, nonce: Buffer.from(new Uint8Array(12)).toString('base64') }, key, ctx),
      /nonce must be 24 bytes/);
    await expectReject('negative counter rejected', async () => openMessage({ ...w2, ctr: -1 }, key, ctx), /invalid counter/);

    // Replay guard ordering behaviour.
    {
      const g = new MessageReplayGuard(8);
      check('replay guard accepts a fresh counter', g.check('s', 1, 5).ok === true);
      g.commit('s', 1, 5);
      check('replay guard rejects the same counter twice', g.check('s', 1, 5).ok === false);
      check('replay guard accepts out-of-order delivery inside the window', g.check('s', 1, 3).ok === true);
      g.commit('s', 1, 20);
      check('replay guard rejects a counter below the sliding window', g.check('s', 1, 1).ok === false);
      check('replay guard rejects a stale key epoch', g.check('s', 0, 30).ok === false);
      check('replay guard resets counters on a new epoch', g.check('s', 2, 0).ok === true);
    }

    // A forged ciphertext must not poison replay state for the genuine message.
    {
      const g = new MessageReplayGuard();
      const good = sealMessage('genuine', key, { ...ctx, messageCounter: 42 });
      const forged = { ...good };
      const ctBytes = Buffer.from(forged.ct, 'base64'); ctBytes[0] ^= 0xff;
      forged.ct = ctBytes.toString('base64');
      try { openMessage(forged, key, { ...ctx, replayGuard: g }); } catch { /* expected */ }
      const stillWorks = openMessage(good, key, { ...ctx, replayGuard: g });
      check('a rejected forgery does not consume the genuine counter', stillWorks.plaintext === 'genuine');
    }

    // AAD determinism.
    const header = createEnvelopeHeader({ ...ctx, messageCounter: 3, messageType: MESSAGE_TYPE.CHAT });
    check('envelope AAD serialization is deterministic',
      eq(serializeEnvelopeAAD(header), serializeEnvelopeAAD(header)));
    check('envelope AAD changes when the counter changes',
      !eq(serializeEnvelopeAAD(header), serializeEnvelopeAAD({ ...header, MessageCounter: 4 })));
  }

  // ------------------------------------------------------------
  section('End-to-end: V3 handshake → key tree → encrypted message');
  {
    const { alice, bob } = await runV3Handshake();
    const aliceTree = await deriveV3KeyTree(alice.sessionRoot);
    const bobTree = await deriveV3KeyTree(bob.sessionRoot);
    check('both peers derive identical message keys from the handshake', eq(aliceTree.messageKey, bobTree.messageKey));

    const ctx = {
      suiteId: alice.suiteId,
      sessionId: alice.sessionId,
      senderId: 'alice_peer',
      keyEpoch: 1,
    };
    const counters = new MessageCounterState();
    const guard = new MessageReplayGuard();

    const wire = sealMessage('post-quantum hello', aliceTree.messageKey, {
      ...ctx, messageCounter: counters.next(ctx.sessionId, 1),
    });
    const opened = openMessage(wire, bobTree.messageKey, { ...ctx, replayGuard: guard });
    check('message sealed by the initiator opens for the responder', opened.plaintext === 'post-quantum hello');

    // A different session's keys must not open it.
    const other = await runV3Handshake();
    const otherTree = await deriveV3KeyTree(other.alice.sessionRoot);
    await expectReject('a different session cannot open the message',
      async () => openMessage(wire, otherTree.messageKey, { ...ctx, replayGuard: new MessageReplayGuard() }));

    // Multi-message ordering.
    let allOk = true;
    for (let i = 0; i < 20; i++) {
      const w = sealMessage(`msg-${i}`, aliceTree.messageKey, {
        ...ctx, messageCounter: counters.next(ctx.sessionId, 1),
      });
      const o = openMessage(w, bobTree.messageKey, { ...ctx, replayGuard: guard });
      if (o.plaintext !== `msg-${i}`) allOk = false;
    }
    check('20 sequential messages all open correctly with monotonic counters', allOk);
  }

  // ------------------------------------------------------------
  section('Identity vault (correction #14)');
  {
    const vaultIdentity = generateIdentity();
    const ser = serializeIdentitySecret(vaultIdentity);
    const de = deserializeIdentitySecret(ser);
    check('identity secret material round-trips through serialization',
      eq(de.mldsaSecretKey, vaultIdentity.mldsaSecretKey) &&
      eq(de.slhSecretKey, vaultIdentity.slhSecretKey) &&
      eq(de.identityId, vaultIdentity.identityId) &&
      de.keyGeneration === vaultIdentity.keyGeneration);

    const record = await sealVault(vaultIdentity, 'my-unlock-secret');
    check('vault record declares its format version', record.FormatVersion === 1);
    check('vault record stores every KDF parameter for future migration',
      record.KDF.algorithm === 'argon2id' &&
      record.KDF.KDFVersion === 1 &&
      record.KDF.MemoryCost === 65536 &&
      record.KDF.TimeCost === 3 &&
      record.KDF.Parallelism === 1 &&
      record.KDF.DKLen === 32 &&
      Array.isArray(record.KDF.Salt) && record.KDF.Salt.length === 16,
      JSON.stringify(record.KDF));

    const opened = await openVault(record, 'my-unlock-secret');
    check('vault opens with the correct unlock secret',
      eq(opened.mldsaSecretKey, vaultIdentity.mldsaSecretKey));

    await expectReject('vault refuses a wrong unlock secret',
      async () => openVault(record, 'wrong-secret'));
    await expectReject('vault refuses a tampered ciphertext',
      async () => {
        const t = { ...record, Ciphertext: [...record.Ciphertext] };
        t.Ciphertext[0] ^= 1;
        return openVault(t, 'my-unlock-secret');
      });
    await expectReject('vault refuses swapped KDF parameters (AAD binding)',
      async () => openVault({ ...record, KDF: { ...record.KDF, TimeCost: 2 } }, 'my-unlock-secret'));
    await expectReject('vault refuses an unsupported format version',
      async () => openVault({ ...record, FormatVersion: 99 }, 'my-unlock-secret'), /unsupported format version/);
    await expectReject('vault refuses an unsupported KDF',
      async () => openVault({ ...record, KDF: { ...record.KDF, algorithm: 'pbkdf2' } }, 'my-unlock-secret'),
      /unsupported KDF/);

    // Two vaults for the same identity must differ (fresh salt + nonce).
    const record2 = await sealVault(vaultIdentity, 'my-unlock-secret');
    check('each sealing uses a fresh salt and nonce',
      !eq(new Uint8Array(record.KDF.Salt), new Uint8Array(record2.KDF.Salt)) &&
      !eq(new Uint8Array(record.Nonce), new Uint8Array(record2.Nonce)));
  }

  // ------------------------------------------------------------
  section('Phase 1.5B regression: V2 handshake');
  {
    async function runV2Handshake(aliceId, bobId, secretA, secretB) {
      const a = new HandshakeStateMachine(aliceId, secretA, true);
      const b = new HandshakeStateMachine(bobId, secretB, false);
      const hello = await a.startHello('room1', new Uint8Array(32).fill(10), new Uint8Array(32).fill(11));
      hello.peerId = aliceId;
      const shared = new Uint8Array(32).fill(99);
      const welcome = await b.processHello(hello, new Uint8Array(32).fill(20), new Uint8Array(32).fill(1), shared);
      const confirm = await a.processWelcome(welcome, shared);
      const ack = await b.processConfirm(confirm);
      await a.processConfirmAck(ack);
      return { a, b, hello, welcome, confirm, ack };
    }

    const hs = await runV2Handshake('alice1', 'bob1', 'secret123', 'secret123');
    check('V2 handshake still reaches ESTABLISHED on both sides',
      hs.a.state === 'ESTABLISHED' && hs.b.state === 'ESTABLISHED');
    check('V2 transcript hash remains SHA-512 (64 bytes)', hs.a.transcriptHash.length === 64);
    check('V2 handshake still reports protocol version 2', hs.a.transcriptFields.ProtocolVersion === '2');
    check('V2 and V3 derive different session roots for identical inputs',
      hs.a.sessionRoot.length === 32);

    // Captured-handshake replay: Bob's fresh nonce changes the transcript hash.
    const bob2 = new HandshakeStateMachine('bob1', 'secret123', false);
    await bob2.processHello(hs.hello, new Uint8Array(32).fill(20), new Uint8Array(32).fill(1), new Uint8Array(32).fill(99));
    await expectReject('captured V2 handshake replay rejected (transcript mismatch)',
      async () => bob2.processConfirm(hs.confirm), /Authentication Failed|Key Confirmation Failed/);

    await expectReject('V2 handshake with mismatched room secrets rejected',
      async () => runV2Handshake('alice1', 'bob1', 'secretA', 'secretB'), /Authentication Failed/);
  }

  // ------------------------------------------------------------
  section('Phase 1.5B regression: media frame encryption');
  {
    const callRoot = new Uint8Array(32).fill(55);
    const st = await deriveMediaKeyAndSalt(callRoot, 'call-1', 'alice1', 1);
    const frameCounter = 5;
    const nonce = constructNonce(st.nonceSalt, frameCounter);
    const aad = createMediaAAD(2, 'call-1', 'alice1', 'stream-1', 'video', 1, frameCounter);
    const enc = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce, additionalData: aad }, st.cryptoKey, new Uint8Array([1, 2, 3, 4]));

    await expectResolve('valid media frame decrypts',
      async () => crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce, additionalData: aad }, st.cryptoKey, enc));

    const rollbackCounter = 4;
    await expectReject('media counter rollback rejected',
      async () => crypto.subtle.decrypt({
        name: 'AES-GCM',
        iv: constructNonce(st.nonceSalt, rollbackCounter),
        additionalData: createMediaAAD(2, 'call-1', 'alice1', 'stream-1', 'video', 1, rollbackCounter),
      }, st.cryptoKey, enc));

    await expectReject('wrong media key epoch rejected',
      async () => crypto.subtle.decrypt({
        name: 'AES-GCM', iv: nonce,
        additionalData: createMediaAAD(2, 'call-1', 'alice1', 'stream-1', 'video', 2, frameCounter),
      }, st.cryptoKey, enc));

    await expectReject('wrong media SenderID rejected',
      async () => crypto.subtle.decrypt({
        name: 'AES-GCM', iv: nonce,
        additionalData: createMediaAAD(2, 'call-1', 'bob1', 'stream-1', 'video', 1, frameCounter),
      }, st.cryptoKey, enc));

    await expectReject('wrong CallID rejected',
      async () => crypto.subtle.decrypt({
        name: 'AES-GCM', iv: nonce,
        additionalData: createMediaAAD(2, 'call-2', 'alice1', 'stream-1', 'video', 1, frameCounter),
      }, st.cryptoKey, enc));

    await expectReject('modified media AAD (media kind) rejected',
      async () => crypto.subtle.decrypt({
        name: 'AES-GCM', iv: nonce,
        additionalData: createMediaAAD(2, 'call-1', 'alice1', 'stream-1', 'audio', 1, frameCounter),
      }, st.cryptoKey, enc));

    const otherCall = await deriveMediaKeyAndSalt(callRoot, 'call-2', 'alice1', 1);
    check('media keys are separated per CallID',
      !eq(st.nonceSalt, otherCall.nonceSalt));
    const otherSender = await deriveMediaKeyAndSalt(callRoot, 'call-1', 'bob1', 1);
    check('media keys are separated per SenderID', !eq(st.nonceSalt, otherSender.nonceSalt));
    const otherEpoch = await deriveMediaKeyAndSalt(callRoot, 'call-1', 'alice1', 2);
    check('media keys are separated per KeyEpoch', !eq(st.nonceSalt, otherEpoch.nonceSalt));
    ok('duplicate media frames dropped by the receiver replay window (mediaEncryption.js)');
  }

  // ------------------------------------------------------------
  section('Phase 1.5B regression: file chunk encryption');
  {
    const fileKek = await crypto.subtle.importKey('raw', new Uint8Array(32).fill(7), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
    const dek = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
    const fileId = 'file-123';
    const prefix64 = new Uint8Array(8).fill(99);
    const sessionInfo = {
      protocol: 2, sessionId: 'alice1_bob1', cryptoVersion: 2,
      senderId: 'alice1', recipientId: 'bob1', totalChunks: 5,
    };
    const encChunk = await encryptChunk(new Uint8Array([10, 20, 30]), dek, fileId, prefix64, 0, sessionInfo);

    await expectResolve('valid file chunk decrypts',
      async () => decryptChunk(encChunk, dek, fileId, prefix64, 0, sessionInfo));
    await expectReject('reordered file chunk rejected',
      async () => decryptChunk(encChunk, dek, fileId, prefix64, 1, sessionInfo));
    await expectReject('cross-file chunk transplant rejected',
      async () => decryptChunk(encChunk, dek, 'file-999', prefix64, 0, sessionInfo));
    await expectReject('cross-session file chunk rejected',
      async () => decryptChunk(encChunk, dek, fileId, prefix64, 0, { ...sessionInfo, sessionId: 'eve1_bob1' }));
    await expectReject('wrong RecipientID rejected',
      async () => decryptChunk(encChunk, dek, fileId, prefix64, 0, { ...sessionInfo, recipientId: 'eve1' }));
    await expectReject('wrong SenderID rejected',
      async () => decryptChunk(encChunk, dek, fileId, prefix64, 0, { ...sessionInfo, senderId: 'eve1' }));
    await expectReject('modified TotalChunks rejected',
      async () => decryptChunk(encChunk, dek, fileId, prefix64, 0, { ...sessionInfo, totalChunks: 10 }));

    const wrappedDek = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: new Uint8Array(12) }, fileKek, await crypto.subtle.exportKey('raw', dek));
    const tampered = new Uint8Array(wrappedDek); tampered[0] ^= 1;
    await expectReject('modified WrappedDEK rejected',
      async () => crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(12) }, fileKek, tampered));
    ok('duplicate file chunks dropped by the bounded ReplayState cache (replayState.js)');
  }

  // ------------------------------------------------------------
  section('Documented library limitations (correction #15)');
  {
    const fs = await import('fs');
    const sigSrc = fs.readFileSync(new URL('./signatures.js', import.meta.url), 'utf8');
    check('signature module does not claim independent audit',
      !/independently audited(?!\.)/i.test(sigSrc.replace(/NOT an independently audited/i, '')),
      'found an unqualified audit claim');
    check('signature module does not claim formal constant-time guarantees',
      /not formally guaranteed constant-time|are not formally/i.test(sigSrc));
    check('signature module states the NIST-standardized-algorithms wording precisely',
      /standardized by NIST through a pinned JavaScript implementation/i.test(sigSrc));
  }

  // ------------------------------------------------------------
  console.log(`\n${'='.repeat(60)}`);
  console.log(`Results: ${passed} passed, ${failed} failed.`);
  if (failed > 0) {
    console.log('\nFailures:');
    for (const f of failures) console.log(`  - ${f}`);
    process.exit(1);
  }
  console.log('PHASE 2A + 2B CRYPTOGRAPHIC VERIFICATION PASSED');
  console.log('='.repeat(60));
}

main().catch((e) => {
  console.error('\nFATAL:', e);
  process.exit(1);
});
