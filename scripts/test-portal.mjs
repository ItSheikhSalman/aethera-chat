import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

const fixture = await fs.mkdtemp(path.resolve('.local/portal-test-'));
process.env.NODE_ENV = 'test';
process.env.MUVLK_STATE_BACKEND = 'file';
process.env.MUVLK_DATA_DIR = fixture;
process.env.MUVLK_STORAGE_SECRET = crypto.randomBytes(32).toString('hex');
process.env.SESSION_SECRET = crypto.randomBytes(32).toString('hex');
const p = await import('../src/lib/server/portal.mjs');
const { readStore, updateStore, stateBackend } = await import('../src/lib/server/sharedStore.js');
const { validateState } = await import('../src/lib/server/stateSchema.js');
const { portalRequest } = await import('../src/lib/server/portalHttp.js');
const { NextRequest } = await import('next/server.js');
const adminPassword = 'Fixture-admin-only';
process.env.MUVLK_ADMIN_PASSWORD_HASH = await p.hashPassword(adminPassword);
let admin, alice, bob, rawKey;

test('Supabase PostgreSQL is the default and local files are refused outside isolated tests', () => {
  delete process.env.MUVLK_STATE_BACKEND; assert.equal(stateBackend(), 'postgres');
  process.env.MUVLK_STATE_BACKEND = 'file'; process.env.NODE_ENV = 'production';
  assert.throws(() => stateBackend(), { name: 'StateUnavailable' });
  process.env.NODE_ENV = 'test'; assert.equal(stateBackend(), 'file');
});

