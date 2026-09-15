// ==============================================================================
// MUVLK PROTOCOL V3: ML-KEM BRAID SCKA ENGINE
// Conforming faithfully to the published ML-KEM Braid Protocol Specification
// Reference: Rolfe Schmidt & Graeme Connell (Signal Technology Foundation, 2025)
// Reference: "How to Compare Bandwidth Constrained Two-Party Secure Messaging Protocols"
//            (Auerbach, Dodis, Jost, Katsumata, Schmidt, USENIX Security 2025)
// ==============================================================================

import { ml_kem768, ml_kem1024, PARAMS, __tests } from '@noble/post-quantum/ml-kem.js';
import { sha3_256, sha3_512, shake256 } from '@noble/hashes/sha3.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { zeroizeKey } from './ratchetState.js';
import { randomBytes } from 'crypto';
import {
  RSEncoder,
  RSDecoder,
  BRAID_OBJECT_TYPE as RS_OBJ_TYPE,
} from './erasureCoding.js';

const { ByteEncode_d, ByteDecode_d, Compress_d, NTT, NTT_inv, MultiplyNTTs, SamplePolyCBD, SampleNTT } = __tests;

const N = 256;
const Q = 3329;
export const MAC_SIZE = 32;

// Protocol message types enum (Section 2.3)
export const BRAID_MSG_TYPE = Object.freeze({
  NONE: 0,
  HDR: 1,
  EK: 2,
  EK_CT1_ACK: 3,
  CT1_ACK: 4,
  CT1: 5,
  CT2: 6,
});

export const BRAID_MSG_NAMES = Object.freeze({
  0: 'None',
  1: 'Hdr',
  2: 'Ek',
  3: 'EkCt1Ack',
  4: 'Ct1Ack',
  5: 'Ct1',
  6: 'Ct2',
});

// KEM Parameter Configurations (Section 2.2)
export const BRAID_KEM_PARAMS = Object.freeze({
  'ML-KEM-768': Object.freeze({
    suiteId: 'ML-KEM-768',
    kem: ml_kem768,
    K: 3,
    ETA1: 2,
    ETA2: 2,
    du: 10,
    dv: 4,
    HEADER_SIZE: 64,   // 32 bytes ek_seed + 32 bytes hek
    EK_SIZE: 1152,      // 384 * K
    CT1_SIZE: 960,     // 32 * du * K
    CT2_SIZE: 128,     // 32 * dv
    PROTOCOL_INFO: 'MUVLK-V3_MLKEM768_Braid_v1.0_HMAC-SHA256',
  }),
  'ML-KEM-1024': Object.freeze({
    suiteId: 'ML-KEM-1024',
    kem: ml_kem1024,
    K: 4,
    ETA1: 2,
    ETA2: 2,
    du: 11,
    dv: 5,
    HEADER_SIZE: 64,   // 32 bytes ek_seed + 32 bytes hek
    EK_SIZE: 1536,      // 384 * K
    CT1_SIZE: 1408,    // 32 * du * K
    CT2_SIZE: 160,     // 32 * dv
    PROTOCOL_INFO: 'MUVLK-V3_MLKEM1024_Braid_v1.0_HMAC-SHA256',
  }),
});

export function resolveBraidParams(suiteId = 'ML-KEM-768') {
  const p = BRAID_KEM_PARAMS[suiteId];
  if (!p) throw new Error(`[Braid] Unsupported KEM suite: ${suiteId}`);
  return p;
}

// Convert epoch to 64-bit big-endian bytes with strict uint64 range enforcement (Section 2.2)
export function epochToBytes(epoch) {
  const b = BigInt(epoch);
  if (b < 0n || b > 0xFFFFFFFFFFFFFFFFn) {
    throw new Error(`[Braid] Epoch out of uint64 bounds: ${epoch}`);
  }
  const buf = new Uint8Array(8);
  const view = new DataView(buf.buffer, buf.byteOffset, 8);
  view.setBigUint64(0, b, false);
  return buf;
}

// ------------------------------------------------------------------------------
// Polynomial and Encoding Primitives for Incremental ML-KEM
// ------------------------------------------------------------------------------

function polyAdd(a, b) {
  for (let i = 0; i < N; i++) {
    const r = a[i] + b[i];
    a[i] = r >= Q ? r - Q : r;
  }
}

function prf(len, seed, nonce) {
  return shake256.create({ dkLen: len }).update(seed).update(new Uint8Array([nonce])).digest();
}

function sampleCBD(seed, nonce, eta) {
  const buf = prf((eta * N) / 4, seed, nonce);
  return SamplePolyCBD(buf, eta);
}

function encodeU(u, K, du) {
  const out = [];
  for (let i = 0; i < K; i++) {
    const compressed = new Uint16Array(N);
    for (let j = 0; j < N; j++) {
      compressed[j] = Compress_d(u[i][j], du);
    }
    out.push(ByteEncode_d(compressed, du));
  }
  return Buffer.concat(out.map(a => Buffer.from(a)));
}

