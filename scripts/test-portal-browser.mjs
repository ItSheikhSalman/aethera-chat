import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { chromium } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const root = path.resolve(import.meta.dirname, '..');
const distDir = process.env.PORTAL_TEST_DIST_DIR || (await fs.access(path.join(root, '.next/BUILD_ID')).then(() => '.next', () => '.next-portal'));
const fixture = await fs.mkdtemp(path.join(root, '.local/portal-browser-'));
const artifacts = await fs.mkdtemp(path.join(root, 'artifacts/portal-browser-'));
const serverPort = await new Promise(resolve => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const port = s.address().port; s.close(() => resolve(port)); }); });
const origin = `http://127.0.0.1:${serverPort}`;
const adminPassword = 'Browser-fixture-admin';
const salt = crypto.randomBytes(16).toString('hex');
const derived = await promisify(crypto.scrypt)(adminPassword, salt, 64, { N: 16384, r: 8, p: 1 });
const env = Object.fromEntries(['SystemRoot', 'WINDIR', 'COMSPEC', 'PATH', 'PATHEXT', 'TEMP', 'TMP'].filter(key => process.env[key]).map(key => [key, process.env[key]]));
Object.assign(env, { NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1', NEXT_DIST_DIR: distDir, MUVLK_STATE_BACKEND: 'file', MUVLK_PORTAL_TEST_MODE: '1', MUVLK_DATA_DIR: fixture, MUVLK_STORAGE_SECRET: crypto.randomBytes(32).toString('hex'), SESSION_SECRET: crypto.randomBytes(32).toString('hex'), MUVLK_ADMIN_PASSWORD_HASH: `scrypt:${salt}:${derived.toString('hex')}`, TRUST_PROXY: '0' });
let page, admin, server, browser, serverLog = '', failed = false;
const checks = [], pageErrors = [];
const record = name => { checks.push(name); console.log('PASS ' + name); };
async function startServer() {
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(serverPort), '-H', '127.0.0.1'], { cwd: root, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout.on('data', chunk => { serverLog += chunk; }); server.stderr.on('data', chunk => { serverLog += chunk; });
  for (let i = 0; i < 120; i++) {
    if (server.exitCode !== null) throw new Error('Fixture server exited before startup.');
    try { if ((await fetch(origin + '/')).ok) return; } catch { /* Wait for the owned loopback server. */ }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error('Fixture server did not start.');
}
async function stopServer() {
  if (!server || server.exitCode !== null) return;
  await new Promise(resolve => { server.once('exit', resolve); server.kill(); });
}
async function a11y(page, name) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  assert.deepEqual(result.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.map(n => n.target) })), [], name);
  record(name);
}
async function palette(page, name) {
  const colors = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    const primary = root.getPropertyValue('--primary').trim();
    const portal = document.querySelector('.p-scope');
    const sample = portal ? getComputedStyle(portal).getPropertyValue('--p-accent').trim() : primary;
    return { primary, sample, font: getComputedStyle(portal || document.body).fontFamily };
  });
  assert(['#272725', '#e8e8e2'].includes(colors.primary), name + ' primary palette');
  assert.equal(colors.sample, colors.primary, name + ' shares the accent');
  assert(colors.font.includes('Geist'), name + ' shares the typeface');
  record(name);
}
async function fits(page, name) {
  const layout = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth, overflow: [...document.querySelectorAll('body *')].map(el => ({ tag:el.tagName, class:el.className, left:el.getBoundingClientRect().left, right:el.getBoundingClientRect().right, client:el.clientWidth, scroll:el.scrollWidth, overflow:getComputedStyle(el).overflowX })).filter(el => el.right > innerWidth + 1).slice(0,20) }));
  if(layout.scrollWidth>layout.width+1) console.log(JSON.stringify(layout));
  assert(layout.scrollWidth <= layout.width + 1, name + ' overflows');
  record(name);
}
try {
  await startServer();
  const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
  const exists = await fs.access(edge).then(() => true, () => false);
  browser = await chromium.launch({ headless: true, ...(exists ? { executablePath: edge } : {}), env });
  const developer = await browser.newContext({ viewport: { width: 1440, height: 960 }, reducedMotion: 'reduce' });
  const owner = await browser.newContext({ viewport: { width: 1440, height: 960 }, reducedMotion: 'reduce' });
  for (const context of [developer, owner]) await context.route('**/*', route => { const url = new URL(route.request().url()); return url.origin === origin || ['data:', 'blob:'].includes(url.protocol) ? route.continue() : route.abort(); });
  page = await developer.newPage(); admin = await owner.newPage();
  page.setDefaultTimeout(10000); admin.setDefaultTimeout(10000);
  for (const current of [page, admin]) current.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(origin); await page.screenshot({ path: path.join(artifacts, 'home-desktop.png') });
  await page.getByRole('heading', { name: /Good things happen/ }).waitFor();
  await page.waitForSelector('.room-home[data-ready="true"]');
  assert.equal(await page.locator('.p-scope').count(), 0); record('original MUVLK homepage remains outside the developer portal');
  await a11y(page, 'landing accessibility'); await palette(page, 'homepage graphite palette and shared typography');
  await page.getByRole('tab', { name: 'Create a room' }).focus(); await page.keyboard.press('ArrowRight');
  assert.equal(await page.getByRole('tab', { name: 'Join a room' }).getAttribute('aria-selected'), 'true');
  await page.getByLabel('Room code or invite link').waitFor(); await page.keyboard.press('ArrowLeft'); record('original Create/Join tabs support keyboard navigation');
  await page.setViewportSize({ width: 375, height: 812 }); await fits(page, 'original homepage responsive layout at 375px');
  await page.screenshot({ path: path.join(artifacts, 'home-mobile.png'), fullPage: true }); await a11y(page, 'original mobile homepage accessibility');
  await page.setViewportSize({ width: 1440, height: 960 }); await page.locator('.mv-theme-toggle').click();
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark'); await a11y(page, 'original dark homepage accessibility');
  await palette(page, 'dark homepage neutral palette'); await page.screenshot({ path: path.join(artifacts, 'home-dark.png') }); await page.locator('.mv-theme-toggle').click(); record('original website theme controls remain available');
  await page.route(origin + '/chat/*', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Fixture room destination</h1>' }));
  await page.getByLabel('Your display name', { exact: true }).fill('Public room fixture');
  let publicRoom, publicRoomStatus;
  await page.route(origin + '/api/rooms', async route => {
    const response = await route.fetch();
    publicRoomStatus = response.status(); publicRoom = await response.json();
    await route.fulfill({ response });
  });
  await page.getByRole('button', { name: 'Create room', exact: true }).click();
  await page.getByRole('heading', { name: 'Fixture room destination' }).waitFor();
  assert.equal(publicRoomStatus, 201); await page.unroute(origin + '/api/rooms');
  assert.equal(await page.evaluate(id => Boolean(JSON.parse(sessionStorage.getItem('muvlk:room:' + id + ':setup'))?.hostPriv), publicRoom.roomId), true);
  await page.unroute(origin + '/chat/*');
  await admin.goto(origin + '/chat/' + publicRoom.roomId);
  await admin.getByLabel('Your display name', { exact: true }).waitFor();
  await palette(admin, 'room admission shares the product palette');
  await a11y(admin, 'room admission accessibility');
  await admin.screenshot({ path: path.join(artifacts, 'room-admission-desktop.png') });
  await admin.setViewportSize({ width: 375, height: 812 });
  await fits(admin, 'room admission responsive layout at 375px');
  await a11y(admin, 'mobile room admission accessibility');
  await admin.screenshot({ path: path.join(artifacts, 'room-admission-mobile.png') });
  await admin.setViewportSize({ width: 1440, height: 960 });

  const management = { roomId: publicRoom.roomId, action: 'manage', end: true };
  assert.equal((await fetch(origin + '/api/rooms', { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ ...management, token: '0'.repeat(64) }) })).status, 400);
  assert.equal((await fetch(origin + '/api/rooms', { method: 'POST', headers: { origin: 'https://attacker.invalid', 'content-type': 'application/json' }, body: JSON.stringify({ ...management, token: publicRoom.manageToken }) })).status, 403);
  assert.equal((await fetch(origin + '/api/rooms', { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ ...management, token: publicRoom.manageToken }) })).status, 200);
  record('public website creates rooms without developer login while host management and origin checks remain enforced');
  await page.goto(origin + '/chat?action=join&room=ABC234');
  assert.equal(await page.getByLabel('Room code or invite link').inputValue(), 'ABC234'); record('chat hub preserves invite-link join flow');
  await page.goto(origin + '/developers'); await page.getByRole('heading', { name: /Make room for/ }).waitFor(); await palette(page, 'developer overview shares the product palette'); await a11y(page, 'developer overview accessibility'); await page.screenshot({ path: path.join(artifacts, 'developers-desktop.png') }); record('original developer overview remains available');
  await page.goto(origin + '/status'); await page.getByRole('heading', { name: 'Operational', exact: true }).waitFor(); await a11y(page, 'original status page accessibility'); await palette(page, 'status shares the product palette'); await page.screenshot({ path: path.join(artifacts, 'status-desktop.png') }); record('original status screen retains service checks');
  await page.goto(origin + '/signup');
  await page.keyboard.press('Tab'); assert(await page.locator('.p-skip').evaluate(el => el === document.activeElement)); record('keyboard skip link and visible focus');
  await a11y(page, 'signup accessibility'); await palette(page, 'signup shares the product palette');
  await page.screenshot({ path: path.join(artifacts, 'signup-desktop.png') });
  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  await palette(page, 'dark signup shares the product palette'); await a11y(page, 'dark signup accessibility');
  await page.screenshot({ path: path.join(artifacts, 'signup-dark.png') });
  await page.getByRole('button', { name: 'Switch to light theme' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Browser Fixture');
  await page.getByLabel('Email', { exact: true }).fill('browser@example.test');
  await page.getByLabel('Password', { exact: true }).fill('Browser-fixture-user');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await page.getByRole('heading', { name: 'No plan assigned' }).waitFor(); record('email/password signup opens the developer console without a plan');
  await page.getByRole('button', { name: 'Plans', exact: true }).click();
  await page.getByRole('button', { name: 'Request plan', exact: true }).first().click();
  await page.getByRole('button', { name: 'Awaiting review', exact: true }).waitFor(); record('developer plan request waits for admin approval');
  await admin.goto(origin + '/admin'); await admin.getByRole('heading', { name: 'Admin sign in' }).waitFor();
  await admin.getByLabel('Password', { exact: true }).fill(adminPassword);
  await admin.getByRole('button', { name: 'Open admin panel' }).click();
  await admin.getByRole('heading', { name: 'Users', exact: true }).waitFor();
  await admin.getByText('browser@example.test', { exact: true }).waitFor(); record('separate admin password opens the persisted users list');
  await a11y(admin, 'admin users accessibility'); await palette(admin, 'admin shares the product palette');
  await admin.getByRole('button', { name: 'Switch to dark theme' }).click();
  await palette(admin, 'dark admin shares the product palette'); await a11y(admin, 'dark admin users accessibility');
  await admin.screenshot({ path: path.join(artifacts, 'admin-users-dark.png') });
  await admin.getByRole('button', { name: 'Switch to light theme' }).click();
  await admin.screenshot({ path: path.join(artifacts, 'admin-users-desktop.png') });
  await admin.getByRole('button', { name: /^Requests/ }).click();
  await admin.getByRole('button', { name: 'Approve', exact: true }).click();
  await admin.getByRole('status').filter({ hasText: 'Plan approved' }).waitFor(); record('admin approves a plan request');
  await page.reload(); await page.getByRole('heading', { name: 'Developer', exact: true }).waitFor();
  await page.getByRole('button', { name: 'API keys', exact: true }).click();
  await page.getByRole('button', { name: 'Create API key', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Create API key' });
  await dialog.getByLabel('Key name').fill('Browser backend');
  await dialog.getByRole('button', { name: 'Create API key', exact: true }).click();
  const raw = page.getByRole('dialog', { name: 'Save your API key' });
  await raw.waitFor();
  const apiKey = await raw.getByLabel('API key', { exact: true }).inputValue(); assert.match(apiKey, /^muvlk_sk_[a-f0-9]{64}$/);
  await raw.getByRole('button', { name: 'Close dialog', exact: true }).click();
  assert.equal((await fetch(origin + '/api/v1/account', { headers: { authorization: 'Bearer ' + apiKey } })).status, 200); record('developer creates a key that authenticates to the real account API');
  await a11y(page, 'developer keys accessibility'); await palette(page, 'developer console shares the product palette');
  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  await a11y(page, 'dark developer keys accessibility'); await palette(page, 'dark developer console shares the product palette');
  await page.screenshot({ path: path.join(artifacts, 'developer-keys-dark.png') });
  await page.getByRole('button', { name: 'Switch to light theme' }).click();
  await page.screenshot({ path: path.join(artifacts, 'developer-keys-desktop.png') });
  const room = await fetch(origin + '/api/v1/rooms', { method: 'POST', headers: { authorization: 'Bearer ' + apiKey, 'content-type': 'application/json' }, body: JSON.stringify({ title: 'Browser fixture room' }) });
  assert.equal(room.status, 201); const roomData = await room.json();
  assert.equal((await fetch(origin + '/api/v1/rooms?roomId=' + roomData.roomId, { headers: { authorization: 'Bearer ' + apiKey } })).status, 200);
  assert.equal((await fetch(origin + '/api/v1/rooms?roomId=' + roomData.roomId, { method: 'DELETE', headers: { authorization: 'Bearer ' + apiKey, 'x-manage-token': roomData.manageToken } })).status, 200);
  assert.equal((await fetch(origin + '/api/v1/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 401); record('room create/read/delete require developer permissions and a manage token');
  await admin.getByRole('button', { name: 'Plans', exact: true }).click();
  await admin.getByRole('button', { name: 'Create plan', exact: true }).click();
  let planDialog = admin.getByRole('dialog', { name: 'Create plan' });
  await planDialog.getByLabel('Plan ID', { exact: true }).fill('browser-plan'); await planDialog.getByLabel('Plan name', { exact: true }).fill('Browser custom plan'); await planDialog.getByLabel('Description', { exact: true }).fill('A dummy browser test plan');
  await planDialog.getByLabel('Price', { exact: true }).fill('2500'); await planDialog.getByLabel('Currency', { exact: true }).fill('PKR');
  await planDialog.getByRole('button', { name: 'Save plan' }).click(); await admin.getByRole('heading', { name: 'Browser custom plan' }).waitFor(); record('admin creates a custom plan with editable price and limits');
  const planCard = admin.locator('.p-plan').filter({ has: admin.getByRole('heading', { name: 'Browser custom plan' }) });
  await planCard.getByRole('button', { name: 'Edit plan' }).click();
  planDialog = admin.getByRole('dialog', { name: 'Edit plan' });
  await planDialog.getByLabel('Price', { exact: true }).fill('3000');
  await planDialog.getByLabel('Available to developers', { exact: true }).uncheck();
  await planDialog.getByRole('button', { name: 'Save plan' }).click(); await planCard.getByText('Disabled', { exact: true }).waitFor(); record('admin edits and disables a plan');
  admin.once('dialog', d => d.accept()); await planCard.getByRole('button', { name: 'Delete', exact: true }).click(); await planCard.waitFor({ state: 'detached' }); record('admin deletes an unassigned plan');
  await admin.getByRole('button', { name: 'Users', exact: true }).click(); await admin.getByRole('button', { name: 'Edit', exact: true }).click();
  const userDialog = admin.getByRole('dialog', { name: 'Edit user access' }); await a11y(admin, 'admin user access dialog accessibility'); await admin.screenshot({ path: path.join(artifacts, 'admin-user-dialog.png') }); await userDialog.getByLabel('Allow API access').uncheck(); await userDialog.getByRole('button', { name: 'Save changes' }).click(); await userDialog.waitFor({ state: 'detached' });
  assert.equal((await fetch(origin + '/api/v1/account', { headers: { authorization: 'Bearer ' + apiKey } })).status, 401); record('admin disables API access and existing keys stop working immediately');
  for (const width of [375, 768, 1280, 1440]) { await admin.setViewportSize({ width, height: 900 }); await fits(admin, `admin responsive layout at ${width}px`); }
  await admin.setViewportSize({ width: 375, height: 812 }); await admin.screenshot({ path: path.join(artifacts, 'admin-users-mobile.png'), fullPage: true }); await a11y(admin, 'mobile admin accessibility');
  await page.setViewportSize({ width: 375, height: 812 }); await page.reload(); await page.getByRole('heading', { name: 'Overview', exact: true }).waitFor(); await fits(page, 'developer responsive layout at 375px'); await a11y(page, 'mobile developer accessibility'); await page.screenshot({ path: path.join(artifacts, 'developer-mobile.png'), fullPage: true });
  await page.goto(origin + '/signup'); await fits(page, 'signup responsive layout at 375px');
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('link', { name: 'Create account', exact: true }).waitFor();
  await fits(page, 'signup mobile navigation fits'); await a11y(page, 'signup mobile navigation accessibility');
  await page.getByRole('button', { name: 'Close navigation' }).click(); await page.screenshot({ path: path.join(artifacts, 'signup-mobile.png'), fullPage: true });
  await page.goto(origin + '/docs'); await page.getByRole('heading', {level:1}).waitFor(); await fits(page,'API docs responsive layout at 375px'); await a11y(page,'API docs accessibility'); await palette(page,'documentation shares the product palette');
  await page.setViewportSize({ width: 1440, height: 960 }); await page.screenshot({ path: path.join(artifacts, 'docs-desktop.png') });
  await page.getByRole('button', { name: 'Switch to dark theme' }).click(); await a11y(page, 'dark documentation accessibility');
  await page.screenshot({ path: path.join(artifacts, 'docs-dark.png') }); await page.getByRole('button', { name: 'Switch to light theme' }).click();
  await page.setViewportSize({ width: 812, height: 375 }); await fits(page, 'documentation landscape layout'); await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(origin + '/docs/sdk'); await page.getByRole('heading', {level:1}).waitFor(); await fits(page,'SDK docs responsive layout at 375px'); record('retained SDK documentation loads');
  await page.goto(origin + '/signup'); await page.getByRole('link', { name: 'MUVLK home', exact: true }).click();
  await page.getByRole('heading', { name: /Good things happen/ }).waitFor(); assert.equal(await page.locator('.p-scope').count(), 0);
  assert(!(await page.locator('body').evaluate(element => getComputedStyle(element).fontFamily)).includes('Portal Sans')); record('client navigation back to the original website has no portal style leakage');
  await stopServer(); await startServer();
  await admin.reload(); await admin.getByRole('heading', { name: 'Users', exact: true }).waitFor(); await admin.getByText('browser@example.test', { exact: true }).waitFor(); record('accounts and admin sessions survive an owned server restart');
  assert.equal((await fetch(origin + '/api/portal/admin/session')).status, 401); record('admin data is inaccessible without an admin session');
  assert.equal((await fetch(origin + '/api/auth/wa/request-otp', { method: 'POST' })).status, 404); record('removed WhatsApp OTP endpoint stays unavailable');
  assert.deepEqual(pageErrors, []); record('no browser JavaScript errors');
  await fs.writeFile(path.join(artifacts, 'result.json'), JSON.stringify({ passed: true, storage: 'isolated encrypted file fixture; live Supabase not tested', checks }, null, 2));
  console.log('Browser evidence: ' + artifacts);
} catch (error) {
  failed = true; console.error(error);
  for (const [name,current] of [['developer',page],['admin',admin]]) if(current) { await current.screenshot({path:path.join(artifacts,name+'-failure.png'),fullPage:true}).catch(()=>{}); await fs.writeFile(path.join(artifacts,name+'-failure.txt'),(await current.locator('body').innerText()).replace(/muvlk_sk_[a-f0-9]{64}/g,'[fixture key hidden]')).catch(()=>{}); }
  await fs.writeFile(path.join(artifacts, 'result.json'), JSON.stringify({ passed: false, checks, error: error.message, pageErrors }, null, 2));
  process.exitCode = 1;
} finally {
  await browser?.close(); await stopServer();
  await fs.writeFile(path.join(artifacts, 'server.log'), serverLog);
  await fs.rm(fixture, { recursive: true, force: true });
  if (failed) console.log('Failure evidence: ' + artifacts);
}
