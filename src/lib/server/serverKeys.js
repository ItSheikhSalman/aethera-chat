import crypto from 'node:crypto';
import { botSetting } from './botSettings.js';

export function serverKey(purpose) {
  const configured = purpose === 'storage' ? process.env.MUVLK_STORAGE_SECRET : '';
  let root = configured || botSetting('SESSION_SECRET', 'sessionSecret');
  if (!root || root.length < 32) {
    if (process.env.NODE_ENV === 'production' || purpose === 'storage') throw new Error('A persistent server secret of at least 32 characters is required.');
    root = globalThis.__muvlkDevelopmentSessionKey ||= crypto.randomBytes(32).toString('hex');
  }
  return Buffer.from(crypto.hkdfSync('sha256', Buffer.from(root), Buffer.from('muvlk-server-v1'), Buffer.from(purpose), 32));
}
