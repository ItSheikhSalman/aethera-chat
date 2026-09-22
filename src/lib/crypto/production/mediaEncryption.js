// ============================================================
// Muvlk Real-Time Media Stream Encryption Engine (Phase 1.5B)
// Dual-Layer E2EE for Live Audio & Video Streams.
// Uses strict sender key separation, 96-bit nonces, and bounded replay windows.
// ============================================================

import { hkdfExpand } from './keySchedule.js';

/**
 * Generate a deterministic Short Authentication String (SAS)
 */
export async function generateCallSAS(callRoot) {
  try {
    const digest = await crypto.subtle.digest('SHA-256', callRoot);
    const view = new DataView(digest);
    const part1 = (view.getUint16(0) % 10000).toString().padStart(4, '0');
    const part2 = (view.getUint16(2) % 10000).toString().padStart(4, '0');
    return `${part1}-${part2}`;
  } catch (err) {
    return 'E2EE-ACTIVE';
  }
}

/**
 * Derive Sender Media Key & Nonce Salt
 * HKDF(CallRoot, "muvlk-v2/media" || CallID || SenderPeerID || KeyEpoch)
 */
export async function deriveMediaKeyAndSalt(callRoot, callId, senderId, keyEpoch) {
  const encoder = new TextEncoder();
  const infoPrefix = encoder.encode('muvlk-v2/media|');
  const callIdBytes = encoder.encode(callId);
  const senderIdBytes = encoder.encode(senderId);
  
  // Create KeyEpoch buffer (4 bytes)
  const epochBuffer = new Uint8Array(4);
  new DataView(epochBuffer.buffer).setUint32(0, keyEpoch, false);
  
  const info = new Uint8Array(infoPrefix.length + callIdBytes.length + 1 + senderIdBytes.length + 1 + 4);
  let offset = 0;
  info.set(infoPrefix, offset); offset += infoPrefix.length;
  info.set(callIdBytes, offset); offset += callIdBytes.length;
  info.set([124], offset); offset += 1; // '|'
  info.set(senderIdBytes, offset); offset += senderIdBytes.length;
  info.set([124], offset); offset += 1; // '|'
  info.set(epochBuffer, offset);
  
  // Request 44 bytes: 32 bytes for AES-256-GCM Key, 12 bytes for Nonce Salt
  const okm = await hkdfExpand(callRoot, info, 44);
  
  const keyBytes = okm.slice(0, 32);
  const nonceSalt = okm.slice(32, 44);
  
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt']
  );
  
  return { cryptoKey, nonceSalt };
}

/**
 * Construct 96-bit Nonce: NonceSalt XOR Encode96(FrameCounter)
 */
export function constructNonce(nonceSalt, frameCounter) {
  const nonce = new Uint8Array(12);
  const view = new DataView(nonce.buffer);
  
  // XOR the lower 8 bytes (64-bit frame counter)
  // We use 2 x 32-bit operations since JS bitwise operations are 32-bit.
  // Frame counter can be just 32-bit for now, but we'll reserve 64-bit space.
  
  // Copy salt
  nonce.set(nonceSalt);
  
  // XOR frame counter into the last 4 bytes (assuming 32-bit counter)
  const saltLast32 = view.getUint32(8, false);
  view.setUint32(8, saltLast32 ^ frameCounter, false);
  
  return nonce;
}

export function isInsertableStreamsSupported() {
  if (typeof window === 'undefined') return false;
  const isSenderSupported = typeof RTCRtpSender !== 'undefined' &&
    (Boolean(RTCRtpSender.prototype.createEncodedStreams) || 'transform' in RTCRtpSender.prototype);
  const isReceiverSupported = typeof RTCRtpReceiver !== 'undefined' &&
    (Boolean(RTCRtpReceiver.prototype.createEncodedStreams) || 'transform' in RTCRtpReceiver.prototype);
  return Boolean(isSenderSupported && isReceiverSupported);
}

