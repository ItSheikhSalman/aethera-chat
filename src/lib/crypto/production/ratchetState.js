// ============================================================
// MUVLK Protocol V3 — Ratchet State & Policy Management
//
// Defines:
//  - Memory zeroization for ephemeral keys
//  - Centrally versioned policies for skipped keys and PQ rekey intervals
//  - Bounded SkippedKeyStore with TTL, max-capacity, and distance limits
//  - RatchetSessionState with strict separation of classical and PQ state
// ============================================================

/**
 * Zeroize key material in-place where JavaScript permits.
 * @param {Uint8Array|null|undefined} buffer
 */
export function zeroizeKey(buffer) {
  if (buffer instanceof Uint8Array) {
    buffer.fill(0);
  }
}

/**
 * Centrally configured and versioned policies for skipped-key caching.
 * Protects against memory exhaustion while supporting normal network packet reordering.
 */
export const RATCHET_POLICY = {
  VERSION: '3.0.0',
  MAX_SKIPPED_KEYS: 1000,
  MAX_RATCHET_DISTANCE: 2000,
  SKIPPED_KEY_TTL_MS: 300000, // 5 minutes
};

/**
 * Centrally configured policies for Post-Quantum rekey triggers.
 * Differentiated by suite performance profiles.
 */
export const PQ_REKEY_POLICIES = {
  MUVLK_V3_MAXIMUM_PQ: {
    name: 'MUVLK_V3_MAXIMUM_PQ',
    rekeyMessageInterval: 100, // ML-KEM-1024 every 100 messages
    rekeyTimeIntervalMs: 600000, // 10 minutes
    rekeyOnReconnect: true,
    rekeyOnIdentityChange: true,
  },
  MUVLK_V3_STANDARD: {
    name: 'MUVLK_V3_STANDARD',
    rekeyMessageInterval: 50, // ML-KEM-768 every 50 messages
    rekeyTimeIntervalMs: 300000, // 5 minutes
    rekeyOnReconnect: true,
    rekeyOnIdentityChange: true,
  },
};

/**
 * Explicit state machine for Post-Quantum rekeying.
 */
export const PQ_REKEY_STATE = {
  IDLE: 'IDLE',
  OFFER_SENT: 'OFFER_SENT',
  OFFER_RECEIVED: 'OFFER_RECEIVED',
  CIPHERTEXT_SENT: 'CIPHERTEXT_SENT',
  CIPHERTEXT_RECEIVED: 'CIPHERTEXT_RECEIVED',
  CONFIRMED: 'CONFIRMED',
  COMMITTED: 'COMMITTED',
};

/**
 * Bounded Skipped-Message Key Cache.
 * Stores skipped keys when packet delivery is reordered.
 * Keys are zeroized upon consumption, TTL expiration, or eviction.
 */
export class SkippedKeyStore {
  constructor(policy = RATCHET_POLICY) {
    this.policy = policy;
    // Key format: `${ecGeneration}:${counter}` -> { ecKey, pqKey, addedAt }
    this.store = new Map();
  }

  _makeKey(ecGeneration, counter) {
    return `${ecGeneration}:${counter}`;
  }

  /**
   * Remove expired keys and zeroize them.
   */
  pruneExpired(now = Date.now()) {
    const expiredKeys = [];
    for (const [id, entry] of this.store.entries()) {
      if (now - entry.addedAt > this.policy.SKIPPED_KEY_TTL_MS) {
        expiredKeys.push(id);
      }
    }
    for (const id of expiredKeys) {
      const entry = this.store.get(id);
      if (entry) {
        zeroizeKey(entry.ecKey);
        zeroizeKey(entry.pqKey);
        this.store.delete(id);
      }
    }
  }

  /**
   * Store a skipped message key pair (classical + PQ).
   */
  add(ecGeneration, counter, ecKey, pqKey) {
    this.pruneExpired();

    if (this.store.size >= this.policy.MAX_SKIPPED_KEYS) {
      // Evict oldest entry
      const oldestId = this.store.keys().next().value;
      if (oldestId) {
        const entry = this.store.get(oldestId);
        if (entry) {
          zeroizeKey(entry.ecKey);
          zeroizeKey(entry.pqKey);
        }
        this.store.delete(oldestId);
      }
    }

    const id = this._makeKey(ecGeneration, counter);
    this.store.set(id, {
      ecKey: new Uint8Array(ecKey),
      pqKey: new Uint8Array(pqKey),
      addedAt: Date.now(),
    });
  }

  /**
   * Consume a skipped message key. Returns the keys and removes them from the store.
   */
  peek(ecGeneration, counter) {
    this.pruneExpired();
    const entry = this.store.get(this._makeKey(ecGeneration, counter));
    return entry ? { ecKey: new Uint8Array(entry.ecKey), pqKey: new Uint8Array(entry.pqKey) } : null;
  }

  consume(ecGeneration, counter) {
    this.pruneExpired();
    const id = this._makeKey(ecGeneration, counter);
    const entry = this.store.get(id);
    if (!entry) return null;

    this.store.delete(id);
    return {
      ecKey: entry.ecKey,
      pqKey: entry.pqKey,
    };
  }

