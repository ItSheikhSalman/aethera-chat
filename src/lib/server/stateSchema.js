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
