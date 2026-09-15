// ============================================================
// MUVLK Protocol V3 — Authenticated Sparse Post-Quantum Rekey State Machine
//
// Implements:
//  - Ephemeral ML-KEM-768 (Standard) and ML-KEM-1024 (Maximum PQ) rekeying
//  - Explicit 4-step state machine with candidate commit gating:
//      IDLE -> OFFER_SENT / OFFER_RECEIVED -> CIPHERTEXT_SENT / CIPHERTEXT_RECEIVED
//      -> CONFIRMED -> COMMITTED (via ACK or dual-generation promotion)
//  - Deterministic tie-breaking for simultaneous rekey collisions
//  - Explicit key confirmation tags before committing candidate PQ roots
//  - Independent PQ chain derivation for hybrid message key combination
// ============================================================

import {
  generateKemKeyPair,
  kemEncapsulate,
  kemDecapsulate,
  assertCiphertextLength,
} from './postQuantum.js';
import { getSuite } from './suiteRegistry.js';
import { hkdfExtract, hkdfExpand } from './keySchedule.js';
import { zeroizeKey, PQ_REKEY_STATE } from './ratchetState.js';
export { PQ_REKEY_STATE };
import { sha3_512 } from '@noble/hashes/sha3.js';

const TE = new TextEncoder();

export function hashBytes(bytes) {
  return sha3_512(bytes);
}

/**
 * Generate a fresh ephemeral ML-KEM key pair for a ratchet session.
 * Never reuses handshake keys.
 */
export function generatePQRatchetKeyPair(suiteId) {
  const suite = getSuite(suiteId);
  return generateKemKeyPair(suite.kem);
}

/**
 * Encapsulate to peer's ephemeral ML-KEM public key.
 */
export function pqRatchetEncapsulate(suiteId, peerPublicKey) {
  const suite = getSuite(suiteId);
  return kemEncapsulate(suite.kem, peerPublicKey);
}

/**
 * Decapsulate peer's ephemeral ML-KEM ciphertext using local secret key.
 */
export function pqRatchetDecapsulate(suiteId, localSecretKey, ciphertext) {
  const suite = getSuite(suiteId);
  assertCiphertextLength(suite.kem, ciphertext);
  return kemDecapsulate(suite.kem, ciphertext, localSecretKey);
}

/**
 * Compute the confirmation context bytes binding all parameters of the rekey.
 */
export function buildPQConfirmContext({
  sessionId,
  pqGeneration,
  kemPublicKeyHash,
  kemCiphertextHash,
  ecGeneration,
}) {
  const sBytes = TE.encode(sessionId);
  const totalLen = sBytes.length + 4 + 64 + 64 + 4;
  const out = new Uint8Array(totalLen);
  const view = new DataView(out.buffer);
  let o = 0;

  out.set(sBytes, o); o += sBytes.length;
  view.setUint32(o, pqGeneration, false); o += 4;
  out.set(kemPublicKeyHash, o); o += 64;
  out.set(kemCiphertextHash, o); o += 64;
  view.setUint32(o, ecGeneration, false);
  return out;
}

/**
 * Derive confirmation keys and tags from candidate PQ root.
 */