  has(ecGeneration, counter) {
    return this.store.has(this._makeKey(ecGeneration, counter));
  }

  get size() {
    return this.store.size;
  }

  clear() {
    for (const entry of this.store.values()) {
      zeroizeKey(entry.ecKey);
      zeroizeKey(entry.pqKey);
    }
    this.store.clear();
  }
}

/**
 * Pairwise Continuous Hybrid Ratchet Session State.
 * Maintains explicit separation of classical and post-quantum state.
 */
export class RatchetSessionState {
  constructor({
    sessionId,
    suiteId,
    myPeerId,
    theirPeerId,
    isInitiator,
    ratchetPolicy = RATCHET_POLICY,
    pqPolicy = null,
  }) {
    this.sessionId = sessionId;
    this.suiteId = suiteId;
    this.myPeerId = myPeerId;
    this.theirPeerId = theirPeerId;
    this.isInitiator = isInitiator;

    this.policy = ratchetPolicy;
    this.pqPolicy = pqPolicy || PQ_REKEY_POLICIES[suiteId] || PQ_REKEY_POLICIES.MUVLK_V3_MAXIMUM_PQ;

    // --- Classical X25519 Double Ratchet State ---
    this.ecRatchetRoot = null;        // 32-byte PRK
    this.ecSendChain = null;          // 32-byte PRK
    this.ecReceiveChain = null;       // 32-byte PRK
    this.ecGeneration = 0;            // increments on DH step
    this.ecSendCounter = 0;           // increments on each message sent
    this.ecRecvCounter = 0;           // increments on each message received
    this.ecPrevSendLen = 0;           // length of previous send chain for skipped-message handling

    this.localDHPrivate = null;       // Uint8Array(32)
    this.localDHPublic = null;        // Uint8Array(32)
    this.remoteDHPublic = null;       // Uint8Array(32)

    // --- Authenticated Sparse Post-Quantum Rekey State ---
    this.pqRatchetRoot = null;        // 32-byte PRK
    this.pqSendChain = null;          // 32-byte PRK
    this.pqReceiveChain = null;       // 32-byte PRK
    this.pqGeneration = 0;            // increments on committed PQ rekey
    this.pqSendCounter = 0;
    this.pqRecvCounter = 0;

    this.pqState = PQ_REKEY_STATE.IDLE;
    this.localKEMKeyPair = null;      // { publicKey, secretKey }
    this.remoteKEMPublicKey = null;   // Uint8Array
    this.pendingPQOffer = null;       // Active offer context
    this.pendingPQCandidateRoot = null; // Candidate root awaiting confirmation
    this.pendingPQSendChain = null;   // Candidate send chain awaiting commit
    this.pendingPQReceiveChain = null;// Candidate receive chain awaiting commit
    this.pendingPQGeneration = null;  // Candidate target generation
    this.lastPQRekeyMessageCount = 0;
    this.lastPQRekeyTime = Date.now();

    // --- Phase 3.5 ML-KEM Braid SCKA State ---
    this.pqMode = 'SPARSE_REKEY';     // 'SPARSE_REKEY' (Phase 3 baseline) | 'BRAID' (Phase 3.5 SCKA)
    this.braidState = null;           // Active BraidState instance when pqMode === 'BRAID'
    this.sckaChunkSize = 64;

    // --- Bounded Skipped Message Store ---
    this.skippedKeys = new SkippedKeyStore(this.policy);
  }

  /**
   * Determine if we have authorization to initiate a PQ rekey for the next generation.
   * Deterministic tie-breaking prevents race conditions / collision when both peers
   * reach the rekey threshold simultaneously.
   */
  canInitiatePQRekey() {
    if (this.pqState !== PQ_REKEY_STATE.IDLE) return false;
    // Tie-breaker: initiator of session or lexicographical peer ID
    if (this.myPeerId === this.theirPeerId) return this.isInitiator;
    return this.myPeerId < this.theirPeerId;
  }

  /**
   * Check if policy threshold demands a PQ rekey.
   */
  isPQRekeyDue() {
    const msgsSince = this.ecSendCounter + this.ecRecvCounter - this.lastPQRekeyMessageCount;
    const timeSince = Date.now() - this.lastPQRekeyTime;
    return (
      msgsSince >= this.pqPolicy.rekeyMessageInterval ||
      timeSince >= this.pqPolicy.rekeyTimeIntervalMs
    );
  }

  /**
   * Securely destroy active session state on closure / reconnect.
   */
  destroy() {
    zeroizeKey(this.ecRatchetRoot);
    zeroizeKey(this.ecSendChain);
    zeroizeKey(this.ecReceiveChain);
    zeroizeKey(this.localDHPrivate);
    zeroizeKey(this.pqRatchetRoot);
    zeroizeKey(this.pqSendChain);
    zeroizeKey(this.pqReceiveChain);
    if (this.localKEMKeyPair?.secretKey) {
      zeroizeKey(this.localKEMKeyPair.secretKey);
    }
    zeroizeKey(this.pendingPQCandidateRoot);
    zeroizeKey(this.pendingPQSendChain);
    zeroizeKey(this.pendingPQReceiveChain);
    this.skippedKeys.clear();
  }
}
