// ============================================================
// MUVLK Protocol V3 — Continuous Hybrid Ratchet Engine
//
// Implements:
//  - Two independent ratchets: Classical X25519 Double Ratchet + Sparse Post-Quantum Ratchet
//  - Hybrid Message Key derivation: KDF(ECMessageKey, PQMessageKey)
//  - Transactional state updates for both sender and receiver (fail-safe against desync)
//  - Role-correct two-step DH ratchet root transitions
//  - Bounded skipped-message key caching with TTL zeroization
//  - Strict header authentication in XChaCha20-Poly1305 AAD
// ============================================================

import {
  generateX25519KeyPair,
  x25519SharedSecret,
} from './x25519.js';
import { hkdfExtract, hkdfExpand } from './keySchedule.js';
import {
  RatchetSessionState,
  SkippedKeyStore,
  zeroizeKey,
  RATCHET_POLICY,
  PQ_REKEY_STATE,
} from './ratchetState.js';
import { commitPQSessionState } from './pqRatchet.js';
import {
  encryptMessageV3,
  decryptMessageV3,
} from './messageEncryption.js';
import {
  createEnvelopeHeader,
  serializeEnvelopeAAD,
  serializeEnvelopeForWire,
  parseEnvelopeFromWire,
  MESSAGE_TYPE,
  MESSAGE_PROTOCOL_VERSION,
} from './messageEnvelope.js';
import {
  initBraidAlice,
  initBraidBob,
  sckaSend,
  sckaReceive,
} from './mlkemBraid.js';

const TE = new TextEncoder();

/**
 * Initialize a pair of independent classical and PQ ratchets from SessionRoot.
 */
export async function initRatchetSession({
  sessionRoot,
  isInitiator,
  suiteId,
  sessionId,
  myPeerId,
  theirPeerId,
  pqMode = 'SPARSE_REKEY', // 'SPARSE_REKEY' (Phase 3 baseline) | 'BRAID' (Phase 3.5 SCKA)
  sckaChunkSize = 64,
}) {
  const session = new RatchetSessionState({
    sessionId,
    suiteId,
    myPeerId,
    theirPeerId,
    isInitiator,
  });
  session.pqMode = pqMode;
  session.sckaChunkSize = sckaChunkSize;

  // 1. Classical RatchetRoot0
  const ecPrk = await crypto.subtle.importKey(
    'raw',
    sessionRoot,
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign']
  );
  session.ecRatchetRoot = await hkdfExpand(ecPrk, 'muvlk-v3/ratchet/root', 32);

  // Directional classical chains
  const ecRootPrk = await crypto.subtle.importKey(
    'raw',
    session.ecRatchetRoot,
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign']
  );
  const [ecChainA, ecChainB] = await Promise.all([
    hkdfExpand(ecRootPrk, 'muvlk-v3/ratchet/chain-a', 32),
    hkdfExpand(ecRootPrk, 'muvlk-v3/ratchet/chain-b', 32),
  ]);

  // 2. Post-Quantum RatchetRoot0
  session.pqRatchetRoot = await hkdfExpand(ecPrk, 'muvlk-v3/pq-ratchet/root', 32);
  const pqRootPrk = await crypto.subtle.importKey(
    'raw',
    session.pqRatchetRoot,
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign']
  );
  const [pqChainA, pqChainB] = await Promise.all([
    hkdfExpand(pqRootPrk, 'muvlk-v3/pq-ratchet/chain-a', 32),
    hkdfExpand(pqRootPrk, 'muvlk-v3/pq-ratchet/chain-b', 32),
  ]);

  if (isInitiator) {
    session.ecSendChain = ecChainA;
    session.ecReceiveChain = ecChainB;
    session.pqSendChain = pqChainA;
    session.pqReceiveChain = pqChainB;
  } else {
    session.ecSendChain = ecChainB;
    session.ecReceiveChain = ecChainA;
    session.pqSendChain = pqChainB;
    session.pqReceiveChain = pqChainA;
  }

  // Initial ephemeral X25519 DH keypair
  const initialDH = generateX25519KeyPair();
  session.localDHPrivate = initialDH.privateKey;
  session.localDHPublic = initialDH.publicKey;

  // Phase 3.5: Initialize ML-KEM Braid SCKA state if requested
  if (pqMode === 'BRAID') {
    session.braidState = isInitiator
      ? initBraidAlice({ sharedSecret: session.pqRatchetRoot, suiteId, chunkSize: sckaChunkSize })
      : initBraidBob({ sharedSecret: session.pqRatchetRoot, suiteId, chunkSize: sckaChunkSize });
  }

  return session;
}

