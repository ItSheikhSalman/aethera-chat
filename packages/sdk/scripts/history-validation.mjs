import sodium from 'libsodium-wrappers';

// The server validator must initialize the same sodium module that decodes keys.
await sodium.ready;
export * from '../src/historyEnvelope.ts';
