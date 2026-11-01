// Reuse the standard Muvlk frame encryptor without changing its protocol/source.
// @ts-expect-error The shared application JavaScript has no declarations.
import { setupSenderEncryption, setupReceiverDecryption, createMediaCounterAllocator } from '../../../src/lib/crypto/production/mediaFrameCrypto.js';
const allocate = createMediaCounterAllocator();
const worker = self as unknown as { onrtctransform: (event: any) => Promise<void>; postMessage(value: unknown): void };
worker.onrtctransform = async ({ transformer }) => {
  let attached = false;
  const endpoint = { createEncodedStreams: () => { attached = true; return { readable: transformer.readable, writable: transformer.writable }; } };
  try {
    if (transformer.options.operation === 'encrypt') await setupSenderEncryption(endpoint, { ...transformer.options, nextFrameCounter: allocate(transformer.options) });
    else if (transformer.options.operation === 'decrypt') await setupReceiverDecryption(endpoint, transformer.options);
    if (!attached) throw new Error('Media transform unavailable');
  } catch {
    worker.postMessage({ type: 'media-encryption-failed' });
    // Keep the failed transform attached: frames must never bypass encryption.
    try { await transformer.readable.cancel(); } catch {}
    try { await transformer.writable.abort(); } catch {}
  }
};