/**
 * Serialize AAD for media frame
 */
export function createMediaAAD(protocol, callId, senderId, streamId, mediaKind, keyEpoch, frameCounter) {
  const encoder = new TextEncoder();
  const cId = encoder.encode(callId);
  const sId = encoder.encode(senderId);
  const strId = encoder.encode(streamId);
  const mKind = encoder.encode(mediaKind);

  // Length-prefix every variable-length field (4-byte big-endian). Without this,
  // distinct field tuples can concatenate to identical AAD bytes (e.g. callId
  // "ab"+senderId "c" vs callId "a"+senderId "bc"), weakening the AEAD's context
  // binding. This matches the canonicalization used by the envelope/transcript
  // serializers elsewhere in the codebase.
  const aad = new Uint8Array(4 + (4 + cId.length) + (4 + sId.length) + (4 + strId.length) + (4 + mKind.length) + 4 + 4);
  const view = new DataView(aad.buffer);

  let offset = 0;
  view.setUint32(offset, protocol, false); offset += 4;

  view.setUint32(offset, cId.length, false); offset += 4;
  aad.set(cId, offset); offset += cId.length;
  view.setUint32(offset, sId.length, false); offset += 4;
  aad.set(sId, offset); offset += sId.length;
  view.setUint32(offset, strId.length, false); offset += 4;
  aad.set(strId, offset); offset += strId.length;
  view.setUint32(offset, mKind.length, false); offset += 4;
  aad.set(mKind, offset); offset += mKind.length;

  view.setUint32(offset, keyEpoch, false); offset += 4;
  view.setUint32(offset, frameCounter, false);

  return aad;
}

/**
 * Apply End-to-End Frame Encryption
 */
export async function setupSenderEncryption(sender, params) {
  const { callRoot, callId, senderId, streamId, mediaKind, keyEpoch } = params;
  if (!sender || !callRoot) return;
  
  const { cryptoKey, nonceSalt } = await deriveMediaKeyAndSalt(callRoot, callId, senderId, keyEpoch);

  try {
    let frameCounter = 0;
    const protocolVersion = 2;
    let encryptionFailureWarned = false;

    const transformFn = async (frame, controller) => {
      try {
        if (frame && frame.data) {
          const currentCounter = frameCounter++;
          const nonce = constructNonce(nonceSalt, currentCounter);
          const aad = createMediaAAD(protocolVersion, callId, senderId, streamId, mediaKind, keyEpoch, currentCounter);

          // Header: Protocol (2b), Epoch (4b), Counter (4b)
          const header = new Uint8Array(10);
          const view = new DataView(header.buffer);
          view.setUint16(0, protocolVersion, false);
          view.setUint32(2, keyEpoch, false);
          view.setUint32(6, currentCounter, false);

          const encrypted = await crypto.subtle.encrypt(
            { name: 'AES-GCM', iv: nonce, additionalData: aad },
            cryptoKey,
            frame.data
          );
          
          const combined = new Uint8Array(header.length + encrypted.byteLength);
          combined.set(header, 0);
          combined.set(new Uint8Array(encrypted), header.length);
          frame.data = combined.buffer;
        }
        controller.enqueue(frame);
      } catch (e) {
        // MZ-P3 FAIL-CLOSED: if frame encryption fails we MUST NOT emit the
        // original plaintext frame onto the wire. Previously this catch called
        // controller.enqueue(frame), which leaked the unencrypted media frame
        // (frame.data is only replaced with ciphertext on the success path). Drop
        // the frame instead — a dropped frame is a momentary media glitch, whereas
        // emitting plaintext is a confidentiality breach. This mirrors the
        // receiver, which already drops undecryptable frames.
        if (!encryptionFailureWarned) {
          encryptionFailureWarned = true;
          console.warn(
            `[MediaEncryption] Sender ${mediaKind} frame encryption failed; dropping frame(s) fail-closed (no plaintext emitted).`
          );
        }
        // Intentionally NOT enqueuing: fail closed.
      }
    };

    if (typeof sender.createEncodedStreams === 'function') {
      const { readable, writable } = sender.createEncodedStreams();
      readable.pipeThrough(new TransformStream({ transform: transformFn })).pipeTo(writable).catch(() => {});
      console.log(`[MediaEncryption] Sender ${mediaKind} E2EE attached (Epoch ${keyEpoch})`);
    } else if ('transform' in sender && typeof TransformStream !== 'undefined') {
      sender.transform = new TransformStream({ transform: transformFn });
      console.log(`[MediaEncryption] Sender ${mediaKind} E2EE assigned (Epoch ${keyEpoch})`);
    }
  } catch (err) {
    console.warn('[MediaEncryption] Sender encryption setup failed:', err);
  }
}

