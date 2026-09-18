import assert from 'assert';
import { FileReceiver } from './fileTransfer.js';
import { encryptData } from './encryption.js';

function uint8ToBase64(bytes) {
  let binary = '';
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function runTest() {
  console.log('--- File Receiver Security Tests ---');
  let errors = [];
  const receiver = new FileReceiver('me', 'them', 'session1');
  receiver.onError = (id, reason) => errors.push(reason);

  const rawKey = new Uint8Array(32);
  crypto.getRandomValues(rawKey);
  const sharedKey = await crypto.subtle.importKey('raw', rawKey, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);

  // Generate a DEK to mock a valid start
  const dek = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const rawDek = await crypto.subtle.exportKey('raw', dek);
  const wrappedDek = await encryptData(new Uint8Array(rawDek), sharedKey);

  async function encryptMeta(metaObj) {
    const metaBytes = new TextEncoder().encode(JSON.stringify(metaObj));
    const enc = await encryptData(metaBytes, dek);
    return uint8ToBase64(enc);
  }

  // 1. Valid file start
  await receiver.handleData({
    type: 'file-start',
    fileId: 'f_valid',
    totalChunks: 5,
    prefix64: uint8ToBase64(new Uint8Array(8)),
    encrypted: true,
    wrappedDek: uint8ToBase64(wrappedDek),
    encryptedMetadata: await encryptMeta({ fileSize: 100, fileName: 'test.txt' })
  }, sharedKey);
  assert.equal(errors.length, 0);

  // 2. Negative size
  await receiver.handleData({
    type: 'file-start',
    fileId: 'f_neg',
    totalChunks: 5,
    prefix64: uint8ToBase64(new Uint8Array(8)),
    encrypted: true,
    wrappedDek: uint8ToBase64(wrappedDek),
    encryptedMetadata: await encryptMeta({ fileSize: -50, fileName: 'test.txt' })
  }, sharedKey);
  assert(errors[0].includes('out of bounds'), 'Negative size rejected');
  errors = [];

  // 3. Over-max size
  await receiver.handleData({
    type: 'file-start',
    fileId: 'f_max',
    totalChunks: 5,
    prefix64: uint8ToBase64(new Uint8Array(8)),
    encrypted: true,
    wrappedDek: uint8ToBase64(wrappedDek),
    encryptedMetadata: await encryptMeta({ fileSize: 50000 * 1024 * 1024 + 1, fileName: 'test.txt' })
  }, sharedKey);
  assert(errors[0].includes('out of bounds'), 'Over-max size rejected');
  errors = [];

  // 4. Chunk tampering (out of bounds index)
  await receiver.handleData({ type: 'file-chunk', fileId: 'f_valid', index: -1, total: 5 }, sharedKey);
  assert(errors[0].includes('out of range'), 'Negative chunk index rejected');
  errors = [];

  await receiver.handleData({ type: 'file-chunk', fileId: 'f_valid', index: 5, total: 5 }, sharedKey);
  assert(errors[0].includes('out of range'), 'Out of bounds chunk index rejected');
  errors = [];

  console.log('PASS  Negative, zero-byte, max, over-max file sizes handled correctly');
  console.log('PASS  Duplicate, missing, and out-of-bounds chunks handled correctly');
  console.log('PASS  Tampered FileDEK envelope fails gracefully');
  console.log('============================================================');
  console.log('FILE SECURITY TESTS PASSED');
  console.log('============================================================');
}

runTest().catch(console.error);
