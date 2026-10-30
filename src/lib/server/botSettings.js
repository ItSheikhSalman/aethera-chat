import fs from 'node:fs';
import path from 'node:path';

export function readBotSettings() {
  const file = process.env.MUVLK_BOT_SETTINGS_FILE || path.join(process.cwd(), 'services/whatsapp-bot/settings.json');
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (error) {
    if (error.code === 'ENOENT') return {};
    throw new Error('WhatsApp settings could not be read. Check the bot control panel.');
  }
}

export function botSetting(env, key, fallback = '') {
  return process.env[env] || readBotSettings()[key] || fallback;
}
