import crypto from 'node:crypto';

export const CONTROL_PATH = '/api/owner/worker';
export const WORKER_WAKE_PATH = '/internal/owner-worker/wake';
export const WORKER_REASONS = Object.freeze(['', 'CONTROL_CONFIGURATION_REQUIRED', 'WEBSITE_ORIGIN_INVALID', 'WEBSITE_AUTH_REJECTED', 'WEBSITE_ROUTE_UNAVAILABLE', 'WEBSITE_REQUEST_REJECTED', 'CONTROL_RESPONSE_INVALID', 'WORKER_EXITED', 'WORKER_START_FAILED']);
export const STATUS_VALUES = Object.freeze({
  connection: ['disabled', 'disconnected', 'connecting', 'pairing', 'connected', 'blocked'],
  database: ['unknown', 'verified', 'blocked'],
  storage: ['unknown', 'verified', 'blocked'],
  recovery: ['unknown', 'verified', 'required'],
  bridge: ['unknown', 'verified', 'mismatch'],
  error: ['', 'CONFIGURATION_REQUIRED', 'DATABASE_UNAVAILABLE', 'STATE_UNAVAILABLE', 'RECOVERY_REQUIRED', 'IDENTITY_MISMATCH', 'PAIRING_EXPIRED', 'CONTROL_UNAVAILABLE', 'ACTION_REFUSED'],
});
export function sanitizedStatus(input = {}) {
  const result = {};
  for (const [name, values] of Object.entries(STATUS_VALUES)) result[name] = values.includes(input[name]) ? input[name] : values[0];
  for (const name of ['canPair', 'canRecover', 'registered']) result[name] = input[name] === true;
  // The worker reports a bounded PNG only; it is released solely to the session
  // that authorized this pairing, with a short expiry independent of polling.
  if (typeof input.qr === 'string' && input.qr.length <= 40000 && /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(input.qr)) result.qr = input.qr;
  return result;
}
export function channelKey(env) {
  const key = env.MUVLK_OWNER_CONTROL_SECRET;
  if (!key && typeof env.WHATSAPP_BRIDGE_SECRET === 'string' && env.WHATSAPP_BRIDGE_SECRET.length >= 32) {
    return Buffer.from(crypto.hkdfSync('sha256', env.WHATSAPP_BRIDGE_SECRET, 'muvlk-owner-control-v1', 'worker-channel', 32)).toString('base64url');
  }
  if (!/^[A-Za-z0-9_-]{43,128}$/.test(key || '') || [env.WHATSAPP_BRIDGE_SECRET, env.WHATSAPP_STATE_SECRET, env.SESSION_SECRET, env.MUVLK_STORAGE_SECRET].includes(key)) throw new Error('Private channel unavailable.');
  return key;
}
export function signPacket(key, direction, payload, nonce, now = Date.now()) {
  const body = JSON.stringify(payload), time = String(now);
  const signature = crypto.createHmac('sha256', key).update(['muvlk-owner-control-v1', direction, CONTROL_PATH, time, nonce, body].join('\n')).digest('base64url');
  return { body, time, nonce, signature };
}
export function verifyPacket(key, direction, packet, now = Date.now()) {
  if (!/^\d{13}$/.test(packet.time || '') || Math.abs(Number(packet.time) - now) > 30000 || !/^[A-Za-z0-9_-]{32}$/.test(packet.nonce || '') || typeof packet.body !== 'string' || packet.body.length > 60000) throw new Error('Private channel unavailable.');
  const expected = signPacket(key, direction, JSON.parse(packet.body), packet.nonce, Number(packet.time));
  if (expected.body !== packet.body || typeof packet.signature !== 'string' || packet.signature.length !== expected.signature.length || !crypto.timingSafeEqual(Buffer.from(packet.signature), Buffer.from(expected.signature))) throw new Error('Private channel unavailable.');
  return JSON.parse(packet.body);
}
export function packetHeaders(packet) {
  return { 'Content-Type': 'application/json', 'X-Muvlk-Control-Time': packet.time, 'X-Muvlk-Control-Nonce': packet.nonce, 'X-Muvlk-Control-Signature': packet.signature };
}
export function packetFrom(headers, body) {
  return { body, time: headers.get('x-muvlk-control-time'), nonce: headers.get('x-muvlk-control-nonce'), signature: headers.get('x-muvlk-control-signature') };
}
export function bridgeProof(secret, nonce) {
  return typeof secret === 'string' && secret.length >= 32 ? crypto.createHmac('sha256', secret).update('muvlk-owner-bridge-v1:' + nonce).digest('base64url') : '';
}