function encodeV(v, dv) {
  const compressed = new Uint16Array(N);
  for (let j = 0; j < N; j++) {
    compressed[j] = Compress_d(v[j], dv);
  }
  return Buffer.from(ByteEncode_d(compressed, dv));
}

function decodePlaintext(msg) {
  const r = new Uint16Array(N);
  for (let i = 0; i < 32; i++) {
    const b = msg[i];
    for (let j = 0; j < 8; j++) {
      if ((b >> j) & 1) {
        r[8 * i + j] = 1665;
      }
    }
  }
  return r;
}

function decodeTHat(ek_vector, K) {
  const tHat = [];
  const chunkSize = 384;
  for (let i = 0; i < K; i++) {
    const slice = ek_vector.subarray(i * chunkSize, (i + 1) * chunkSize);
    tHat.push(ByteDecode_d(slice, 12));
  }
  return tHat;
}

// ------------------------------------------------------------------------------
// Incremental KEM Interface (Section 1.2)
// ------------------------------------------------------------------------------

/**
 * KeyGen() -> (dk, ek_seed, ek_vector, hek, header)
 */
export function generateBraidKeyPair(suiteId = 'ML-KEM-768') {
  const p = resolveBraidParams(suiteId);
  const { publicKey, secretKey } = p.kem.keygen();

  const ek_vector = publicKey.subarray(0, p.EK_SIZE);
  const ek_seed = publicKey.subarray(p.EK_SIZE, p.EK_SIZE + 32);
  // hek = SHA3-256(ek) = SHA3-256(ek_vector || ek_seed)
  const hek = sha3_256(publicKey);
  const header = Buffer.concat([ek_seed, hek]);

  return {
    dk: secretKey,
    ek_seed,
    ek_vector,
    hek,
    header,
  };
}

/**
 * Encaps1(ek_seed, hek, randomness?) -> (encaps_secret, ct1, shared_secret)
 */
export function braidEncaps1(suiteId, ek_seed, hek, randomness = null) {
  const p = resolveBraidParams(suiteId);
  if (!ek_seed || typeof ek_seed !== 'object' || ek_seed.length !== 32) {
    throw new Error(`[BraidEncaps1] Structural error: invalid ek_seed (expected 32 bytes, got ${ek_seed?.length})`);
  }
  if (!hek || typeof hek !== 'object' || hek.length !== 32) {
    throw new Error(`[BraidEncaps1] Structural error: invalid hek (expected 32 bytes, got ${hek?.length})`);
  }
  if (randomness && (typeof randomness !== 'object' || randomness.length !== 32)) {
    throw new Error(`[BraidEncaps1] Structural error: invalid randomness (expected 32 bytes, got ${randomness?.length})`);
  }
  const { K, ETA1, ETA2, du } = p;

  const m = randomness ? new Uint8Array(randomness) : randomBytes(32);
  const kr = sha3_512.create().update(m).update(hek).digest();
  const sharedSecret = new Uint8Array(kr.subarray(0, 32));
  const rSeed = new Uint8Array(kr.subarray(32, 64));

  const rHat = [];
  for (let i = 0; i < K; i++) {
    rHat.push(NTT(sampleCBD(rSeed, i, ETA1)));
  }

  const u = [];
  for (let i = 0; i < K; i++) {
    const e1 = sampleCBD(rSeed, K + i, ETA2);
    const tmp = new Uint16Array(N);
    for (let j = 0; j < K; j++) {
      const probe = new Uint8Array(34);
      probe.set(ek_seed, 0);
      probe[32] = i;
      probe[33] = j;
      const aij = SampleNTT(probe);
      polyAdd(tmp, MultiplyNTTs(aij, rHat[j].slice()));
    }
    polyAdd(e1, NTT_inv(tmp));
    u.push(e1);
  }

  const ct1 = new Uint8Array(encodeU(u, K, du));

  const encapsSecret = {
    m: new Uint8Array(m),
    rSeed: new Uint8Array(rSeed),
    rHat: rHat.map(p => new Uint16Array(p)),
  };

  return {
    encapsSecret,
    ct1,
    sharedSecret,
  };
}

/**
 * Encaps2(encaps_secret, ek_seed, ek_vector) -> ct2
 */
