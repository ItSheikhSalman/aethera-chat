import crypto from 'crypto';
import { readStore, updateStore, withStoreTransaction } from './sharedStore.js';
import { getSubscription } from './billing.js';
import { getPlan } from '../payments/plans.js';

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
  return withStoreTransaction(['api_keys', 'billing'], async () => {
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
    await updateStore(STORE, FALLBACK, async (data) => {
      const sub = (await getSubscription(record.email));
      const activePlan = sub?.status === 'active' ? getPlan(sub.planId) : null;
      if (!activePlan || activePlan.hidden) throw new Error('An approved, active paid plan is required to create API keys.');
      if (data.keys.filter(k => k.active && k.email === record.email).length >= activePlan.apiKeyQuota) throw new Error('API key quota reached. Revoke an existing key or choose a larger plan.');
      record.plan = activePlan.id;
      data.keys.push(record);
    });
    return { raw, record: publicView(record) };
  });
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

export async function listKeys(email) {
  const data = (await readStore(STORE, FALLBACK));
  return data.keys
    .filter((k) => (email ? k.email === String(email).toLowerCase() : true))
    .map(publicView);
}

export async function countActiveKeys(email) {
  const data = (await readStore(STORE, FALLBACK));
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
  if (typeof raw !== 'string' || raw.length > 128 || !/^muvlk_sk_[a-f0-9]{64}$/.test(raw.trim())) return null;
  return withStoreTransaction(['api_keys', 'billing'], async () => {
    const h = hashKey(raw.trim());
    // Invalid credentials must not trigger a full encrypted-store disk write.
    const found = (await readStore(STORE, FALLBACK)).keys.find(x => x.hash === h && x.active);
    if (!found) return null;
    const subscription = (await getSubscription(found.email));
    const activePlan = subscription?.status === 'active' ? getPlan(subscription.planId) : null;
    if (!activePlan || activePlan.hidden) return null;
    if (found.lastUsedAt && Date.now() - Date.parse(found.lastUsedAt) < 60000) return { ...publicView(found), plan: subscription.planId };
    return updateStore(STORE, FALLBACK, async (data) => {
      const k = data.keys.find((x) => x.hash === h && x.active);
      if (!k) return null;
      const sub = (await getSubscription(k.email));
      if (!sub || sub.status !== 'active') return null;
      k.lastUsedAt = new Date().toISOString();
      return { ...publicView(k), plan: sub.planId };
    });
  });
}
