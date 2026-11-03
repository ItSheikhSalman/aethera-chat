import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { privateEndpoint } from './security.mjs';
import { writeDurableJSONSync } from './durableFiles.mjs';

export const root = path.dirname(fileURLToPath(import.meta.url));
try { process.loadEnvFile(path.join(root, '.env')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
export const settingsFile = process.env.MUVLK_BOT_SETTINGS_FILE || path.join(root, 'settings.json');
export const passwordFile = process.env.WHATSAPP_PASSWORD_FILE || path.join(path.dirname(settingsFile), 'admin-password.txt');
export const phoneNumber = value => {
  let number = String(value || '').replace(/[^0-9]/g, '');
  if (number.startsWith('03') && number.length === 11) number = '92' + number.slice(1);
  return /^[1-9][0-9]{7,14}$/.test(number) ? number : '';
};
export function loadSettings() {
  fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
  if (!fs.existsSync(settingsFile)) {
    // Local Development bootstrap only; production requires explicit API configuration
    // and stateGuard validation. Existing operator settings are never overwritten.
    fs.writeFileSync(settingsFile, JSON.stringify({ botNumber: '', adminNumbers: '', publicUrl: 'http://localhost:3000', apiUrl: 'http://localhost:3000', bridgeUrl: 'http://127.0.0.1:3001/api/send', bridgeSecret: crypto.randomBytes(32).toString('hex'), sessionSecret: crypto.randomBytes(32).toString('hex'), paymentMethods: [], autoConnect: false }, null, 2), { mode: 0o600 });
  }
  return JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
}
export function controlPassword() {
  if (process.env.WHATSAPP_CONTROL_PASSWORD) return process.env.WHATSAPP_CONTROL_PASSWORD;
  fs.mkdirSync(path.dirname(passwordFile), { recursive: true });
  if (!fs.existsSync(passwordFile)) fs.writeFileSync(passwordFile, crypto.randomBytes(24).toString('base64url'), { mode: 0o600 });
  return fs.readFileSync(passwordFile, 'utf8').trim();
}
export function saveSettings(input) {
  const current = loadSettings();
  const clean = { ...current };
  for (const key of ['publicUrl', 'apiUrl']) {
    const url = new URL(privateEndpoint(input[key]));
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error('Use an HTTP or HTTPS website URL without credentials or query parameters.');
    clean[key] = url.href.replace(/\/$/, '');
  }
  clean.botNumber = phoneNumber(input.botNumber);
  if (input.botNumber && !clean.botNumber) throw new Error('Enter a valid bot number with country code.');
  const admins = String(input.adminNumbers || '').split(',').map(n => n.trim()).filter(Boolean);
  if (admins.some(n => !phoneNumber(n))) throw new Error('Enter valid administrator numbers, separated by commas.');
  clean.adminNumbers = [...new Set(admins.map(phoneNumber))].join(',');
  if (!Array.isArray(input.paymentMethods) || input.paymentMethods.length > 10) throw new Error('Configure at most 10 payment methods.');
  clean.paymentMethods = input.paymentMethods.map(method => {
    if (!/^[a-z0-9_-]{1,30}$/.test(method.id) || typeof method.name !== 'string' || !method.name.trim() || typeof method.instructions !== 'string' || !method.instructions.trim()) throw new Error('Every payment method needs an ID, name and real account instructions.');
    return { id: method.id, name: method.name.trim().slice(0, 60), instructions: method.instructions.trim().slice(0, 2000) };
  });
  if (new Set(clean.paymentMethods.map(m => m.id)).size !== clean.paymentMethods.length) throw new Error('Payment method IDs must be unique.');
  clean.autoConnect = Boolean(input.autoConnect);
  writeDurableJSONSync(settingsFile, clean);
  return clean;
}
export function safeSettings() {
  const { botNumber, adminNumbers, publicUrl, apiUrl, paymentMethods, autoConnect } = loadSettings();
  return { botNumber, adminNumbers, publicUrl, apiUrl, paymentMethods, autoConnect };
}
