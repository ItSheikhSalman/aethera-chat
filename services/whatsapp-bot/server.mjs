// ==============================================================================
// MUVLK Sovereign Communications — Standalone WhatsApp Bot & Dispatch Bridge
// Powered by @whiskeysockets/baileys (100% Free, Zero Meta Cloud Fees)
// ==============================================================================

import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import qrcodeTerminal from 'qrcode-terminal';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.WHATSAPP_PORT || 3001);
const MUVLK_API_URL = process.env.MUVLK_API_URL || 'http://localhost:3000';
const AUTH_DIR = path.join(__dirname, 'auth_session');

let sock = null;
let connectionState = 'disconnected';
let botPhone = null;

const logger = pino({ level: 'silent' });

// ==============================================================================
// 1. WhatsApp Baileys Client Connection Lifecycle
// ==============================================================================
async function startWhatsAppBot() {
  console.log('[MUVLK-Bot] Initializing Baileys WhatsApp Engine...');
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  const { version, isLatest } = await fetchLatestBaileysVersion();
  console.log(`[MUVLK-Bot] Using WA Web v${version.join('.')} (Latest: ${isLatest})`);

  sock = makeWASocket({
    version,
    logger,
    printQRInTerminal: false,
    auth: state,
    browser: ['MUVLK Sovereign Bot', 'Desktop', '1.0.0'],
    generateHighQualityLinkPreview: false,
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      console.log('\n============================================================');
      console.log('📱 MUVLK WHATSAPP BOT PAIRING QR CODE:');
      console.log('Scan this QR code with WhatsApp (Linked Devices > Link a Device):');
      console.log('============================================================\n');
      qrcodeTerminal.generate(qr, { small: true });
      console.log('\n============================================================\n');
    }

    if (connection === 'close') {
      connectionState = 'disconnected';
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
      console.log(`[MUVLK-Bot] Connection closed (${statusCode}). Reconnecting: ${shouldReconnect}`);
      if (shouldReconnect) {
        setTimeout(startWhatsAppBot, 3000);
      }
    } else if (connection === 'open') {
      connectionState = 'connected';
      botPhone = sock.user?.id ? sock.user.id.split(':')[0] : 'Connected';
      console.log(`\n✅ [MUVLK-Bot] WhatsApp Bot successfully connected! Phone: ${botPhone}`);
      console.log(`🌐 [MUVLK-Bot] HTTP Bridge active on http://localhost:${PORT}/api/send\n`);
    }
  });

  // Handle Inbound WhatsApp Messages
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;

    for (const msg of messages) {
      if (!msg.message || msg.key.fromMe) continue;

      const from = msg.key.remoteJid;
      if (!from || from.includes('@broadcast') || from.includes('@newsletter')) continue;

      const text = (
        msg.message.conversation ||
        msg.message.extendedTextMessage?.text ||
        ''
      ).trim();

      if (!text) continue;

      const cleanFrom = from.replace(/@.+$/, '');

      // Command dispatch
      if (text.startsWith('!') || text.startsWith('/')) {
        const parts = text.slice(1).trim().split(/\s+/);
        const cmd = parts[0]?.toLowerCase();
        const args = parts.slice(1);

        if (cmd === 'muvlk' || cmd === 'mv' || cmd === 'help' || cmd === 'menu') {
          await handleMuvlkCommand(from, cleanFrom, args, msg);
        }
      }
    }
  });
}

