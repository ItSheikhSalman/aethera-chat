// ==============================================================================
// MUVLK PHASE 7 — DEEP ADVERSARIAL PARSER FUZZING SUITE  (REBUILT)
// Covers 100% of untrusted input parsers in MUVLK_UNTRUSTED_INPUT_PARSER_REGISTRY.md
//
// MZ-TQ-001 remediation. The previous harness was a TAUTOLOGY: `fuzzParser`
// counted EVERY caught exception as a "safe rejection", never incremented
// `unhandledCrashes`, and then asserted `unhandledCrashes === 0` — a check that
// could not fail. Its "18/18 PASSED / ZERO unhandled crashes / 100% verified"
// headline was therefore unearned, and silent-acceptance bugs (a parser
// returning normally on malformed input) were invisible.
//
// This rebuild records a real per-iteration OUTCOME taxonomy and lets the suite
// FAIL on the bug classes it claims to cover:
//   VALID_ACCEPT           parser accepted an input that is still valid (no-op mutation)
//   EXPECTED_REJECTION     parser rejected malformed input with a graceful fail-closed error
//   UNEXPECTED_ACCEPTANCE  parser returned normally on a CHANGED integrity-protected input  ← BUG
//   UNEXPECTED_EXCEPTION   parser crashed (TypeError/ReferenceError) instead of validating  ← BUG
//   TIMEOUT                a single parse exceeded the per-call wall-clock budget            ← BUG (DoS)
//   RESOURCE_LIMIT_FAILURE RangeError/allocation/out-of-memory/stack overflow               ← BUG (DoS)
// FAILURE outcomes = {UNEXPECTED_ACCEPTANCE, UNEXPECTED_EXCEPTION, TIMEOUT, RESOURCE_LIMIT_FAILURE}.
// The suite exits non-zero (and prints repro fixtures) if ANY target records ANY
// failure outcome. All headline counts are COMPUTED AT RUNTIME — nothing hardcoded.
//
// Per-target acceptance CONTRACT (opts.mode):
//   'authenticated' — baseline is protected by magic + fixed length + AEAD tag /
//                     checksum / signature. Property: any mutation that CHANGES the
//                     artifact MUST be rejected; a normal return on a changed artifact
//                     is UNEXPECTED_ACCEPTANCE. (All authenticated targets here reject
//                     by throwing, so return == acceptance.)
//   'structural'    — parser is a serializer / non-authenticated transform, or its
//                     accept/reject contract is return-value based and not asserted
//                     here. Property: BOUNDED execution and no crash. Accepting or
//                     gracefully throwing are both fine; only TIMEOUT /
//                     RESOURCE_LIMIT_FAILURE / a hard crash fail.
//
// NOTE (execution): this file is the corrected harness. Its PASS/FAIL verdict is
// only meaningful when actually executed (`node src/lib/crypto/production/
// test_adversarial_parsers_fuzz.mjs`). Capture its real outcomes in the §9 full
// run; do not quote a pass without one.
// ==============================================================================

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

// Import parsers from MUVLK subsystems
import { parseShareEnvelope } from './recovery.js';
import {
  createEnvelopeHeader,
  serializeEnvelopeForWire,
  parseEnvelopeFromWire,
  MESSAGE_TYPE,
} from './messageEnvelope.js';
import {
  sealMessage,
  openMessage,
} from './messageEncryption.js';
import {
  decodeTransportFrame,
  encodeTransportFrame,
  TransportFrameType,
  SignalingMessageType,
  VALID_SIGNALING_TYPES,
  REJECTED_APP_MESSAGE_SET,
  getSignalingSizeLimit,
} from '../../transport/transportTypes.js';
import {
  parseOuterHeader,
  decryptSignalingPayload,
  buildOuterHeader,
  serializeSignalingEnvelope,
  deserializeSignalingEnvelope,
  deriveSignalingKey,
  createSignalSession,
  encryptSignalingPayload,
} from '../../transport/signalingCrypto.js';
import { ManualSignaling } from '../../transport/manualSignaling.js';
import { SecureVault, InMemoryVaultStorage, VAULT_RECORD_TYPES } from './secureVault.js';
import { serializeTranscript, FIELD_ORDER_V3 } from './handshake.js';
import { serializeCompositeAAD } from './tripleRatchet.js';
import { RSDecoder, RSEncoder, BRAID_OBJECT_TYPE } from './erasureCoding.js';
import { SPQRState } from './sparsePQRatchet.js';
import { validateMigrationPath, OBJECT_TYPE } from './cryptoRegistry.js';

import {
  createEncryptedBackup,
  restoreEncryptedBackup,
} from './backupRestore.js';
import {
  SecurityAuditLog,
  verifyAuditLog,
  AUDIT_EVENT_TYPES,
} from './securityAuditLog.js';
import {
  generateIdentity,
  createIdentityCertificate,
  signCertificate,
  encodeSignedCertificate,
  decodeSignedCertificate,
  verifyCertificate,
} from './identity.js';
import {
  encryptExtreme100,
  decryptExtreme100,
  validateExtremeEnvelopeHeader,
} from './extreme100.js';
import {
  encryptChunk,
  decryptChunk,
} from './fileTransfer.js';

