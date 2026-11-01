import fs from 'fs';
import path from 'path';
import crypto from 'node:crypto';
import { openStore, sealStore } from './storeEnvelope.js';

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
  if (process.env.MUVLK_STATE_BACKEND === 'postgres' || process.env.VERCEL || process.env.RENDER) throw new Error('Hosted account state requires PostgreSQL.');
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
    return openStore(name, record);
  } catch (err) {
    console.error('[store] Account storage could not be authenticated or read.');
    throw new Error('Account storage is unavailable. Please contact the operator.');
  }
}

export function writeStore(name, data) {
  ensureDir();
  const fp = filePath(name);
  const tmp = `${fp}.${crypto.randomUUID()}.tmp`;
  try {
    const record = sealStore(name, data);
    const descriptor = fs.openSync(tmp, 'wx', 0o600);
    try {
      fs.writeFileSync(descriptor, JSON.stringify(record));
      fs.fsyncSync(descriptor);
    } finally { fs.closeSync(descriptor); }
    fs.renameSync(tmp, fp);
    if (process.platform !== 'win32') {
      const directory = fs.openSync(DATA_DIR, 'r');
      try { fs.fsyncSync(directory); } finally { fs.closeSync(directory); }
    }
  } finally {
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
