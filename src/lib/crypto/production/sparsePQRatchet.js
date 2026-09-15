// ==============================================================================
// MUVLK PROTOCOL V3: SPARSE POST-QUANTUM RATCHET (SPQR) ENGINE
// Conforming faithfully to the published Sparse Continuous Key Agreement (SCKA)
// and Sparse Post-Quantum Ratchet specification.
// Reference: Rolfe Schmidt & Graeme Connell (Signal Technology Foundation, 2025)
// Reference: "How to Compare Bandwidth Constrained Two-Party Secure Messaging Protocols"
//            (Auerbach, Dodis, Jost, Katsumata, Schmidt, USENIX Security 2025)
// ==============================================================================

import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { zeroizeKey } from './ratchetState.js';
import {
  initBraidAlice,
  initBraidBob,
  sckaSend,
  sckaReceive,
  epochToBytes,
  timingSafeEquals,
} from './mlkemBraid.js';

export const SPQR_PROTOCOL_INFO = 'MUVLK-V3_SPQR_v1.0_HMAC-SHA256';
export const MAX_SPQR_SKIPPED = 200;
export const ALLOWED_PAST_EPOCHS = 1;

const zeroSalt = new Uint8Array(32).fill(0);

export function u64Bytes(n) {
  const b = BigInt(n);
  if (b < 0n || b > 0xFFFFFFFFFFFFFFFFn) {
    throw new Error(`[SPQR] Value out of uint64 bounds: ${n}`);
  }
  const buf = new Uint8Array(8);
  const view = new DataView(buf.buffer, buf.byteOffset, 8);
  view.setBigUint64(0, b, false);
  return buf;
}

// ------------------------------------------------------------------------------
// Published SPQR Production KDF Functions (Section 3.1)
// ------------------------------------------------------------------------------

/**
 * KDF_SCKA_INIT(SK, suiteId) -> { RK, CK_send, CK_receive }
 * Derives initial root key and directional chain keys from domain-separated SKscka.
 */
export function KDF_SCKA_INIT(SK, suiteId = 'ML-KEM-768') {
  if (!SK || SK.length !== 32) {
    throw new Error('[SPQR] Invalid SK: expected 32 bytes');
  }
  const info = Buffer.concat([
    Buffer.from(SPQR_PROTOCOL_INFO, 'utf8'),
    Buffer.from(':SCKA Init', 'utf8'),
    Buffer.from(suiteId, 'utf8'),
  ]);
  const okm = hkdf(sha256, SK, zeroSalt, info, 96);
  return {
    RK: new Uint8Array(okm.subarray(0, 32)),
    CK_send: new Uint8Array(okm.subarray(32, 64)),
    CK_receive: new Uint8Array(okm.subarray(64, 96)),
  };
}

/**
 * KDF_SCKA_RK(RK, sckaOutput, epoch, suiteId) -> { RK, CK_send, CK_receive }
 * Advances the root key with fresh SCKA output for epoch E.
 */
export function KDF_SCKA_RK(RK, sckaOutput, epoch, suiteId = 'ML-KEM-768') {
  if (!RK || RK.length !== 32) throw new Error('[SPQR] Invalid RK: expected 32 bytes');
  if (!sckaOutput || sckaOutput.length !== 32) throw new Error('[SPQR] Invalid sckaOutput: expected 32 bytes');

  const epBytes = epochToBytes(epoch);
  const info = Buffer.concat([
    Buffer.from(SPQR_PROTOCOL_INFO, 'utf8'),
    Buffer.from(':SCKA Ratchet', 'utf8'),
    Buffer.from(suiteId, 'utf8'),
    epBytes,
  ]);
  const okm = hkdf(sha256, sckaOutput, RK, info, 96);
  return {
    RK: new Uint8Array(okm.subarray(0, 32)),
    CK_send: new Uint8Array(okm.subarray(32, 64)),
    CK_receive: new Uint8Array(okm.subarray(64, 96)),
  };
}

/**
 * KDF_SCKA_CK(CK, counter) -> { pqMessageKey, nextCK }
 * Advances symmetric epoch chain key and emits post-quantum message key.
 */
export function KDF_SCKA_CK(CK, counter) {
  if (!CK || CK.length !== 32) throw new Error('[SPQR] Invalid CK: expected 32 bytes');
  const cBytes = u64Bytes(counter);

  const infoMK = Buffer.concat([
    Buffer.from(SPQR_PROTOCOL_INFO, 'utf8'),
    Buffer.from(':SCKA MessageKey', 'utf8'),
    cBytes,
  ]);
  const infoNext = Buffer.concat([
    Buffer.from(SPQR_PROTOCOL_INFO, 'utf8'),
    Buffer.from(':SCKA NextChain', 'utf8'),
    cBytes,
  ]);

  const pqMessageKey = new Uint8Array(hkdf(sha256, CK, zeroSalt, infoMK, 32));
  const nextCK = new Uint8Array(hkdf(sha256, CK, zeroSalt, infoNext, 32));

  return { pqMessageKey, nextCK };
}