// ------------------------------------------------------------------------------
// Outcome taxonomy
// ------------------------------------------------------------------------------
const OUTCOME = {
  VALID_ACCEPT: 'VALID_ACCEPT',
  EXPECTED_REJECTION: 'EXPECTED_REJECTION',
  UNEXPECTED_ACCEPTANCE: 'UNEXPECTED_ACCEPTANCE',
  UNEXPECTED_EXCEPTION: 'UNEXPECTED_EXCEPTION',
  TIMEOUT: 'TIMEOUT',
  RESOURCE_LIMIT_FAILURE: 'RESOURCE_LIMIT_FAILURE',
};
const FAILURE_OUTCOMES = new Set([
  OUTCOME.UNEXPECTED_ACCEPTANCE,
  OUTCOME.UNEXPECTED_EXCEPTION,
  OUTCOME.TIMEOUT,
  OUTCOME.RESOURCE_LIMIT_FAILURE,
]);
const PER_CALL_TIME_BUDGET_MS = 2000; // bounded-execution ceiling per single parse

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_DIR = path.join(__dirname, 'fuzz_fixtures');

const registry = []; // one entry per target: { target, mode, iterations, baselineOk, tally, fixtures }

console.log('============================================================');
console.log('MUVLK PHASE 7 DEEP ADVERSARIAL PARSER FUZZING SUITE (REBUILT)');
console.log('============================================================\n');

// ------------------------------------------------------------------------------
// Deterministic PRNG (Mulberry32) — reproducible fixtures
// ------------------------------------------------------------------------------
const DETERMINISTIC_SEED = 0x5EED0709;
console.log(`Initialized Deterministic PRNG with Seed: 0x${DETERMINISTIC_SEED.toString(16).toUpperCase()}`);

function createRng(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = createRng(DETERMINISTIC_SEED);

function randInt(min, max) {
  return Math.floor(rng() * (max - min + 1)) + min;
}

function randBytes(len) {
  const b = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    b[i] = randInt(0, 255);
  }
  return b;
}

// ------------------------------------------------------------------------------
// Structured Mutator Framework
// ------------------------------------------------------------------------------
function mutateBuffer(buf) {
  const out = new Uint8Array(buf.length);
  out.set(buf);
  const mutationType = randInt(0, 7);

  switch (mutationType) {
    case 0: { // Flip random byte
      const idx = randInt(0, Math.max(0, out.length - 1));
      out[idx] ^= (1 << randInt(0, 7));
      break;
    }
    case 1: { // Truncate buffer
      const newLen = randInt(0, Math.max(0, out.length - 1));
      return out.slice(0, newLen);
    }
    case 2: { // Prepend / insert random garbage
      const extra = randBytes(randInt(1, 16));
      const res = new Uint8Array(out.length + extra.length);
      res.set(extra, 0);
      res.set(out, extra.length);
      return res;
    }
    case 3: { // Overwrite magic bytes with zeros
      for (let i = 0; i < Math.min(4, out.length); i++) out[i] = 0x00;
      break;
    }
    case 4: { // Overwrite magic bytes with 0xFF
      for (let i = 0; i < Math.min(4, out.length); i++) out[i] = 0xff;
      break;
    }
    case 5: { // Integer boundary corruption
      if (out.length >= 8) {
        const offset = randInt(0, out.length - 8);
        const extreme = [0x00, 0x01, 0x7f, 0x80, 0xff][randInt(0, 4)];
        for (let j = 0; j < 4; j++) out[offset + j] = extreme;
      }
      break;
    }
    case 6: { // Bit flips in trailing authentication tag / checksum
      if (out.length >= 16) {
        const tagIdx = out.length - randInt(1, 16);
        out[tagIdx] ^= 0x55;
      }
      break;
    }
    case 7: { // Swap two bytes
      if (out.length >= 2) {
        const i1 = randInt(0, out.length - 1);
        const i2 = randInt(0, out.length - 1);
        const tmp = out[i1];
        out[i1] = out[i2];
        out[i2] = tmp;
      }
      break;
    }
  }
  return out;
}

// Produce a mutated parser input from a valid baseline, plus a comparable
// `artifact` used to decide whether the mutation was a semantic no-op.
function mutate(valid) {
  if (typeof valid === 'string') {
    const b = new TextEncoder().encode(valid);
    const mutatedStr = new TextDecoder().decode(mutateBuffer(b));
    return { mutated: mutatedStr, artifact: mutatedStr };
  }
  if (valid instanceof Uint8Array) {
    const m = mutateBuffer(valid);
    return { mutated: m, artifact: m };
  }
  if (typeof valid === 'object' && valid !== null) {
    const str = JSON.stringify(valid);
    const mutatedBytes = mutateBuffer(new TextEncoder().encode(str));
    try {
      const obj = JSON.parse(new TextDecoder().decode(mutatedBytes));
      return { mutated: obj, artifact: obj };
    } catch (_) {
      return { mutated: mutatedBytes, artifact: mutatedBytes };
    }
  }
  return { mutated: valid, artifact: valid };
}

function sameArtifact(a, b) {
  if (a instanceof Uint8Array && b instanceof Uint8Array) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }
  if (typeof a === 'string' && typeof b === 'string') return a === b;
  try { return JSON.stringify(a) === JSON.stringify(b); } catch (_) { return false; }
}

