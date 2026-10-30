import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { botSetting } from '../src/lib/server/botSettings.js';
if (new URL(process.env.TEST_BASE_URL || 'http://localhost:3000').port === '3000') throw new Error('Use an isolated test server: login now sends a WhatsApp notification.');

const base = process.env.TEST_BASE_URL || 'http://localhost:3000';
const phone = '12025550199';
const request = (route, options = {}) => fetch(base + route, { ...options, signal: AbortSignal.timeout(30000) });
const availability = await request('/api/auth/session');
assert.equal(availability.status, 200);
assert.equal((await availability.json()).whatsappConfigured, true);
const issued = await request('/api/wa/webhook', {
  method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + botSetting('WHATSAPP_BRIDGE_SECRET', 'bridgeSecret') },
  body: JSON.stringify({ from: phone, text: 'login', id: 'LOCAL_TEST_' + crypto.randomUUID() }),
});
assert.equal(issued.status, 200);
const event = await issued.json();
const code = event.replies.join(' ').match(/\*(\d{8})\*/)?.[1];
assert.ok(code, 'Internal test bot event must issue a code');
const verified = await request('/api/auth/wa/verify-otp', {
  method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify({ phone, code }),
});
assert.equal(verified.status, 200, 'Code from the bot route must be valid on the verification route');
assert.equal((await verified.json()).success, true);
const sessionCookie = verified.headers.get('set-cookie');
assert.match(sessionCookie, /HttpOnly/); assert.match(sessionCookie, /SameSite=Strict/i);
const sessionResponse = await request('/api/auth/session', { headers: { Cookie: sessionCookie.split(';')[0] } });
const session = await sessionResponse.json();
assert.equal(session.authed, true); assert.equal(session.phone, phone); assert.equal(session.authMethod, 'whatsapp');
assert.equal((await request('/console', { headers: { Cookie: sessionCookie.split(';')[0] } })).status, 200);
await fs.mkdir('artifacts', { recursive: true });
await fs.writeFile('artifacts/wa-login-verification.json', JSON.stringify({ passed: true, verifiedAt: new Date().toISOString(), configured: true, otpVerified: true, sessionAuthenticated: true, consoleAccessible: true }, null, 2));
console.log('PASS: live bot event -> OTP verification -> authenticated session -> workspace. No WhatsApp message was sent.');