// ------------------------------------------------------------------------------
// SPQR State Machine
// ------------------------------------------------------------------------------

export class SPQRState {
  constructor({
    isInitiator,
    suiteId = 'ML-KEM-768',
    sckaChunkSize = 64,
  }) {
    this.isInitiator = isInitiator;
    this.suiteId = suiteId;
    this.sckaChunkSize = sckaChunkSize;

    this.RK = null;
    this.currentEpoch = 1;

    // Epoch-indexed chains: Map<number, { CK: Uint8Array, N: number, PN: number }>
    this.sendChains = new Map();
    this.recvChains = new Map();

    // Skipped message keys: Map<string, { mk: Uint8Array, timestamp: number }>
    this.MKSKIPPED = new Map();

    this.sckaState = null;
    this.maxSkipped = MAX_SPQR_SKIPPED;
    this.allowedPastEpochs = ALLOWED_PAST_EPOCHS;
  }

  /**
   * Initialize SPQR from domain-separated SKscka.
   * Bob reverses send/receive chains per role as required by the published specification.
   */
  init(SKscka) {
    const { RK, CK_send, CK_receive } = KDF_SCKA_INIT(SKscka, this.suiteId);
    this.RK = RK;
    this.currentEpoch = 1;

    if (this.isInitiator) {
      // Alice (Initiator)
      this.sendChains.set(1, { CK: CK_send, N: 0, PN: 0 });
      this.recvChains.set(1, { CK: CK_receive, N: 0, PN: 0 });
      this.sckaState = initBraidAlice({
        sharedSecret: RK,
        suiteId: this.suiteId,
        chunkSize: this.sckaChunkSize,
      });
    } else {
      // Bob (Responder) reverses send/receive chains according to role
      this.sendChains.set(1, { CK: CK_receive, N: 0, PN: 0 });
      this.recvChains.set(1, { CK: CK_send, N: 0, PN: 0 });
      this.sckaState = initBraidBob({
        sharedSecret: RK,
        suiteId: this.suiteId,
        chunkSize: this.sckaChunkSize,
      });
    }
  }

  /**
   * Advance to new epoch upon receiving fresh SCKA output key.
   * Strictly enforces next-expected-epoch monotonicity, updates chains,
   * and clears old epochs deterministically.
   */
  advanceEpoch(epochOrTarget, sckaOutputKey) {
    let targetEpoch = epochOrTarget;
    if (epochOrTarget === this.currentEpoch) {
      targetEpoch = this.currentEpoch + 1;
    } else if (epochOrTarget !== this.currentEpoch + 1) {
      throw new Error(`[SPQR] Invalid epoch transition: expected ${this.currentEpoch + 1}, got ${epochOrTarget}`);
    }

    const { RK: newRK, CK_send, CK_receive } = KDF_SCKA_RK(this.RK, sckaOutputKey, targetEpoch, this.suiteId);

    // Record previous chain length PN
    const prevSendChain = this.sendChains.get(this.currentEpoch);
    const PN = prevSendChain ? prevSendChain.N : 0;

    zeroizeKey(this.RK);
    this.RK = newRK;
    this.currentEpoch = targetEpoch;

    // Role-dependent chain assignment for subsequent epochs
    if (this.isInitiator) {
      this.sendChains.set(targetEpoch, { CK: CK_send, N: 0, PN });
      this.recvChains.set(targetEpoch, { CK: CK_receive, N: 0, PN });
    } else {
      this.sendChains.set(targetEpoch, { CK: CK_receive, N: 0, PN });
      this.recvChains.set(targetEpoch, { CK: CK_send, N: 0, PN });
    }


    // Old-epoch clearing strategy:
    // Retain only current epoch and immediate previous epoch (for out-of-order delivery).
    // Purge older epochs and their skipped keys to prevent unbounded memory growth.
    const purgeBeforeEpoch = targetEpoch - this.allowedPastEpochs;
    for (const [ep, chain] of this.sendChains.entries()) {

      if (ep < purgeBeforeEpoch) {
        zeroizeKey(chain.CK);
        this.sendChains.delete(ep);
      }
    }
    for (const [ep, chain] of this.recvChains.entries()) {
      if (ep < purgeBeforeEpoch) {
        zeroizeKey(chain.CK);
        this.recvChains.delete(ep);
      }
    }
    for (const [tag, item] of this.MKSKIPPED.entries()) {
      const [epStr] = tag.split(':');
      const itemEpoch = parseInt(epStr, 10);
      if (itemEpoch < purgeBeforeEpoch) {
        zeroizeKey(item.mk);
        this.MKSKIPPED.delete(tag);
      }
    }
  }