// Distinguish a graceful fail-closed rejection from a genuine parser crash /
// resource exhaustion. A well-behaved parser rejects malformed input with a
// descriptive Error; a raw TypeError/ReferenceError means it dereferenced
// garbage instead of validating.
function classifyThrow(err) {
  const name = err && err.name;
  const msg = String((err && err.message) || err || '');
  if (err instanceof RangeError ||
      /invalid (array|typed array) length|allocation failed|out of memory|call stack|heap/i.test(msg)) {
    return OUTCOME.RESOURCE_LIMIT_FAILURE;
  }
  if (name === 'TypeError' || name === 'ReferenceError') {
    return OUTCOME.UNEXPECTED_EXCEPTION;
  }
  return OUTCOME.EXPECTED_REJECTION; // graceful, fail-closed
}

function saveFixture(targetName, iter, mutated, outcome, err) {
  try {
    if (!fs.existsSync(FIXTURE_DIR)) fs.mkdirSync(FIXTURE_DIR, { recursive: true });
    const safe = targetName.replace(/[^A-Za-z0-9_-]/g, '_');
    const base = `${safe}__${outcome}__iter${iter}`;
    let payload;
    if (mutated instanceof Uint8Array) payload = Buffer.from(mutated);
    else if (typeof mutated === 'string') payload = Buffer.from(mutated, 'utf8');
    else payload = Buffer.from(JSON.stringify(mutated) ?? 'null', 'utf8');
    const file = path.join(FIXTURE_DIR, base + '.bin');
    fs.writeFileSync(file, payload);
    if (err) {
      fs.writeFileSync(path.join(FIXTURE_DIR, base + '.err.txt'),
        `${err.name || 'Error'}: ${err.message || err}\n${err.stack || ''}`);
    }
    return path.basename(file);
  } catch (_) {
    return `(fixture write failed for ${targetName} iter ${iter})`;
  }
}

// ------------------------------------------------------------------------------
// Fuzz Runner Harness (real outcome taxonomy)
// ------------------------------------------------------------------------------
async function fuzzParser(targetName, baselineGenerator, parserFn, iterations = 150, opts = {}) {
  const mode = opts.mode || 'authenticated';
  const tally = {
    VALID_ACCEPT: 0, EXPECTED_REJECTION: 0, UNEXPECTED_ACCEPTANCE: 0,
    UNEXPECTED_EXCEPTION: 0, TIMEOUT: 0, RESOURCE_LIMIT_FAILURE: 0,
  };
  const fixtures = [];

  // Baseline sanity: the unmutated valid input should be accepted. Recorded (not
  // itself a security failure) so an authenticated-contract can be interpreted.
  let baselineOk = null;
  try {
    const base = await baselineGenerator();
    await parserFn(base);
    baselineOk = true;
  } catch (e) {
    baselineOk = false;
  }

  for (let i = 0; i < iterations; i++) {
    const valid = await baselineGenerator();
    const { mutated, artifact } = mutate(valid);
    const noop = sameArtifact(artifact, valid);

    let threw = null;
    const t0 = Date.now();
    try {
      await parserFn(mutated);
    } catch (err) {
      threw = err;
    }
    const elapsed = Date.now() - t0;

    let outcome;
    if (threw) {
      outcome = classifyThrow(threw);
    } else if (elapsed > PER_CALL_TIME_BUDGET_MS) {
      // completed, but not within the bounded-execution budget
      outcome = OUTCOME.TIMEOUT;
    } else if (mode === 'authenticated') {
      // Returned normally. For an integrity-protected format any CHANGED artifact
      // must have been rejected; a normal return means silent acceptance.
      outcome = noop ? OUTCOME.VALID_ACCEPT : OUTCOME.UNEXPECTED_ACCEPTANCE;
    } else {
      // structural: accepting a transform is fine; property is bounded/no-crash.
      outcome = OUTCOME.VALID_ACCEPT;
    }

    // A slow-but-successful call in structural mode is still a TIMEOUT (DoS) signal.
    if (!threw && elapsed > PER_CALL_TIME_BUDGET_MS) outcome = OUTCOME.TIMEOUT;

    tally[outcome]++;
    if (FAILURE_OUTCOMES.has(outcome) && fixtures.length < 5) {
      fixtures.push({ file: saveFixture(targetName, i, mutated, outcome, threw), outcome });
    }
  }

  const failures = FAILURE_OUTCOMES2Count(tally);
  registry.push({ target: targetName, mode, iterations, baselineOk, tally, fixtures, failures });

  const flag = failures > 0 ? 'FAIL' : 'ok';
  console.log(
    `  [${flag}] ${targetName} [${mode}] — ` +
    `valid_accept=${tally.VALID_ACCEPT} expected_reject=${tally.EXPECTED_REJECTION} ` +
    `UNEXPECTED_ACCEPT=${tally.UNEXPECTED_ACCEPTANCE} UNEXPECTED_EXC=${tally.UNEXPECTED_EXCEPTION} ` +
    `timeout=${tally.TIMEOUT} resource=${tally.RESOURCE_LIMIT_FAILURE} ` +
    `(baselineAccepted=${baselineOk})`
  );
}

function FAILURE_OUTCOMES2Count(tally) {
  return tally.UNEXPECTED_ACCEPTANCE + tally.UNEXPECTED_EXCEPTION + tally.TIMEOUT + tally.RESOURCE_LIMIT_FAILURE;
}

