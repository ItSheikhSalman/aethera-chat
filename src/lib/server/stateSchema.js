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
  if (!Object.hasOwn(STATE_DEFAULTS, name) || !data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid state record.');
  for (const [key, example] of Object.entries(STATE_DEFAULTS[name])) {
    // These fields were optional in existing encrypted billing files.
    if (name === 'billing' && ['audit', 'whatsappNotifications'].includes(key) && data[key] === undefined) continue;
    if (Array.isArray(example) ? !Array.isArray(data[key]) : !data[key] || typeof data[key] !== 'object' || Array.isArray(data[key])) throw new Error('Invalid state record.');
  }
  return data;
}