test('email signup normalizes identity and never grants a plan or admin authority', async () => {
  alice = await p.signup({ name: '<script>Fixture Alice</script>', email: ' Alice@Example.test ', password: 'Fixture-Alice-password' });
  bob = await p.signup({ name: 'Fixture Bob', email: 'bob@example.test', password: 'Fixture-Bob-password', planId: 'business', status: 'active', admin: true });
  assert.equal(alice.data.user.email, 'alice@example.test');
  assert.equal(alice.data.user.planId, null);
  assert.equal(bob.data.user.accessActive, false);
  assert.equal(alice.data.user.passwordHash, undefined);
  await assert.rejects(p.signup({ name: 'Duplicate', email: 'ALICE@example.test', password: 'Fixture-duplicate' }), { status: 409 });
  await assert.rejects(p.signup({ name: 'Bad', email: 'bad', password: 'short' }), { status: 400 });
  await assert.rejects(p.issuePortalKey(alice.token, { name: 'Unapproved' }), { status: 403 });
  await assert.rejects(p.getAdminDashboard(alice.token), { status: 401 });
});
test('admin credentials are hashed and separate from developer sessions', async () => {
  const { bootstrapAdministrator } = await import('../src/lib/server/portalDefaults.mjs');
  const configured = process.env.MUVLK_ADMIN_PASSWORD_HASH;
  await updateStore('billing', {}, data => bootstrapAdministrator(data, configured));
  delete process.env.MUVLK_ADMIN_PASSWORD_HASH;
  const persisted = await p.login({ password: adminPassword }, 'persisted-admin-fixture', true);
  assert.equal((await p.getAdminDashboard(persisted.token)).users.length, 2);
  await p.logout(persisted.token, true);
  process.env.MUVLK_ADMIN_PASSWORD_HASH = configured;
  await assert.rejects(p.login({ password: 'wrong-password' }, 'admin-fixture', true), { status: 401 });
  admin = await p.login({ password: adminPassword }, 'admin-fixture', true);
  assert.equal((await p.getAdminDashboard(admin.token)).users.length, 2);
  await assert.rejects(p.getDashboard(admin.token), { status: 401 });
  assert(await p.checkPassword(adminPassword, process.env.MUVLK_ADMIN_PASSWORD_HASH));
  const result = spawnSync(process.execPath, ['-e', "require('@next/env').loadEnvConfig(process.cwd(),false); process.exit(/^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/.test(process.env.MUVLK_ADMIN_PASSWORD_HASH || '') ? 0 : 1)"], { cwd: process.cwd(), env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH, NODE_ENV: 'production', MUVLK_ADMIN_PASSWORD_HASH: process.env.MUVLK_ADMIN_PASSWORD_HASH }, windowsHide: true });
  assert.equal(result.status, 0, 'Next environment expansion must preserve the admin password hash');
});
test('plan requests are pending until reviewed by the administrator', async () => {
  await p.requestPlan(alice.token, 'developer');
  await p.requestPlan(alice.token, 'developer');
  let state = await p.getAdminDashboard(admin.token);
  assert.equal(state.requests.length, 1);
  assert.equal((await p.getDashboard(alice.token)).user.accessActive, false);
  await assert.rejects(p.reviewRequest(alice.token, state.requests[0].id, { status: 'approved' }), { status: 401 });
  await p.reviewRequest(admin.token, state.requests[0].id, { status: 'approved' });
  await assert.rejects(p.reviewRequest(admin.token, state.requests[0].id, { status: 'approved' }), { status: 409 });
  assert.equal((await p.getDashboard(alice.token)).user.accessActive, true);
});
test('keys enforce scope, ownership and revocation', async () => {
  const issued = await p.issuePortalKey(alice.token, { name: 'Backend fixture', scopes: ['account:read', 'rooms:create'] }); rawKey = issued.apiKey;
  assert.equal((await p.verifyPortalKey(rawKey, 'rooms:create')).email, 'alice@example.test');
  await assert.rejects(p.verifyPortalKey(rawKey, 'rooms:delete'), { status: 403 });
  await assert.rejects(p.revokePortalKey(bob.token, issued.key.id), { status: 404 });
  assert.equal((await p.getDashboard(bob.token)).keys.length, 0);
  const revoked = await p.issuePortalKey(alice.token, { name: 'Revoke fixture' });
  await p.revokePortalKey(admin.token, revoked.key.id, true);
  await assert.rejects(p.verifyPortalKey(revoked.apiKey, 'account:read'), { status: 401 });
  assert(!JSON.stringify(await p.getAdminDashboard(admin.token)).includes(rawKey));
});
test('administrator plan edits apply immediately to existing keys and quotas', async () => {
  const plan = (await p.getAdminDashboard(admin.token)).plans.find(x => x.id === 'developer');
  await p.savePlan(admin.token, { ...plan, price: 2500, currency: 'PKR', apiKeyQuota: 1, scopes: ['account:read'] });
  assert.equal((await p.getDashboard(alice.token)).user.plan.price, 2500);
  await assert.rejects(p.verifyPortalKey(rawKey, 'rooms:create'), { status: 403 });
  await assert.rejects(p.issuePortalKey(alice.token, { name: 'Over quota' }), { status: 403 });
  await assert.rejects(p.deletePlan(admin.token, 'developer'), { status: 409 });
  await assert.rejects(p.savePlan(admin.token, { ...plan, rateLimit: -1 }), { status: 400 });
  await p.savePlan(admin.token, { ...plan, active: false });
  await assert.rejects(p.verifyPortalKey(rawKey, 'account:read'), { status: 401 });
  await p.savePlan(admin.token, plan);
});
test('API access switches, expiry and suspension are enforced on every request', async () => {
  const id = alice.data.user.id;
  await p.updateUser(admin.token, id, { apiEnabled: false });
  await assert.rejects(p.verifyPortalKey(rawKey, 'account:read'), { status: 401 });
  await p.updateUser(admin.token, id, { apiEnabled: true, planExpiresAt: '2020-01-01T00:00:00Z' });
  await assert.rejects(p.verifyPortalKey(rawKey, 'account:read'), { status: 401 });
  await p.updateUser(admin.token, id, { planExpiresAt: null, status: 'suspended' });
  await assert.rejects(p.getDashboard(alice.token), { status: 401 });
  await assert.rejects(p.login({ email: 'alice@example.test', password: 'Fixture-Alice-password' }), { status: 401 });
  await p.updateUser(admin.token, id, { status: 'active' });
  await assert.rejects(p.getDashboard(alice.token), { status: 401 });
  alice = await p.login({ email: 'alice@example.test', password: 'Fixture-Alice-password' });
  assert.equal((await p.verifyPortalKey(rawKey, 'account:read')).plan, 'developer');
});
test('plan rate limits are shared across keys and rejected attempts remain counted', async () => {
  const plan = (await p.getAdminDashboard(admin.token)).plans.find(x => x.id === 'business');
  await p.savePlan(admin.token, { ...plan, rateLimit: 2 });
  await p.updateUser(admin.token, bob.data.user.id, { planId: 'business' });
  const k1 = await p.issuePortalKey(admin.token, { userId: bob.data.user.id, name: 'Bob one' }, true);
  const k2 = await p.issuePortalKey(bob.token, { name: 'Bob two' });
  await p.verifyPortalKey(k1.apiKey, 'account:read'); await p.verifyPortalKey(k2.apiKey, 'account:read');
  await assert.rejects(p.verifyPortalKey(k1.apiKey, 'account:read'), { status: 429 });
  await assert.rejects(p.verifyPortalKey(k2.apiKey, 'account:read'), { status: 429 });
});
test('concurrent key creation cannot exceed quotas and reductions disable excess keys', async () => {
  const user = await p.signup({ name: 'Quota fixture', email: 'quota@example.test', password: 'Quota-fixture-password' });
  const plan = { ...(await p.getAdminDashboard(admin.token)).plans[0], id: 'quota-plan', name: 'Quota fixture plan', apiKeyQuota: 2 };
  await p.savePlan(admin.token, plan); await p.updateUser(admin.token, user.data.user.id, { planId: plan.id });
  const attempts = await Promise.allSettled([1, 2, 3].map(n => p.issuePortalKey(user.token, { name: 'Quota key ' + n })));
  assert.equal(attempts.filter(r => r.status === 'fulfilled').length, 2);
  const keys = attempts.filter(r => r.status === 'fulfilled').map(r => r.value);
  await p.savePlan(admin.token, { ...plan, apiKeyQuota: 1 });
  const verified = await Promise.allSettled(keys.map(k => p.verifyPortalKey(k.apiKey, 'account:read')));
  assert.equal(verified.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal((await p.getDashboard(user.token)).keys.filter(k => k.usable).length, 1);
  await p.deleteUser(admin.token, user.data.user.id); await p.deletePlan(admin.token, plan.id);
});
test('HTTP endpoints reject forged origins, malformed bodies and non-admin access', async () => {
  const request = (operation, method, body, origin = 'http://127.0.0.1:3000', token = alice.token) => new NextRequest(`http://127.0.0.1:3000/api/portal/${operation}`, { method, headers: { host: '127.0.0.1:3000', origin, 'content-type': 'application/json', cookie: `${p.PORTAL_COOKIE}=${token}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
  assert.equal((await portalRequest(request('requests', 'POST', { planId: 'business' }, 'https://attacker.test'), 'requests')).status, 403);
  assert.equal((await portalRequest(request('admin/users', 'PATCH', { planId: 'business' }), 'admin/users')).status, 401);
  assert.equal((await portalRequest(request('requests', 'POST', []), 'requests')).status, 400);
  const response = await portalRequest(request('session', 'GET'), 'session');
  assert.equal(response.status, 200); assert.match(response.headers.get('cache-control'), /no-store/);
  const login = await portalRequest(request('login', 'POST', { email: 'alice@example.test', password: 'Fixture-Alice-password' }), 'login');
  assert.match(login.headers.get('set-cookie'), /HttpOnly/i); assert.match(login.headers.get('set-cookie'), /SameSite=strict/i);
});
test('password changes invalidate sessions and old credentials', async () => {
  await assert.rejects(p.changePassword(alice.token, { currentPassword: 'wrong', password: 'Changed-fixture-password' }), { status: 403 });
  await p.changePassword(alice.token, { currentPassword: 'Fixture-Alice-password', password: 'Changed-fixture-password' });
  await assert.rejects(p.getDashboard(alice.token), { status: 401 });
  await assert.rejects(p.login({ email: 'alice@example.test', password: 'Fixture-Alice-password' }), { status: 401 });
  alice = await p.login({ email: 'alice@example.test', password: 'Changed-fixture-password' });
  await p.changePassword(admin.token, { currentPassword: adminPassword, password: 'New-admin-fixture' }, true);
  await assert.rejects(p.getAdminDashboard(admin.token), { status: 401 });
  await assert.rejects(p.login({ password: adminPassword }, 'other-admin-fixture', true), { status: 401 });
  admin = await p.login({ password: 'New-admin-fixture' }, 'other-admin-fixture', true);
});
test('deleting an account removes its keys and sessions, while plans can be created and removed', async () => {
  await p.deleteUser(admin.token, bob.data.user.id);
  await assert.rejects(p.getDashboard(bob.token), { status: 401 });
  assert.equal((await p.getAdminDashboard(admin.token)).keys.filter(k => k.userId === bob.data.user.id).length, 0);
  const template = (await p.getAdminDashboard(admin.token)).plans[0];
  await p.savePlan(admin.token, { ...template, id: 'custom-fixture', name: 'Custom fixture' });
  await p.deletePlan(admin.token, 'custom-fixture');
  assert(!(await p.publicPlans()).some(x => x.id === 'custom-fixture'));
});
test('account state is durable and encrypted, with password and API hashes only', async () => {
  const envelope = await fs.readFile(path.join(fixture, 'billing.json'), 'utf8');
  assert(!envelope.includes('alice@example.test')); assert(!envelope.includes(rawKey)); assert(!envelope.includes('Changed-fixture-password'));
  const state = await readStore('billing'); validateState('billing', state);
  assert.match(state.portal.users[0].passwordHash, /^scrypt:/);
  assert(state.portal.keys.every(k => /^[a-f0-9]{64}$/.test(k.hash) && !k.raw));
  assert(!JSON.stringify(state.portal.sessions).includes(alice.token));
});
test('login failure budgets survive rejected requests and logout revokes tokens', async () => {
  for (let i = 0; i < 15; i++) await assert.rejects(p.login({ email: 'absent@example.test', password: 'wrong' }, 'limiter-fixture'), { status: 401 });
  await assert.rejects(p.login({ email: 'absent@example.test', password: 'wrong' }, 'limiter-fixture'), { status: 429 });
  await p.logout(alice.token); await assert.rejects(p.getDashboard(alice.token), { status: 401 });
});
test.after(async () => { await fs.rm(fixture, { recursive: true, force: true }); });