// ------------------------------------------------------------------------------
// Target 1: MREC Recovery Share Envelope Parser
// (structural: recovery is feature-disabled per MZ-P2-001, so parseShareEnvelope
//  may reject ALL inputs incl. baseline; acceptance-contract not asserted here.)
// ------------------------------------------------------------------------------
console.log('Fuzzing Target 1: RecoveryShareEnvelopeParser (recovery.js)...');
const baselineMrec = () => {
  const header = new Uint8Array(41);
  header.set([0x4d, 0x52, 0x45, 0x43], 0);
  new DataView(header.buffer).setUint16(4, 1, false);
  header.set(randBytes(16), 6);
  header[22] = 1;
  header[23] = 1;
  header[24] = 3;
  header[25] = 5;
  new DataView(header.buffer).setBigUint64(26, BigInt(Date.now()), false);
  new DataView(header.buffer).setUint16(34, 3, false);
  header[36] = 0;
  new DataView(header.buffer).setUint32(37, 32, false);
  const payload = randBytes(32);
  const envelope = new Uint8Array(41 + 32 + 32);
  envelope.set(header, 0);
  envelope.set(payload, 41);
  const checksum = crypto.createHash('sha3-256').update(envelope.slice(0, 41 + 32)).digest();
  envelope.set(checksum, 73);
  return envelope;
};
await fuzzParser('RecoveryShareEnvelopeParser', baselineMrec, (buf) => parseShareEnvelope(buf), 200, { mode: 'structural' });

// ------------------------------------------------------------------------------
// Target 2: Wire Message Envelope Parser  (authenticated: full AEAD open)
// The earlier harness drove only parseEnvelopeFromWire — a STRUCTURAL decode that
// deliberately does not authenticate — over a fabricated random-bytes payload, so
// every well-formed mutation was silently "accepted" (50 UNEXPECTED_ACCEPTANCE)
// though nothing verified an integrity tag. The registry classifies this boundary
// as authenticated; authentication is realized by openMessage(), which binds
// every header field into the AEAD AAD and verifies the Poly1305 tag over the
// ciphertext. Drive the real seal→open pipeline so any CHANGED artifact must fail
// the tag (mirrors passing authenticated targets 6/9/10). No replayGuard is
// supplied, so repeated opens at the fixed counter carry no cross-iteration state.
// ------------------------------------------------------------------------------
console.log('\nFuzzing Target 2: MessageEnvelopeParser (messageEnvelope.js)...');
const msgKey = new Uint8Array(32).fill(0x2b);
const msgCtx = {
  suiteId: 'MUVLK-HYBRID-PQ-V3',
  sessionId: 'session_fuzz_test_001',
  senderId: 'peer_alice_12345',
  keyEpoch: 1,
  messageCounter: 42,
  messageType: MESSAGE_TYPE.CHAT,
};
const baselineEnvelope = () => sealMessage('Fuzz envelope authenticated payload', msgKey, msgCtx);
await fuzzParser(
  'MessageEnvelopeParser',
  baselineEnvelope,
  (wire) => openMessage(wire, msgKey, { suiteId: msgCtx.suiteId, sessionId: msgCtx.sessionId }),
  200,
  { mode: 'authenticated' }
);

// ------------------------------------------------------------------------------
// Target 3: Transport Frame V2 Parser  (structural: bounded framing, no MAC)
// decodeTransportFrame validates only the fixed transport framing (magic, type,
// counter, fragment fields, declared vs. actual length) and returns an OPAQUE
// payload; it holds no key and computes no MAC, so it neither can nor should
// reject a byte-level change inside that payload. End-to-end authentication of a
// CHAT_ENVELOPE payload is realized one layer up by openMessage (Target 2). The
// property asserted here is the registry §3.2/§3.3 requirement: bounded,
// crash-free framing that fails closed with a typed error — never a DoS or a raw
// dereference. (Previously mislabeled authenticated → 129 UNEXPECTED_ACCEPTANCE
// charged against a parser that authenticates nothing.)
// ------------------------------------------------------------------------------
console.log('\nFuzzing Target 3: TransportFrameParser (transportTypes.js)...');
const baselineV2Frame = () => {
  return encodeTransportFrame(
    TransportFrameType.CHAT_ENVELOPE,
    1001n,
    0,
    1,
    randBytes(128),
    randBytes(16)
  );
};
await fuzzParser('TransportFrameParser (V2)', baselineV2Frame, (buf) => decodeTransportFrame(buf), 250, { mode: 'structural' });

// ------------------------------------------------------------------------------
// Target 4: Signaling Outer Header Parser  (structural: keyless fixed-width parse)
// parseOuterHeader is a keyless, fixed-width 122-byte decoder. It enforces the
// exact canonical length (§3.3) and slices fields; it holds no key and verifies
// no tag, so it cannot detect that a byte inside a correctly-sized header changed.
// The header's integrity IS enforced — it is bound verbatim as the AEAD AAD, and
// any mutation is caught when decryptSignalingPayload verifies the tag (Target 17).
// Here the asserted property is bounded, crash-free, exact-length parsing that
// fails closed with a typed error. (Previously mislabeled authenticated → 192
// UNEXPECTED_ACCEPTANCE charged against a keyless structural parser.)
// ------------------------------------------------------------------------------
console.log('\nFuzzing Target 4: SignalingOuterHeaderParser (signalingCrypto.js)...');
const baselineOuterHeader = () => {
  return buildOuterHeader({
    protocolVersion: 3,
    signalingVersion: 1,
    rendezvousId: randBytes(32),
    senderTransportPeerId: randBytes(16),
    recipientTransportPeerId: randBytes(16),
    messageType: SignalingMessageType.OFFER,
    signalSessionId: randBytes(16),
    sessionNoncePrefix: randBytes(16),
    sequenceNumber: 105n,
    expiry: Date.now() + 60000,
    ciphertextLength: 256,
  });
};
await fuzzParser('SignalingOuterHeaderParser', baselineOuterHeader, (buf) => parseOuterHeader(buf), 250, { mode: 'structural' });

