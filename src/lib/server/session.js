import crypto from 'crypto';
import { serverKey } from './serverKeys.js';
import { readStore, updateStore } from './sharedStore.js';

/**
 * Encrypted-session helper with persistent logout revocation.
 *
 * We deliberately do NOT store passwords or a user table: identity comes from
 * the WhatsApp bot, and this cookie carries that verified phone identity
 * encrypted and authenticated using SESSION_SECRET. Entitlements come from storage.
 * The encrypted revocation ledger keeps only token hashes and expiry times.
 *
 *   SESSION_SECRET: persistent secret of at least 32 characters in production.
 */
export const SESSION_COOKIE = 'muvlk_dev_session';
const MAX_AGE_SECONDS = 7 * 24 * 60 * 60; // 7 days

function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64url(str) {
  return Buffer.from(str.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

const SESSION_AAD = Buffer.from('muvlk-developer-session:v2');
const revocationHash = token => crypto.createHash('sha256').update(token).digest('hex');

/** Encrypt and authenticate identity; a cookie cannot reveal its payload. */
export function signSession(payload) {
  const issuedAt = Math.floor(Date.now() / 1000);
  const body = { ...payload, iat: issuedAt, exp: issuedAt + MAX_AGE_SECONDS };
  const nonce = crypto.randomBytes(12), key = serverKey('developer-session');
  try {
    const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
    cipher.setAAD(SESSION_AAD);
    const ciphertext = Buffer.concat([cipher.update(JSON.stringify(body), 'utf8'), cipher.final()]);
    return 'v2.' + b64url(Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]));
  } finally { key.fill(0); }
}

/** Verify + decode a token. Returns the payload or null if invalid/expired. */
export async function verifySession(token) {
  if (typeof token !== 'string' || token.length > 4096 || !/^v2\.[A-Za-z0-9_-]+$/.test(token)) return null;
  let key;
  try {
    const bytes = fromB64url(token.slice(3));
    if (bytes.length < 29 || b64url(bytes) !== token.slice(3)) return null;
    key = serverKey('developer-session');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
    decipher.setAAD(SESSION_AAD); decipher.setAuthTag(bytes.subarray(12, 28));
    const plaintext = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
    let payload;
    try { payload = JSON.parse(plaintext.toString('utf8')); } finally { plaintext.fill(0); }
    if (!Number.isSafeInteger(payload.exp) || payload.exp <= Math.floor(Date.now() / 1000)) return null;
    if (payload.iat !== undefined && (!Number.isSafeInteger(payload.iat) || payload.iat > Math.floor(Date.now() / 1000) + 60 || payload.exp - payload.iat > MAX_AGE_SECONDS)) return null;
    if ((await readStore('revoked_sessions', { tokens: {} })).tokens[revocationHash(token)]) return null;
    return payload;
  } catch (error) { if (error.name === 'StateUnavailable') throw error; return null; }
  finally { key?.fill(0); }
}

/** Revocation survives restarts; persist a hash, never the session credential. */
export async function revokeSession(token) {
  const session = (await verifySession(token));
  if (!session) return;
  await updateStore('revoked_sessions', { tokens: {} }, data => {
    const now = Math.floor(Date.now() / 1000);
    for (const [id, expiry] of Object.entries(data.tokens)) if (expiry <= now) delete data.tokens[id];
    if (Object.keys(data.tokens).length >= 20000) throw new Error('Session revocation capacity reached. Contact the operator.');
    data.tokens[revocationHash(token)] = session.exp;
  });
}

/** Cookie options for setting the session on a NextResponse. */
export function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: MAX_AGE_SECONDS,
  };
}