export function braidEncaps2(suiteId, encapsSecret, ek_seed, ek_vector) {
  const p = resolveBraidParams(suiteId);
  if (!encapsSecret || !encapsSecret.m || !encapsSecret.rSeed || !encapsSecret.rHat) {
    throw new Error('[BraidEncaps2] Structural error: invalid encapsSecret structure');
  }
  if (!ek_seed || typeof ek_seed !== 'object' || ek_seed.length !== 32) {
    throw new Error(`[BraidEncaps2] Structural error: invalid ek_seed (expected 32 bytes, got ${ek_seed?.length})`);
  }
  if (!ek_vector || typeof ek_vector !== 'object' || ek_vector.length !== p.EK_SIZE) {
    throw new Error(`[BraidEncaps2] Structural error: invalid ek_vector (expected ${p.EK_SIZE} bytes, got ${ek_vector?.length})`);
  }
  const { K, ETA2, dv } = p;
  const { m, rSeed, rHat } = encapsSecret;

  const tmp2 = new Uint16Array(N);
  const tHat = decodeTHat(ek_vector, K);
  for (let i = 0; i < K; i++) {
    polyAdd(tmp2, MultiplyNTTs(tHat[i].slice(), rHat[i].slice()));
  }
  const e2 = sampleCBD(rSeed, 2 * K, ETA2);
  polyAdd(e2, NTT_inv(tmp2));
  const v = decodePlaintext(m);
  polyAdd(v, e2);
  const ct2 = new Uint8Array(encodeV(v, dv));

  // Zeroize ephemeral encapsSecret buffers
  zeroizeKey(m);
  zeroizeKey(rSeed);

  return ct2;
}

/**
 * Decaps(dk, ct1, ct2) -> shared_secret
 */
export function braidDecaps(suiteId, dk, ct1, ct2) {
  const p = resolveBraidParams(suiteId);
  if (!ct1 || typeof ct1 !== 'object' || ct1.length !== p.CT1_SIZE) {
    throw new Error(`[BraidDecaps] Structural error: invalid ct1 length (expected ${p.CT1_SIZE}, got ${ct1?.length})`);
  }
  if (!ct2 || typeof ct2 !== 'object' || ct2.length !== p.CT2_SIZE) {
    throw new Error(`[BraidDecaps] Structural error: invalid ct2 length (expected ${p.CT2_SIZE}, got ${ct2?.length})`);
  }
  const fullCt = Buffer.concat([Buffer.from(ct1), Buffer.from(ct2)]);
  return new Uint8Array(p.kem.decapsulate(fullCt, dk));
}


// ------------------------------------------------------------------------------
// Internal Ratcheted Authenticator (Section 2.4)
// ------------------------------------------------------------------------------

/**
 * Published KDF_AUTH construction:
 * HKDF(salt=rootKey, IKM=updateKey, info=PROTOCOL_INFO || ":Authenticator Update" || ToBytes(epoch), L=64)
 * Returns { rootKey: Uint8Array(32), macKey: Uint8Array(32) }
 */
export function KDF_AUTH(rootKey, updateKey, epoch, suiteId = 'ML-KEM-768') {
  const p = resolveBraidParams(suiteId);
  const epBytes = epochToBytes(epoch);
  const info = new Uint8Array(Buffer.concat([
    Buffer.from(p.PROTOCOL_INFO, 'utf8'),
    Buffer.from(':Authenticator Update', 'utf8'),
    epBytes,
  ]));

  const okm = hkdf(sha256, updateKey, rootKey, info, 64);
  return {
    rootKey: new Uint8Array(okm.subarray(0, 32)),
    macKey: new Uint8Array(okm.subarray(32, 64)),
  };
}

export class RatchetedAuthenticator {
  constructor(suiteId = 'ML-KEM-768') {
    this.suiteId = suiteId;
    this.params = resolveBraidParams(suiteId);
    this.rootKey = new Uint8Array(32).fill(0);
    this.macKey = null;
  }

  static Init(epoch, presharedSecret, suiteId = 'ML-KEM-768') {
    const auth = new RatchetedAuthenticator(suiteId);
    auth.update(epoch, presharedSecret);
    return auth;
  }

  update(epoch, updateKey) {
    const { rootKey: newRoot, macKey: newMac } = KDF_AUTH(this.rootKey, updateKey, epoch, this.suiteId);

    // Old rootKey is zeroized
    zeroizeKey(this.rootKey);
    if (this.macKey) zeroizeKey(this.macKey);

    this.rootKey = newRoot;
    this.macKey = newMac;
  }

  macHdr(epoch, hdr) {
    if (!this.macKey) throw new Error('[BraidAuth] MAC key not initialized');
    const epBytes = epochToBytes(epoch);
    const data = Buffer.concat([
      Buffer.from(this.params.PROTOCOL_INFO, 'utf8'),
      Buffer.from(':ekheader', 'utf8'),
      epBytes,
      Buffer.from(hdr),
    ]);
    return hmac(sha256, this.macKey, data);
  }

  macCt(epoch, ct) {
    if (!this.macKey) throw new Error('[BraidAuth] MAC key not initialized');
    const epBytes = epochToBytes(epoch);
    const data = Buffer.concat([
      Buffer.from(this.params.PROTOCOL_INFO, 'utf8'),
      Buffer.from(':ciphertext', 'utf8'),
      epBytes,
      Buffer.from(ct),
    ]);
    return hmac(sha256, this.macKey, data);
  }

  vfyHdr(epoch, hdr, expectedMac) {
    const computed = this.macHdr(epoch, hdr);
    if (!timingSafeEquals(computed, expectedMac)) {
      throw new Error('[BraidAuth] Header MAC verification failed');
    }
  }