// ------------------------------------------------------------------------------
// Target 5: Manual Signaling Bundle Parser  (structural: keyless plaintext bundle)
// The manual copy-paste signaling flow is the out-of-band fallback: with no
// manualSignalKey configured (the default construction used here) _createBundle
// emits a PLAINTEXT bundle and _validateBundle performs only structural checks
// (magic, type, expiry, replay id, SDP shape) — there is no shared secret and no
// MAC, so it cannot reject a byte-level content change. Integrity in this mode is
// supplied by the human transfer channel plus the DTLS-fingerprint check on the
// carried SDP downstream, not by this parser. Property asserted: bounded, crash-
// free, fail-closed structural validation. (Previously mislabeled authenticated →
// 10 UNEXPECTED_ACCEPTANCE against a keyless plaintext validator.)
// ------------------------------------------------------------------------------
console.log('\nFuzzing Target 5: ManualSignalingBundleParser (manualSignaling.js)...');
const manual = new ManualSignaling();
const baselineManualBundle = () => {
  const mockSdp = { type: 'offer', sdp: 'v=0\r\no=- 12345 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n' };
  const bundle = manual._createBundle('offer', mockSdp);
  return manual._encodeBundle(bundle);
};
await fuzzParser('ManualSignalingBundleParser', baselineManualBundle, (b64) => {
  const decoded = manual._decodeBundle(b64);
  manual._validateBundle(decoded, 'offer');
}, 200, { mode: 'structural' });

// ------------------------------------------------------------------------------
// Target 6: Encrypted Backup Package Restore Pipeline Parser (AEAD)
// ------------------------------------------------------------------------------
console.log('\nFuzzing Target 6: BackupPackageParser (backupRestore.js)...');
const sourceStorage = new InMemoryVaultStorage();
const sourceVault = new SecureVault({ storageAdapter: sourceStorage });
await sourceVault.initialize({ passphrase: 'VaultPassphrase-2026!' });
const sourceAudit = new SecurityAuditLog();
await sourceAudit.appendEvent(AUDIT_EVENT_TYPES.VAULT_CREATED, { status: 'OK' });

const backupPassphrase = 'TestPassphrase-2026!';
const baselineBackupBytes = await createEncryptedBackup({
  vault: sourceVault,
  auditLog: sourceAudit,
  identityCertificate: { certVersion: 1, identityId: 'alice-id' },
  passphrase: backupPassphrase,
});

await fuzzParser(
  'BackupPackageParser',
  () => baselineBackupBytes,
  async (buf) => {
    await restoreEncryptedBackup({
      backupBytes: buf,
      passphrase: backupPassphrase,
      targetVault: null,
    });
  },
  100,
  { mode: 'authenticated' }
);

// ------------------------------------------------------------------------------
// Target 7: Security Audit Log Entry Parser
// (structural: verifyAuditLog signals validity by RETURN VALUE, not throw; the
//  bounded/no-crash property is asserted here.)
// ------------------------------------------------------------------------------
console.log('\nFuzzing Target 7: SecurityAuditLogParser (securityAuditLog.js)...');
const baselineAuditEntries = () => {
  return sourceAudit.entries;
};
await fuzzParser(
  'SecurityAuditLogParser',
  baselineAuditEntries,
  async (entries) => {
    await verifyAuditLog(entries, sourceAudit.checkpoints);
  },
  150,
  { mode: 'structural' }
);

// ------------------------------------------------------------------------------
// Target 8: Identity Certificate Parser  (authenticated: ML-DSA signature verify)
// decodeSignedCertificate alone is a STRUCTURAL framing decoder: it splits the
// length-prefixed cert / signature / checkpoint sections but verifies no
// signature, so a mutation confined to the signed body or the signature bytes
// decodes "successfully" (the earlier harness counted 88 such UNEXPECTED_
// ACCEPTANCE). Authentication of this artifact is the ML-DSA-87 signature over the
// serialized certificate, checked by verifyCertificate — which reports validity by
// RETURN VALUE ({valid:false, reason}) rather than throwing. Drive decode →
// verify and convert an invalid verdict into a fail-closed throw so a CHANGED
// certificate is a rejection, mirroring the passing authenticated targets.
// ------------------------------------------------------------------------------
console.log('\nFuzzing Target 8: IdentityCertificateParser (identity.js)...');
const id = generateIdentity();
const cert = createIdentityCertificate(id);
const signed = signCertificate(cert, id.mldsaSecretKey);
const baselineCertBytes = encodeSignedCertificate(signed);

await fuzzParser(
  'IdentityCertificateParser',
  () => baselineCertBytes,
  (buf) => {
    const decoded = decodeSignedCertificate(buf);
    const result = verifyCertificate(decoded);
    if (!result.valid) {
      throw new Error(`cert verification failed: ${result.reason}`);
    }
  },
  200,
  { mode: 'authenticated' }
);

