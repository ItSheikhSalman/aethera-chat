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
import { createBotMonitor } from './monitor.mjs';
import { createEventInbox } from './inbox.mjs';
import { writeDurableJSONSync } from './durableFiles.mjs';
import { isAdmin, isAdminEvent, isBotEvent } from './adminPolicy.mjs';
import { parseBotCommand } from './commands.mjs';

let activeRuntime = false;
export function createBotRuntime({ basePath = '', controlEnabled = true, probeStorage = async () => { try { await fs.promises.access(settingsFile, fs.constants.R_OK | fs.constants.W_OK); return true; } catch { return false; } }, monitorEnabled = process.env.WHATSAPP_MONITOR_ENABLED === '1', monitorIntervalMs = Number(process.env.WHATSAPP_MONITOR_INTERVAL_MS || '300000'), connectionFactory = createWhatsAppConnection, remoteState } = {}) {
if (remoteState && controlEnabled) throw new Error('Remote state is restricted to the private worker.');
const readSettings = remoteState ? remoteState.settings : loadSettings;
const config = () => {
  const saved = readSettings();
  return { ...saved, apiUrl: process.env.MUVLK_API_URL || saved.apiUrl, bridgeSecret: process.env.WHATSAPP_BRIDGE_SECRET || saved.bridgeSecret,
    adminNumbers: remoteState ? saved.adminNumbers : process.env.WHATSAPP_ADMIN_NUMBERS ?? saved.adminNumbers };
};
if (activeRuntime) throw new Error('Only one bot runtime is allowed per process.');
readSettings(); if (controlEnabled) controlPassword();
let stopping = false, started = false, deliveryTimer, pendingEvents = 0, eventQueue = Promise.resolve();
let monitor;
const delivered = new Map();
const inbox = createEventInbox(process.env.MUVLK_BOT_INBOX_FILE || path.join(path.dirname(settingsFile), 'event-inbox.json'), remoteState?.inbox);
const logger = pino({ level: 'silent' });
const connection = connectionFactory({
  loadAuth: remoteState?.loadAuth || useEncryptedAuthState,
  ...(remoteState ? { archiveAuth: async()=>{ throw new Error('Remote identity requires offline operator recovery.'); }, renderQR: async()=>{ throw new Error('Remote pairing is disabled.'); } } : {}),
  authDir: process.env.WHATSAPP_AUTH_DIR || path.join(root, 'auth_session'), logger,
  onConnected: async client => {
    const connectedPhone = phoneNumber(client.user?.id?.split(':')[0]);
    const expected = remoteState ? readSettings().botNumber : process.env.WHATSAPP_BOT_NUMBER || readSettings().botNumber;
    if (expected && phoneNumber(expected) !== connectedPhone) {
      throw new Error('The linked WhatsApp number does not match the configured bot number. Update settings or generate a fresh QR for the correct account.');
    }
    if (!expected) {
      if (remoteState) throw new Error('Remote identity must be pinned.');
      const saved = readSettings(); saved.botNumber = connectedPhone;
      writeDurableJSONSync(settingsFile, saved);
    }
    monitor?.connected(); void monitor?.check();
    console.log('[Muvlk bot] WhatsApp connected.');
    return connectedPhone;
  },
  onMessages: async (client, { messages, type }) => {
    if (stopping || type !== 'notify' || !Array.isArray(messages) || messages.length > 50 || pendingEvents >= 32) return;
    pendingEvents++;
    const operation = eventQueue.then(async () => {
    if (stopping || !(await probeStorage())) return;
    for (const message of messages) {
      const jid = message.key?.remoteJid;
      if (!message.message || !jid || !/(?:@s\.whatsapp\.net|@lid)$/.test(jid)) continue;
      let content;
      try { content = normalizeMessageContent(message.message); } catch { continue; }
      if (!isBotCommand(content)) continue;
      if (message.key.fromMe && !isAdmin(connection.status().phone, config().adminNumbers)) continue;
      const deliveryId = jid + ':' + message.key.id;
      if (delivered.has(deliveryId)) continue;
      let authorized = false;
      try {
        monitor?.eventStarted();
        let recipient = jid.endsWith('@s.whatsapp.net') ? jid : await client.signalRepository?.lidMapping?.getPNForLID(jid);
        if (!recipient?.endsWith('@s.whatsapp.net') || !/^[1-9][0-9]{7,14}$/.test(recipient.split('@')[0].split(':')[0])) continue;
        if (message.key.fromMe) {
          const recipientPhone = recipient.split('@')[0].split(':')[0];
          const selfChat = recipientPhone === connection.status().phone;
          const text = String(content?.conversation || content?.extendedTextMessage?.text || '').trim();
          const command = parseBotCommand(text, content?.extendedTextMessage?.contextInfo?.stanzaId);
          // Self-chat supports OTP/plans for a bot that is also its administrator.
          // Outgoing customer messages and automatic replies must not loop back.
          if (!selfChat && (!isAdmin(recipientPhone, config().adminNumbers) || command?.kind !== 'review')) continue;
        }
        const sender = message.key.fromMe ? connection.status().phone + '@s.whatsapp.net' : recipient;
        const event = eventFromMessage(message, sender.split('@')[0].split(':')[0], content);
        if (!event) continue;
        // Reject administration locally before writing an inbox event or
        // contacting the website; the website independently checks it again.
        if (!isBotEvent(event, config().adminNumbers)) continue;
        const administration = isAdminEvent(event, config().adminNumbers);
        authorized = true;
        const processed = await inbox.processEvent(deliveryId, async () => {
        if (administration) await delivery.acknowledgeReply(event.from, event.replyTo);
        const result = await sendEvent(event, config());
        if (administration || parseBotCommand(event.text, event.replyTo)?.kind === 'pay') void flushNotifications();
        for (const text of result.replies || []) { if (!await probeStorage()) throw new Error('Storage unavailable.'); await client.sendMessage(jid, { text }, { quoted: message }); }
        for (const notification of result.notifications || []) {
          const to = phoneNumber(notification.to);
          if (!isAdmin(to, config().adminNumbers)) throw new Error('Private administrator recipient required.');
          if (!await probeStorage()) throw new Error('Storage unavailable.'); await client.sendMessage(to + '@s.whatsapp.net', { text: notification.text });
        }
        });
        monitor?.eventFinished(processed);
        delivered.set(deliveryId, Date.now());
        if (delivered.size > 10000) delivered.delete(delivered.keys().next().value);
        for (const [id, at] of delivered) if (at + 86400000 < Date.now()) delivered.delete(id);
      } catch (error) {
        monitor?.eventFinished(false);
        connection.setError('A message could not be processed. Check the authenticated bridge and storage.');
        console.error('[Muvlk bot] Message dispatch failed. Check the control panel.');
        if (authorized && await probeStorage()) await client.sendMessage(jid, { text: 'Your request could not be completed. Please try again shortly.' }).catch(() => {});
      } finally { monitor?.eventFinished(false); }
    }
    });
    eventQueue = operation.catch(() => {});
    try { await operation; } finally { pendingEvents--; }
  },
});
const delivery = createNotificationDelivery({ config, connected: () => connection.status().connected, send: async(...args)=>{ if (!await probeStorage()) throw new Error('Storage unavailable.'); return connection.sendContent(...args); }, ledgerFile: process.env.MUVLK_BOT_DELIVERY_FILE || path.join(path.dirname(settingsFile), 'notification-delivery.json'), storage: remoteState?.delivery });
let deliveryError = '';
async function flushNotifications() {
  if (stopping || !(await probeStorage())) return;
  return delivery.pump().then(() => {
  if (deliveryError && connection.status().lastError === deliveryError) connection.setError('');
  deliveryError = '';
}).catch(error => { deliveryError = 'Billing delivery requires attention. Check storage and the authorized bridge.'; connection.setError(deliveryError); }); }
monitor = createBotMonitor({ inspect: connection.status, probeStorage, worker: () => ({ ...delivery.status(), uncertain: delivery.status().uncertain + inbox.status().uncertain }),
  recover: () => connection.connect(), intervalMs: monitorIntervalMs });
const controlled = { ...connection, connect: async () => { if (stopping || !(await probeStorage())) throw new Error('Bot storage is unavailable.'); connection.connect(); },
  send: async (to, text) => { if (!isAdmin(to, config().adminNumbers) || stopping || !(await probeStorage())) throw new Error('Private administrator recipient required.'); return connection.send(to, text); },
  relink: async () => { if (stopping || !(await probeStorage())) throw new Error('Bot storage is unavailable.'); connection.relink(); } };
const server = controlEnabled ? createControlServer(controlled, { basePath }) : null;
activeRuntime = true;
return { server, health: monitor.health, connectionStatus: connection.status,
  async start() {
    if (started) return; started = true;
    await inbox.load();
    if (!await probeStorage()) throw new Error('Bot storage is unavailable.');
    if (monitorEnabled) monitor.start();
    deliveryTimer = setInterval(() => { void flushNotifications().catch(() => connection.setError('Billing worker unavailable.')); }, remoteState ? 15000 : 1000);
    if (readSettings().autoConnect) await controlled.connect();
  },
  async stop() {
    if (stopping) return; stopping = true;
    clearInterval(deliveryTimer); monitor.stop(); connection.disconnect();
    await eventQueue; await inbox.drain(); await connection.drain(); await delivery.drain();
    activeRuntime = false;
  },
};

}
