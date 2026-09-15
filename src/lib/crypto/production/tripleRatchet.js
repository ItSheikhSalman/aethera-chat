// ==============================================================================
// MUVLK PROTOCOL V3: TRUE TRIPLE RATCHET ENGINE
// Parallel Composition of Classical X25519 Double Ratchet and Sparse Post-Quantum Ratchet (SPQR)
// Reference: Rolfe Schmidt & Graeme Connell (Signal Technology Foundation, 2025)
// Reference: "How to Compare Bandwidth Constrained Two-Party Secure Messaging Protocols"
//            (Auerbach, Dodis, Jost, Katsumata, Schmidt, USENIX Security 2025)
// ==============================================================================

import { generateX25519KeyPair, x25519SharedSecret } from './x25519.js';
import { hkdfExtract, hkdfExpand } from './keySchedule.js';
import { zeroizeKey } from './ratchetState.js';
import { SPQRState, KDF_SCKA_CK } from './sparsePQRatchet.js';
import { sckaSend, sckaReceive } from './mlkemBraid.js';
import { encryptMessageV3, decryptMessageV3 } from './messageEncryption.js';
import { encryptExtreme100, decryptExtreme100 } from './extreme100.js';

export const TR_PROTOCOL_INFOS = Object.freeze({
  'MUVLK_V3_STANDARD': 'MUVLK-V3/Triple-Ratchet/Hybrid-KDF/X25519/ML-KEM-768/XChaCha20-Poly1305/v1',
  'MUVLK_V3_MAXIMUM_PQ': 'MUVLK-V3/Triple-Ratchet/Hybrid-KDF/X25519/ML-KEM-1024/XChaCha20-Poly1305/v1',
  'ML-KEM-768': 'MUVLK-V3/Triple-Ratchet/Hybrid-KDF/X25519/ML-KEM-768/XChaCha20-Poly1305/v1',
  'ML-KEM-1024': 'MUVLK-V3/Triple-Ratchet/Hybrid-KDF/X25519/ML-KEM-1024/XChaCha20-Poly1305/v1',
  'MUVLK_V3_EXTREME100': 'MUVLK-V3/Triple-Ratchet/Hybrid-KDF/X25519/ML-KEM-1024/EXTREME100_V2/v1',
});

export const TR_PROTOCOL_INFO = TR_PROTOCOL_INFOS['MUVLK_V3_STANDARD'];
export const TR_PROTOCOL_VERSION = 3;
export const MAX_EC_SKIPPED = 200;

export function normalizeTripleRatchetSuite(suiteId = 'MUVLK_V3_STANDARD') {
  if (suiteId === 'MUVLK_V3_EXTREME100') {
    return {
      canonicalSuiteId: 'MUVLK_V3_EXTREME100',
      kemSuiteId: 'ML-KEM-1024',
      protocolInfo: TR_PROTOCOL_INFOS['MUVLK_V3_EXTREME100'],
      isExtreme100: true,
    };
  }
  if (suiteId === 'ML-KEM-1024' || suiteId === 'MUVLK_V3_MAXIMUM_PQ') {
    return {
      canonicalSuiteId: 'MUVLK_V3_MAXIMUM_PQ',
      kemSuiteId: 'ML-KEM-1024',
      protocolInfo: TR_PROTOCOL_INFOS['MUVLK_V3_MAXIMUM_PQ'],
      isExtreme100: false,
    };
  }
  return {
    canonicalSuiteId: 'MUVLK_V3_STANDARD',
    kemSuiteId: 'ML-KEM-768',
    protocolInfo: TR_PROTOCOL_INFOS['MUVLK_V3_STANDARD'],
    isExtreme100: false,
  };
}