// ------------------------------------------------------------------------------
// Target 9: Extreme100 Envelope Parser (layered AEAD)
// ------------------------------------------------------------------------------
console.log('\nFuzzing Target 9: Extreme100EnvelopeParser (extreme100.js)...');
const baseKey = randBytes(32);
const extOptions = { sessionId: 's1', senderId: 'a1', recipientId: 'b1' };
const baselineExtreme = async () => {
  return await encryptExtreme100(new TextEncoder().encode('Fuzz extreme message'), baseKey, extOptions);
};
await fuzzParser(
  'Extreme100EnvelopeParser',
  baselineExtreme,
  async (buf) => {
    await decryptExtreme100(buf, baseKey, extOptions);
  },
  60,
  { mode: 'authenticated' }
);

// ------------------------------------------------------------------------------
// Target 10: FileTransfer Chunk Frame Parser (AES-GCM)
// ------------------------------------------------------------------------------
console.log('\nFuzzing Target 10: FileTransferChunkParser (fileTransfer.js)...');
const rawKey = randBytes(32);
const dek = await crypto.subtle.importKey(
  'raw',
  rawKey,
  { name: 'AES-GCM' },
  false,
  ['encrypt', 'decrypt']
);
const fileId = 'file_fuzz_01';
const prefix64 = randBytes(8);
const sessionInfo = {
  protocol: 1,
  sessionId: 'session_fuzz_ft',
  senderId: 'sender_01',
  recipientId: 'recipient_01',
  totalChunks: 1,
  cryptoVersion: 1,
};
const baselineFileChunk = async () => {
  const enc = await encryptChunk(randBytes(64), dek, fileId, prefix64, 0, sessionInfo);
  return new Uint8Array(enc);
};
await fuzzParser(
  'FileTransferChunkParser',
  baselineFileChunk,
  async (buf) => {
    await decryptChunk(buf, dek, fileId, prefix64, 0, sessionInfo);
  },
  150,
  { mode: 'authenticated' }
);

// ------------------------------------------------------------------------------
// Target 11: Handshake Frame & Transcript Parser
// (structural: serializeTranscript is a pure serializer with no integrity gate.)
// ------------------------------------------------------------------------------
console.log('\nFuzzing Target 11: HandshakeFrameParser (handshake.js)...');
const baselineHandshake = () => {
  return {
    ProtocolVersion: '3',
    SelectedSuiteID: 'MUVLK-HYBRID-PQ-V3',
    SecurityFloor: 'MUVLK-HYBRID-PQ-V3',
    OfferedSuites: ['MUVLK-HYBRID-PQ-V3'],
    RoomID: 'room_fuzz_handshake',
    SessionID: 'session_fuzz_hs',
    InitiatorPeerID: 'peer_init_01',
    ResponderPeerID: 'peer_resp_01',
    InitiatorNonce: randBytes(32),
    ResponderNonce: randBytes(32),
    InitiatorClassicalKey: randBytes(32),
    ResponderClassicalKey: randBytes(32),
    InitiatorPQKey: randBytes(1184),
    ResponderPQCiphertext: randBytes(1088),
    InitiatorIdentityKeyHash: randBytes(64),
    ResponderIdentityKeyHash: randBytes(64),
  };
};
await fuzzParser('HandshakeFrameParser', baselineHandshake, (fields) => {
  serializeTranscript(fields, FIELD_ORDER_V3);
}, 200, { mode: 'structural' });

// ------------------------------------------------------------------------------
// Target 12: Triple Ratchet Composite Header Parser
// (structural: serializeCompositeAAD is a pure AAD serializer, not an
//  authenticator; the property is bounded, crash-free, fail-closed serialization.)
// The baseline now uses the REAL send-header contract emitted by ratchetSendKey()
// / sckaRatchetSendKey(): ecHeader = { generation, N, PN, dhPublic:32B }, spqrHeader
// = { epoch, N, PN }. The earlier baseline used wrong field names (dh instead of
// dhPublic, and no generation), so EVERY call — the baseline included — raw-crashed
// with a TypeError (200 UNEXPECTED_EXCEPTION, baselineAccepted=false), i.e. the
// harness was measuring its own broken fixture, not the parser. serializeCompositeAAD
// now fails closed with a TYPED error on malformed shape (§3.2); because mutate()
// JSON-round-trips the object (turning the dhPublic Uint8Array into a plain
// object), each mutated header is a graceful EXPECTED_REJECTION rather than a raw
// dereference.
// ------------------------------------------------------------------------------
console.log('\nFuzzing Target 12: TripleRatchetHeaderParser (tripleRatchet.js)...');
const baselineTrHeader = () => {
  return {
    sessionId: 'session_tr_fuzz',
    suiteId: 'MUVLK_V3_STANDARD',
    protocolVersion: 3,
    ecHeader: {
      generation: randInt(0, 100),
      N: randInt(0, 100),
      PN: randInt(0, 100),
      dhPublic: randBytes(32),
    },
    spqrHeader: {
      epoch: randInt(1, 10),
      N: randInt(0, 100),
      PN: randInt(0, 100),
    },
  };
};
await fuzzParser('TripleRatchetHeaderParser', baselineTrHeader, (hdr) => {
  serializeCompositeAAD(hdr);
}, 200, { mode: 'structural' });

