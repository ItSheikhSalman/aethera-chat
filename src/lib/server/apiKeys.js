import crypto from 'crypto';
import { readStore, updateStore } from './store';

/**
 * API key management. Keys are shown to the user exactly once at creation;
 * only a SHA-256 hash is stored (never the plaintext key), so a leaked store
 * file cannot be used to call the API.
 */
const STORE = 'api_keys';
const FALLBACK = { keys: [] };

function hashKey(raw) {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export async function issueKey({ name, email, plan = 'community' }) {
  const raw = `muvlk_sk_${crypto.randomBytes(32).toString('hex')}`;
  const record = {
    id: crypto.randomUUID(),
    prefix: raw.slice(0, 16), // e.g. "muvlk_sk_1a2b3c" for display
    hash: hashKey(raw),
    name: String(name).slice(0, 80),
    email: String(email).toLowerCase().slice(0, 160),
    plan,
    active: true,
    createdAt: new Date().toISOString(),
    lastUsedAt: null,
  };
  await updateStore(STORE, FALLBACK, (data) => {
    data.keys.push(record);
  });
  return { raw, record: publicView(record) };
}

export function publicView(r) {
  return {
    id: r.id,
    name: r.name,
    email: r.email,
    plan: r.plan,
    active: r.active,
    createdAt: r.createdAt,
    lastUsedAt: r.lastUsedAt,
    masked: `${r.prefix}${'•'.repeat(8)}`,
  };
}

export function listKeys(email) {
  const data = readStore(STORE, FALLBACK);
  return data.keys
    .filter((k) => (email ? k.email === String(email).toLowerCase() : true))
    .map(publicView);
}

export function countActiveKeys(email) {
  const data = readStore(STORE, FALLBACK);
  return data.keys.filter((k) => k.active && (!email || k.email === String(email).toLowerCase())).length;
}

export async function revokeKey(id, email) {
  return updateStore(STORE, FALLBACK, (data) => {
    const k = data.keys.find((x) => x.id === id && (!email || x.email === String(email).toLowerCase()));
    if (!k) return false;
    k.active = false;
    return true;
  });
}

/** Verify a raw API key. Returns the public record if valid+active, else null. */
export async function verifyKey(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const h = hashKey(raw.trim());
  return updateStore(STORE, FALLBACK, (data) => {
    const k = data.keys.find((x) => x.hash === h && x.active);
    if (!k) return null;
    k.lastUsedAt = new Date().toISOString();
    return publicView(k);
  });
}