// ==============================================================================
// 2. Interactive In-Chat Bot Command Handlers
// ==============================================================================
async function handleMuvlkCommand(from, phone, args, originalMsg) {
  const subCommand = (args[0] || 'menu').toLowerCase();

  // 1. HELP / MENU
  if (subCommand === 'menu' || subCommand === 'help') {
    const menu = [
      `🔒 *MUVLK SOVEREIGN DEVELOPER BOT* 🔒`,
      `━━━━━━━━━━━━━━━━━━━━━━━━━`,
      `• \`!muvlk login <email>\` — Get instant 6-digit login code`,
      `• \`!muvlk plans\` — View plans & payment options`,
      `• \`!muvlk pay <trx_id> [plan]\` — Verify payment & activate plan`,
      `• \`!muvlk key [name]\` — Generate dedicated API key`,
      `• \`!muvlk room [title]\` — Instant P2P encrypted room`,
      `━━━━━━━━━━━━━━━━━━━━━━━━━`,
      `🌐 Web Console: https://muvlk.vercel.app/console`,
    ].join('\n');
    return await sock.sendMessage(from, { text: menu }, { quoted: originalMsg });
  }

  // 2. LOGIN / OTP
  if (subCommand === 'login' || subCommand === 'otp') {
    const email = args[1] || `${phone}@whatsapp.muvlk.io`;
    try {
      const res = await fetch(`${MUVLK_API_URL}/api/auth/wa/request-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, email }),
      });
      const data = await res.json();
      if (data.success) {
        const reply = [
          `🔐 *MUVLK DEVELOPER LOGIN CODE*`,
          `━━━━━━━━━━━━━━━━━━━━━`,
          `Your 6-digit verification code:`,
          `👉 *${data.code || data.devCode}* 👈`,
          ``,
          `Account: \`${email}\``,
          `Valid for 10 minutes.`,
          `🔗 Open Developer Console:`,
          `https://muvlk.vercel.app/console?otp=${data.code || data.devCode}&phone=${phone}`,
        ].join('\n');
        return await sock.sendMessage(from, { text: reply }, { quoted: originalMsg });
      }
      return await sock.sendMessage(from, { text: `⚠️ Error: ${data.error || 'Failed to generate code'}` }, { quoted: originalMsg });
    } catch (err) {
      return await sock.sendMessage(from, { text: `⚠️ Connection to MUVLK server failed: ${err.message}` }, { quoted: originalMsg });
    }
  }

  // 3. PLANS & PAYMENT OPTIONS
  if (subCommand === 'plans' || subCommand === 'pricing') {
    const plansCard = [
      `💎 *MUVLK DEVELOPER TIERS & PRICING*`,
      `━━━━━━━━━━━━━━━━━━━━━━━━━`,
      `1. *Developer Plan* — $19 / month (or $190/yr)`,
      `   • 5 Dedicated API Keys`,
      `   • Unlimited P2P Encrypted Rooms`,
      `   • 100-Layer ML-KEM-1024 E2EE`,
      `   • Encrypted Message Archiving`,
      ``,
      `2. *Business Plan* — $99 / month`,
      `   • 50 Dedicated API Keys`,
      `   • Full Iframe Studio Customization`,
      `   • Priority Signaling Mesh`,
      ``,
      `💳 *LOCAL PAYMENT METHODS (100% FREE BOT VERIFICATION)*`,
      `• EasyPaisa / JazzCash: *0300-1234567* (Sheikh Salman)`,
      `• Binance Pay (USDT): Pay ID *48920194*`,
      `• Bank Transfer (Meezan / HBL / Nayapay)`,
      ``,
      `After sending payment, activate with:`,
      `\`!muvlk pay <Transaction_ID> developer\``,
    ].join('\n');
    return await sock.sendMessage(from, { text: plansCard }, { quoted: originalMsg });
  }

  // 4. VERIFY PAYMENT & ACTIVATE PLAN
  if (subCommand === 'pay' || subCommand === 'paid' || subCommand === 'activate') {
    const trxId = args[1] || 'TRX-' + Date.now().toString().slice(-6);
    const planId = (args[2] || 'developer').toLowerCase();
    const email = args[3] || `${phone}@whatsapp.muvlk.io`;

    try {
      const res = await fetch(`${MUVLK_API_URL}/api/v1/billing/wa-activate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone,
          email,
          planId,
          transactionId: trxId,
          method: 'WhatsApp Bot Direct Verification',
        }),
      });
      const data = await res.json();
      if (data.success) {
        const reply = [
          `🎉 *PLAN ACTIVATION CONFIRMED!*`,
          `━━━━━━━━━━━━━━━━━━━━━`,
          `• Plan: *${data.planName || planId}*`,
          `• Quota: *${data.quota} Dedicated API Keys*`,
          `• Ref / TRX: \`${trxId}\``,
          `• Account: \`${email}\``,
          ``,
          `Your subscription is live. Open your console to manage keys:`,
          `https://muvlk.vercel.app/console`,
        ].join('\n');
        return await sock.sendMessage(from, { text: reply }, { quoted: originalMsg });
      }
      return await sock.sendMessage(from, { text: `⚠️ Verification failed: ${data.error}` }, { quoted: originalMsg });
    } catch (err) {
      return await sock.sendMessage(from, { text: `⚠️ Error contacting billing engine: ${err.message}` }, { quoted: originalMsg });
    }
  }

  // 5. ISSUE API KEY DIRECTLY IN CHAT
  if (subCommand === 'key' || subCommand === 'apikey') {
    const keyLabel = args.slice(1).join(' ') || 'WhatsApp Bot Key';
    const email = `${phone}@whatsapp.muvlk.io`;
    try {
      const res = await fetch(`${MUVLK_API_URL}/api/v1/keys`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, name: keyLabel }),
      });
      const data = await res.json();
      if (res.ok && data.rawKey) {
        const reply = [
          `🔑 *YOUR MUVLK API KEY*`,
          `━━━━━━━━━━━━━━━━━━━━━`,
          `\`${data.rawKey}\``,
          ``,
          `• Label: ${data.name}`,
          `• Plan: ${data.plan}`,
          `• Rate Limit: Authenticated Verified Tier`,
          ``,
          `⚠️ *Store safely:* This key is hashed and never shown again.`,
        ].join('\n');
        return await sock.sendMessage(from, { text: reply }, { quoted: originalMsg });
      }
      return await sock.sendMessage(from, { text: `⚠️ Key creation error: ${data.error || 'Quota exceeded. Upgrade with !muvlk plans'}` }, { quoted: originalMsg });
    } catch (err) {
      return await sock.sendMessage(from, { text: `⚠️ Failed to reach key engine: ${err.message}` }, { quoted: originalMsg });
    }
  }

  // 6. CREATE INSTANT ENCRYPTED ROOM
  if (subCommand === 'room' || subCommand === 'call') {
    const title = args.slice(1).join(' ') || 'WhatsApp Encrypted Room';
    try {
      const res = await fetch(`${MUVLK_API_URL}/api/v1/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, expiresInMinutes: 120, maxParticipants: 8 }),
      });
      const data = await res.json();
      if (res.ok && data.roomId) {
        const reply = [
          `🛡️ *NEW ENCRYPTED P2P ROOM CREATED*`,
          `━━━━━━━━━━━━━━━━━━━━━`,
          `• Room ID: *${data.roomId}*`,
          `• Title: ${title}`,
          `• Host Link: ${data.hostUrl}`,
          `• Guest Link: ${data.roomUrl}`,
          ``,
          `Protected with ML-KEM-1024, ML-DSA-87 & Native WebRTC DataChannels.`,
        ].join('\n');
        return await sock.sendMessage(from, { text: reply }, { quoted: originalMsg });
      }
      return await sock.sendMessage(from, { text: `⚠️ Room creation error: ${data.error}` }, { quoted: originalMsg });
    } catch (err) {
      return await sock.sendMessage(from, { text: `⚠️ Room creation failed: ${err.message}` }, { quoted: originalMsg });
    }
  }

  // Fallback
  return await sock.sendMessage(from, {
    text: `Unknown command \`!muvlk ${subCommand}\`. Send \`!muvlk help\` for available commands.`,
  }, { quoted: originalMsg });
}