// ------------------------------------------------------------------------------
// Target 13: ML-KEM Braid Erasure-Coded Frame Parser
// (structural: decoder may accept partial chunks; property is bounded/no-crash.)
// ------------------------------------------------------------------------------
console.log('\nFuzzing Target 13: MLKEMBraidFrameParser (erasureCoding.js & mlkemBraid.js)...');
const braidPayload = randBytes(256);
const braidEncoder = new RSEncoder(braidPayload, 64, { epoch: 1, objectType: BRAID_OBJECT_TYPE.HDR });
const baselineBraidChunk = () => {
  return braidEncoder.nextChunk();
};
await fuzzParser('MLKEMBraidFrameParser', baselineBraidChunk, (chunkBytes) => {
  const decoder = new RSDecoder(256, { chunkSize: 64, epoch: 1, objectType: BRAID_OBJECT_TYPE.HDR });
  decoder.addChunk(chunkBytes);
}, 200, { mode: 'structural' });

// ------------------------------------------------------------------------------
// Target 14: SPQR Header Parser
// (structural: bounded-work property — the large-skip cap is asserted in
//  test_ratchet_skip_bounds/spqr suites; here we assert no crash / no DoS.)
// ------------------------------------------------------------------------------
console.log('\nFuzzing Target 14: SPQRFrameParser (sparsePQRatchet.js)...');
const baselineSpqrHeader = () => {
  return {
    epoch: randInt(0, 5),
    N: randInt(0, 50),
    PN: randInt(0, 50),
  };
};
const spqrState = new SPQRState('fuzz_spqr_session', 'ML-KEM-768');
spqrState.init(randBytes(32));
await fuzzParser('SPQRFrameParser', baselineSpqrHeader, (hdr) => {
  spqrState.sckaRatchetReceiveKey(hdr);
}, 150, { mode: 'structural' });

// ------------------------------------------------------------------------------
// Target 15: Vault Record Parser (AEAD record)  (authenticated: XChaCha20-Poly1305)
// The baseline is the record CIPHERTEXT (a Uint8Array), so mutate() performs
// type-preserving byte mutation and the property under test is the AEAD tag / AAD
// binding — the actual authenticator — exactly as the passing authenticated
// targets 6/9/10. The parser re-wraps the mutated ciphertext into an otherwise
// well-typed record so a tampered byte reaches getRecord's XChaCha20-Poly1305 open
// and fails the tag with a graceful, typed error. (The earlier baseline mutated the
// whole record OBJECT through a JSON round-trip, which only ever exercised the
// malformed-SHAPE path — a raw TypeError, 20 UNEXPECTED_EXCEPTION — and never the
// cryptographic tag. Malformed-record-shape rejection is now a fail-closed typed
// guard at the top of getRecord, exercised independently.)
// ------------------------------------------------------------------------------
console.log('\nFuzzing Target 15: VaultRecordParser (secureVault.js)...');
const vStorage = new InMemoryVaultStorage();
const vVault = new SecureVault({ storageAdapter: vStorage });
await vVault.initialize({ passphrase: 'VaultRecordFuzz2026!' });
const recIdHex = await vVault.putRecord(
  VAULT_RECORD_TYPES.IDENTITY_MATERIAL,
  randBytes(128)
);
const rawRec = vVault.records.get(recIdHex);
const baselineVaultRecord = () => new Uint8Array(rawRec.ciphertext);
await fuzzParser('VaultRecordParser', baselineVaultRecord, async (ctBytes) => {
  // Rebuild a well-typed record around the (possibly mutated) ciphertext so the
  // AEAD tag over the canonical record AAD is the property under test; all other
  // fields are cloned from the genuine record and left correctly typed.
  const rec = {
    ...rawRec,
    recordId: new Uint8Array(rawRec.recordId),
    recordSalt: new Uint8Array(rawRec.recordSalt),
    nonce: new Uint8Array(rawRec.nonce),
    ciphertext: ctBytes,
  };
  vVault.records.set(recIdHex, rec);
  await vVault.getRecord(recIdHex);
}, 150, { mode: 'authenticated' });

// ------------------------------------------------------------------------------
// Target 16: Crypto Migration Manifest & Path Parser
// (structural: validateMigrationPath signals by return value; bounded/no-crash.)
// ------------------------------------------------------------------------------
console.log('\nFuzzing Target 16: CryptoMigrationManifestParser (cryptoMigration.js)...');
const baselineMigrationParams = () => {
  return {
    objectType: OBJECT_TYPE.VAULT_RECORD,
    fromVersion: randInt(1, 3),
    toVersion: randInt(1, 3),
  };
};
await fuzzParser('CryptoMigrationManifestParser', baselineMigrationParams, (params) => {
  validateMigrationPath(params.objectType, params.fromVersion, params.toVersion);
}, 150, { mode: 'structural' });

