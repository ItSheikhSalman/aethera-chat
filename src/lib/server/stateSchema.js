export const PORTAL_STORES = ['billing', 'rooms', 'room_limits'];
export const STATE_DEFAULTS = Object.freeze({
  billing: { orders: [], subscriptions: {}, audit: [], whatsappNotifications: [] },
  api_keys: { keys: [] },
  revoked_sessions: { tokens: {} },
  rooms: { rooms: [] },
  otp: { codes: {}, issued: {}, attempts: {} },
  bot_events: { events: {}, limits: {} },
  room_limits: { attempts: {}, limits: {} },
  // Retained legacy helpers; import their state if present, do not delete it.
  bot_sessions: { sessions: {} },
  bot_orders: { links: {} },
});

export function validateState(name, data) {
  const invalid = () => { throw new Error('Invalid state record.'); };
  const timestamp = value => { if (!Number.isSafeInteger(value) || value <= 0) invalid(); };
  if (!Object.hasOwn(STATE_DEFAULTS, name) || !data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid state record.');
  for (const [key, example] of Object.entries(STATE_DEFAULTS[name])) {
    // These fields were optional in existing encrypted billing files.
    if (name === 'billing' && ['audit', 'whatsappNotifications'].includes(key) && data[key] === undefined) continue;
    if (Array.isArray(example) ? !Array.isArray(data[key]) : !data[key] || typeof data[key] !== 'object' || Array.isArray(data[key])) throw new Error('Invalid state record.');
  }
  if (name === 'billing') {
    if (data.portal !== undefined) {
      const p = data.portal;
      if (!p || p.version !== 1 || !['users', 'keys', 'plans', 'requests', 'audit'].every(key => Array.isArray(p[key])) || !p.sessions || !p.limits) invalid();
      for (const u of p.users) {
        if (!u || typeof u.id !== 'string' || typeof u.email !== 'string' || !['active', 'suspended'].includes(u.status) || typeof u.apiEnabled !== 'boolean' || !/^scrypt[:$][a-f0-9]{32}[:$][a-f0-9]{128}$/.test(u.passwordHash || '')) invalid();
        if (u.planExpiresAt !== null && !Number.isFinite(Date.parse(u.planExpiresAt))) invalid();
      }
      for (const plan of p.plans) if (!plan || typeof plan.active !== 'boolean' || !Number.isSafeInteger(plan.apiKeyQuota) || plan.apiKeyQuota < 0 || !Number.isSafeInteger(plan.rateLimit) || plan.rateLimit < 1 || !Array.isArray(plan.scopes)) invalid();
      for (const key of p.keys) if (!key || typeof key.active !== 'boolean' || !/^[a-f0-9]{64}$/.test(key.hash || '') || !Array.isArray(key.scopes)) invalid();
    }
    for (const sub of Object.values(data.subscriptions)) {
      if (!sub || typeof sub !== 'object' || typeof sub.status !== 'string') invalid();
      // Legacy provider subscriptions omitted expiresAt; malformed present values must not grant perpetual access.
      if (Object.hasOwn(sub, 'expiresAt') && (typeof sub.expiresAt !== 'string' || !Number.isFinite(Date.parse(sub.expiresAt)))) invalid();
    }
  }
  if (name === 'api_keys') for (const key of data.keys) {
    if (!key || typeof key.active !== 'boolean' || typeof key.email !== 'string' || !/^[a-f0-9]{64}$/.test(key.hash || '')) invalid();
  }
  if (name === 'otp') {
    for (const record of Object.values(data.codes)) { timestamp(record?.expiresAt); if (!/^[1-9][0-9]{7,14}$/.test(record.phone || '')) invalid(); }
    for (const value of Object.values(data.issued)) timestamp(value);
    for (const bucket of Object.values(data.attempts)) { timestamp(bucket?.expiresAt); if (!Number.isSafeInteger(bucket.count) || bucket.count < 0) invalid(); }
  }
  if (name === 'rooms') for (const room of data.rooms) timestamp(room?.expiresAt);
  if (name === 'revoked_sessions') for (const expiry of Object.values(data.tokens)) timestamp(expiry);
  return data;
}
