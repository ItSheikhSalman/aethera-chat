export const PORTAL_STORES = ['billing', 'rooms', 'room_limits'];
import { validSdkBrowserOrigin } from '../sdkOrigins.mjs';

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
      for (const key of p.keys) if (!key || typeof key.active !== 'boolean' || !/^[a-f0-9]{64}$/.test(key.hash || '') || !Array.isArray(key.scopes) ||
        (key.appId !== undefined && !/^app_[a-f0-9]{32}$/.test(key.appId)) ||
        (key.sdkRevoked !== undefined && typeof key.sdkRevoked !== 'boolean') ||
        (key.origins !== undefined && (!Array.isArray(key.origins) || !key.origins.length || key.origins.length > 8 || !key.origins.every(validSdkBrowserOrigin))) ||
        (key.maxParticipants !== undefined && (!Number.isSafeInteger(key.maxParticipants) || key.maxParticipants < 2 || key.maxParticipants > 10))) invalid();
      if (p.applications !== undefined) {
        if (!Array.isArray(p.applications) || p.applications.length > 64 || new Set(p.applications.map(a => a?.appId)).size !== p.applications.length) invalid();
        const fields = ['appId', 'userId', 'name', 'origins', 'maxParticipants', 'secretHash', 'active', 'createdAt', 'updatedAt'];
        for (const a of p.applications) {
          if (!a || Object.keys(a).length !== fields.length + (a.keyId !== undefined ? 1 : 0) || Object.keys(a).some(k => !fields.includes(k) && k !== 'keyId') ||
              !/^app_[a-f0-9]{32}$/.test(a.appId || '') || !p.users.some(u => u.id === a.userId) ||
              typeof a.name !== 'string' || !a.name.trim() || a.name.length > 80 || typeof a.active !== 'boolean' ||
              !/^[a-f0-9]{64}$/.test(a.secretHash || '') || !Number.isSafeInteger(a.maxParticipants) || a.maxParticipants < 2 || a.maxParticipants > 10 ||
              !Array.isArray(a.origins) || !a.origins.length || a.origins.length > 8 ||
              !Number.isFinite(Date.parse(a.createdAt)) || !Number.isFinite(Date.parse(a.updatedAt))) invalid();
          if (a.keyId !== undefined && !p.keys.some(k => k.id === a.keyId && k.userId === a.userId && k.hash === a.secretHash && (k.appId === undefined || k.appId === a.appId))) invalid();
          for (const origin of a.origins) {
            if (!validSdkBrowserOrigin(origin)) invalid();
          }
        }
      }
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