// ------------------------------------------------------------------------------
// Target 17: Signaling Wire-Format Envelope Parser  (authenticated: AEAD w/ AAD)
// The earlier harness deserialized the envelope and ran only parseOuterHeader — a
// keyless structural parse (see Target 4) — over a fabricated random-bytes
// ciphertext, so any mutation outside the 122-byte header was silently accepted
// (101 UNEXPECTED_ACCEPTANCE). Authentication of a signaling envelope is the
// XChaCha20-Poly1305 tag with the canonical outer header bound VERBATIM as AAD.
// Drive the real encrypt→serialize baseline and, in the parser, deserialize and
// decryptSignalingPayload with the genuine derived key: any changed header byte
// (AAD), nonce, or ciphertext byte now fails the deterministic-nonce check or the
// tag and is rejected. A fresh session per baseline keeps the sequence at 0 so the
// transmitted nonce matches the header-derived expected nonce for the clean case.
// ------------------------------------------------------------------------------
console.log('\nFuzzing Target 17: SignalingEnvelopeParser (signalingCrypto.js)...');
const sigRoomSecret = new Uint8Array(32).fill(0x5a); // >= MIN_ROOM_AUTH_SECRET_BYTES
const sigRendezvous = new Uint8Array(32).fill(0x3c);
const sigKey = deriveSignalingKey(sigRoomSecret, sigRendezvous);
const baselineSigEnv = () => {
  const session = createSignalSession();
  const headerFields = {
    protocolVersion: 3,
    signalingVersion: 1,
    rendezvousId: sigRendezvous,
    senderTransportPeerId: randBytes(16),
    recipientTransportPeerId: randBytes(16),
    messageType: SignalingMessageType.OFFER,
    signalSessionId: session.signalSessionId,
    expiry: Date.now() + 60000,
  };
  const { outerHeader, nonce, ciphertext } = encryptSignalingPayload(randBytes(64), sigKey, headerFields, session);
  return serializeSignalingEnvelope(outerHeader, nonce, ciphertext);
};
await fuzzParser('SignalingEnvelopeParser', baselineSigEnv, (buf) => {
  const deser = deserializeSignalingEnvelope(buf);
  decryptSignalingPayload(deser.ciphertext, sigKey, deser.outerHeader, deser.nonce);
}, 200, { mode: 'authenticated' });

// ------------------------------------------------------------------------------
// Target 18: Signaling Protocol Message Parser
// (structural: explicit accept/reject logic; both are valid outcomes.)
// ------------------------------------------------------------------------------
console.log('\nFuzzing Target 18: SignalingProtocolMessageParser (transportTypes.js & auth.js)...');
const baselineProtocolMsg = () => {
  const types = Array.from(VALID_SIGNALING_TYPES);
  const selectedType = types[randInt(0, types.length - 1)];
  return {
    type: selectedType,
    rendezvousId: randBytes(32).toString(),
    peerId: randBytes(16).toString(),
    data: 'fuzz-control-data',
  };
};
await fuzzParser('SignalingProtocolMessageParser', baselineProtocolMsg, (msg) => {
  if (typeof msg !== 'object' || msg === null) throw new Error('Invalid message shape');
  if (REJECTED_APP_MESSAGE_SET.has(msg.type)) {
    throw new Error(`Application message ${msg.type} rejected`);
  }
  if (!VALID_SIGNALING_TYPES.has(msg.type)) {
    throw new Error(`Unknown type ${msg.type}`);
  }
  const limit = getSignalingSizeLimit(msg.type);
  const len = JSON.stringify(msg).length;
  if (len > limit) {
    throw new Error(`Oversized payload for ${msg.type}`);
  }
}, 200, { mode: 'structural' });

// ------------------------------------------------------------------------------
// Aggregate report — all counts computed at runtime, nothing hardcoded.
// ------------------------------------------------------------------------------
let totalIterations = 0;
let totalUnexpectedAccept = 0;
let totalUnexpectedExc = 0;
let totalTimeout = 0;
let totalResource = 0;
let failingTargets = 0;

console.log('\n============================================================');
console.log('ADVERSARIAL PARSER FUZZING — OUTCOME REPORT');
console.log('============================================================');
for (const r of registry) {
  totalIterations += r.iterations;
  totalUnexpectedAccept += r.tally.UNEXPECTED_ACCEPTANCE;
  totalUnexpectedExc += r.tally.UNEXPECTED_EXCEPTION;
  totalTimeout += r.tally.TIMEOUT;
  totalResource += r.tally.RESOURCE_LIMIT_FAILURE;
  if (r.failures > 0) {
    failingTargets++;
    console.log(`  FAIL  ${r.target} [${r.mode}] — failures=${r.failures}`);
    for (const f of r.fixtures) {
      console.log(`        repro fixture: fuzz_fixtures/${f.file} (${f.outcome})`);
    }
  }
}

const totalFailures = totalUnexpectedAccept + totalUnexpectedExc + totalTimeout + totalResource;

console.log('------------------------------------------------------------');
console.log(`Targets fuzzed              : ${registry.length}`);
console.log(`Total mutation iterations   : ${totalIterations}`);
console.log(`UNEXPECTED_ACCEPTANCE       : ${totalUnexpectedAccept}`);
console.log(`UNEXPECTED_EXCEPTION        : ${totalUnexpectedExc}`);
console.log(`TIMEOUT                     : ${totalTimeout}`);
console.log(`RESOURCE_LIMIT_FAILURE      : ${totalResource}`);
console.log(`Failing targets             : ${failingTargets}`);
console.log('============================================================\n');

if (totalFailures > 0) {
  console.error(
    `FUZZ GATE FAILED: ${totalFailures} failure outcome(s) across ${failingTargets} target(s). ` +
    `Repro fixtures written to ${FIXTURE_DIR}.`
  );
  process.exit(1);
} else {
  console.log(
    `PASS: no UNEXPECTED_ACCEPTANCE / UNEXPECTED_EXCEPTION / TIMEOUT / RESOURCE_LIMIT_FAILURE ` +
    `across ${totalIterations} structured mutations over ${registry.length} parsers.`
  );
}