/**
 * Apply End-to-End Frame Decryption
 */
export async function setupReceiverDecryption(receiver, params) {
  const { callRoot, callId, senderId, streamId, mediaKind, currentEpoch } = params;
  if (!receiver || !callRoot) return;
  
  // We keep track of the derived keys for epochs we have seen
  const keysByEpoch = new Map();
  
  const getCryptoState = async (epoch) => {
    if (keysByEpoch.has(epoch)) return keysByEpoch.get(epoch);
    // Don't accept epochs from the future or too far in the past
    if (epoch > currentEpoch + 5 || epoch < currentEpoch - 5) return null;
    
    const state = await deriveMediaKeyAndSalt(callRoot, callId, senderId, epoch);
    keysByEpoch.set(epoch, state);
    return state;
  };

  try {
    let lastEpoch = -1;
    let maxFrame = -1;
    const replayWindow = new Set();
    const WINDOW_SIZE = 100;
    
    const transformFn = async (frame, controller) => {
      try {
        if (frame && frame.data && frame.data.byteLength > 10) {
          const view = new Uint8Array(frame.data);
          const dataView = new DataView(view.buffer, view.byteOffset, view.byteLength);
          
          const protocol = dataView.getUint16(0, false);
          if (protocol !== 2) return; // Drop invalid protocol
          
          const epoch = dataView.getUint32(2, false);
          const frameCounter = dataView.getUint32(6, false);
          
          // Window state management
          if (epoch < lastEpoch) return; // Drop old epoch
          if (epoch > lastEpoch) {
            lastEpoch = epoch;
            maxFrame = -1;
            replayWindow.clear();
          }
          if (frameCounter <= maxFrame - WINDOW_SIZE) return; // Drop too old
          if (replayWindow.has(frameCounter)) return; // Drop duplicate
          
          const cryptoState = await getCryptoState(epoch);
          if (!cryptoState) return; // Unknown or rejected epoch
          
          const nonce = constructNonce(cryptoState.nonceSalt, frameCounter);
          const aad = createMediaAAD(protocol, callId, senderId, streamId, mediaKind, epoch, frameCounter);
          
          const cipher = view.slice(10);
          const decrypted = await crypto.subtle.decrypt(
            { name: 'AES-GCM', iv: nonce, additionalData: aad },
            cryptoState.cryptoKey,
            cipher
          );
          
          // Replay update
          replayWindow.add(frameCounter);
          if (frameCounter > maxFrame) maxFrame = frameCounter;
          if (replayWindow.size > WINDOW_SIZE * 2) {
            const minKept = maxFrame - WINDOW_SIZE;
            for (const f of replayWindow) {
              if (f < minKept) replayWindow.delete(f);
            }
          }
          
          frame.data = decrypted;
          controller.enqueue(frame);
        }
      } catch (e) {
        // Decryption failure - drop frame silently to prevent crashes
      }
    };

    if (typeof receiver.createEncodedStreams === 'function') {
      const { readable, writable } = receiver.createEncodedStreams();
      readable.pipeThrough(new TransformStream({ transform: transformFn })).pipeTo(writable).catch(() => {});
      console.log(`[MediaEncryption] Receiver ${mediaKind} E2EE attached`);
    } else if ('transform' in receiver && typeof TransformStream !== 'undefined') {
      receiver.transform = new TransformStream({ transform: transformFn });
      console.log(`[MediaEncryption] Receiver ${mediaKind} E2EE assigned`);
    }
  } catch (err) {
    console.warn('[MediaEncryption] Receiver decryption setup failed:', err);
  }
}

