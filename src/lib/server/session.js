import crypto from 'crypto';

/**
 * Minimal stateless signed-session helper for developer accounts.
 *
 * We deliberately do NOT store passwords or a user table: identity comes from
 * Whop (OAuth), and this cookie just carries the verified result (email + whop
 * user id + plan) signed with SESSION_SECRET so it can't be forged. This keeps
 * the server's data footprint tiny, in line with the project's zero-data goal.
 *
 *   SESSION_SECRET — HMAC key for signing the cookie (REQUIRED in production)
 */
export const SESSION_COOKIE = 'muvlk_dev_session';
const MAX_AGE_SECONDS = 7 * 24 * 60 * 60; // 7 days

function secret() {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 16) return s;
  if (process.env.NODE_ENV === 'production') {
    // Fail closed in prod rather than signing with a guessable key.
    throw new Error('SESSION_SECRET is not set (must be >=16 chars in production)');
  }
  // Dev-only deterministic fallback so local runs work without config.
  return 'dev-insecure-session-secret-change-me';
}

function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64url(str) {
  return Buffer.from(str.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

/** Sign a session payload into a compact token. */
export function signSession(payload) {
  const body = { ...payload, exp: Math.floor(Date.now() / 1000) + MAX_AGE_SECONDS };
  const data = b64url(JSON.stringify(body));
  const sig = b64url(crypto.createHmac('sha256', secret()).update(data).digest());
  return `${data}.${sig}`;
}

/** Verify + decode a token. Returns the payload or null if invalid/expired. */
export function verifySession(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  if (!data || !sig) return null;
  const expected = b64url(crypto.createHmac('sha256', secret()).update(data).digest());
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  } catch { return null; }
  let payload;
  try { payload = JSON.parse(fromB64url(data).toString('utf8')); } catch { return null; }
  if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
  return payload;
}

/** Cookie options for setting the session on a NextResponse. */
export function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: MAX_AGE_SECONDS,
  };
}
