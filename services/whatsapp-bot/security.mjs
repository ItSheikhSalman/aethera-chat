import crypto from 'node:crypto';
import { loadSettings } from './settings.mjs';

export function privateEndpoint(value) {
  const url = new URL(value);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.hash || (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback))) throw new Error('Private services require HTTPS; HTTP is allowed only on loopback.');
  return url.href.replace(/\/$/, '');
}

export function botAuthKey() {
  const root = process.env.WHATSAPP_STATE_SECRET || process.env.SESSION_SECRET || loadSettings().sessionSecret;
  if (typeof root !== 'string' || root.length < 32) throw new Error('A persistent WhatsApp state secret of at least 32 characters is required.');
  return Buffer.from(crypto.hkdfSync('sha256', Buffer.from(root), Buffer.from('muvlk-server-v1'), Buffer.from('whatsapp-auth'), 32));
}
