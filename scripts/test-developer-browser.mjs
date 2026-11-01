import { chromium, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';

const folder = await fs.mkdtemp(path.resolve('artifacts/developer-browser-'));
const base = 'http://localhost:' + (process.env.TEST_DEVELOPER_PORT || '3030');
const secret = crypto.randomBytes(32).toString('hex');
const phone = '923001111111', admin = '923009999999';
const settingsFile = path.join(folder, 'settings.json');
await fs.writeFile(settingsFile, JSON.stringify({ botNumber: '923001234567', adminNumbers: admin, bridgeSecret: secret, sessionSecret: crypto.randomBytes(32).toString('hex'), publicUrl: base, paymentMethods: [{ id: 'test_bank', name: 'Isolated test bank', instructions: 'Automated test only. No real payment or WhatsApp delivery.' }] }));
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', new URL(base).port], {
  env: { ...process.env, NODE_ENV: 'production', NEXT_DIST_DIR: process.env.NEXT_DIST_DIR || '.next-build-check', MUVLK_BOT_SETTINGS_FILE: settingsFile, MUVLK_DATA_DIR: path.join(folder, 'data'), WHATSAPP_BRIDGE_SECRET: secret, SESSION_SECRET: crypto.randomBytes(32).toString('hex') },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let logs = '', browser;
server.stdout.on('data', text => { logs = (logs + text).slice(-4000); });
server.stderr.on('data', text => { logs = (logs + text).slice(-4000); });
try {
  await expect.poll(async () => { try { return (await fetch(base + '/api/status')).status; } catch { return 0; } }, { timeout: 60000 }).toBe(200);
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--disable-gpu'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const event = async (from, text, id, replyTo) => {
    const response = await page.request.post(base + '/api/wa/webhook', { headers: { Authorization: 'Bearer ' + secret }, data: { from, text, id, replyTo } });
    expect(response.status()).toBe(200); return response.json();
  };
  const login = await event(phone, 'login', 'TESTLOGIN');
  const code = login.replies[0].match(/\*(\d{8})\*/)[1];
  const wrong = await page.request.post(base + '/api/auth/wa/verify-otp', { data: { phone: '923002222222', code } });
  expect(wrong.status()).toBe(400);
  await page.goto(base + '/developer');
  await page.getByLabel('Your WhatsApp number').fill(phone);
  await page.getByLabel('Sign-in code').fill(code);
  await page.getByRole('button', { name: 'Continue to workspace' }).click();
  await expect(page).toHaveURL(base + '/console');
  expect((await (await page.request.get(base + '/api/auth/session')).json()).phone).toBe(phone);
  await page.getByRole('button', { name: 'Plans & billing', exact: true }).click();
  await expect(page.locator('.plan-card')).toHaveCount(2);
  await expect(page.locator('.plan-price').first()).toContainText('$19');
  const checkoutResponse = page.waitForResponse(response => response.url().endsWith('/api/v1/billing/checkout') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Choose Developer', exact: true }).click();
  const checkout = await (await checkoutResponse).json(); const order = checkout.order;
  expect(order.status).toBe('PENDING');
  await expect(page).toHaveURL(base + checkout.paymentUrl);
  await expect(page.locator('.payment-price')).toContainText('$19');
  const unreviewed = await page.request.post(base + '/api/v1/keys', { data: { name: 'Blocked key' } }); expect(unreviewed.status()).toBe(403);
  await page.getByLabel('Transaction ID').fill('TEST-BANK-1001');
  await page.getByRole('button', { name: 'Confirm payment' }).click();
  await expect(page.getByText('Payment request submitted', { exact: true })).toBeVisible();
  const pendingResponse = await page.request.get(base + '/api/wa/outbox', {headers:{Authorization:'Bearer '+secret}});
  const notifications = (await pendingResponse.json()).notifications;
  const review=notifications.find(item=>item.type==='payment_review'); expect(review.to).toBe(admin);
  await page.request.post(base+'/api/wa/outbox',{headers:{Authorization:'Bearer '+secret},data:{id:review.id,messageId:'TESTREVIEW'}});
  const denied = await event(phone, 'done', 'TESTDENIED', 'TESTREVIEW'); expect(denied.replies).toEqual([]);
  expect((await (await page.request.get(base + '/api/auth/session')).json()).subscription).toBeNull();
  await event(admin, 'done', 'TESTAPPROVAL', 'TESTREVIEW');
  await expect(page.getByText('Payment approved', {exact:true})).toBeVisible();
  await page.screenshot({ path: path.join(folder, 'payment.png') });
  await page.getByRole('link', {name:'Open workspace',exact:true}).click();
  await page.getByRole('button', { name: 'API keys', exact: true }).click();
  await page.getByRole('button', { name: 'Create API key', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Create API key' });
  await dialog.getByLabel('Key name').fill('Browser integration');
  await dialog.getByRole('button', { name: 'Create key', exact: true }).click();
  await expect(dialog.locator('.secret-value')).toBeVisible();
  const apiKey = (await dialog.locator('.secret-value').innerText()).trim();
  await dialog.getByRole('button', { name: 'Close key dialog' }).click();
  const provisioned = await page.request.post(base + '/api/v1/rooms', { headers: { Authorization: 'Bearer ' + apiKey }, data: { title: 'Isolated integration', password: 'Test-room-password', requiresApproval: true } });
  expect(provisioned.status()).toBe(201);
  const room = await provisioned.json(); expect(room.authenticated).toBe(true); expect(room.hasPassword).toBe(true); expect(room.requiresApproval).toBe(true);
  await page.getByRole('button', { name: 'Revoke', exact: true }).click();
  await page.getByRole('dialog', { name: 'Revoke API key' }).getByRole('button', { name: 'Revoke key', exact: true }).click();
  await expect(page.locator('.product-table')).toContainText('Revoked');
  expect((await page.request.post(base + '/api/v1/rooms', { headers: { Authorization: 'Bearer ' + apiKey }, data: {} })).status()).toBe(401);
  const oversized = await page.request.post(base + '/api/v1/keys', { data: { name: 'x'.repeat(2048) } });
  expect(oversized.status()).toBe(403); expect((await oversized.json()).error).toBe('Request too large.');
  expect((await page.request.post(base + '/api/v1/keys', { headers: { Origin: 'https://foreign.invalid' }, data: { name: 'Foreign origin' } })).status()).toBe(401);
  const sessionCookie = (await page.context().cookies()).find(cookie => cookie.name === 'muvlk_dev_session');
  expect(sessionCookie.httpOnly).toBe(true); expect(sessionCookie.secure).toBe(true); expect(sessionCookie.sameSite).toBe('Strict');
  expect((await page.request.post(base + '/api/auth/logout', { headers: { Origin: base } })).status()).toBe(200);
  expect((await (await page.request.get(base + '/api/auth/session')).json()).authed).toBe(false);
  const replay = await browser.newContext();
  try {
    await replay.addCookies([sessionCookie]);
    expect((await (await replay.request.get(base + '/api/auth/session')).json()).authed).toBe(false);
    expect((await replay.request.get(base + '/api/v1/keys')).status()).toBe(401);
  } finally { await replay.close(); }
  expect(errors).toEqual([]);
  await fs.writeFile(path.join(folder, 'result.json'), JSON.stringify({ passed: true, isolated: true, otp: true, adminReview: true, apiProvisioning: true, apiKeyRevocation: true, sessionLogoutReplay: true, requestBounds: true, crossOriginRejection: true, errors }));
  console.log('PASS: production website OTP sign-in, plan checkout, receipt ownership/admin review, key issuance, authenticated room API, key revocation, request bounds, foreign-origin rejection and logout/captured-cookie replay rejection. No real payments or WhatsApp messages sent.');
} catch (error) {
  await fs.writeFile(path.join(folder, 'failure.txt'), error.message + '\n' + logs);
  throw error;
} finally {
  await browser?.close(); server.kill();
}
