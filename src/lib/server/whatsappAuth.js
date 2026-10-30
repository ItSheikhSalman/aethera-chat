import crypto from 'node:crypto';
import { botSetting } from './botSettings.js';
import { privateEndpoint } from '../privateEndpoint.js';
const state = globalThis.__muvlkBotAuth ||= { codes: new Map(), issued: new Map(), attempts: new Map() };
const TTL = 600000;
export function normalizePhone(value) {
  let phone = String(value || '').replace(/[^0-9]/g, '');
  if (phone.startsWith('03') && phone.length === 11) phone = '92' + phone.slice(1);
  return /^[1-9][0-9]{7,14}$/.test(phone) ? phone : '';
}
export const accountEmail = phone => normalizePhone(phone) + '@whatsapp.muvlk.io';
export const normalizeWhatsAppName = value => String(value || '').replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
export const getBotNumber = () => normalizePhone(botSetting('WHATSAPP_BOT_NUMBER', 'botNumber'));
export const botConfigured = () => Boolean(getBotNumber() && botSetting('WHATSAPP_BRIDGE_SECRET', 'bridgeSecret').length >= 32);
export const botLink = (text = 'login') => getBotNumber() ? 'https://wa.me/' + getBotNumber() + '?text=' + encodeURIComponent(text) : null;
export const adminNumbers = () => botSetting('WHATSAPP_ADMIN_NUMBERS', 'adminNumbers').split(',').map(normalizePhone).filter(Boolean);
export function isBotRequest(request) {
  const secret = botSetting('WHATSAPP_BRIDGE_SECRET', 'bridgeSecret');
  const supplied = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
  return secret.length >= 32 && Buffer.byteLength(secret) === Buffer.byteLength(supplied) && crypto.timingSafeEqual(Buffer.from(secret), Buffer.from(supplied));
}
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
function prune(now) {
  for (const [key, record] of state.codes) if (record.expiresAt <= now) state.codes.delete(key);
  for (const [key, record] of state.attempts) if (record.expiresAt <= now) state.attempts.delete(key);
  for (const [key, issuedAt] of state.issued) if (issuedAt + TTL <= now) state.issued.delete(key);
}
// Only authenticated bot events may issue codes. Public APIs never return one.
export async function createWhatsAppOTP({ phone, name }) {
  phone = normalizePhone(phone);
  if (!phone) throw new Error('A verified WhatsApp number is required.');
  const now = Date.now(); prune(now);
  if (now - (state.issued.get(phone) || 0) < 60000) throw new Error('Wait one minute before requesting another code.');
  if (state.codes.size >= 10000) throw new Error('Login is busy. Please try again shortly.');
  for (const [hash, record] of state.codes) if (record.phone === phone) state.codes.delete(hash);
  let code;
  do { code = String(crypto.randomInt(10000000, 100000000)); } while (state.codes.has(digest(code)));
  state.codes.set(digest(code), { phone, name: normalizeWhatsAppName(name), email: accountEmail(phone), expiresAt: now + TTL });
  state.issued.set(phone, now);
  return { code, phone, expiresAt: now + TTL };
}
export function verifyWhatsAppOTP({ code, phone, rateKey = 'local' }) {
  const now = Date.now(); prune(now);
  for (const [key, limit] of [['client:' + rateKey, 10], ['global', 500]]) {
    const bucket = state.attempts.get(key) || { count: 0, expiresAt: now + TTL };
    state.attempts.set(key, bucket);
    if (++bucket.count > limit) throw new Error('Too many attempts. Try again in ten minutes.');
  }
  const clean = String(code || '').replace(/[\s-]/g, '');
  if (!/^\d{8}$/.test(clean)) throw new Error('Enter the eight-digit code from the WhatsApp bot.');
  const hash = digest(clean), record = state.codes.get(hash);
  if (!record || record.expiresAt <= now || record.phone !== normalizePhone(phone)) throw new Error('Invalid number or expired code. Use the number that messaged the bot.');
  state.codes.delete(hash);
  return { success: true, phone: record.phone, name: record.name || '', email: record.email };
}
export async function dispatchWhatsAppNotification(to, text) {
  if (!botConfigured()) return false;
  const response = await fetch(privateEndpoint(botSetting('WHATSAPP_BRIDGE_URL', 'bridgeUrl', 'http://127.0.0.1:3001/api/send')), {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + botSetting('WHATSAPP_BRIDGE_SECRET', 'bridgeSecret') },
    body: JSON.stringify({ to, text }), signal: AbortSignal.timeout(5000), redirect: 'error',
  });
  return response.ok;
}
