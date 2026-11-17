import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { readStore, updateStore } from './sharedStore.js';

const scrypt = promisify(crypto.scrypt);
const STORE = 'billing';
const FALLBACK = { orders: [], subscriptions: {}, audit: [] };
export const PORTAL_COOKIE = 'muvlk_portal';
export const ADMIN_COOKIE = 'muvlk_admin';
export const SCOPES = ['account:read', 'rooms:create', 'rooms:read', 'rooms:delete'];
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const ADMIN_SESSION_MS = 8 * 60 * 60 * 1000;
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const nowISO = () => new Date().toISOString();
const fail = (message, status = 400) => { const error = new Error(message); error.status = status; throw error; };
const equal = (a, b) => a.length === b.length && crypto.timingSafeEqual(a, b);
let passwordJobs = 0;
async function derivePassword(password, salt) {
  if (passwordJobs >= 4) fail('Password verification is busy. Please retry shortly.', 503);
  passwordJobs += 1;
  try { return await scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 }); }
  finally { passwordJobs -= 1; }
}

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await derivePassword(password, salt);
  return `scrypt:${salt}:${derived.toString('hex')}`;
}
export async function checkPassword(password, encoded) {
  if (typeof password !== 'string' || password.length > 128 || !/^scrypt[:$][a-f0-9]{32}[:$][a-f0-9]{128}$/.test(encoded || '')) return false;
  const [, salt, expected] = encoded.split(/[:$]/);
  const actual = await derivePassword(password, salt);
  return equal(actual, Buffer.from(expected, 'hex'));
}
function passwordValue(value) {
  if (typeof value !== 'string' || value.length < 8 || value.length > 128) fail('Use a password between 8 and 128 characters.');
  return value;
}
function emailValue(value) {
  if (typeof value !== 'string' || value.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) fail('Enter a valid email address.');
  return value.trim().toLowerCase();
}
function text(value, label, max = 80) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) fail(`${label} must contain 1 to ${max} characters.`);
  return value.trim();
}
function scopesValue(value) {
  if (!Array.isArray(value) || !value.length || value.some(s => !SCOPES.includes(s))) fail('Select at least one valid API permission.');
  return [...new Set(value)];
}
function integer(value, label, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) fail(`${label} must be between ${min} and ${max}.`);
  return value;
}
function portal(data) {
  data.portal ||= {
    version: 1, users: [], keys: [], requests: [], sessions: {}, limits: {}, audit: [],
    plans: [
      { id: 'developer', name: 'Developer', description: 'For building and testing integrations', price: 19, currency: 'USD', interval: 'month', apiKeyQuota: 5, rateLimit: 60, scopes: [...SCOPES], active: true },
      { id: 'business', name: 'Business', description: 'For production workloads and teams', price: 99, currency: 'USD', interval: 'month', apiKeyQuota: 50, rateLimit: 300, scopes: [...SCOPES], active: true },
    ],
  };
  return data.portal;
}
async function readPortal() { return portal(await readStore(STORE, FALLBACK)); }
const mutate = callback => updateStore(STORE, FALLBACK, data => callback(portal(data)));
function prune(p) {
  const now = Date.now();
  for (const [id, s] of Object.entries(p.sessions)) if (s.expiresAt <= now) delete p.sessions[id];
  for (const [id, b] of Object.entries(p.limits)) if (b.expiresAt <= now) delete p.limits[id];
}
function budget(p, id, max, windowMs) {
  const now = Date.now();
  let b = p.limits[id];
  if (!b || b.expiresAt <= now) {
    if (Object.keys(p.limits).length >= 10000) return false;
    b = p.limits[id] = { count: 0, expiresAt: now + windowMs };
  }
  b.count += 1;
  return b.count <= max;
}
function audit(p, action, target) {
  p.audit.unshift({ id: crypto.randomUUID(), action, target, at: nowISO() });
  p.audit = p.audit.slice(0, 200);
}
function adminHash(p) { return p.adminPasswordHash || process.env.MUVLK_ADMIN_PASSWORD_HASH || ''; }
function credential(p, token, kind) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return null;
  const s = p.sessions[hash(token)];
  if (!s || s.kind !== kind || s.expiresAt <= Date.now()) return null;
  if (kind === 'admin') return s.credential === hash(adminHash(p)) ? s : null;
  const user = p.users.find(u => u.id === s.userId && u.status === 'active');
  return user ? { ...s, user } : null;
}
function requireSession(p, token, kind) {
  const s = credential(p, token, kind);
  if (!s) fail(kind === 'admin' ? 'Sign in to the admin panel.' : 'Sign in to your developer account.', 401);
  return s;
}
function createSession(p, kind, userId = null) {
  prune(p);
  const siblings = Object.entries(p.sessions).filter(([, s]) => s.kind === kind && s.userId === userId).sort((a, b) => a[1].createdAt - b[1].createdAt);
  while (siblings.length >= 5) delete p.sessions[siblings.shift()[0]];
  const raw = crypto.randomBytes(32).toString('hex');
  p.sessions[hash(raw)] = { kind, userId, createdAt: Date.now(), expiresAt: Date.now() + (kind === 'admin' ? ADMIN_SESSION_MS : SESSION_MS), ...(kind === 'admin' ? { credential: hash(adminHash(p)) } : {}) };
  return raw;
}
function userView(p, u) {
  const plan = p.plans.find(x => x.id === u.planId) || null;
  const expired = u.planExpiresAt && Date.parse(u.planExpiresAt) <= Date.now();
  return { id: u.id, name: u.name, email: u.email, status: u.status, apiEnabled: u.apiEnabled, planId: u.planId, planExpiresAt: u.planExpiresAt, plan, accessActive: Boolean(u.status === 'active' && u.apiEnabled && plan?.active && !expired), createdAt: u.createdAt, lastLoginAt: u.lastLoginAt, keyCount: p.keys.filter(k => k.userId === u.id && k.active).length };
}
function keyView(p, k) {
  const user = p.users.find(u => u.id === k.userId);
  const v = user && userView(p, user);
  const withinQuota = v && p.keys.filter(key => key.userId === k.userId && key.active).slice(0, v.plan?.apiKeyQuota || 0).some(key => key.id === k.id);
  return { id: k.id, userId: k.userId, email: user?.email, name: k.name, masked: `${k.prefix}********`, active: k.active, usable: Boolean(k.active && withinQuota && v?.accessActive && k.scopes.some(scope => v.plan.scopes.includes(scope))), scopes: k.scopes, createdAt: k.createdAt, lastUsedAt: k.lastUsedAt };
}
function dashboard(p, user) {
  return { user: userView(p, user), plans: p.plans.filter(x => x.active), keys: p.keys.filter(k => k.userId === user.id).map(k => keyView(p, k)), requests: p.requests.filter(r => r.userId === user.id), scopes: SCOPES };
}
export async function signup({ name, email, password }, ip = 'local') {
  const mail = emailValue(email), displayName = text(name, 'Name');
  passwordValue(password);
  // The shared budget is committed even when credentials are rejected.
  const allowed = await mutate(p => { prune(p); return budget(p, `signup:${hash(ip)}`, 10, 15 * 60000); });
  if (!allowed) fail('Too many signup attempts. Try again in 15 minutes.', 429);
  const passwordHash = await hashPassword(password);
  return mutate(p => {
    if (p.users.some(u => u.email === mail)) fail('An account with this email already exists. Sign in instead.', 409);
    const user = { id: crypto.randomUUID(), name: displayName, email: mail, passwordHash, status: 'active', apiEnabled: true, planId: null, planExpiresAt: null, createdAt: nowISO(), lastLoginAt: nowISO() };
    p.users.push(user);
    return { token: createSession(p, 'user', user.id), data: dashboard(p, user) };
  });
}
export async function login({ email, password }, ip = 'local', admin = false) {
  const mail = admin ? 'admin' : emailValue(email);
  if (typeof password !== 'string' || password.length > 128) fail('Invalid credentials.', 401);
  const allowed = await mutate(p => {
    prune(p);
    const source = budget(p, `${admin ? 'admin' : 'login'}:ip:${hash(ip)}`, admin ? 15 : 30, 15 * 60000);
    const account = budget(p, `login:account:${hash(mail)}`, admin ? 30 : 15, 15 * 60000);
    return source && account;
  });
  if (!allowed) fail('Too many login attempts. Try again in 15 minutes.', 429);
  const p = await readPortal();
  const user = admin ? null : p.users.find(u => u.email === mail);
  const encoded = admin ? adminHash(p) : user?.passwordHash;
  if (admin && !encoded) fail('Admin access is not configured. Set the server admin password hash.', 503);
  const dummyHash = 'scrypt:' + '0'.repeat(32) + ':' + '0'.repeat(128);
  const valid = await checkPassword(password, encoded || dummyHash);
  if (!valid || (!admin && user?.status !== 'active')) fail('Invalid credentials or suspended account.', 401);
  return mutate(current => {
    if (admin) {
      if (adminHash(current) !== encoded) fail('Admin credentials changed. Sign in again.', 401);
      audit(current, 'admin.login', 'admin');
      return { token: createSession(current, 'admin'), data: { authenticated: true } };
    }
    const actual = current.users.find(u => u.id === user.id && u.status === 'active' && u.passwordHash === encoded);
    if (!actual) fail('Account changed. Sign in again.', 401);
    actual.lastLoginAt = nowISO();
    delete current.limits[`login:account:${hash(mail)}`];
    return { token: createSession(current, 'user', actual.id), data: dashboard(current, actual) };
  });
}
export async function getDashboard(token) {
  const p = await readPortal(), s = requireSession(p, token, 'user');
  return dashboard(p, s.user);
}
export async function getAdminDashboard(token) {
  const p = await readPortal(); requireSession(p, token, 'admin');
  return { users: p.users.map(u => userView(p, u)), plans: p.plans, keys: p.keys.map(k => keyView(p, k)), requests: p.requests.map(r => ({ ...r, email: p.users.find(u => u.id === r.userId)?.email, planName: p.plans.find(x => x.id === r.planId)?.name })), audit: p.audit, scopes: SCOPES };
}
export async function logout(token, kind = 'user') {
  return mutate(p => { if (credential(p, token, kind)) delete p.sessions[hash(token)]; return { success: true }; });
}
export async function publicPlans() { return (await readPortal()).plans.filter(p => p.active); }
export async function requestPlan(token, planId) {
  return mutate(p => {
    const { user } = requireSession(p, token, 'user');
    if (!p.plans.some(x => x.id === planId && x.active)) fail('This plan is unavailable.');
    const existing = p.requests.find(r => r.userId === user.id && r.status === 'pending');
    if (existing?.planId === planId) return { success: true };
    if (existing) { existing.status = 'cancelled'; existing.reviewedAt = nowISO(); }
    p.requests.unshift({ id: crypto.randomUUID(), userId: user.id, planId, status: 'pending', createdAt: nowISO(), reviewedAt: null });
    return { success: true };
  });
}
function applyUser(p, user, body) {
  if (Object.hasOwn(body, 'planId')) {
    if (body.planId !== null && !p.plans.some(x => x.id === body.planId && (x.active || x.id === user.planId))) fail('Select an active plan.');
    user.planId = body.planId;
  }
  if (Object.hasOwn(body, 'planExpiresAt')) {
    if (body.planExpiresAt !== null && (typeof body.planExpiresAt !== 'string' || !Number.isFinite(Date.parse(body.planExpiresAt)))) fail('Enter a valid plan expiry date.');
    user.planExpiresAt = body.planExpiresAt ? new Date(body.planExpiresAt).toISOString() : null;
  }
  if (Object.hasOwn(body, 'status')) {
    if (!['active', 'suspended'].includes(body.status)) fail('Select a valid account status.');
    user.status = body.status;
    if (body.status === 'suspended') for (const [id, s] of Object.entries(p.sessions)) if (s.userId === user.id) delete p.sessions[id];
  }
  if (Object.hasOwn(body, 'apiEnabled')) {
    if (typeof body.apiEnabled !== 'boolean') fail('Select a valid API access setting.');
    user.apiEnabled = body.apiEnabled;
  }
}
export async function updateUser(token, id, body) {
  return mutate(p => {
    requireSession(p, token, 'admin');
    const u = p.users.find(x => x.id === id); if (!u) fail('User not found.', 404);
    applyUser(p, u, body); audit(p, 'user.updated', u.email);
    return { success: true };
  });
}
export async function deleteUser(token, id) {
  return mutate(p => {
    requireSession(p, token, 'admin');
    const u = p.users.find(x => x.id === id); if (!u) fail('User not found.', 404);
    p.users = p.users.filter(x => x.id !== id); p.keys = p.keys.filter(k => k.userId !== id); p.requests = p.requests.filter(r => r.userId !== id);
    for (const [sid, s] of Object.entries(p.sessions)) if (s.userId === id) delete p.sessions[sid];
    audit(p, 'user.deleted', u.email); return { success: true };
  });
}
export async function savePlan(token, body) {
  const id = text(body.id, 'Plan ID', 40).toLowerCase();
  if (!/^[a-z][a-z0-9-]{0,39}$/.test(id)) fail('Plan ID must start with a letter and use letters, numbers or hyphens.');
  if (typeof body.price !== 'number' || !Number.isFinite(body.price) || body.price < 0 || body.price > 1000000) fail('Enter a price between 0 and 1,000,000.');
  if (typeof body.currency !== 'string' || !/^[A-Z]{3,6}$/.test(body.currency)) fail('Use an uppercase currency code, such as USD or PKR.');
  if (!['month', 'year', 'once'].includes(body.interval) || typeof body.active !== 'boolean') fail('Select a valid interval and availability.');
  const record = { id, name: text(body.name, 'Plan name'), description: text(body.description, 'Description', 240), price: Math.round(body.price * 100) / 100, currency: body.currency, interval: body.interval, apiKeyQuota: integer(body.apiKeyQuota, 'API key limit', 0, 1000), rateLimit: integer(body.rateLimit, 'Requests per minute', 1, 10000), scopes: scopesValue(body.scopes), active: body.active };
  return mutate(p => {
    requireSession(p, token, 'admin');
    const index = p.plans.findIndex(x => x.id === id);
    if (index < 0) p.plans.push(record); else p.plans[index] = record;
    audit(p, 'plan.saved', id); return { success: true };
  });
}
export async function deletePlan(token, id) {
  return mutate(p => {
    requireSession(p, token, 'admin');
    if (!p.plans.some(x => x.id === id)) fail('Plan not found.', 404);
    if (p.users.some(u => u.planId === id) || p.requests.some(r => r.planId === id && r.status === 'pending')) fail('This plan has assigned users or pending requests. Disable it or move them to another plan first.', 409);
    p.plans = p.plans.filter(x => x.id !== id); audit(p, 'plan.deleted', id); return { success: true };
  });
}
export async function reviewRequest(token, id, { status, planExpiresAt = null }) {
  return mutate(p => {
    requireSession(p, token, 'admin');
    const r = p.requests.find(x => x.id === id); if (!r) fail('Request not found.', 404);
    if (r.status !== 'pending') fail('This request was already reviewed.', 409);
    if (!['approved', 'rejected'].includes(status)) fail('Select approve or reject.');
    if (status === 'approved') {
      const u = p.users.find(x => x.id === r.userId); if (!u) fail('User not found.', 404);
      applyUser(p, u, { planId: r.planId, planExpiresAt });
    }
    r.status = status; r.reviewedAt = nowISO(); audit(p, `request.${status}`, id); return { success: true };
  });
}
export async function issuePortalKey(token, body, admin = false) {
  return mutate(p => {
    const s = requireSession(p, token, admin ? 'admin' : 'user');
    const u = admin ? p.users.find(x => x.id === body.userId) : s.user;
    if (!u) fail('User not found.', 404);
    const view = userView(p, u);
    if (!view.accessActive) fail('An active account and an assigned, unexpired plan with API access are required.', 403);
    if (p.keys.filter(k => k.active && k.userId === u.id).length >= view.plan.apiKeyQuota) fail('API key limit reached. Revoke an existing key first.', 403);
    const scopes = scopesValue(body.scopes || view.plan.scopes);
    if (scopes.some(scope => !view.plan.scopes.includes(scope))) fail('This permission is not included in the assigned plan.', 403);
    const raw = `muvlk_sk_${crypto.randomBytes(32).toString('hex')}`;
    const k = { id: crypto.randomUUID(), userId: u.id, hash: hash(raw), prefix: raw.slice(0, 18), name: text(body.name, 'Key name'), scopes, active: true, createdAt: nowISO(), lastUsedAt: null };
    p.keys.unshift(k); if (admin) audit(p, 'key.issued', u.email);
    return { success: true, apiKey: raw, key: keyView(p, k) };
  });
}
export async function revokePortalKey(token, id, admin = false) {
  return mutate(p => {
    const s = requireSession(p, token, admin ? 'admin' : 'user');
    const k = p.keys.find(x => x.id === id && (admin || x.userId === s.user.id));
    if (!k) fail('Key not found.', 404);
    k.active = false; if (admin) audit(p, 'key.revoked', id); return { success: true };
  });
}
export async function changePassword(token, body, admin = false) {
  passwordValue(body.password);
  const p = await readPortal(), s = requireSession(p, token, admin ? 'admin' : 'user');
  const encoded = admin ? adminHash(p) : s.user.passwordHash;
  if (!await checkPassword(body.currentPassword, encoded)) fail('Current password is incorrect.', 403);
  const nextHash = await hashPassword(body.password);
  return mutate(current => {
    const actual = requireSession(current, token, admin ? 'admin' : 'user');
    if ((admin ? adminHash(current) : actual.user.passwordHash) !== encoded) fail('Password changed. Sign in again.', 401);
    if (admin) current.adminPasswordHash = nextHash; else actual.user.passwordHash = nextHash;
    for (const [id, item] of Object.entries(current.sessions)) if (admin ? item.kind === 'admin' : item.userId === actual.user.id) delete current.sessions[id];
    if (admin) audit(current, 'admin.password_changed', 'admin'); return { success: true };
  });
}
export async function verifyPortalKey(raw, scope) {
  if (typeof raw !== 'string' || !/^muvlk_sk_[a-f0-9]{64}$/.test(raw)) fail('A valid API key is required.', 401);
  const digest = hash(raw);
  const result = await mutate(p => {
    prune(p);
    const k = p.keys.find(x => x.hash === digest && x.active);
    const u = k && p.users.find(x => x.id === k.userId);
    const v = u && userView(p, u);
    if (!v?.accessActive) return { error: 'Invalid key or inactive API access.', status: 401 };
    if (!p.keys.filter(key => key.active && key.userId === u.id).slice(0, v.plan.apiKeyQuota).some(key => key.id === k.id)) return { error: 'This key exceeds your current plan key limit. Revoke unused keys or ask the admin to increase the limit.', status: 403 };
    if (scope && (!k.scopes.includes(scope) || !v.plan.scopes.includes(scope))) return { error: 'This API permission is not enabled for your key and plan.', status: 403 };
    // One account-wide budget prevents bypassing plan limits with multiple keys.
    if (!budget(p, `api:${u.id}`, v.plan.rateLimit, 60000)) return { error: 'Plan request limit reached. Try again in one minute.', status: 429 };
    k.lastUsedAt = nowISO();
    return { ...keyView(p, k), plan: v.plan.id, planName: v.plan.name, rateLimit: v.plan.rateLimit, user: { id: u.id, name: u.name, email: u.email }, allowedScopes: k.scopes.filter(x => v.plan.scopes.includes(x)) };
  });
  if (result.error) fail(result.error, result.status);
  return result;
}