export async function derivePQConfirmationTags(candidatePQRoot, context) {
  const prk = await crypto.subtle.importKey(
    'raw',
    candidatePQRoot,
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign']
  );

  const [initiatorKeyBytes, responderKeyBytes] = await Promise.all([
    hkdfExpand(prk, 'muvlk-v3/pq-confirm/initiator', 32),
    hkdfExpand(prk, 'muvlk-v3/pq-confirm/responder', 32),
  ]);

  const initKey = await crypto.subtle.importKey('raw', initiatorKeyBytes, { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  const respKey = await crypto.subtle.importKey('raw', responderKeyBytes, { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);

  const [initTagBuffer, respTagBuffer] = await Promise.all([
    crypto.subtle.sign('HMAC', initKey, context),
    crypto.subtle.sign('HMAC', respKey, context),
  ]);

  zeroizeKey(initiatorKeyBytes);
  zeroizeKey(responderKeyBytes);

  return {
    initiatorTag: new Uint8Array(initTagBuffer),
    responderTag: new Uint8Array(respTagBuffer),
  };
}

/**
 * Step 1: Create a PQ Rekey Offer.
 * Initiator generates a fresh ephemeral ML-KEM keypair and broadcasts an offer.
 */
export function createPQOffer(sessionState) {
  if (sessionState.pqState !== PQ_REKEY_STATE.IDLE) {
    throw new Error(`createPQOffer: cannot offer while in state ${sessionState.pqState}`);
  }

  const keyPair = generatePQRatchetKeyPair(sessionState.suiteId);
  sessionState.localKEMKeyPair = keyPair;
  sessionState.pqState = PQ_REKEY_STATE.OFFER_SENT;

  const targetGeneration = sessionState.pqGeneration + 1;
  sessionState.pendingPQOffer = {
    targetGeneration,
    role: 'OFFERER',
    kemPublicKey: keyPair.publicKey,
    kemPublicKeyHash: hashBytes(keyPair.publicKey),
  };

  return {
    type: 'pq-rekey-offer',
    sessionId: sessionState.sessionId,
    pqGeneration: targetGeneration,
    kemPublicKey: Array.from(keyPair.publicKey),
  };
}

/**
 * Step 2: Process a PQ Rekey Offer and generate Ciphertext.
 * Responder encapsulates to the offer's public key, derives candidate root,
 * and returns ciphertext with responder confirmation tag.
 */
export async function processPQOfferAndRespond(sessionState, offerMsg) {
  // Validate generation and session
  if (offerMsg.sessionId !== sessionState.sessionId) {
    throw new Error('processPQOffer: sessionId mismatch');
  }

  const targetGen = sessionState.pqGeneration + 1;
  if (offerMsg.pqGeneration !== targetGen) {
    // Drop outdated or future rekeys
    throw new Error(`processPQOffer: invalid target generation (got ${offerMsg.pqGeneration}, expected ${targetGen})`);
  }

  // Handle simultaneous collision: if we also sent an offer, tie-break
  if (sessionState.pqState === PQ_REKEY_STATE.OFFER_SENT) {
    // Direct tie-break: lexicographically lower peerId wins (or session initiator breaks exact ties)
    const weWinTie = sessionState.myPeerId === sessionState.theirPeerId
      ? sessionState.isInitiator
      : sessionState.myPeerId < sessionState.theirPeerId;
    if (weWinTie) {
      // We retain our offer, ignore remote offer
      return null;
    } else {
      // Remote wins tie: discard our offer, proceed as responder
      if (sessionState.localKEMKeyPair?.secretKey) {
        zeroizeKey(sessionState.localKEMKeyPair.secretKey);
      }
      sessionState.localKEMKeyPair = null;
      sessionState.pendingPQOffer = null;
      sessionState.pqState = PQ_REKEY_STATE.IDLE;
    }
  }

  const remotePk = new Uint8Array(offerMsg.kemPublicKey);
  const { cipherText, sharedSecret } = pqRatchetEncapsulate(sessionState.suiteId, remotePk);

  // Derive candidate PQ root:
  // CandidatePQRoot = HKDF-Extract(salt = oldPqRoot, ikm = sharedSecret)
  const candidateRoot = await hkdfExtract(sessionState.pqRatchetRoot, sharedSecret);
  const candidateRootBytes = await hkdfExpand(candidateRoot, 'muvlk-v3/pq-ratchet/candidate-root', 32);

  const pkHash = hashBytes(remotePk);
  const ctHash = hashBytes(cipherText);
  const context = buildPQConfirmContext({
    sessionId: sessionState.sessionId,
    pqGeneration: targetGen,
    kemPublicKeyHash: pkHash,
    kemCiphertextHash: ctHash,
    ecGeneration: sessionState.ecGeneration,
  });

  const { initiatorTag, responderTag } = await derivePQConfirmationTags(candidateRootBytes, context);

  sessionState.pendingPQCandidateRoot = candidateRootBytes;
  sessionState.pendingPQOffer = {
    targetGeneration: targetGen,
    role: 'RESPONDER',
    kemPublicKeyHash: pkHash,
    kemCiphertextHash: ctHash,
    expectedInitiatorTag: initiatorTag,
    context,
  };
  sessionState.pqState = PQ_REKEY_STATE.CIPHERTEXT_SENT;

  zeroizeKey(sharedSecret);

  return {
    type: 'pq-rekey-ciphertext',
    sessionId: sessionState.sessionId,
    pqGeneration: targetGen,
    ciphertext: Array.from(cipherText),
    confirmationTag: Array.from(responderTag),
    ecGeneration: sessionState.ecGeneration,
  };
}

/**
 * Step 3: Offerer receives Ciphertext, decapsulates, verifies responder tag,
 * and sends confirmation.
 */
export async function processPQCiphertextAndConfirm(sessionState, ctMsg) {
  if (ctMsg.sessionId !== sessionState.sessionId) {
    throw new Error('processPQCiphertext: sessionId mismatch');
  }

  const pending = sessionState.pendingPQOffer;
  if (!pending || pending.role !== 'OFFERER' || ctMsg.pqGeneration !== pending.targetGeneration) {
    throw new Error('processPQCiphertext: unexpected ciphertext message');
  }

  const cipherText = new Uint8Array(ctMsg.ciphertext);
  const sharedSecret = pqRatchetDecapsulate(
    sessionState.suiteId,
    sessionState.localKEMKeyPair.secretKey,
    cipherText
  );

  // CandidatePQRoot = HKDF-Extract(salt = oldPqRoot, ikm = sharedSecret)
  const candidateRoot = await hkdfExtract(sessionState.pqRatchetRoot, sharedSecret);
  const candidateRootBytes = await hkdfExpand(candidateRoot, 'muvlk-v3/pq-ratchet/candidate-root', 32);

  const ctHash = hashBytes(cipherText);
  const context = buildPQConfirmContext({
    sessionId: sessionState.sessionId,
    pqGeneration: pending.targetGeneration,
    kemPublicKeyHash: pending.kemPublicKeyHash,
    kemCiphertextHash: ctHash,
    ecGeneration: ctMsg.ecGeneration,
  });

  const { initiatorTag, responderTag } = await derivePQConfirmationTags(candidateRootBytes, context);

  // Verify responder tag
  const incomingRespTag = new Uint8Array(ctMsg.confirmationTag);
  if (!Buffer.from(incomingRespTag).equals(Buffer.from(responderTag))) {
    zeroizeKey(sharedSecret);
    zeroizeKey(candidateRootBytes);
    throw new Error('processPQCiphertext: invalid responder confirmation tag');
  }

  sessionState.pendingPQCandidateRoot = candidateRootBytes;
  sessionState.pendingPQGeneration = pending.targetGeneration;
  sessionState.pendingPQOffer.context = context;
  sessionState.pqState = PQ_REKEY_STATE.CONFIRMED;

  // Derive candidate directional chains for offerer (deferred commit)
  const candidatePrk = await crypto.subtle.importKey(
    'raw',
    candidateRootBytes,
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign']
  );

  const [candChainA, candChainB] = await Promise.all([
    hkdfExpand(candidatePrk, 'muvlk-v3/pq-ratchet/chain-a', 32),
    hkdfExpand(candidatePrk, 'muvlk-v3/pq-ratchet/chain-b', 32),
  ]);

  if (sessionState.isInitiator) {
    sessionState.pendingPQSendChain = candChainA;
    sessionState.pendingPQReceiveChain = candChainB;
  } else {
    sessionState.pendingPQSendChain = candChainB;
    sessionState.pendingPQReceiveChain = candChainA;
  }

  zeroizeKey(sharedSecret);

  return {
    type: 'pq-rekey-confirm',
    sessionId: sessionState.sessionId,
    pqGeneration: pending.targetGeneration,
    confirmationTag: Array.from(initiatorTag),
  };
}

/**
 * Step 4: Responder processes Confirmation tag, verifies initiator confirmation tag,
 * and commits candidate root into live ratchet state.
 */
export async function processPQConfirmAndCommit(sessionState, confirmMsg) {
  if (confirmMsg.sessionId !== sessionState.sessionId) {
    throw new Error('processPQConfirm: sessionId mismatch');
  }

  const pending = sessionState.pendingPQOffer;
  if (!pending || pending.role !== 'RESPONDER' || confirmMsg.pqGeneration !== pending.targetGeneration) {
    throw new Error('processPQConfirm: unexpected confirm message');
  }

  const incomingInitTag = new Uint8Array(confirmMsg.confirmationTag);
  if (!Buffer.from(incomingInitTag).equals(Buffer.from(pending.expectedInitiatorTag))) {
    throw new Error('processPQConfirm: invalid initiator confirmation tag');
  }

  // Verification succeeded -> Responder commits candidate root to live session state
  await commitPQSessionState(sessionState);

  return {
    type: 'pq-rekey-ack',
    sessionId: sessionState.sessionId,
    pqGeneration: sessionState.pqGeneration,
  };
}

/**
 * Step 5: Offerer receives ACK from Responder and commits candidate state.
 */
export async function processPQAckAndCommit(sessionState, ackMsg) {
  if (ackMsg.sessionId !== sessionState.sessionId) {
    throw new Error('processPQAck: sessionId mismatch');
  }
  if (sessionState.pqState !== PQ_REKEY_STATE.CONFIRMED) {
    throw new Error(`processPQAck: unexpected state ${sessionState.pqState}`);
  }
  const targetGen = sessionState.pendingPQGeneration;
  if (ackMsg.pqGeneration !== targetGen) {
    throw new Error(`processPQAck: generation mismatch (got ${ackMsg.pqGeneration}, expected ${targetGen})`);
  }

  await commitPQSessionState(sessionState);
  return true;
}

/**
 * Commit candidate root into active pqRatchetRoot and derive/promote fresh PQ chains.
 */
export async function commitPQSessionState(sessionState) {
  if (!sessionState.pendingPQCandidateRoot) {
    throw new Error('commitPQSessionState: no candidate root to commit');
  }

  // Zeroize old active chains and root
  zeroizeKey(sessionState.pqSendChain);
  zeroizeKey(sessionState.pqReceiveChain);
  zeroizeKey(sessionState.pqRatchetRoot);

  sessionState.pqRatchetRoot = sessionState.pendingPQCandidateRoot;
  sessionState.pendingPQCandidateRoot = null;

  if (sessionState.pendingPQSendChain && sessionState.pendingPQReceiveChain) {
    // Offerer pre-derived chains: promote directly
    sessionState.pqSendChain = sessionState.pendingPQSendChain;
    sessionState.pqReceiveChain = sessionState.pendingPQReceiveChain;
    sessionState.pendingPQSendChain = null;
    sessionState.pendingPQReceiveChain = null;
  } else {
    // Responder derives new complementary PQ directional chains
    const prk = await crypto.subtle.importKey(
      'raw',
      sessionState.pqRatchetRoot,
      { name: 'HMAC', hash: 'SHA-512' },
      false,
      ['sign']
    );

    const [chainA, chainB] = await Promise.all([
      hkdfExpand(prk, 'muvlk-v3/pq-ratchet/chain-a', 32),
      hkdfExpand(prk, 'muvlk-v3/pq-ratchet/chain-b', 32),
    ]);

    if (sessionState.isInitiator) {
      sessionState.pqSendChain = chainA;
      sessionState.pqReceiveChain = chainB;
    } else {
      sessionState.pqSendChain = chainB;
      sessionState.pqReceiveChain = chainA;
    }
  }

  const targetGen = sessionState.pendingPQGeneration ||
    (sessionState.pendingPQOffer ? sessionState.pendingPQOffer.targetGeneration : sessionState.pqGeneration + 1);
  sessionState.pqGeneration = targetGen;
  sessionState.pendingPQGeneration = null;

  // Clean up offer context and local KEM secret key
  if (sessionState.localKEMKeyPair?.secretKey) {
    zeroizeKey(sessionState.localKEMKeyPair.secretKey);
  }
  sessionState.localKEMKeyPair = null;
  sessionState.pendingPQOffer = null;

  sessionState.pqSendCounter = 0;
  sessionState.pqRecvCounter = 0;
  sessionState.lastPQRekeyMessageCount = sessionState.ecSendCounter + sessionState.ecRecvCounter;
  sessionState.lastPQRekeyTime = Date.now();
  sessionState.pqState = PQ_REKEY_STATE.IDLE;
}

/**
 * Safely abort a pending PQ rekey without corrupting the live generation N session.
 * Zeroizes all candidate keys and restores PQ state to IDLE.
 */
export function abortPendingPQRekey(sessionState) {
  if (sessionState.pendingPQCandidateRoot) {
    zeroizeKey(sessionState.pendingPQCandidateRoot);
    sessionState.pendingPQCandidateRoot = null;
  }
  if (sessionState.pendingPQSendChain) {
    zeroizeKey(sessionState.pendingPQSendChain);
    sessionState.pendingPQSendChain = null;
  }
  if (sessionState.pendingPQReceiveChain) {
    zeroizeKey(sessionState.pendingPQReceiveChain);
    sessionState.pendingPQReceiveChain = null;
  }
  if (sessionState.localKEMKeyPair?.secretKey) {
    zeroizeKey(sessionState.localKEMKeyPair.secretKey);
  }
  sessionState.localKEMKeyPair = null;
  sessionState.pendingPQOffer = null;
  sessionState.pendingPQGeneration = null;
  sessionState.pqState = PQ_REKEY_STATE.IDLE;
}
