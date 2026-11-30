import crypto from 'node:crypto';
import { serverKey } from './serverKeys.js';

export function validateStoreName(name) {
  if (!/^[a-z][a-z0-9_]{0,40}$/.test(name)) throw new Error('Invalid store name.');
}

// Same envelope, HKDF purpose and AAD as the existing file store.
export function sealStore(name, data) {
  validateStoreName(name);
  const key = serverKey('storage'), nonce = crypto.randomBytes(12);
  try {
    const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce, { authTagLength: 16 });
    cipher.setAAD(Buffer.from('muvlk-store-v1:' + name));
    const ciphertext = Buffer.concat([cipher.update(JSON.stringify(data), 'utf8'), cipher.final()]);
    return { format: 'muvlk-store-v1', nonce: nonce.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: ciphertext.toString('base64') };
  } finally { key.fill(0); }
}

export function openStore(name, record) {
  validateStoreName(name);
  if (!record || record.format !== 'muvlk-store-v1') throw new Error('Invalid encrypted record.');
  const key = serverKey('storage');
  let plaintext;
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(record.nonce, 'base64'), { authTagLength: 16 });
    decipher.setAAD(Buffer.from('muvlk-store-v1:' + name));
    decipher.setAuthTag(Buffer.from(record.tag, 'base64'));
    plaintext = Buffer.concat([decipher.update(Buffer.from(record.ciphertext, 'base64')), decipher.final()]);
    return JSON.parse(plaintext.toString('utf8'));
  } finally { key.fill(0); plaintext?.fill(0); }
}
