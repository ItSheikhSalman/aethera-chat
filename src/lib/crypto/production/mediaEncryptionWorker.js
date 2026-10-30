import { setupSenderEncryption, setupReceiverDecryption, createMediaCounterAllocator } from './mediaFrameCrypto.js';
const allocateCounter = createMediaCounterAllocator();

self.onrtctransform = async ({ transformer }) => {
  const endpoint = { createEncodedStreams: () => ({ readable: transformer.readable, writable: transformer.writable }) };
  if (transformer.options.operation === 'encrypt') {
    await setupSenderEncryption(endpoint, { ...transformer.options, nextFrameCounter: allocateCounter(transformer.options) });
  } else {
    await setupReceiverDecryption(endpoint, transformer.options);
  }
};