function u64(n) {
  const b = new Uint8Array(8);
  const v = new DataView(b.buffer);
  v.setUint32(0, Math.floor(n / 0x100000000), false);
  v.setUint32(4, n % 0x100000000, false);
  return b;
}

export const HYBRID_CONTEXT_FIELD_IDS = {
  ProtocolLabel: 1,
  SessionID: 2,
  ECGeneration: 3,
  PQGeneration: 4,
  MessageCounter: 5,
  SenderID: 6,
  RecipientID: 7,
};

/**
 * Canonical binary length-prefixed encoding of the hybrid KDF context:
 * [fieldId:u16][len:u32][value]
 */
export function serializeHybridContext({
  sessionId,
  ecGeneration,
  pqGeneration,
  messageCounter,
  senderId,
  recipientId,
}) {
  const fields = [
    [HYBRID_CONTEXT_FIELD_IDS.ProtocolLabel, TE.encode('muvlk-v3/hybrid-message-key')],
    [HYBRID_CONTEXT_FIELD_IDS.SessionID, TE.encode(sessionId)],
    [HYBRID_CONTEXT_FIELD_IDS.ECGeneration, u64(ecGeneration ?? 0)],
    [HYBRID_CONTEXT_FIELD_IDS.PQGeneration, u64(pqGeneration ?? 0)],
    [HYBRID_CONTEXT_FIELD_IDS.MessageCounter, u64(messageCounter ?? 0)],
  ];
  if (senderId) fields.push([HYBRID_CONTEXT_FIELD_IDS.SenderID, TE.encode(senderId)]);
  if (recipientId) fields.push([HYBRID_CONTEXT_FIELD_IDS.RecipientID, TE.encode(recipientId)]);

  let total = 0;
  for (const [, val] of fields) {
    total += 2 + 4 + val.length;
  }
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  let o = 0;
  for (const [id, val] of fields) {
    view.setUint16(o, id, false); o += 2;
    view.setUint32(o, val.length, false); o += 4;
    out.set(val, o); o += val.length;
  }
  return out;
}

/**
 * Combine independent Classical and Post-Quantum message keys into FinalMessageKey.
 *
 * PRK = HKDF-Extract(salt = pqMessageKey, ikm = ecMessageKey)
 * FinalMessageKey = HKDF-Expand(PRK, canonicalHybridContext, 32)
 */
export async function deriveHybridMessageKey({
  ecMessageKey,
  pqMessageKey,
  sessionId,
  ecGeneration,
  pqGeneration,
  messageCounter,
  senderId,
  recipientId,
}) {
  const prk = await hkdfExtract(pqMessageKey, ecMessageKey);
  const canonicalContext = serializeHybridContext({
    sessionId,
    ecGeneration,
    pqGeneration,
    messageCounter,
    senderId,
    recipientId,
  });
  const hybridKey = await hkdfExpand(prk, canonicalContext, 32);
  return hybridKey;
}

/**
 * Encrypt an outgoing message using the Continuous Hybrid Ratchet.
 *
 * TRANSACTIONAL:
 * Derives candidate keys, attempts encryption. Only commits advancement and
 * increments counter after encryption succeeds. Zeroizes disposable keys.
 */
