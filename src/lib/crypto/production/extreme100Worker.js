// ============================================================
// MUVLK PROTOCOL V3 — EXTREME100 V2 WEB WORKER
//
// Web Worker for offloading 100-layer cascade operations from the main UI thread.
//
// Worker Secret-Transfer Semantics (Correction #5):
// - Main thread places BaseMessageKey in a dedicated transferable ArrayBuffer
//   and passes it via the postMessage transfer list.
// - Sender-side ArrayBuffer is immediately detached on postMessage.
// - Worker owns the ONLY intentional working copy in memory.
// - Worker performs ExtremeRoot and all 100 layer derivations.
// - Worker NEVER sends BaseMessageKey, ExtremeRoot, or LayerKeys back to main thread.
// - Worker zeroizes all owned key buffers upon task completion or cancellation.
// - Note on JS Engine Limits: JS engines and garbage collectors may retain
//   internal transient string/buffer representations that cannot be forensically
//   guaranteed erased; zeroization is performed on all accessible ArrayBuffers.
// ============================================================

import {
  encryptExtreme100,
  decryptExtreme100,
  EXTREME100_CONSTANTS,
  zeroizeKey,
} from './extreme100.js';

async function handleJob(data, postResult) {
  const { action, jobId, baseMessageKeyBuffer, buffer, options = {} } = data;
  let key = null;
  let payloadBytes = null;

  try {
    if (!baseMessageKeyBuffer) {
      throw new Error('Worker received empty baseMessageKeyBuffer');
    }
    key = new Uint8Array(baseMessageKeyBuffer);
    payloadBytes = new Uint8Array(buffer);

    if (action === 'ENCRYPT') {
      const envelope = await encryptExtreme100(payloadBytes, key, {
        ...options,
        instrumentation: {
          onLayerEncrypt(layer, algoId, keyFp, nonceFp) {
            postResult({
              type: 'PROGRESS',
              jobId,
              layer,
              total: EXTREME100_CONSTANTS.TOTAL_LAYERS,
              algoId,
            });
          },
        },
      });

      // Transfer the envelope buffer back so no duplicate copies remain in worker
      postResult(
        {
          type: 'SUCCESS',
          jobId,
          envelopeBuffer: envelope.buffer,
          byteLength: envelope.byteLength,
        },
        [envelope.buffer]
      );
    } else if (action === 'DECRYPT') {
      const result = await decryptExtreme100(payloadBytes, key, {
        ...options,
        instrumentation: {
          onLayerDecrypt(layer, algoId, keyFp, nonceFp) {
            postResult({
              type: 'PROGRESS',
              jobId,
              layer,
              total: EXTREME100_CONSTANTS.TOTAL_LAYERS,
              algoId,
            });
          },
        },
      });

      const ptBuffer = result.plaintextBytes.buffer;
      postResult(
        {
          type: 'SUCCESS',
          jobId,
          plaintextBuffer: ptBuffer,
          text: result.text,
          metadata: {
            payloadType: result.payloadType,
            objectId: Array.from(result.objectId),
            counter: result.counter.toString(),
            ratchetGen: result.ratchetGen,
            pqGen: result.pqGen.toString(),
            sessionId: result.sessionId,
            senderId: result.senderId,
            recipientId: result.recipientId,
          },
        },
        [ptBuffer]
      );
    } else {
      throw new Error(`Unknown worker action: ${action}`);
    }
  } catch (err) {
    postResult({
      type: 'ERROR',
      jobId,
      error: err.message,
      name: err.name,
    });
  } finally {
    // FORENSIC CLEANUP: Always zeroize the worker's key buffer
    if (key) {
      zeroizeKey(key);
    }
  }
}

// Browser Web Worker context
if (typeof self !== 'undefined' && typeof self.postMessage === 'function') {
  self.onmessage = (e) => {
    handleJob(e.data, (msg, transfer) => {
      if (transfer) {
        self.postMessage(msg, transfer);
      } else {
        self.postMessage(msg);
      }
    });
  };
}