/**
 * Apply E2EE frame transforms to an entire RTCPeerConnection instance
 */
export async function attachPeerConnectionE2EE(peerConnection, sharedKey, callParams = {}) {
  if (!peerConnection || !sharedKey) return;
  if (!isInsertableStreamsSupported()) {
    console.log('[MediaEncryption] DTLS-SRTP hardware encryption active (Insertable Streams API not available)');
    return;
  }

  // Handle sharedKey object from peer.js (Phase 1.5B)
  let callRoot = sharedKey;
  if (sharedKey && sharedKey.mediaCallRoot) {
    callRoot = sharedKey.mediaCallRoot;
  }

  // SECURITY (MZ media key/nonce reuse): the AEAD key and nonce-salt are derived
  // from (callRoot, callId, senderId, keyEpoch). If BOTH call directions use the
  // same senderId, both peers derive the identical (key, nonce) sequence and each
  // encrypts different plaintext under it — a catastrophic AES-GCM nonce reuse
  // (two-time pad + forgeable auth). Therefore:
  //   - outbound (senders)  key MUST be bound to the LOCAL peer id
  //   - inbound  (receivers) key MUST be bound to the REMOTE peer id
  // and callId MUST be unique per call so a second call in the same session (which
  // reuses the static per-session callRoot) never repeats a keystream.
  const localSenderId = callParams.localPeerId || callParams.senderId;
  const remoteSenderId = callParams.remotePeerId || callParams.senderId;
  const callId = callParams.callId;

  if (!localSenderId || !remoteSenderId || !callId) {
    // Fail closed rather than silently fall back to shared constants that reuse
    // keys/nonces. A dropped E2EE attach is a media glitch; reuse is a break.
    console.error(
      '[MediaEncryption] Refusing to attach E2EE without callId + local/remote peer ids ' +
      '(missing one would reuse keys/nonces). Params:', { callId: !!callId, localSenderId: !!localSenderId, remoteSenderId: !!remoteSenderId }
    );
    return;
  }

  const keyEpoch = callParams.keyEpoch || 1;
  const base = { callRoot, callId, streamId: 'stream-1', keyEpoch, currentEpoch: keyEpoch };

  try {
    // Idempotent per sender/receiver: createEncodedStreams() throws if called
    // twice for the same sender/receiver, so we tag each once. This makes it safe
    // to call attachPeerConnectionE2EE both eagerly (senders present) and again
    // after the remote track arrives (receivers now present) — the previous code
    // relied on the second call throwing-and-being-swallowed, which was fragile.
    const senders = peerConnection.getSenders?.() || [];
    for (const sender of senders) {
      if (sender && sender.track && !sender.__muvlkE2EEAttached) {
        sender.__muvlkE2EEAttached = true;
        await setupSenderEncryption(sender, { ...base, senderId: localSenderId, mediaKind: sender.track.kind });
      }
    }

    const receivers = peerConnection.getReceivers?.() || [];
    for (const receiver of receivers) {
      if (receiver && receiver.track && !receiver.__muvlkE2EEAttached) {
        receiver.__muvlkE2EEAttached = true;
        await setupReceiverDecryption(receiver, { ...base, senderId: remoteSenderId, mediaKind: receiver.track.kind });
      }
    }
  } catch (err) {
    console.warn('[MediaEncryption] PeerConnection E2EE setup failed:', err);
  }
}
