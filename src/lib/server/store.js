import fs from 'fs';
import path from 'path';

/**
 * Tiny durable JSON store for the self-hosted single-instance deployment.
 *
 * NOTE: This persists to disk under `data/` at the project root, which is
 * genuinely durable for a self-hosted long-running Node server (the intended
 * deployment). It is NOT safe on ephemeral/serverless filesystems — swap
 * `readStore`/`writeStore` for Redis/Postgres if you deploy serverless.
 */
const DATA_DIR = path.join(process.cwd(), 'data');

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function filePath(name) {
  // name is a fixed identifier from our own code, never user input.
  return path.join(DATA_DIR, `${name}.json`);
}

export function readStore(name, fallback = {}) {
  try {
    ensureDir();
    const fp = filePath(name);
    if (!fs.existsSync(fp)) return structuredClone(fallback);
    const raw = fs.readFileSync(fp, 'utf8');
    if (!raw.trim()) return structuredClone(fallback);
    return JSON.parse(raw);
  } catch (err) {
    console.error(`[store] read ${name} failed:`, err.message);
    return structuredClone(fallback);
  }
}

export function writeStore(name, data) {
  ensureDir();
  const fp = filePath(name);
  // Atomic-ish write: write temp then rename to avoid torn files.
  const tmp = `${fp}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, fp);
}

/** Read → mutate → write under a simple in-process lock to reduce races. */
const locks = new Map();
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