// ==============================================================================
// 3. Local HTTP Bridge API (Allows MUVLK Next.js App to dispatch WhatsApp msgs)
// ==============================================================================
const server = http.createServer(async (req, res) => {
  // CORS Headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  const url = new URL(req.url, `http://localhost:${PORT}`);

  // Health / Status endpoint
  if (req.method === 'GET' && url.pathname === '/api/status') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({
      status: connectionState,
      connected: connectionState === 'connected',
      phone: botPhone,
      timestamp: new Date().toISOString(),
    }));
  }

  // Outbound message dispatch endpoint
  if (req.method === 'POST' && url.pathname === '/api/send') {
    let bodyStr = '';
    req.on('data', (chunk) => { bodyStr += chunk; });
    req.on('end', async () => {
      try {
        const { to, text } = JSON.parse(bodyStr || '{}');
        if (!to || !text) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ error: 'Parameters "to" and "text" are required.' }));
        }

        if (connectionState !== 'connected' || !sock) {
          res.writeHead(503, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({
            error: 'WhatsApp Bot is not connected yet. Please scan the QR code in terminal.',
            connected: false,
          }));
        }

        let cleanNumber = String(to).replace(/[^0-9]/g, '');
        if (cleanNumber.startsWith('03') && cleanNumber.length === 11) {
          cleanNumber = '92' + cleanNumber.slice(1);
        }

        const jid = `${cleanNumber}@s.whatsapp.net`;
        await sock.sendMessage(jid, { text });

        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ success: true, to: cleanNumber }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  // 404
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Endpoint not found' }));
});

server.listen(PORT, () => {
  console.log(`[MUVLK-Bot] HTTP Dispatch Bridge listening on port ${PORT}`);
  startWhatsAppBot().catch((err) => {
    console.error('[MUVLK-Bot] Failed to start Baileys:', err);
  });
});