  /**
   * Emit next post-quantum message key for sending.
   */
  sckaRatchetSendKey() {
    const chain = this.sendChains.get(this.currentEpoch);
    if (!chain) {
      throw new Error(`[SPQR] No send chain available for epoch ${this.currentEpoch}`);
    }

    const { pqMessageKey, nextCK } = KDF_SCKA_CK(chain.CK, chain.N);
    zeroizeKey(chain.CK);
    chain.CK = nextCK;

    const header = {
      epoch: this.currentEpoch,
      N: chain.N,
      PN: chain.PN,
    };
    chain.N++;

    return { pqMessageKey, header };
  }

  /**
   * Derive candidate post-quantum message key for receiving an incoming message.
   * Performs skipped-key handling and epoch bounds verification.
   */
  sckaRatchetReceiveKey(header) {
    const { epoch, N, PN } = header;

    // Check bounds: old cleared epoch
    if (epoch < this.currentEpoch - this.allowedPastEpochs) {
      throw new Error(`[SPQR] Message from old cleared epoch ${epoch} rejected (current: ${this.currentEpoch})`);
    }

    // Check bounds: future invalid epoch
    if (epoch > this.currentEpoch + 1) {
      throw new Error(`[SPQR] Message from future invalid epoch ${epoch} rejected (current: ${this.currentEpoch})`);
    }

    // Check if key is already in MKSKIPPED
    const keyTag = `${epoch}:${N}`;
    if (this.MKSKIPPED.has(keyTag)) {
      const skipped = this.MKSKIPPED.get(keyTag);
      this.MKSKIPPED.delete(keyTag);
      return { pqMessageKey: skipped.mk };
    }

    const chain = this.recvChains.get(epoch);
    if (!chain) {
      throw new Error(`[SPQR] No receive chain for epoch ${epoch}`);
    }

    if (N < chain.N) {
      throw new Error(`[SPQR] Message counter rollback rejected in epoch ${epoch} (${N} < ${chain.N})`);
    }

    const distance = N - chain.N;
    if (distance > this.maxSkipped) {
      throw new Error(`[SPQR] Large skip attack rejected: distance ${distance} exceeds limit ${this.maxSkipped}`);
    }

    // Fast-forward intermediate skipped keys
    while (chain.N < N) {
      const { pqMessageKey: skippedMK, nextCK: advCK } = KDF_SCKA_CK(chain.CK, chain.N);
      zeroizeKey(chain.CK);
      chain.CK = advCK;

      if (this.MKSKIPPED.size >= this.maxSkipped) {
        // Evict oldest skipped key
        const oldestKey = this.MKSKIPPED.keys().next().value;
        const evicted = this.MKSKIPPED.get(oldestKey);
        zeroizeKey(evicted.mk);
        this.MKSKIPPED.delete(oldestKey);
      }

      this.MKSKIPPED.set(`${epoch}:${chain.N}`, {
        mk: skippedMK,
        timestamp: Date.now(),
      });
      chain.N++;
    }

    // Derive target message key
    const { pqMessageKey, nextCK } = KDF_SCKA_CK(chain.CK, chain.N);
    zeroizeKey(chain.CK);
    chain.CK = nextCK;
    chain.N++;

    return { pqMessageKey };
  }

  /**
   * Clone state for transactional staging.
   */
  clone() {
    const copy = new SPQRState({
      isInitiator: this.isInitiator,
      suiteId: this.suiteId,
      sckaChunkSize: this.sckaChunkSize,
    });
    copy.RK = this.RK ? new Uint8Array(this.RK) : null;
    copy.currentEpoch = this.currentEpoch;

    for (const [ep, chain] of this.sendChains.entries()) {
      copy.sendChains.set(ep, {
        CK: new Uint8Array(chain.CK),
        N: chain.N,
        PN: chain.PN,
      });
    }
    for (const [ep, chain] of this.recvChains.entries()) {
      copy.recvChains.set(ep, {
        CK: new Uint8Array(chain.CK),
        N: chain.N,
        PN: chain.PN,
      });
    }
    for (const [tag, item] of this.MKSKIPPED.entries()) {
      copy.MKSKIPPED.set(tag, {
        mk: new Uint8Array(item.mk),
        timestamp: item.timestamp,
      });
    }
    copy.sckaState = this.sckaState;
    return copy;
  }

  zeroize() {
    if (this.RK) zeroizeKey(this.RK);
    for (const chain of this.sendChains.values()) {
      if (chain.CK) zeroizeKey(chain.CK);
    }
    for (const chain of this.recvChains.values()) {
      if (chain.CK) zeroizeKey(chain.CK);
    }
    for (const item of this.MKSKIPPED.values()) {
      if (item.mk) zeroizeKey(item.mk);
    }
    this.sendChains.clear();
    this.recvChains.clear();
    this.MKSKIPPED.clear();
  }
}
