import path from 'node:path';
import fs from 'node:fs';
import { normalizeMessageContent } from '@whiskeysockets/baileys';
import pino from 'pino';
import { root, settingsFile, passwordFile, loadSettings, controlPassword, phoneNumber } from './settings.mjs';
import { createControlServer } from './control.mjs';
import { eventFromMessage, isBotCommand, sendEvent } from './bridge.mjs';
import { createWhatsAppConnection } from './connection.mjs';
import { createNotificationDelivery } from './delivery.mjs';
import { useEncryptedAuthState } from './authState.mjs';
const config = () => {
  const saved = loadSettings();
  return { ...saved, apiUrl: process.env.MUVLK_API_URL || saved.apiUrl, bridgeSecret: process.env.WHATSAPP_BRIDGE_SECRET || saved.bridgeSecret };
};
loadSettings(); controlPassword();
const delivered = new Map();
const logger = pino({ level: 'silent' });
const connection = createWhatsAppConnection({
  loadAuth: useEncryptedAuthState,
  authDir: process.env.WHATSAPP_AUTH_DIR || path.join(root, 'auth_session'), logger,
  onConnected: async client => {
    const connectedPhone = phoneNumber(client.user?.id?.split(':')[0]);
    const expected = process.env.WHATSAPP_BOT_NUMBER || loadSettings().botNumber;
    if (expected && phoneNumber(expected) !== connectedPhone) {
      throw new Error('The linked WhatsApp number does not match the configured bot number. Update settings or generate a fresh QR for the correct account.');
    }
    if (!expected) {
      const saved = loadSettings(); saved.botNumber = connectedPhone;
      fs.writeFileSync(process.env.MUVLK_BOT_SETTINGS_FILE || path.join(root, 'settings.json'), JSON.stringify(saved, null, 2), { mode: 0o600 });
    }
    console.log('[Muvlk bot] WhatsApp connected.');
    return connectedPhone;
  },
  onMessages: async (client, { messages, type }) => {
    if (type !== 'notify') return;
    for (const message of messages) {
      const jid = message.key?.remoteJid;
      if (!message.message || !jid || !/(?:@s\.whatsapp\.net|@lid)$/.test(jid)) continue;
      let content;
      try { content = normalizeMessageContent(message.message); } catch { continue; }
      if (!isBotCommand(content)) continue;
      if (message.key.fromMe) {
        const ownText = String(content?.conversation || content?.extendedTextMessage?.text || '').trim();
        const ownPhone = connection.status().phone;
        if (ownText.toLowerCase() !== 'done' || !(process.env.WHATSAPP_ADMIN_NUMBERS || loadSettings().adminNumbers).split(',').map(phoneNumber).includes(ownPhone)) continue;
      }
      const deliveryId = jid + ':' + message.key.id;
      if (delivered.has(deliveryId)) continue;
      try {
        let sender = message.key.fromMe ? connection.status().phone + '@s.whatsapp.net' : jid.endsWith('@s.whatsapp.net') ? jid : message.key.remoteJidAlt;
        if (!sender?.endsWith('@s.whatsapp.net')) sender = await client.signalRepository.lidMapping.getPNForLID(jid);
        if (!sender?.endsWith('@s.whatsapp.net')) continue;
        const event = eventFromMessage(message, sender.split('@')[0].split(':')[0], content);
        if (!event) continue;
        if (event.text.toLowerCase() === 'done') await delivery.acknowledgeReply(event.from, event.replyTo);
        const result = await sendEvent(event, config());
        if (event.text.toLowerCase() === 'done') void flushNotifications();
        for (const text of result.replies || []) await client.sendMessage(jid, { text }, { quoted: message });
        for (const notification of result.notifications || []) {
          const to = phoneNumber(notification.to);
          if (to) await client.sendMessage(to + '@s.whatsapp.net', { text: notification.text });
        }
        delivered.set(deliveryId, Date.now());
        for (const [id, at] of delivered) if (at + 86400000 < Date.now()) delivered.delete(id);
      } catch (error) {
        connection.setError('A message could not be processed: ' + error.message);
        console.error('[Muvlk bot] Message dispatch failed. Check the control panel.');
        await client.sendMessage(jid, { text: 'Your request could not be completed. Please try again shortly.' }).catch(() => {});
      }
    }
  },
});
const delivery = createNotificationDelivery({ config, connected: () => connection.status().connected, send: connection.sendContent, ledgerFile: process.env.MUVLK_BOT_DELIVERY_FILE || path.join(path.dirname(settingsFile), 'notification-delivery.json') });
let deliveryError = '';
function flushNotifications() { return delivery.pump().then(() => {
  if (deliveryError && connection.status().lastError === deliveryError) connection.setError('');
  deliveryError = '';
}).catch(error => { deliveryError = error.message; connection.setError(deliveryError); }); }
const deliveryTimer = setInterval(() => { void flushNotifications(); }, 1000);
const server = createControlServer(connection);
const port = Number(process.env.WHATSAPP_PORT || 3001);
const host = process.env.WHATSAPP_HOST || '127.0.0.1';
server.listen(port, host, () => {
  console.log(`[Muvlk bot] Admin control: http://${host}:${port}`);
  console.log(process.env.WHATSAPP_CONTROL_PASSWORD ? '[Muvlk bot] Administrator password is managed through the environment.' : '[Muvlk bot] Administrator password file: ' + passwordFile);
  if (loadSettings().autoConnect) connection.connect();
});
server.on('error', error => { console.error('[Muvlk bot] Control server failed:', error.message); process.exitCode = 1; });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { clearInterval(deliveryTimer); connection.disconnect(); server.close(() => process.exit(0)); });