export async function ratchetEncrypt(session, plaintextStr, messageType = MESSAGE_TYPE.CHAT) {
  if (!session.ecSendChain || !session.pqSendChain) {
    throw new Error('ratchetEncrypt: ratchet session not initialized');
  }

  // 1. Classical Symmetric step
  const ecPrk = await crypto.subtle.importKey('raw', session.ecSendChain, { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  const [ecMessageKey, nextEcSendChain] = await Promise.all([
    hkdfExpand(ecPrk, 'muvlk-v3/ratchet/ec-message-key', 32),
    hkdfExpand(ecPrk, 'muvlk-v3/ratchet/ec-next-chain', 32),
  ]);

  // 2. Post-Quantum Symmetric step
  const pqPrk = await crypto.subtle.importKey('raw', session.pqSendChain, { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  const [pqMessageKey, nextPqSendChain] = await Promise.all([
    hkdfExpand(pqPrk, 'muvlk-v3/pq-ratchet/pq-message-key', 32),
    hkdfExpand(pqPrk, 'muvlk-v3/pq-ratchet/pq-next-chain', 32),
  ]);

  const currentCounter = session.ecSendCounter;
  let finalMessageKey = null;

  try {
    // 3. Derive Hybrid Message Key
    finalMessageKey = await deriveHybridMessageKey({
      ecMessageKey,
      pqMessageKey,
      sessionId: session.sessionId,
      ecGeneration: session.ecGeneration,
      pqGeneration: session.pqGeneration,
      messageCounter: currentCounter,
      senderId: session.myPeerId,
      recipientId: session.theirPeerId,
    });

    // 4. Create envelope header with full ratchet metadata
    const header = createEnvelopeHeader({
      suiteId: session.suiteId,
      sessionId: session.sessionId,
      senderId: session.myPeerId,
      recipientId: session.theirPeerId,
      keyEpoch: 1,
      messageCounter: currentCounter,
      messageType,
      ratchetGeneration: session.ecGeneration,
      previousChainLength: session.ecPrevSendLen,
      senderRatchetPublicKey: session.localDHPublic,
      pqGeneration: session.pqGeneration,
    });

    // Phase 3.5: Step Braid SCKA if active
    if (session.pqMode === 'BRAID' && session.braidState) {
      const sckaOut = sckaSend(session.braidState);
      session.braidState = sckaOut.state;
      header.sckaMsg = sckaOut.msg;
      if (sckaOut.outputKey) {
        // Mix fresh SCKA key into post-quantum ratchet root.
        // The root accumulates fresh PQ entropy from completed Braid epochs.
        // The active symmetric message chains continue stepping uninterrupted.
        const rootPrk = await hkdfExtract(session.pqRatchetRoot, sckaOut.outputKey.sharedSecret);
        const newRoot = await hkdfExpand(rootPrk, 'muvlk-v3/hybrid-scka-key', 32);
        zeroizeKey(session.pqRatchetRoot);
        session.pqRatchetRoot = newRoot;
      }
    }

    // 5. Seal into wire envelope using AEAD
    const aad = serializeEnvelopeAAD(header);
    const plaintext = TE.encode(plaintextStr);
    const ciphertext = encryptMessageV3(plaintext, finalMessageKey, header.Nonce, aad);

    const wireEnvelope = serializeEnvelopeForWire(header, ciphertext);

    // 6. COMMIT TRANSACTION: Advance chains and increment counters
    zeroizeKey(session.ecSendChain);
    zeroizeKey(session.pqSendChain);
    session.ecSendChain = nextEcSendChain;
    session.pqSendChain = nextPqSendChain;
    session.ecSendCounter++;
    session.pqSendCounter++;

    return wireEnvelope;
  } finally {
    // Zeroize ephemeral message keys immediately
    zeroizeKey(ecMessageKey);
    zeroizeKey(pqMessageKey);
    if (finalMessageKey) zeroizeKey(finalMessageKey);
    if (session.ecSendChain !== nextEcSendChain) zeroizeKey(nextEcSendChain);
    if (session.pqSendChain !== nextPqSendChain) zeroizeKey(nextPqSendChain);
  }
}

/**
 * Decrypt an incoming message using the Continuous Hybrid Ratchet.
 *
 * TRANSACTIONAL:
 * Validates header, performs DH ratchet step if a new public key arrived,
 * recovers skipped keys if needed, and only commits state after AEAD verification succeeds.
 */
const RECEIVE_KEY_FIELDS = [
  'ecRatchetRoot', 'ecReceiveChain', 'pqRatchetRoot', 'pqSendChain',
  'pqReceiveChain', 'pendingPQCandidateRoot', 'pendingPQSendChain',
  'pendingPQReceiveChain',
];

export async function ratchetDecrypt(session, wireEnvelope) {
  // Unauthenticated counters, DH headers and PQ promotion operate on disposable
  // candidate state. Preserve concurrent send-only changes when committing.
  const candidate = Object.assign(Object.create(Object.getPrototypeOf(session)), session);
  for (const field of RECEIVE_KEY_FIELDS) {
    if (candidate[field]) candidate[field] = new Uint8Array(candidate[field]);
  }
  if (candidate.localKEMKeyPair) {
    candidate.localKEMKeyPair = {
      ...candidate.localKEMKeyPair,
      secretKey: new Uint8Array(candidate.localKEMKeyPair.secretKey),
    };
  }
  candidate.skippedKeys = new SkippedKeyStore(session.skippedKeys.policy);
  for (const [id, entry] of session.skippedKeys.store) {
    candidate.skippedKeys.store.set(id, {
      ...entry,
      ecKey: new Uint8Array(entry.ecKey),
      pqKey: new Uint8Array(entry.pqKey),
    });
  }
  const before = { ...candidate };
  try {
    const result = await decryptRatchetCandidate(candidate, wireEnvelope);
    for (const field of Object.keys(before)) {
      if (field === 'skippedKeys' || candidate[field] === before[field]) continue;
      zeroizeKey(session[field]);
      if (field === 'localKEMKeyPair') zeroizeKey(session.localKEMKeyPair?.secretKey);
      session[field] = candidate[field];
    }
    session.skippedKeys.clear();
    session.skippedKeys.store = candidate.skippedKeys.store;
    candidate.skippedKeys.store = new Map();
    return result;
  } finally {
    for (const field of RECEIVE_KEY_FIELDS) {
      if (before[field] !== session[field]) zeroizeKey(before[field]);
      if (candidate[field] !== session[field]) zeroizeKey(candidate[field]);
    }
    if (before.localKEMKeyPair !== session.localKEMKeyPair) zeroizeKey(before.localKEMKeyPair?.secretKey);
    if (candidate.localKEMKeyPair !== session.localKEMKeyPair) zeroizeKey(candidate.localKEMKeyPair?.secretKey);
    candidate.skippedKeys.clear();
  }
}

async function decryptRatchetCandidate(session, wireEnvelope) {
  const { header, ciphertext } = parseEnvelopeFromWire(wireEnvelope);

  // 1. Structural and session validation
  if (header.ProtocolVersion !== MESSAGE_PROTOCOL_VERSION) {
    throw new Error(`ratchetDecrypt: unsupported protocol version ${header.ProtocolVersion}`);
  }
  if (header.SessionID !== session.sessionId) {
    throw new Error(`ratchetDecrypt: SessionID mismatch (got ${header.SessionID}, expected ${session.sessionId})`);
  }
  if (header.SuiteID !== session.suiteId) {
    throw new Error(`ratchetDecrypt: SuiteID mismatch (got ${header.SuiteID}, expected ${session.suiteId})`);
  }
  if (header.SenderID !== session.theirPeerId) {
    throw new Error(`ratchetDecrypt: SenderID mismatch (got ${header.SenderID}, expected ${session.theirPeerId})`);
  }
  if (header.RecipientID !== session.myPeerId) throw new Error('ratchetDecrypt: RecipientID mismatch');

  // 2. Check Skipped Keys Store first (skipped messages from past generations)
  if (session.skippedKeys.has(header.RatchetGeneration, header.MessageCounter)) {
    const { ecKey, pqKey } = session.skippedKeys.peek(header.RatchetGeneration, header.MessageCounter);
    let hybridKey, plaintextBytes;
    try {
      hybridKey = await deriveHybridMessageKey({
        ecMessageKey: ecKey,
        pqMessageKey: pqKey,
        sessionId: session.sessionId,
        ecGeneration: header.RatchetGeneration,
        pqGeneration: header.PQGeneration,
        messageCounter: header.MessageCounter,
        senderId: header.SenderID,
        recipientId: session.myPeerId,
      });
      const aad = serializeEnvelopeAAD(header);
      plaintextBytes = decryptMessageV3(ciphertext, hybridKey, header.Nonce, aad);
      const consumed = session.skippedKeys.consume(header.RatchetGeneration, header.MessageCounter);
      zeroizeKey(consumed.ecKey); zeroizeKey(consumed.pqKey);
      return {
        plaintext: new TextDecoder().decode(plaintextBytes),
        header,
      };
    } finally {
      zeroizeKey(ecKey);
      zeroizeKey(pqKey);
      zeroizeKey(hybridKey);
      zeroizeKey(plaintextBytes);
    }
  }

  // 3. Generation bounds and ratchet public key validation
  if (header.RatchetGeneration < session.ecGeneration) {
    throw new Error(`ratchetDecrypt: generation rollback rejected (${header.RatchetGeneration} < ${session.ecGeneration})`);
  }
  if (header.RatchetGeneration > session.ecGeneration + 1) {
    throw new Error(`ratchetDecrypt: generation jump rejected (${header.RatchetGeneration} > ${session.ecGeneration + 1})`);
  }

  const incomingRatchetPk = header.SenderRatchetPublicKey;
  if (incomingRatchetPk) {
    if (incomingRatchetPk.length !== 32) {
      throw new Error(`ratchetDecrypt: invalid ratchet public key length (${incomingRatchetPk.length})`);
    }
    if (session.remoteDHPublic) {
      const pkMatches = Buffer.from(incomingRatchetPk).equals(Buffer.from(session.remoteDHPublic));
      if (header.RatchetGeneration === session.ecGeneration && !pkMatches) {
        throw new Error(`ratchetDecrypt: public key mismatch for current generation ${session.ecGeneration}`);
      }
      if (header.RatchetGeneration > session.ecGeneration && pkMatches) {
        throw new Error(`ratchetDecrypt: replayed public key for new generation ${header.RatchetGeneration}`);
      }
    }
  }

  // Dual-generation PQ promotion if responder/sender already advanced
  if (header.PQGeneration === session.pqGeneration + 1) {
    if (session.pendingPQCandidateRoot && session.pqState === PQ_REKEY_STATE.CONFIRMED) {
      await commitPQSessionState(session);
    } else {
      throw new Error(`ratchetDecrypt: unconfirmed PQ generation jump (got ${header.PQGeneration}, current ${session.pqGeneration})`);
    }
  } else if (header.PQGeneration < session.pqGeneration) {
    throw new Error(`ratchetDecrypt: PQ generation rollback rejected (${header.PQGeneration} < ${session.pqGeneration})`);
  } else if (header.PQGeneration > session.pqGeneration + 1) {
    throw new Error(`ratchetDecrypt: PQ generation jump rejected (${header.PQGeneration} > ${session.pqGeneration + 1})`);
  }

  const isNewDHPublicKey = incomingRatchetPk && (
    (!session.remoteDHPublic && header.RatchetGeneration > session.ecGeneration) ||
    (session.remoteDHPublic && !Buffer.from(incomingRatchetPk).equals(Buffer.from(session.remoteDHPublic)))
  );

  if (!session.remoteDHPublic && incomingRatchetPk && !isNewDHPublicKey) {
    session.remoteDHPublic = incomingRatchetPk;
  }

  // 4. Classical DH Ratchet Step (if new remote ratchet key arrived)
  if (isNewDHPublicKey) {
    // Fast-forward any remaining skipped messages in previous generation
    const prevChainLen = header.PreviousChainLength || 0;
    if (prevChainLen > session.ecRecvCounter) {
      await fastForwardReceiveChain(session, prevChainLen);
    }

    // Derive receiving DH secret using local private + remote public
    const dhReceive = x25519SharedSecret(session.localDHPrivate, incomingRatchetPk);
    const rootPrkRecv = await hkdfExtract(session.ecRatchetRoot, dhReceive);
    const [newEcRoot, newRecvChain] = await Promise.all([
      hkdfExpand(rootPrkRecv, 'muvlk-v3/ratchet/root-step', 32),
      hkdfExpand(rootPrkRecv, 'muvlk-v3/ratchet/dh-chain', 32),
    ]);

    zeroizeKey(session.ecRatchetRoot);
    zeroizeKey(session.ecReceiveChain);
    zeroizeKey(dhReceive);

    session.remoteDHPublic = incomingRatchetPk;
    session.ecRatchetRoot = newEcRoot;
    session.ecReceiveChain = newRecvChain;
    session.ecRecvCounter = 0;
    session.ecGeneration = header.RatchetGeneration;
  }

  // 5. Handle Out-of-Order / Skipped Counter
  if (header.MessageCounter < session.ecRecvCounter) {
    throw new Error(`ratchetDecrypt: counter rollback rejected (${header.MessageCounter} < ${session.ecRecvCounter})`);
  }

  const distance = header.MessageCounter - session.ecRecvCounter;
  if (distance > RATCHET_POLICY.MAX_RATCHET_DISTANCE) {
    throw new Error(`ratchetDecrypt: counter distance ${distance} exceeds MAX_RATCHET_DISTANCE (${RATCHET_POLICY.MAX_RATCHET_DISTANCE})`);
  }

  // Fast-forward receive chain up to header.MessageCounter
  if (distance > 0) {
    await fastForwardReceiveChain(session, header.MessageCounter);
  }

  // 6. Derive candidate keys for this message
  const ecPrk = await crypto.subtle.importKey('raw', session.ecReceiveChain, { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  const [candidateEcMsgKey, nextEcRecvChain] = await Promise.all([
    hkdfExpand(ecPrk, 'muvlk-v3/ratchet/ec-message-key', 32),
    hkdfExpand(ecPrk, 'muvlk-v3/ratchet/ec-next-chain', 32),
  ]);

  const pqPrk = await crypto.subtle.importKey('raw', session.pqReceiveChain, { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  const [candidatePqMsgKey, nextPqRecvChain] = await Promise.all([
    hkdfExpand(pqPrk, 'muvlk-v3/pq-ratchet/pq-message-key', 32),
    hkdfExpand(pqPrk, 'muvlk-v3/pq-ratchet/pq-next-chain', 32),
  ]);

  let candidateHybridKey = null, plaintextBytes = null;

  try {
    candidateHybridKey = await deriveHybridMessageKey({
      ecMessageKey: candidateEcMsgKey,
      pqMessageKey: candidatePqMsgKey,
      sessionId: session.sessionId,
      ecGeneration: header.RatchetGeneration,
      pqGeneration: header.PQGeneration,
      messageCounter: header.MessageCounter,
      senderId: header.SenderID,
      recipientId: session.myPeerId,
    });

    // 7. Attempt AEAD Decryption
    const aad = serializeEnvelopeAAD(header);
    plaintextBytes = decryptMessageV3(ciphertext, candidateHybridKey, header.Nonce, aad);

    // 8. COMMIT TRANSACTION: Successful AEAD commit advances receive chain
    zeroizeKey(session.ecReceiveChain);
    zeroizeKey(session.pqReceiveChain);
    session.ecReceiveChain = nextEcRecvChain;
    session.pqReceiveChain = nextPqRecvChain;
    session.ecRecvCounter++;
    session.pqRecvCounter++;

    // Phase 3.5: Step Braid SCKA on receive side if active
    if (session.pqMode === 'BRAID' && session.braidState && header.sckaMsg) {
      const sckaIn = sckaReceive(session.braidState, header.sckaMsg);
      session.braidState = sckaIn.state;
      if (sckaIn.outputKey) {
        // Mix fresh SCKA key into post-quantum ratchet root.
        // The root accumulates fresh PQ entropy from completed Braid epochs.
        // The active symmetric message chains continue stepping uninterrupted.
        const rootPrk = await hkdfExtract(session.pqRatchetRoot, sckaIn.outputKey.sharedSecret);
        const newRoot = await hkdfExpand(rootPrk, 'muvlk-v3/hybrid-scka-key', 32);
        zeroizeKey(session.pqRatchetRoot);
        session.pqRatchetRoot = newRoot;
      }
    }

    return {
      plaintext: new TextDecoder().decode(plaintextBytes),
      header,
    };
  } finally {
    zeroizeKey(candidateEcMsgKey);
    zeroizeKey(candidatePqMsgKey);
    if (candidateHybridKey) zeroizeKey(candidateHybridKey);
    zeroizeKey(plaintextBytes);
    if (session.ecReceiveChain !== nextEcRecvChain) zeroizeKey(nextEcRecvChain);
    if (session.pqReceiveChain !== nextPqRecvChain) zeroizeKey(nextPqRecvChain);
  }
}

/**
 * Fast-forward receive chain, storing intermediate skipped keys in the bounded cache.
 */
async function fastForwardReceiveChain(session, targetCounter) {
  if (targetCounter - session.ecRecvCounter > RATCHET_POLICY.MAX_RATCHET_DISTANCE) {
    throw new Error('ratchetDecrypt: previous chain distance exceeds MAX_RATCHET_DISTANCE');
  }
  while (session.ecRecvCounter < targetCounter) {
    const ecPrk = await crypto.subtle.importKey('raw', session.ecReceiveChain, { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
    const [ecKey, nextEcChain] = await Promise.all([
      hkdfExpand(ecPrk, 'muvlk-v3/ratchet/ec-message-key', 32),
      hkdfExpand(ecPrk, 'muvlk-v3/ratchet/ec-next-chain', 32),
    ]);

    const pqPrk = await crypto.subtle.importKey('raw', session.pqReceiveChain, { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
    const [pqKey, nextPqChain] = await Promise.all([
      hkdfExpand(pqPrk, 'muvlk-v3/pq-ratchet/pq-message-key', 32),
      hkdfExpand(pqPrk, 'muvlk-v3/pq-ratchet/pq-next-chain', 32),
    ]);

    session.skippedKeys.add(session.ecGeneration, session.ecRecvCounter, ecKey, pqKey);

    zeroizeKey(session.ecReceiveChain);
    zeroizeKey(session.pqReceiveChain);
    zeroizeKey(ecKey);
    zeroizeKey(pqKey);

    session.ecReceiveChain = nextEcChain;
    session.pqReceiveChain = nextPqChain;
    session.ecRecvCounter++;
    session.pqRecvCounter++;
  }
}

/**
 * Step the classical X25519 DH ratchet.
 * Generates a fresh local DH keypair and computes a new send chain.
 */
export async function stepDHRatchet(session) {
  if (!session.remoteDHPublic) {
    throw new Error('stepDHRatchet: cannot step without remote public key');
  }
  const newLocalDH = generateX25519KeyPair();
  const dhSend = x25519SharedSecret(newLocalDH.privateKey, session.remoteDHPublic);
  const rootPrkSend = await hkdfExtract(session.ecRatchetRoot, dhSend);
  const [newEcRoot, newSendChain] = await Promise.all([
    hkdfExpand(rootPrkSend, 'muvlk-v3/ratchet/root-step', 32),
    hkdfExpand(rootPrkSend, 'muvlk-v3/ratchet/dh-chain', 32),
  ]);

  zeroizeKey(session.localDHPrivate);
  zeroizeKey(session.ecRatchetRoot);
  zeroizeKey(session.ecSendChain);
  zeroizeKey(dhSend);

  session.localDHPrivate = newLocalDH.privateKey;
  session.localDHPublic = newLocalDH.publicKey;
  session.ecRatchetRoot = newEcRoot;
  session.ecSendChain = newSendChain;
  session.ecPrevSendLen = session.ecSendCounter;
  session.ecSendCounter = 0;
  session.ecGeneration++;
}