export function buildTripleRatchetInitContext(protocolVersion = TR_PROTOCOL_VERSION, canonicalSuiteId = 'MUVLK_V3_STANDARD', label = 'MUVLK Triple Ratchet v1') {
  const te = new TextEncoder();
  const suiteBytes = te.encode(canonicalSuiteId);
  const labelBytes = te.encode(label);
  const buf = new Uint8Array(2 + 2 + suiteBytes.length + 2 + labelBytes.length);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let o = 0;
  view.setUint16(o, protocolVersion, false); o += 2;
  view.setUint16(o, suiteBytes.length, false); o += 2;
  buf.set(suiteBytes, o); o += suiteBytes.length;
  view.setUint16(o, labelBytes.length, false); o += 2;
  buf.set(labelBytes, o); o += labelBytes.length;
  return buf;
}

export function buildInitSecretInfo(initContext, domainTag) {
  const te = new TextEncoder();
  const tagBytes = te.encode(domainTag);
  const buf = new Uint8Array(initContext.length + 2 + tagBytes.length);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  buf.set(initContext, 0);
  let o = initContext.length;
  view.setUint16(o, tagBytes.length, false); o += 2;
  buf.set(tagBytes, o);
  return buf;
}

export async function deriveTripleRatchetInitSecrets(sessionRoot, {
  suiteId = 'MUVLK_V3_STANDARD',
  protocolVersion = TR_PROTOCOL_VERSION,
} = {}) {
  const { canonicalSuiteId } = normalizeTripleRatchetSuite(suiteId);
  const initContext = buildTripleRatchetInitContext(protocolVersion, canonicalSuiteId);
  const ecInfo = buildInitSecretInfo(initContext, 'ec-init');
  const sckaInfo = buildInitSecretInfo(initContext, 'scka-init');

  const rootPrk = await crypto.subtle.importKey('raw', sessionRoot, { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  const SKec = await hkdfExpand(rootPrk, ecInfo, 32);
  const SKscka = await hkdfExpand(rootPrk, sckaInfo, 32);

  return { SKec, SKscka, initContext };
}

const TE = new TextEncoder();

/**
 * Exact Published KDF_HYBRID Composition (Section 4.1):
 * PRK = HKDF-Extract(salt = pqMessageKey, IKM = ecMessageKey)
 * FinalMessageKey = HKDF-Expand(PRK, info = trProtocolInfo, L = 32)
 */
export async function KDF_HYBRID(ecMessageKey, pqMessageKey, trProtocolInfo = TR_PROTOCOL_INFO) {
  if (!ecMessageKey || ecMessageKey.length !== 32) throw new Error('[TripleRatchet] Invalid ecMessageKey');
  if (!pqMessageKey || pqMessageKey.length !== 32) throw new Error('[TripleRatchet] Invalid pqMessageKey');

  // PRK = HKDF-Extract(salt = pqMessageKey, ikm = ecMessageKey)
  const prk = await hkdfExtract(pqMessageKey, ecMessageKey);
  const finalKey = await hkdfExpand(prk, trProtocolInfo, 32);
  return finalKey;
}

/**
 * Serializes the unambiguous composite AEAD Associated Data (AAD):
 * [ProtocolVersion:u16][SuiteIDLen:u16][SuiteIDBytes][SessionIDLen:u32][SessionIDBytes][ECHeader][SPQRHeader]
 */
export function serializeCompositeAAD({
  sessionId,
  suiteId = 'MUVLK_V3_STANDARD',
  protocolVersion = TR_PROTOCOL_VERSION,
  ecHeader,
  spqrHeader,
}) {
  // Fail closed with a TYPED error on malformed header input (untrusted-input
  // parser registry invariant §3.2). On receive, ecHeader/spqrHeader fields are
  // reconstructed from wire data, so this AAD serializer must validate shape and
  // field types before any byte write rather than raw-dereferencing attacker-
  // influenced values into a TypeError. Accepts the exact shapes produced by
  // ratchetSendKey()/sckaRatchetSendKey() (counters may be Number or BigInt).
  const isNonNegInt = (v) =>
    (typeof v === 'bigint' && v >= 0n) ||
    (typeof v === 'number' && Number.isInteger(v) && v >= 0);
  if (typeof sessionId !== 'string') {
    throw new Error('[TripleRatchet] serializeCompositeAAD: sessionId must be a string');
  }
  if (!ecHeader || typeof ecHeader !== 'object' || !spqrHeader || typeof spqrHeader !== 'object') {
    throw new Error('[TripleRatchet] serializeCompositeAAD: ecHeader and spqrHeader must be objects');
  }
  if (!(ecHeader.dhPublic instanceof Uint8Array) || ecHeader.dhPublic.length !== 32) {
    throw new Error('[TripleRatchet] serializeCompositeAAD: ecHeader.dhPublic must be a 32-byte Uint8Array');
  }
  for (const [name, val] of [
    ['ecHeader.generation', ecHeader.generation],
    ['ecHeader.N', ecHeader.N],
    ['ecHeader.PN', ecHeader.PN],
    ['spqrHeader.epoch', spqrHeader.epoch],
    ['spqrHeader.N', spqrHeader.N],
    ['spqrHeader.PN', spqrHeader.PN],
  ]) {
    if (!isNonNegInt(val)) {
      throw new Error(`[TripleRatchet] serializeCompositeAAD: ${name} must be a non-negative integer`);
    }
  }

  const sessBytes = TE.encode(sessionId);
  const suiteBytes = TE.encode(suiteId);
  const total = 2 + 2 + suiteBytes.length + 4 + sessBytes.length + 4 + 4 + 4 + 32 + 8 + 8 + 8;
  const buf = new Uint8Array(total);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);

  let o = 0;
  view.setUint16(o, protocolVersion, false); o += 2;
  view.setUint16(o, suiteBytes.length, false); o += 2;
  buf.set(suiteBytes, o); o += suiteBytes.length;

  view.setUint32(o, sessBytes.length, false); o += 4;
  buf.set(sessBytes, o); o += sessBytes.length;

  // EC Header fields
  view.setUint32(o, ecHeader.generation, false); o += 4;
  view.setUint32(o, ecHeader.N, false); o += 4;
  view.setUint32(o, ecHeader.PN, false); o += 4;
  buf.set(ecHeader.dhPublic, o); o += 32;

  // SPQR Header fields
  view.setBigUint64(o, BigInt(spqrHeader.epoch), false); o += 8;
  view.setBigUint64(o, BigInt(spqrHeader.N), false); o += 8;
  view.setBigUint64(o, BigInt(spqrHeader.PN), false); o += 8;

  return buf;
}

/**
 * Classical X25519 Double Ratchet Component State
 */
export class ECDoubleRatchetState {
  constructor({ isInitiator }) {
    this.isInitiator = isInitiator;
    this.rootKey = null;
    this.localDHPrivate = null;
    this.localDHPublic = null;
    this.remoteDHPublic = null;

    this.sendChain = null; // { CK, N, PN }
    this.recvChain = null; // { CK, N, PN }
    this.generation = 0;
    this.skippedKeys = new Map(); // `${generation}:${N}` -> Uint8Array(32)
    this.maxSkipped = MAX_EC_SKIPPED;
  }

  async init(SKec) {
    this.rootKey = new Uint8Array(SKec);
    const keyPair = generateX25519KeyPair();
    this.localDHPrivate = keyPair.privateKey;
    this.localDHPublic = keyPair.publicKey;

    const ecRootPrk = await crypto.subtle.importKey('raw', this.rootKey, { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
    const [chainA, chainB] = await Promise.all([
      hkdfExpand(ecRootPrk, 'muvlk-v3/triple-ratchet/ec-chain-a', 32),
      hkdfExpand(ecRootPrk, 'muvlk-v3/triple-ratchet/ec-chain-b', 32),
    ]);

    if (this.isInitiator) {
      this.sendChain = { CK: chainA, N: 0, PN: 0 };
      this.recvChain = { CK: chainB, N: 0, PN: 0 };
    } else {
      this.sendChain = { CK: chainB, N: 0, PN: 0 };
      this.recvChain = { CK: chainA, N: 0, PN: 0 };
    }
  }

  async ratchetSendKey() {
    if (!this.sendChain) throw new Error('[ECRatchet] Send chain not initialized');
    const prk = await crypto.subtle.importKey('raw', this.sendChain.CK, { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
    const [ecMessageKey, nextCK] = await Promise.all([
      hkdfExpand(prk, 'muvlk-v3/triple-ratchet/ec-msg-key', 32),
      hkdfExpand(prk, 'muvlk-v3/triple-ratchet/ec-next-chain', 32),
    ]);

    zeroizeKey(this.sendChain.CK);
    this.sendChain.CK = nextCK;

    const header = {
      generation: this.generation,
      N: this.sendChain.N,
      PN: this.sendChain.PN,
      dhPublic: new Uint8Array(this.localDHPublic),
    };
    this.sendChain.N++;

    return { ecMessageKey, header };
  }

  async ratchetReceiveKey(header) {
    const { generation, N, PN, dhPublic } = header;

    // MZ-P2-007: bound the attacker-controlled, UNAUTHENTICATED header counters
    // BEFORE any HKDF derivation. Without this, a forged header with a huge N
    // or PN forces one HKDF per index (pre-auth CPU/memory DoS). This mirrors
    // the SPQR "Large skip attack rejected" guard so the EC and PQ ratchets are
    // consistent. Legitimate senders never skip more than maxSkipped messages
    // between deliveries.
    if (!Number.isInteger(N) || !Number.isInteger(PN) || N < 0 || PN < 0) {
      throw new Error(`[ECRatchet] Malformed header counters: N=${N} PN=${PN}`);
    }
    // Skip within the current receive chain (no new DH): N - recvChain.N.
    if (this.recvChain && N > this.recvChain.N + this.maxSkipped) {
      throw new Error(
        `[ECRatchet] Large skip attack rejected: N=${N} exceeds recv.N=${this.recvChain.N} + max=${this.maxSkipped}`
      );
    }
    // Skip flushing the previous chain across a DH step is bounded by PN.
    if (this.recvChain && PN > this.recvChain.N + this.maxSkipped) {
      throw new Error(
        `[ECRatchet] Large skip attack rejected: PN=${PN} exceeds recv.N=${this.recvChain.N} + max=${this.maxSkipped}`
      );
    }

    // Check if new DH key arrived (only ratchet if remote key changes or advances generation)
    const isNewDH = dhPublic && (
      (!this.remoteDHPublic && generation > this.generation) ||
      (this.remoteDHPublic && !Buffer.from(dhPublic).equals(Buffer.from(this.remoteDHPublic)))
    );

    if (!this.remoteDHPublic && dhPublic && !isNewDH) {
      this.remoteDHPublic = new Uint8Array(dhPublic);
    }

    if (isNewDH) {
      if (generation < this.generation) {
        throw new Error(`[ECRatchet] Generation rollback: ${generation} < ${this.generation}`);
      }
      // Fast-forward any skipped keys in previous chain
      await this.fastForward(PN);

      // Perform DH Ratchet receive step
      const dhRecv = x25519SharedSecret(this.localDHPrivate, dhPublic);
      const rootPrk = await hkdfExtract(this.rootKey, dhRecv);
      const [newRoot, newRecvCK] = await Promise.all([
        hkdfExpand(rootPrk, 'muvlk-v3/triple-ratchet/ec-root-step', 32),
        hkdfExpand(rootPrk, 'muvlk-v3/triple-ratchet/ec-dh-chain', 32),
      ]);

      zeroizeKey(this.rootKey);
      zeroizeKey(this.recvChain.CK);
      zeroizeKey(dhRecv);

      this.rootKey = newRoot;
      this.remoteDHPublic = new Uint8Array(dhPublic);
      this.recvChain = { CK: newRecvCK, N: 0, PN };
      this.generation = generation;
    }


    // Check skipped keys cache
    const tag = `${generation}:${N}`;
    if (this.skippedKeys.has(tag)) {
      const mk = this.skippedKeys.get(tag);
      this.skippedKeys.delete(tag);
      return { ecMessageKey: mk };
    }

    if (N < this.recvChain.N) {
      throw new Error(`[ECRatchet] Counter rollback: ${N} < ${this.recvChain.N}`);
    }

    // Fast-forward to target N
    while (this.recvChain.N < N) {
      const prk = await crypto.subtle.importKey('raw', this.recvChain.CK, { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
      const [skippedMK, advCK] = await Promise.all([
        hkdfExpand(prk, 'muvlk-v3/triple-ratchet/ec-msg-key', 32),
        hkdfExpand(prk, 'muvlk-v3/triple-ratchet/ec-next-chain', 32),
      ]);
      zeroizeKey(this.recvChain.CK);
      this.recvChain.CK = advCK;

      if (this.skippedKeys.size >= this.maxSkipped) {
        const oldest = this.skippedKeys.keys().next().value;
        zeroizeKey(this.skippedKeys.get(oldest));
        this.skippedKeys.delete(oldest);
      }
      this.skippedKeys.set(`${generation}:${this.recvChain.N}`, skippedMK);
      this.recvChain.N++;
    }

    // Derive target key
    const prk = await crypto.subtle.importKey('raw', this.recvChain.CK, { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
    const [ecMessageKey, nextCK] = await Promise.all([
      hkdfExpand(prk, 'muvlk-v3/triple-ratchet/ec-msg-key', 32),
      hkdfExpand(prk, 'muvlk-v3/triple-ratchet/ec-next-chain', 32),
    ]);
    zeroizeKey(this.recvChain.CK);
    this.recvChain.CK = nextCK;
    this.recvChain.N++;

    return { ecMessageKey };
  }

  async fastForward(targetN) {
    // MZ-P2-007: self-protecting bound. Callers (ratchetReceiveKey) already
    // reject oversized PN before derivation, but fastForward also caps the loop
    // so it can never perform an unbounded number of HKDF derivations.
    if (this.recvChain && targetN > this.recvChain.N + this.maxSkipped) {
      throw new Error(
        `[ECRatchet] fastForward skip too large: targetN=${targetN} exceeds recv.N=${this.recvChain.N} + max=${this.maxSkipped}`
      );
    }
    while (this.recvChain && this.recvChain.N < targetN) {
      const prk = await crypto.subtle.importKey('raw', this.recvChain.CK, { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
      const [skippedMK, advCK] = await Promise.all([
        hkdfExpand(prk, 'muvlk-v3/triple-ratchet/ec-msg-key', 32),
        hkdfExpand(prk, 'muvlk-v3/triple-ratchet/ec-next-chain', 32),
      ]);
      zeroizeKey(this.recvChain.CK);
      this.recvChain.CK = advCK;
      if (this.skippedKeys.size >= this.maxSkipped) {
        const oldest = this.skippedKeys.keys().next().value;
        zeroizeKey(this.skippedKeys.get(oldest));
        this.skippedKeys.delete(oldest);
      }
      this.skippedKeys.set(`${this.generation}:${this.recvChain.N}`, skippedMK);
      this.recvChain.N++;
    }
  }

  async dhRatchetStep() {
    if (!this.remoteDHPublic) return;
    const newDH = generateX25519KeyPair();
    const dhSend = x25519SharedSecret(newDH.privateKey, this.remoteDHPublic);
    const rootPrk = await hkdfExtract(this.rootKey, dhSend);
    const [newRoot, newSendCK] = await Promise.all([
      hkdfExpand(rootPrk, 'muvlk-v3/triple-ratchet/ec-root-step', 32),
      hkdfExpand(rootPrk, 'muvlk-v3/triple-ratchet/ec-dh-chain', 32),
    ]);

    zeroizeKey(this.rootKey);
    zeroizeKey(this.sendChain.CK);
    zeroizeKey(dhSend);
    zeroizeKey(this.localDHPrivate);

    const PN = this.sendChain.N;
    this.rootKey = newRoot;
    this.localDHPrivate = newDH.privateKey;
    this.localDHPublic = newDH.publicKey;
    this.sendChain = { CK: newSendCK, N: 0, PN };
    this.generation++;
  }

  clone() {
    const copy = new ECDoubleRatchetState({ isInitiator: this.isInitiator });
    copy.rootKey = this.rootKey ? new Uint8Array(this.rootKey) : null;
    copy.localDHPrivate = this.localDHPrivate ? new Uint8Array(this.localDHPrivate) : null;
    copy.localDHPublic = this.localDHPublic ? new Uint8Array(this.localDHPublic) : null;
    copy.remoteDHPublic = this.remoteDHPublic ? new Uint8Array(this.remoteDHPublic) : null;

    if (this.sendChain) {
      copy.sendChain = { CK: new Uint8Array(this.sendChain.CK), N: this.sendChain.N, PN: this.sendChain.PN };
    }
    if (this.recvChain) {
      copy.recvChain = { CK: new Uint8Array(this.recvChain.CK), N: this.recvChain.N, PN: this.recvChain.PN };
    }
    copy.generation = this.generation;
    for (const [tag, val] of this.skippedKeys.entries()) {
      copy.skippedKeys.set(tag, new Uint8Array(val));
    }
    return copy;
  }

  zeroize() {
    if (this.rootKey) zeroizeKey(this.rootKey);
    if (this.localDHPrivate) zeroizeKey(this.localDHPrivate);
    if (this.sendChain && this.sendChain.CK) zeroizeKey(this.sendChain.CK);
    if (this.recvChain && this.recvChain.CK) zeroizeKey(this.recvChain.CK);
    for (const val of this.skippedKeys.values()) {
      zeroizeKey(val);
    }
    this.skippedKeys.clear();
  }
}

/**
 * True Triple Ratchet Session:
 * Holds ec_state (Classical Double Ratchet) and spqr_state (Sparse Post-Quantum Ratchet)
 * in parallel, derives per-message hybrid keys via published KDF_HYBRID, and provides
 * safe transactional decryption with atomic commit / rollback.
 */
export class TripleRatchetSession {
  constructor({
    sessionId,
    isInitiator,
    suiteId = 'MUVLK_V3_STANDARD',
    protocolVersion = TR_PROTOCOL_VERSION,
    sckaChunkSize = 64,
  }) {
    this.sessionId = sessionId;
    this.isInitiator = isInitiator;
    this.suiteId = suiteId;
    this.protocolVersion = protocolVersion;
    this.sckaChunkSize = sckaChunkSize;

    const norm = normalizeTripleRatchetSuite(suiteId);
    this.canonicalSuiteId = norm.canonicalSuiteId;
    this.kemSuiteId = norm.kemSuiteId;
    this.protocolInfo = norm.protocolInfo;
    this.isExtreme100 = norm.isExtreme100;

    this.ec_state = new ECDoubleRatchetState({ isInitiator });
    this.spqr_state = new SPQRState({ isInitiator, suiteId: this.kemSuiteId, sckaChunkSize });
  }

  /**
   * Initializes both states from SessionRoot using domain separation (Section 4.2).
   */
  async init(sessionRoot) {
    const { SKec, SKscka } = await deriveTripleRatchetInitSecrets(sessionRoot, {
      suiteId: this.canonicalSuiteId,
      protocolVersion: this.protocolVersion,
    });

    await this.ec_state.init(SKec);
    this.spqr_state.init(SKscka);

    zeroizeKey(SKec);
    zeroizeKey(SKscka);
  }

  /**
   * Encrypt an outgoing message using True Triple Ratchet composition.
   * In Extreme100 mode: uses candidate state staging so that any worker failure,
   * cancellation, or timeout does NOT consume a ratchet message (Correction #6).
   */
  async encrypt(plaintextStr, options = {}) {
    const isExtreme = this.isExtreme100 || options.extreme100 || this.canonicalSuiteId === 'MUVLK_V3_EXTREME100';

    if (isExtreme) {
      // Stage candidate states for transactional send
      const candidateEC = this.ec_state.clone();
      const candidateSPQR = this.spqr_state.clone();

      const { ecMessageKey, header: ecHeader } = await candidateEC.ratchetSendKey();
      const { pqMessageKey, header: spqrHeader } = candidateSPQR.sckaRatchetSendKey();

      let sckaMsg = null;
      if (candidateSPQR.sckaState) {
        const sckaStep = sckaSend(candidateSPQR.sckaState);
        candidateSPQR.sckaState = sckaStep.state;
        sckaMsg = sckaStep.msg;
        if (sckaStep.outputKey) {
          candidateSPQR.advanceEpoch(sckaStep.outputKey.epoch, sckaStep.outputKey.sharedSecret);
        }
      }

      const baseMessageKey = await KDF_HYBRID(ecMessageKey, pqMessageKey, this.protocolInfo);

      const compositeHeader = {
        ecHeader,
        spqrHeader,
        sckaMsg,
      };

      try {
        const extremeEnvelope = await encryptExtreme100(plaintextStr, baseMessageKey, {
          sessionId: this.sessionId,
          senderId: options.senderId || (this.isInitiator ? 'initiator' : 'responder'),
          recipientId: options.recipientId || (this.isInitiator ? 'responder' : 'initiator'),
          ratchetGen: ecHeader.generation ?? 0,
          counter: BigInt(ecHeader.N ?? 0),
          pqGen: BigInt(spqrHeader.epoch ?? 0),
          ...options,
        });

        // --- ATOMIC COMMIT ON FULL SUCCESSFUL ENVELOPE COMPLETION ---
        this.ec_state = candidateEC;
        this.spqr_state = candidateSPQR;

        return {
          header: compositeHeader,
          extremeEnvelope,
          isExtreme100: true,
        };
      } catch (err) {
        // --- ROLLBACK ON ANY ERROR/TIMEOUT/CANCELLATION: Live states intact ---
        candidateEC.zeroize();
        candidateSPQR.zeroize();
        throw err;
      } finally {
        zeroizeKey(ecMessageKey);
        zeroizeKey(pqMessageKey);
        zeroizeKey(baseMessageKey);
      }
    }

    // Normal mode (unmodified Phase 3.5 execution)
    // 1. EC message key
    const { ecMessageKey, header: ecHeader } = await this.ec_state.ratchetSendKey();

    // 2. PQ message key from SPQR
    const { pqMessageKey, header: spqrHeader } = this.spqr_state.sckaRatchetSendKey();

    // 3. Step Braid SCKA state machine
    let sckaMsg = null;
    if (this.spqr_state.sckaState) {
      const sckaStep = sckaSend(this.spqr_state.sckaState);
      this.spqr_state.sckaState = sckaStep.state;
      sckaMsg = sckaStep.msg;
      if (sckaStep.outputKey) {
        this.spqr_state.advanceEpoch(sckaStep.outputKey.epoch, sckaStep.outputKey.sharedSecret);
      }
    }

    // 4. Derive FinalMessageKey via exact published KDF_HYBRID with suite-specific protocol info
    const finalMessageKey = await KDF_HYBRID(ecMessageKey, pqMessageKey, this.protocolInfo);

    // 5. Construct composite header and unambiguous AAD
    const compositeHeader = {
      ecHeader,
      spqrHeader,
      sckaMsg,
    };
    const aad = serializeCompositeAAD({
      sessionId: this.sessionId,
      suiteId: this.canonicalSuiteId,
      protocolVersion: this.protocolVersion,
      ecHeader,
      spqrHeader,
    });

    const nonce = new Uint8Array(24);
    crypto.getRandomValues(nonce);

    const plaintextBytes = TE.encode(plaintextStr);
    const ciphertext = encryptMessageV3(plaintextBytes, finalMessageKey, nonce, aad);

    // 6. Zeroize intermediate disposable secrets
    zeroizeKey(ecMessageKey);
    zeroizeKey(pqMessageKey);
    zeroizeKey(finalMessageKey);

    return {
      header: compositeHeader,
      nonce,
      ciphertext,
    };
  }

  /**
   * Transactional Decryption:
   * Uses cloned candidate states for both EC and SPQR.
   * Only commits mutations atomically on successful AEAD decryption.
   * Discards candidates without touching live states on any failure.
   */
  async decrypt(envelope, options = {}) {
    const { header, nonce, ciphertext, extremeEnvelope, isExtreme100 } = envelope;
    const { ecHeader, spqrHeader, sckaMsg } = header;

    // Stage candidate states
    const candidateEC = this.ec_state.clone();
    const candidateSPQR = this.spqr_state.clone();

    // Deliver SCKA chunk to candidate Braid state machine if present
    if (sckaMsg && candidateSPQR.sckaState) {
      const sckaIn = sckaReceive(candidateSPQR.sckaState, sckaMsg);
      candidateSPQR.sckaState = sckaIn.state;
      if (sckaIn.outputKey) {
        candidateSPQR.advanceEpoch(sckaIn.outputKey.epoch, sckaIn.outputKey.sharedSecret);
      }
    }

    // Derive candidate keys
    const { ecMessageKey: candEcMK } = await candidateEC.ratchetReceiveKey(ecHeader);
    const { pqMessageKey: candPqMK } = candidateSPQR.sckaRatchetReceiveKey(spqrHeader);

    let candFinalKey = null;
    try {
      candFinalKey = await KDF_HYBRID(candEcMK, candPqMK, this.protocolInfo);

      let plaintext;
      if (extremeEnvelope || isExtreme100 || this.isExtreme100 || this.canonicalSuiteId === 'MUVLK_V3_EXTREME100') {
        const payloadToDecrypt = extremeEnvelope || ciphertext;
        const result = await decryptExtreme100(payloadToDecrypt, candFinalKey, {
          expectedSessionId: this.sessionId,
          ...options,
        });
        plaintext = result.text !== null ? result.text : result.plaintextBytes;
      } else {
        const aad = serializeCompositeAAD({
          sessionId: this.sessionId,
          suiteId: this.canonicalSuiteId,
          protocolVersion: this.protocolVersion,
          ecHeader,
          spqrHeader,
        });

        // Attempt AEAD decryption
        const plaintextBytes = decryptMessageV3(ciphertext, candFinalKey, nonce, aad);
        plaintext = new TextDecoder().decode(plaintextBytes);
      }

      // --- ATOMIC COMMIT ON SUCCESS ---
      this.ec_state = candidateEC;
      this.spqr_state = candidateSPQR;

      return plaintext;
    } catch (err) {
      // --- ROLLBACK ON FAILURE: Discard candidates, leave live states intact ---
      candidateEC.zeroize();
      candidateSPQR.zeroize();
      throw err;
    } finally {
      zeroizeKey(candEcMK);
      zeroizeKey(candPqMK);
      if (candFinalKey) zeroizeKey(candFinalKey);
    }
  }


  /**
   * Trigger DH ratchet step for classical forward secrecy.
   */
  async dhStep() {
    await this.ec_state.dhRatchetStep();
  }

  zeroize() {
    this.ec_state.zeroize();
    this.spqr_state.zeroize();
  }
}
