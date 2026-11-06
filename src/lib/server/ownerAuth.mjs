import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { OwnerError, actionPayload } from '../owner/protocol.mjs';

const scrypt = promisify(crypto.scrypt);
export const digest = value => crypto.createHash('sha256').update(value).digest('hex');
const random = () => crypto.randomBytes(32).toString('base64url');
export function equal(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  const left = Buffer.from(a), right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}
export function totp(secret, counter) {
  if (!/^[A-Z2-7]{32}$/.test(secret || '')) throw new OwnerError('AUTHENTICATION_FAILED', 401);
  let bits = 0, value = 0; const bytes = [];
  for (const letter of secret) { value = (value << 5) | 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(letter); bits += 5; if (bits >= 8) { bits -= 8; bytes.push((value >>> bits) & 255); } }
  const input = Buffer.alloc(8); input.writeBigUInt64BE(BigInt(counter));
  const mac = crypto.createHmac('sha1', Buffer.from(bytes)).update(input).digest(), offset = mac[19] & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1000000).padStart(6, '0');
}
async function passwordHash(password, salt) {
  if (typeof password !== 'string' || password.length < 16 || password.length > 128) throw new OwnerError('AUTHENTICATION_FAILED', 401);
  return (await scrypt(password, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })).toString('hex');
}
function codeCounter(secret, code, last, now) {
  if (typeof code === 'string') code = code.trim();
  if (!/^[0-9]{6}$/.test(code || '')) return -1;
  const current = Math.floor(now / 30000);
  for (const counter of [current, current - 1, current + 1]) if (counter > last && equal(totp(secret, counter), code)) return counter;
  return -1;
}
export function ownerState(document) {
  if (!document.ownerControl) document.ownerControl = { version: 1, sessions: {}, buckets: {}, audit: [], config: null, command: null, worker: null, nonces: {} };
  const state = document.ownerControl;
  if (state.version !== 1 || !state.sessions || !state.buckets || !Array.isArray(state.audit) || !state.nonces) throw new OwnerError();
  return state;
}
export function audit(state, action, outcome, now) {
  state.audit.push({ at: now, action, outcome });
  state.audit = state.audit.slice(-200);
}
export function rate(state, key, max, window, now) {
  for (const [name, bucket] of Object.entries(state.buckets)) if (bucket.until <= now) delete state.buckets[name];
  const bucket = state.buckets[key] ||= { count: 0, until: now + window };
  if (++bucket.count > max) throw new OwnerError('RATE_LIMITED', 429, Math.max(1, Math.ceil((bucket.until - now) / 1000)));
}

