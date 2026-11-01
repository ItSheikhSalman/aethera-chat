import fs from 'fs';
import path from 'path';
import crypto from 'node:crypto';
import { serverKey } from './serverKeys.js';

/**
 * Tiny durable JSON store for the self-hosted single-instance deployment.
 *
 * NOTE: This persists to disk under `data/` at the project root, which is
 * genuinely durable for a self-hosted long-running Node server (the intended
 * deployment). It is NOT safe on ephemeral/serverless filesystems — swap
 * `readStore`/`writeStore` for Redis/Postgres if you deploy serverless.
 */
const DATA_DIR = path.resolve(process.env.MUVLK_DATA_DIR || path.join(process.cwd(), 'data'));

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

function filePath(name) {
  if (!/^[a-z][a-z0-9_]{0,40}$/.test(name)) throw new Error('Invalid store name.');
  return path.join(DATA_DIR, `${name}.json`);
}

export function readStore(name, fallback = {}) {
  try {
    ensureDir();
    const fp = filePath(name);
    if (!fs.existsSync(fp)) return structuredClone(fallback);
    const raw = fs.readFileSync(fp, 'utf8');
    if (!raw.trim()) throw new Error('Stored account data is empty.');
    const record = JSON.parse(raw);
    if (record.format !== 'muvlk-store-v1') {
      // Upgrade existing account files without keeping a plaintext backup.
      writeStore(name, record);
      return record;
    }
    const key = serverKey('storage');
    let plaintext;
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(record.nonce, 'base64'));
      decipher.setAAD(Buffer.from('muvlk-store-v1:' + name));
      decipher.setAuthTag(Buffer.from(record.tag, 'base64'));
      plaintext = Buffer.concat([decipher.update(Buffer.from(record.ciphertext, 'base64')), decipher.final()]);
      return JSON.parse(plaintext.toString('utf8'));
    } finally { key.fill(0); plaintext?.fill(0); }
  } catch (err) {
    console.error('[store] Account storage could not be authenticated or read.');
    throw new Error('Account storage is unavailable. Please contact the operator.');
  }
}

export function writeStore(name, data) {
  ensureDir();
  const fp = filePath(name);
  const tmp = `${fp}.${crypto.randomUUID()}.tmp`;
  const key = serverKey('storage'), nonce = crypto.randomBytes(12);
  try {
    const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
    cipher.setAAD(Buffer.from('muvlk-store-v1:' + name));
    const ciphertext = Buffer.concat([cipher.update(JSON.stringify(data), 'utf8'), cipher.final()]);
    const descriptor = fs.openSync(tmp, 'wx', 0o600);
    try {
      fs.writeFileSync(descriptor, JSON.stringify({ format: 'muvlk-store-v1', nonce: nonce.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: ciphertext.toString('base64') }));
      fs.fsyncSync(descriptor);
    } finally { fs.closeSync(descriptor); }
    fs.renameSync(tmp, fp);
    if (process.platform !== 'win32') {
      const directory = fs.openSync(DATA_DIR, 'r');
      try { fs.fsyncSync(directory); } finally { fs.closeSync(directory); }
    }
  } finally {
    key.fill(0);
    try { fs.unlinkSync(tmp); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
}

/** Read → mutate → write under a simple in-process lock to reduce races. */
const locks = globalThis.__muvlkStoreLocks ||= new Map();
export async function updateStore(name, fallback, mutator) {
  while (locks.get(name)) {
    // eslint-disable-next-line no-await-in-loop
    await locks.get(name);
  }
  let release;
  const p = new Promise((res) => { release = res; });
  locks.set(name, p);
  try {
    const data = readStore(name, fallback);
    const result = await mutator(data);
    writeStore(name, data);
    return result;
  } finally {
    locks.delete(name);
    release();
  }
}
