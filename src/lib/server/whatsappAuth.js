import crypto from 'node:crypto';
import { botSetting } from './botSettings.js';
import { privateEndpoint } from '../privateEndpoint.js';
import { readStore, updateStore } from './sharedStore.js';
import { serverKey } from './serverKeys.js';
const EMPTY = { codes: {}, issued: {}, attempts: {} };
const TTL = 600000;
export function normalizePhone(value) {
  let phone = String(value || '').replace(/[^0-9]/g, '');
  if (phone.startsWith('03') && phone.length === 11) phone = '92' + phone.slice(1);
  return /^[1-9][0-9]{7,14}$/.test(phone) ? phone : '';
}
export const accountEmail = phone => normalizePhone(phone) + '@whatsapp.muvlk.io';
export const normalizeWhatsAppName = value => String(value || '').replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
export async function whatsappConfiguration() {
  // Owner settings are shared across website instances and signed worker commands.
  const saved = (await readStore('bot_sessions', { sessions: {} })).ownerControl?.config;
  const botNumber = normalizePhone(saved ? saved.botNumber : botSetting('WHATSAPP_BOT_NUMBER', 'botNumber'));
  const admins = (saved ? saved.adminNumber : botSetting('WHATSAPP_ADMIN_NUMBERS', 'adminNumbers')).split(',').map(normalizePhone).filter(Boolean);
  return { botNumber, admins, configured: Boolean(botNumber && botSetting('WHATSAPP_BRIDGE_SECRET', 'bridgeSecret').length >= 32) };
}
export const getBotNumber = async () => (await whatsappConfiguration()).botNumber;
export const botConfigured = async () => (await whatsappConfiguration()).configured;
export async function botLink(text = 'login') {
  const number = await getBotNumber();
  return number ? 'https://wa.me/' + number + '?text=' + encodeURIComponent(text) : null;
}
export const adminNumbers = async () => (await whatsappConfiguration()).admins;
export function isBotRequest(request) {
  const secret = botSetting('WHATSAPP_BRIDGE_SECRET', 'bridgeSecret');
  const supplied = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
  return secret.length >= 32 && Buffer.byteLength(secret) === Buffer.byteLength(supplied) && crypto.timingSafeEqual(Buffer.from(secret), Buffer.from(supplied));
}
const digest = value => {
  const key = serverKey('otp-verifier');
  try { return crypto.createHmac('sha256', key).update(value).digest('hex'); }
  finally { key.fill(0); }
};
function prune(state, now) {
  for (const [key, record] of Object.entries(state.codes)) if (record.expiresAt <= now) delete state.codes[key];
  for (const [key, record] of Object.entries(state.attempts)) if (record.expiresAt <= now) delete state.attempts[key];
  for (const [key, issuedAt] of Object.entries(state.issued)) if (issuedAt + TTL <= now) delete state.issued[key];
}
// Only authenticated bot events issue codes; the verifier is keyed, never plaintext.
export async function createWhatsAppOTP({ phone, name }) {
  phone = normalizePhone(phone);
  if (!phone) throw new Error('A verified WhatsApp number is required.');
  return updateStore('otp', EMPTY, state => {
    const now = Date.now(); prune(state, now);
    if (now - (state.issued[phone] || 0) < 60000) throw new Error('Wait one minute before requesting another code.');
    if (Object.keys(state.codes).length >= 10000) throw new Error('Login is busy. Please try again shortly.');
    for (const [hash, record] of Object.entries(state.codes)) if (record.phone === phone) delete state.codes[hash];
    let code;
    do { code = String(crypto.randomInt(10000000, 100000000)); } while (state.codes[digest(code)]);
    state.codes[digest(code)] = { phone, name: normalizeWhatsAppName(name), email: accountEmail(phone), expiresAt: now + TTL };
    state.issued[phone] = now;
    return { code, phone, expiresAt: now + TTL };
  });
}
export async function verifyWhatsAppOTP({ code, phone, rateKey = 'local' }) {
  const outcome = await updateStore('otp', EMPTY, state => {
    const now = Date.now(); prune(state, now);
    let limited = false;
    for (const [key, limit] of [['client:' + digest(String(rateKey).slice(0, 256)), 10], ['global', 500]]) {
      if (!state.attempts[key] && Object.keys(state.attempts).length >= 20000) { limited = true; continue; }
      const bucket = state.attempts[key] ||= { count: 0, expiresAt: now + TTL };
      if (++bucket.count > limit) limited = true;
    }
    if (limited) return { error: 'Too many attempts. Try again in ten minutes.' };
    const clean = String(code || '').replace(/[\s-]/g, '');
    if (!/^\d{8}$/.test(clean)) return { error: 'Enter the eight-digit code from the WhatsApp bot.' };
    const hash = digest(clean), record = state.codes[hash];
    if (!record || record.expiresAt <= now || record.phone !== normalizePhone(phone)) return { error: 'Invalid number or expired code. Use the number that messaged the bot.' };
    delete state.codes[hash];
    return { success: true, phone: record.phone, name: record.name || '', email: record.email };
  });
  // Persist failed-attempt budgets too; throwing inside a transaction rolls them back.
  if (outcome.error) throw new Error(outcome.error);
  return outcome;
}
export async function dispatchWhatsAppNotification(to, text) {
  if (!await botConfigured()) return false;
  const response = await fetch(privateEndpoint(botSetting('WHATSAPP_BRIDGE_URL', 'bridgeUrl', 'http://127.0.0.1:3001/api/send')), {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + botSetting('WHATSAPP_BRIDGE_SECRET', 'bridgeSecret') },
    body: JSON.stringify({ to, text }), signal: AbortSignal.timeout(5000), redirect: 'error',
  });
  return response.ok;
}