// All security decisions and replay counters use the existing encrypted,
// transactional bot_sessions document, never an ephemeral process-local map.
export function createOwnerAuth({ mutate, env = process.env, now = Date.now }) {
  function loginMethod(credential) {
    if (!credential || credential.method === 'authenticator') return 'authenticator';
    if (credential.method === undefined || credential.method === 'password-totp') return 'password-totp';
    throw new OwnerError();
  }
  function bootstrapAvailable(state) {
    const expiry = Number(env.MUVLK_OWNER_BOOTSTRAP_EXPIRES_AT);
    return !state.credential && /^[a-f0-9]{64}$/.test(env.MUVLK_OWNER_BOOTSTRAP_SHA256 || '') && expiry > now() && expiry <= now() + 15 * 60000;
  }
  function retryAfter(state, bootstrap = !state.credential) {
    const limits = bootstrap ? [['bootstrap', 5]] : [['authentication', 8], ...(loginMethod(state.credential) === 'authenticator' ? [['authenticator-hour', 20], ['authenticator-day', 100]] : [])];
    return Math.max(0, ...limits.map(([key, max]) => {
      const bucket = state.buckets[key];
      return bucket?.count >= max ? Math.ceil((bucket.until - now()) / 1000) : 0;
    }));
  }
  async function transaction(callback) {
    const result = await mutate(async document => {
      const state = ownerState(document);
      try { return { value: await callback(state) }; }
      catch (error) { if (!(error instanceof OwnerError)) throw error; return { error: error.code, status: error.status, retryAfterSeconds: error.retryAfterSeconds }; }
    });
    if (result.error) throw new OwnerError(result.error, result.status, result.retryAfterSeconds);
    return result.value;
  }
  function session(state, token, csrf) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token || '')) throw new OwnerError('OWNER_REQUIRED', 401);
    const record = state.sessions[digest(token)];
    if (!record || record.expiresAt <= now()) throw new OwnerError('OWNER_REQUIRED', 401);
    if (csrf !== undefined && !equal(record.csrf, csrf)) throw new OwnerError('CSRF_REJECTED', 403);
    return record;
  }
  function issueSession(state) {
    for (const [id, record] of Object.entries(state.sessions)) if (record.expiresAt <= now()) delete state.sessions[id];
    // Enrollment/login replaces previous sessions, including their pairing view grants.
    state.sessions = {};
    const token = random(), csrf = random(), expiresAt = now() + 30 * 60000;
    state.sessions[digest(token)] = { csrf, expiresAt, ticket: null };
    return { token, csrf, expiresAt };
  }
  async function authenticate(state, password, code) {
    const credential = state.credential;
    if (!credential) throw new OwnerError('OWNER_SETUP_REQUIRED', 409);
    const method = loginMethod(credential);
    try {
      rate(state, 'authentication', 8, 5 * 60000, now());
      // A six-digit code is the sole factor in this explicitly enrolled mode.
      if (method === 'authenticator') {
        rate(state, 'authenticator-hour', 20, 60 * 60000, now());
        rate(state, 'authenticator-day', 100, 24 * 60 * 60000, now());
      }
    } catch (error) {
      if (error.code === 'RATE_LIMITED') error.retryAfterSeconds = Math.max(error.retryAfterSeconds, retryAfter(state, false));
      throw error;
    }
    let valid = false, counter = -1;
    try {
      if (method === 'password-totp') {
        const candidate = await passwordHash(password, credential?.salt || 'unconfigured-owner-salt');
        valid = Boolean(credential && equal(candidate, credential.hash));
      } else valid = Boolean(credential);
      if (credential) counter = codeCounter(credential.totp, code, credential.counter, now());
    } catch (error) { if (!(error instanceof OwnerError)) throw error; }
    if (!valid || counter < 0) { audit(state, 'authentication', 'denied', now()); throw new OwnerError('AUTHENTICATION_FAILED', 401); }
    credential.counter = counter;
  }
  return {
    transaction, session,
    info: token => transaction(state => {
      try { const record = session(state, token); return { authenticated: true, csrf: record.csrf, expiresAt: record.expiresAt, loginMethod: loginMethod(state.credential) }; }
      catch (error) {
        if (error.code !== 'OWNER_REQUIRED') throw error;
        const available = bootstrapAvailable(state);
        return { authenticated: false, setupRequired: !state.credential, bootstrapAvailable: available,
          bootstrapExpiresInSeconds: available ? Math.max(0, Math.ceil((Number(env.MUVLK_OWNER_BOOTSTRAP_EXPIRES_AT) - now()) / 1000)) : 0,
          retryAfterSeconds: retryAfter(state), loginMethod: loginMethod(state.credential) };
      }
    }),
    bootstrap: input => transaction(async state => {
      if (!state.credential && !bootstrapAvailable(state)) throw new OwnerError('BOOTSTRAP_UNAVAILABLE', 409);
      rate(state, 'bootstrap', 5, 5 * 60000, now());
      const token = typeof input.token === 'string' ? input.token.trim() : '';
      if (!bootstrapAvailable(state) || !/^[A-Za-z0-9_-]{43}$/.test(token) || !equal(digest(token), env.MUVLK_OWNER_BOOTSTRAP_SHA256)) {
        audit(state, 'bootstrap', 'denied', now()); throw new OwnerError('AUTHENTICATION_FAILED', 401);
      }
      let counter = -1;
      try { counter = codeCounter(input.secret, input.code, -1, now()); }
      catch (error) { if (!(error instanceof OwnerError)) throw error; }
      if (counter < 0) { audit(state, 'bootstrap', 'denied', now()); throw new OwnerError('ENROLLMENT_CODE_INVALID', 401); }
      const method = input.method ?? 'password-totp';
      if (!['authenticator', 'password-totp'].includes(method)) throw new OwnerError('AUTHENTICATION_FAILED', 401);
      let passwordFields = {};
      if (method === 'password-totp') {
        const salt = random(), hash = await passwordHash(input.password, salt);
        passwordFields = { salt, hash };
      }
      state.credential = { ...passwordFields, method, totp: input.secret, counter, createdAt: now() };
      audit(state, 'bootstrap', 'allowed', now()); return { ...issueSession(state), loginMethod: method };
    }),
    login: input => transaction(async state => { await authenticate(state, input.password, input.code); audit(state, 'login', 'allowed', now()); return { ...issueSession(state), loginMethod: loginMethod(state.credential) }; }),
    reauthenticate: (token, csrf, input) => transaction(async state => {
      const record = session(state, token, csrf), payload = actionPayload(input.action, input.payload);
      await authenticate(state, input.password, input.code);
      const ticket = random();
      record.ticket = { hash: digest(ticket), action: input.action, payload: digest(JSON.stringify(payload)), expiresAt: now() + 90000 };
      audit(state, 'reauthentication', 'allowed', now()); return { ticket, expiresAt: record.ticket.expiresAt };
    }),
    logout: (token, csrf) => transaction(state => { session(state, token, csrf); delete state.sessions[digest(token)]; audit(state, 'logout', 'allowed', now()); return { ok: true }; }),
    authorized: (token, csrf, callback) => transaction(async state => { const record = session(state, token, csrf); rate(state, 'owner-requests', 90, 60000, now()); return callback(state, record); }),
    consume(record, ticket, action, payload) {
      const grant = record.ticket;
      if (!grant || grant.expiresAt <= now() || !equal(grant.hash, digest(String(ticket || ''))) || grant.action !== action || !equal(grant.payload, digest(JSON.stringify(payload)))) throw new OwnerError('REAUTHENTICATION_REQUIRED', 403);
      record.ticket = null;
    },
  };
}