  vfyCt(epoch, ct, expectedMac) {
    const computed = this.macCt(epoch, ct);
    if (!timingSafeEquals(computed, expectedMac)) {
      throw new Error('[BraidAuth] Ciphertext MAC verification failed');
    }
  }

  zeroize() {
    if (this.rootKey) zeroizeKey(this.rootKey);
    if (this.macKey) zeroizeKey(this.macKey);
  }
}

export function timingSafeEquals(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

/**
 * Published KDF_OK construction:
 * HKDF(hash=sha256, IKM=sharedSecret, salt=0^32, info=PROTOCOL_INFO || ":SCKA Key" || ToBytes(epoch), L=32)
 */
export function KDF_OK(sharedSecret, epoch, suiteId = 'ML-KEM-768') {
  const p = resolveBraidParams(suiteId);
  const epBytes = epochToBytes(epoch);
  const info = new Uint8Array(Buffer.concat([
    Buffer.from(p.PROTOCOL_INFO, 'utf8'),
    Buffer.from(':SCKA Key', 'utf8'),
    epBytes,
  ]));
  const zeroSalt = new Uint8Array(32).fill(0);
  return hkdf(sha256, sharedSecret, zeroSalt, info, 32);
}
export const kdfOK = KDF_OK;

// ------------------------------------------------------------------------------
// Systematic Cauchy Reed-Solomon Erasure Coding Integration (GF(2^16))
// ------------------------------------------------------------------------------

export { RSEncoder, RSDecoder, RS_OBJ_TYPE as BRAID_OBJECT_TYPE };
export class ChunkEncoder extends RSEncoder {}
export class ChunkDecoder extends RSDecoder {}

// ------------------------------------------------------------------------------
// Braid State Machine (11 States, 13 Transitions per Section 2.5)
// ------------------------------------------------------------------------------

export const BRAID_STATE = Object.freeze({
  KEYS_UNSAMPLED: 'KeysUnsampled',
  KEYS_SAMPLED: 'KeysSampled',
  HEADER_SENT: 'HeaderSent',
  CT1_RECEIVED: 'Ct1Received',
  EK_SENT_CT1_RECEIVED: 'EkSentCt1Received',
  NO_HEADER_RECEIVED: 'NoHeaderReceived',
  HEADER_RECEIVED: 'HeaderReceived',
  CT1_SAMPLED: 'Ct1Sampled',
  EK_RECEIVED_CT1_SAMPLED: 'EkReceivedCt1Sampled',
  CT1_ACKNOWLEDGED: 'Ct1Acknowledged',
  CT2_SAMPLED: 'Ct2Sampled',
});

export class BraidState {
  constructor(name, epoch, auth, extra = {}) {
    this.name = name;
    this.epoch = epoch;
    this.auth = auth;
    this.suiteId = auth.suiteId;
    this.params = resolveBraidParams(this.suiteId);
    Object.assign(this, extra);
  }
}

// Session Initializers (Section 2.6)
export function initBraidAlice({ sharedSecret, suiteId = 'ML-KEM-768', chunkSize = 64 }) {
  const epoch = 1;
  const auth = RatchetedAuthenticator.Init(epoch, sharedSecret, suiteId);
  return new BraidState(BRAID_STATE.KEYS_UNSAMPLED, epoch, auth, { chunkSize });
}

export function initBraidBob({ sharedSecret, suiteId = 'ML-KEM-768', chunkSize = 64 }) {
  const epoch = 1;
  const auth = RatchetedAuthenticator.Init(epoch, sharedSecret, suiteId);
  const p = resolveBraidParams(suiteId);
  const headerDecoder = new ChunkDecoder(p.HEADER_SIZE + MAC_SIZE, chunkSize);
  return new BraidState(BRAID_STATE.NO_HEADER_RECEIVED, epoch, auth, { chunkSize, headerDecoder });
}

// ------------------------------------------------------------------------------
// SCKA Send Dispatcher (Section 2.5)
// ------------------------------------------------------------------------------

export function sckaSend(state) {
  const p = state.params;
  const chunkSize = state.chunkSize || 64;

  switch (state.name) {
    // --------------------------------------------------------------------------
    // State 1: KeysUnsampled
    // --------------------------------------------------------------------------
    case BRAID_STATE.KEYS_UNSAMPLED: {
      const { dk, ek_seed, ek_vector, hek, header } = generateBraidKeyPair(state.suiteId);
      const mac = state.auth.macHdr(state.epoch, header);
      const headerWithMac = Buffer.concat([header, mac]);
      const headerEncoder = new ChunkEncoder(headerWithMac, chunkSize);

      const chunk = headerEncoder.nextChunk();
      const msg = { epoch: state.epoch, type: BRAID_MSG_TYPE.HDR, data: chunk };

      // Transition (1) -> KeysSampled
      const nextState = new BraidState(BRAID_STATE.KEYS_SAMPLED, state.epoch, state.auth, {
        chunkSize,
        dk,
        ek_seed,
        ek_vector,
        hek,
        headerEncoder,
      });

      return {
        state: nextState,
        msg,
        sendingEpoch: state.epoch - 1,
        outputKey: null,
      };
    }

    // --------------------------------------------------------------------------
    // State 2: KeysSampled
    // --------------------------------------------------------------------------
    case BRAID_STATE.KEYS_SAMPLED: {
      const chunk = state.headerEncoder.nextChunk();
      const msg = { epoch: state.epoch, type: BRAID_MSG_TYPE.HDR, data: chunk };
      return {
        state,
        msg,
        sendingEpoch: state.epoch - 1,
        outputKey: null,
      };
    }

    // --------------------------------------------------------------------------
    // State 3: HeaderSent
    // --------------------------------------------------------------------------
    case BRAID_STATE.HEADER_SENT: {
      const chunk = state.ekEncoder.nextChunk();
      const msg = { epoch: state.epoch, type: BRAID_MSG_TYPE.EK, data: chunk };
      return {
        state,
        msg,
        sendingEpoch: state.epoch - 1,
        outputKey: null,
      };
    }

    // --------------------------------------------------------------------------
    // State 4: Ct1Received
    // --------------------------------------------------------------------------
    case BRAID_STATE.CT1_RECEIVED: {
      const chunk = state.ekEncoder.nextChunk();
      const msg = { epoch: state.epoch, type: BRAID_MSG_TYPE.EK_CT1_ACK, data: chunk };
      return {
        state,
        msg,
        sendingEpoch: state.epoch - 1,
        outputKey: null,
      };
    }

    // --------------------------------------------------------------------------
    // State 5: EkSentCt1Received
    // --------------------------------------------------------------------------
    case BRAID_STATE.EK_SENT_CT1_RECEIVED: {
      const msg = { epoch: state.epoch, type: BRAID_MSG_TYPE.NONE, data: null };
      return {
        state,
        msg,
        sendingEpoch: state.epoch - 1,
        outputKey: null,
      };
    }

    // --------------------------------------------------------------------------
    // State 6: NoHeaderReceived
    // --------------------------------------------------------------------------
    case BRAID_STATE.NO_HEADER_RECEIVED: {
      const msg = { epoch: state.epoch, type: BRAID_MSG_TYPE.NONE, data: null };
      return {
        state,
        msg,
        sendingEpoch: state.epoch - 1,
        outputKey: null,
      };
    }

    // --------------------------------------------------------------------------
    // State 7: HeaderReceived
    // --------------------------------------------------------------------------
    case BRAID_STATE.HEADER_RECEIVED: {
      const { encapsSecret, ct1, sharedSecret } = braidEncaps1(state.suiteId, state.ek_seed, state.hek);
      const ssKey = kdfOK(sharedSecret, state.epoch, state.suiteId);

      state.auth.update(state.epoch, ssKey);
      const ct1Encoder = new ChunkEncoder(ct1, chunkSize);
      const chunk = ct1Encoder.nextChunk();
      const msg = { epoch: state.epoch, type: BRAID_MSG_TYPE.CT1, data: chunk };

      // Transition (7) -> Ct1Sampled
      const nextState = new BraidState(BRAID_STATE.CT1_SAMPLED, state.epoch, state.auth, {
        chunkSize,
        ek_seed: state.ek_seed,
        hek: state.hek,
        encapsSecret,
        ct1,
        ct1Encoder,
        ekDecoder: state.ekDecoder,
        ssKey,
      });

      return {
        state: nextState,
        msg,
        sendingEpoch: state.epoch - 1,
        outputKey: null,
      };
    }

    // --------------------------------------------------------------------------
    // State 8: Ct1Sampled
    // --------------------------------------------------------------------------
    case BRAID_STATE.CT1_SAMPLED: {
      const chunk = state.ct1Encoder.nextChunk();
      const msg = { epoch: state.epoch, type: BRAID_MSG_TYPE.CT1, data: chunk };
      return {
        state,
        msg,
        sendingEpoch: state.epoch - 1,
        outputKey: null,
      };
    }

    // --------------------------------------------------------------------------
    // State 9: EkReceivedCt1Sampled
    // --------------------------------------------------------------------------
    case BRAID_STATE.EK_RECEIVED_CT1_SAMPLED: {
      const chunk = state.ct1Encoder.nextChunk();
      const msg = { epoch: state.epoch, type: BRAID_MSG_TYPE.CT1, data: chunk };
      return {
        state,
        msg,
        sendingEpoch: state.epoch - 1,
        outputKey: null,
      };
    }

    // --------------------------------------------------------------------------
    // State 10: Ct1Acknowledged
    // --------------------------------------------------------------------------
    case BRAID_STATE.CT1_ACKNOWLEDGED: {
      const msg = { epoch: state.epoch, type: BRAID_MSG_TYPE.NONE, data: null };
      return {
        state,
        msg,
        sendingEpoch: state.epoch - 1,
        outputKey: null,
      };
    }

    // --------------------------------------------------------------------------
    // State 11: Ct2Sampled
    // --------------------------------------------------------------------------
    case BRAID_STATE.CT2_SAMPLED: {
      const chunk = state.ct2Encoder.nextChunk();
      const msg = { epoch: state.epoch, type: BRAID_MSG_TYPE.CT2, data: chunk };
      const outputKey = (!state.keyEmitted && state.ct2Encoder.hasSentAllSource())
        ? { epoch: state.epoch, sharedSecret: state.ssKey }
        : null;
      if (outputKey) state.keyEmitted = true;
      return {
        state,
        msg,
        sendingEpoch: state.epoch - 1,
        outputKey,
      };
    }

    default:
      throw new Error(`[Braid] Unknown state in sckaSend: ${state.name}`);
  }
}

// ------------------------------------------------------------------------------
// SCKA Receive Dispatcher (Section 2.5)
// ------------------------------------------------------------------------------

export function sckaReceive(state, msg) {
  const p = state.params;
  const chunkSize = state.chunkSize || 64;

  if (!msg) {
    return { state, receivingEpoch: state.epoch - 1, outputKey: null };
  }

  switch (state.name) {
    // --------------------------------------------------------------------------
    // State 1: KeysUnsampled
    // --------------------------------------------------------------------------
    case BRAID_STATE.KEYS_UNSAMPLED: {
      // KeysUnsampled ignores all incoming messages
      return { state, receivingEpoch: state.epoch - 1, outputKey: null };
    }

    // --------------------------------------------------------------------------
    // State 2: KeysSampled
    // --------------------------------------------------------------------------
    case BRAID_STATE.KEYS_SAMPLED: {
      if (msg.epoch === state.epoch && msg.type === BRAID_MSG_TYPE.CT1) {
        const ct1Decoder = new ChunkDecoder(p.CT1_SIZE, chunkSize);
        ct1Decoder.addChunk(msg.data);
        const ekEncoder = new ChunkEncoder(state.ek_vector, chunkSize);

        // Transition (2) -> HeaderSent
        const nextState = new BraidState(BRAID_STATE.HEADER_SENT, state.epoch, state.auth, {
          chunkSize,
          dk: state.dk,
          ct1Decoder,
          ekEncoder,
        });

        // If single-chunk ct1 arrived immediately
        if (ct1Decoder.hasMessage()) {
          const ct1 = ct1Decoder.message();
          // Transition (3) -> Ct1Received
          const recState = new BraidState(BRAID_STATE.CT1_RECEIVED, state.epoch, state.auth, {
            chunkSize,
            dk: state.dk,
            ct1,
            ekEncoder,
          });
          return { state: recState, receivingEpoch: state.epoch - 1, outputKey: null };
        }

        return { state: nextState, receivingEpoch: state.epoch - 1, outputKey: null };
      }
      return { state, receivingEpoch: state.epoch - 1, outputKey: null };
    }

    // --------------------------------------------------------------------------
    // State 3: HeaderSent
    // --------------------------------------------------------------------------
    case BRAID_STATE.HEADER_SENT: {
      if (msg.epoch === state.epoch && msg.type === BRAID_MSG_TYPE.CT1) {
        state.ct1Decoder.addChunk(msg.data);
        if (state.ct1Decoder.hasMessage()) {
          const ct1 = state.ct1Decoder.message();
          // Transition (3) -> Ct1Received
          const nextState = new BraidState(BRAID_STATE.CT1_RECEIVED, state.epoch, state.auth, {
            chunkSize,
            dk: state.dk,
            ct1,
            ekEncoder: state.ekEncoder,
          });
          return { state: nextState, receivingEpoch: state.epoch - 1, outputKey: null };
        }
      }
      return { state, receivingEpoch: state.epoch - 1, outputKey: null };
    }

    // --------------------------------------------------------------------------
    // State 4: Ct1Received
    // --------------------------------------------------------------------------
    case BRAID_STATE.CT1_RECEIVED: {
      if (msg.epoch === state.epoch && msg.type === BRAID_MSG_TYPE.CT2) {
        const ct2Decoder = new ChunkDecoder(p.CT2_SIZE + MAC_SIZE, chunkSize);
        ct2Decoder.addChunk(msg.data);

        // Transition (4) -> EkSentCt1Received
        const nextState = new BraidState(BRAID_STATE.EK_SENT_CT1_RECEIVED, state.epoch, state.auth, {
          chunkSize,
          dk: state.dk,
          ct1: state.ct1,
          ct2Decoder,
        });

        if (ct2Decoder.hasMessage()) {
          return processCt2Complete(nextState, p, chunkSize);
        }

        return { state: nextState, receivingEpoch: state.epoch - 1, outputKey: null };
      }
      return { state, receivingEpoch: state.epoch - 1, outputKey: null };
    }

    // --------------------------------------------------------------------------
    // State 5: EkSentCt1Received
    // --------------------------------------------------------------------------
    case BRAID_STATE.EK_SENT_CT1_RECEIVED: {
      if (msg.epoch === state.epoch && msg.type === BRAID_MSG_TYPE.CT2) {
        state.ct2Decoder.addChunk(msg.data);
        if (state.ct2Decoder.hasMessage()) {
          return processCt2Complete(state, p, chunkSize);
        }
      }
      return { state, receivingEpoch: state.epoch - 1, outputKey: null };
    }

    // --------------------------------------------------------------------------
    // State 6: NoHeaderReceived
    // --------------------------------------------------------------------------
    case BRAID_STATE.NO_HEADER_RECEIVED: {
      if (msg.epoch === state.epoch && msg.type === BRAID_MSG_TYPE.HDR) {
        state.headerDecoder.addChunk(msg.data);
        if (state.headerDecoder.hasMessage()) {
          const headerWithMac = state.headerDecoder.message();
          const header = headerWithMac.subarray(0, p.HEADER_SIZE);
          const mac = headerWithMac.subarray(p.HEADER_SIZE);
          const ek_seed = header.subarray(0, 32);
          const hek = header.subarray(32, 64);

          // Verify header MAC (fails and throws if tampered)
          state.auth.vfyHdr(state.epoch, header, mac);

          const ekDecoder = new ChunkDecoder(p.EK_SIZE, chunkSize);

          // Transition (6) -> HeaderReceived
          const nextState = new BraidState(BRAID_STATE.HEADER_RECEIVED, state.epoch, state.auth, {
            chunkSize,
            ek_seed,
            hek,
            ekDecoder,
          });

          return { state: nextState, receivingEpoch: state.epoch - 1, outputKey: null };
        }
      }
      return { state, receivingEpoch: state.epoch - 1, outputKey: null };
    }

    // --------------------------------------------------------------------------
    // State 7: HeaderReceived
    // --------------------------------------------------------------------------
    case BRAID_STATE.HEADER_RECEIVED: {
      // HeaderReceived takes no action on receive before sending ct1
      return { state, receivingEpoch: state.epoch - 1, outputKey: null };
    }

    // --------------------------------------------------------------------------
    // State 8: Ct1Sampled
    // --------------------------------------------------------------------------
    case BRAID_STATE.CT1_SAMPLED: {
      if (msg.epoch === state.epoch && msg.type === BRAID_MSG_TYPE.EK) {
        state.ekDecoder.addChunk(msg.data);
        if (state.ekDecoder.hasMessage()) {
          const ek_vector = state.ekDecoder.message();
          verifyEkIntegrity(state.ek_seed, ek_vector, state.hek);

          // Transition (10) -> EkReceivedCt1Sampled
          const nextState = new BraidState(BRAID_STATE.EK_RECEIVED_CT1_SAMPLED, state.epoch, state.auth, {
            chunkSize,
            encapsSecret: state.encapsSecret,
            ct1: state.ct1,
            ek_seed: state.ek_seed,
            ek_vector,
            ct1Encoder: state.ct1Encoder,
            ssKey: state.ssKey,
          });
          return { state: nextState, receivingEpoch: state.epoch - 1, outputKey: null };
        }
      } else if (msg.epoch === state.epoch && msg.type === BRAID_MSG_TYPE.EK_CT1_ACK) {
        state.ekDecoder.addChunk(msg.data);
        if (state.ekDecoder.hasMessage()) {
          const ek_vector = state.ekDecoder.message();
          verifyEkIntegrity(state.ek_seed, ek_vector, state.hek);

          const ct2 = braidEncaps2(state.suiteId, state.encapsSecret, state.ek_seed, ek_vector);
          const fullCt = Buffer.concat([Buffer.from(state.ct1), Buffer.from(ct2)]);
          const mac = state.auth.macCt(state.epoch, fullCt);
          const ct2Encoder = new ChunkEncoder(Buffer.concat([ct2, mac]), chunkSize);

          // Transition (9) -> Ct2Sampled
          const nextState = new BraidState(BRAID_STATE.CT2_SAMPLED, state.epoch, state.auth, {
            chunkSize,
            ct2Encoder,
            ssKey: state.ssKey,
          });
          return { state: nextState, receivingEpoch: state.epoch - 1, outputKey: null };
        } else {
          // Transition (8) -> Ct1Acknowledged
          const nextState = new BraidState(BRAID_STATE.CT1_ACKNOWLEDGED, state.epoch, state.auth, {
            chunkSize,
            encapsSecret: state.encapsSecret,
            ek_seed: state.ek_seed,
            hek: state.hek,
            ct1: state.ct1,
            ekDecoder: state.ekDecoder,
            ssKey: state.ssKey,
          });
          return { state: nextState, receivingEpoch: state.epoch - 1, outputKey: null };
        }
      }
      return { state, receivingEpoch: state.epoch - 1, outputKey: null };
    }

    // --------------------------------------------------------------------------
    // State 9: EkReceivedCt1Sampled
    // --------------------------------------------------------------------------
    case BRAID_STATE.EK_RECEIVED_CT1_SAMPLED: {
      if (msg.epoch === state.epoch && msg.type === BRAID_MSG_TYPE.EK_CT1_ACK) {
        const ct2 = braidEncaps2(state.suiteId, state.encapsSecret, state.ek_seed, state.ek_vector);
        const fullCt = Buffer.concat([Buffer.from(state.ct1), Buffer.from(ct2)]);
        const mac = state.auth.macCt(state.epoch, fullCt);
        const ct2Encoder = new ChunkEncoder(Buffer.concat([ct2, mac]), chunkSize);

        // Transition (12) -> Ct2Sampled
        const nextState = new BraidState(BRAID_STATE.CT2_SAMPLED, state.epoch, state.auth, {
          chunkSize,
          ct2Encoder,
          ssKey: state.ssKey,
        });
        return { state: nextState, receivingEpoch: state.epoch - 1, outputKey: null };
      }
      return { state, receivingEpoch: state.epoch - 1, outputKey: null };
    }

    // --------------------------------------------------------------------------
    // State 10: Ct1Acknowledged
    // --------------------------------------------------------------------------
    case BRAID_STATE.CT1_ACKNOWLEDGED: {
      if (msg.epoch === state.epoch && (msg.type === BRAID_MSG_TYPE.EK_CT1_ACK || msg.type === BRAID_MSG_TYPE.EK)) {
        state.ekDecoder.addChunk(msg.data);
        if (state.ekDecoder.hasMessage()) {
          const ek_vector = state.ekDecoder.message();
          verifyEkIntegrity(state.ek_seed, ek_vector, state.hek);

          const ct2 = braidEncaps2(state.suiteId, state.encapsSecret, state.ek_seed, ek_vector);
          const fullCt = Buffer.concat([Buffer.from(state.ct1), Buffer.from(ct2)]);
          const mac = state.auth.macCt(state.epoch, fullCt);
          const ct2Encoder = new ChunkEncoder(Buffer.concat([ct2, mac]), chunkSize);

          // Transition (11) -> Ct2Sampled
          const nextState = new BraidState(BRAID_STATE.CT2_SAMPLED, state.epoch, state.auth, {
            chunkSize,
            ct2Encoder,
            ssKey: state.ssKey,
          });
          return { state: nextState, receivingEpoch: state.epoch - 1, outputKey: null };
        }
      }
      return { state, receivingEpoch: state.epoch - 1, outputKey: null };
    }

    // --------------------------------------------------------------------------
    // State 11: Ct2Sampled
    // --------------------------------------------------------------------------
    case BRAID_STATE.CT2_SAMPLED: {
      if (msg.epoch === state.epoch + 1) {
        // Next epoch has begun! Transition (13) -> KeysUnsampled(epoch + 1)
        const nextState = new BraidState(BRAID_STATE.KEYS_UNSAMPLED, state.epoch + 1, state.auth, {
          chunkSize,
        });
        return { state: nextState, receivingEpoch: state.epoch - 1, outputKey: null };
      }
      return { state, receivingEpoch: state.epoch - 1, outputKey: null };
    }

    default:
      throw new Error(`[Braid] Unknown state in sckaReceive: ${state.name}`);
  }
}

function verifyEkIntegrity(ek_seed, ek_vector, expectedHek) {
  // Noble public key is [ek_vector, ek_seed]
  const fullPk = Buffer.concat([Buffer.from(ek_vector), Buffer.from(ek_seed)]);
  const computedHek = sha3_256(fullPk);
  if (!timingSafeEquals(computedHek, expectedHek)) {
    throw new Error('[Braid] EK integrity check failed (hek mismatch)');
  }
}

function processCt2Complete(state, p, chunkSize) {
  const ct2WithMac = state.ct2Decoder.message();
  const ct2 = ct2WithMac.subarray(0, p.CT2_SIZE);
  const mac = ct2WithMac.subarray(p.CT2_SIZE);

  // Decapsulate shared secret
  const ss = braidDecaps(state.suiteId, state.dk, state.ct1, ct2);
  const ssKey = kdfOK(ss, state.epoch, state.suiteId);

  // Update authenticator and verify ciphertext MAC
  state.auth.update(state.epoch, ssKey);
  const fullCt = Buffer.concat([Buffer.from(state.ct1), Buffer.from(ct2)]);
  state.auth.vfyCt(state.epoch, fullCt, mac);

  // Prepare headerDecoder for next epoch
  const headerDecoder = new ChunkDecoder(p.HEADER_SIZE + MAC_SIZE, chunkSize);

  // Transition (5) -> NoHeaderReceived(epoch + 1)
  const nextState = new BraidState(BRAID_STATE.NO_HEADER_RECEIVED, state.epoch + 1, state.auth, {
    chunkSize,
    headerDecoder,
  });

  // Zeroize obsolete decapsulation key
  if (state.dk) zeroizeKey(state.dk);

  const outputKey = {
    epoch: state.epoch,
    sharedSecret: ssKey,
  };

  return {
    state: nextState,
    receivingEpoch: state.epoch - 1,
    outputKey,
  };
}
