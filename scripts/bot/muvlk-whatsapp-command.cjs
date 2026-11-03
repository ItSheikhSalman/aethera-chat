// ==============================================================================
// MUVLK Sovereign Communications — WhatsApp Bot Command
// Bridges Yuxli/Levix WhatsApp Bot with MUVLK API & Developer Portal.
// ARCHIVED LOCAL DEVELOPMENT ADAPTER: retained for historical compatibility.
// This adapter's legacy OTP/billing/key examples are not the production bot.
// Do not configure it against live accounts; use services/whatsapp-bot instead.
// ==============================================================================

const MUVLK_HOST = process.env.MUVLK_API_URL || 'http://localhost:3000';

module.exports = {
  name: 'muvlk',
  aliases: ['mv', 'muvlkbot', 'p2pchat'],
  description: {
    en: 'MUVLK Developer Portal authentication, plan activation & API keys.',
    ur: 'MUVLK Developer Portal login, plan verification aur API keys.',
  },
  usage: {
    en: 'muvlk [login|plans|pay|key] [args]',
    ur: 'muvlk [login|plans|pay|key] [args]',
  },
  chat: 'all',

  async execute(sock, msg, args) {
    const from = msg.key.remoteJid;
    const cleanFrom = from.replace(/@.+$/, '');
    const subCommand = (args[0] || 'menu').toLowerCase();

    // 1. HELP / MENU
    if (subCommand === 'menu' || subCommand === 'help') {
      const menu = [
        `🔒 *MUVLK SOVEREIGN DEVELOPER BOT* 🔒`,
        `━━━━━━━━━━━━━━━━━━━━━━━━━`,
        `• \`!muvlk login <email>\` — Get instant 6-digit login code`,
        `• \`!muvlk plans\` — View plans & payment options`,
        `• \`!muvlk pay <trx_id> [plan]\` — Verify payment & activate plan`,
        `• \`!muvlk key [email]\` — Get or issue an API key`,
        `• \`!muvlk room [title]\` — Instant P2P room launcher`,
        `━━━━━━━━━━━━━━━━━━━━━━━━━`,
        `🌐 Web Console: https://muvlk.vercel.app/console`,
      ].join('\n');
      return await sock.sendMessage(from, { text: menu }, { quoted: msg });
    }

    // 2. LOGIN / OTP
    if (subCommand === 'login' || subCommand === 'otp') {
      const email = args[1] || `${cleanFrom}@whatsapp.muvlk.io`;
      try {
        const res = await fetch(`${MUVLK_HOST}/api/auth/wa/request-otp`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone: cleanFrom, email }),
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
            `🔗 Login directly: https://muvlk.vercel.app/console?otp=${data.code || data.devCode}&phone=${cleanFrom}`,
          ].join('\n');
          return await sock.sendMessage(from, { text: reply }, { quoted: msg });
        }
        return await sock.sendMessage(from, { text: `⚠️ Error: ${data.error || 'Failed to generate code'}` }, { quoted: msg });
      } catch (err) {
        return await sock.sendMessage(from, { text: `⚠️ Connection to MUVLK server failed: ${err.message}` }, { quoted: msg });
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
        `💳 *MANUAL PAYMENT METHODS (100% FREE BOT VERIFICATION)*`,
        `• EasyPaisa / JazzCash: *0300-1234567*`,
        `• Binance Pay (USDT): Pay ID *48920194*`,
        `• Bank Transfer (Meezan / HBL / Nayapay)`,
        ``,
        `After sending, activate with:`,
        `\`!muvlk pay <Transaction_ID> developer <email>\``,
      ].join('\n');
      return await sock.sendMessage(from, { text: plansCard }, { quoted: msg });
    }

    // 4. VERIFY PAYMENT & ACTIVATE PLAN
    if (subCommand === 'pay' || subCommand === 'paid' || subCommand === 'activate') {
      const trxId = args[1] || 'TRX-' + Date.now().toString().slice(-6);
      const planId = args[2] || 'developer';
      const email = args[3] || `${cleanFrom}@whatsapp.muvlk.io`;

      try {
        const res = await fetch(`${MUVLK_HOST}/api/v1/billing/wa-activate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, phone: cleanFrom, planId, transactionId: trxId }),
        });
        const data = await res.json();
        if (data.success) {
          const activatedCard = [
            `✅ *MUVLK PLAN VERIFIED & ACTIVATED!*`,
            `━━━━━━━━━━━━━━━━━━━━━━━━━`,
            `• Plan: *${data.planName || 'Developer'}* (Active)`,
            `• Account: \`${email}\``,
            `• Quota: *${data.quota} API Keys*`,
            `• Reference: \`${trxId}\``,
            ``,
            `Open Console to generate your keys:`,
            `https://muvlk.vercel.app/console`,
          ].join('\n');
          return await sock.sendMessage(from, { text: activatedCard }, { quoted: msg });
        }
        return await sock.sendMessage(from, { text: `⚠️ Activation failed: ${data.error}` }, { quoted: msg });
      } catch (err) {
        return await sock.sendMessage(from, { text: `⚠️ Could not reach MUVLK: ${err.message}` }, { quoted: msg });
      }
    }

    // 5. API KEYS
    if (subCommand === 'key' || subCommand === 'keys') {
      const email = args[1] || `${cleanFrom}@whatsapp.muvlk.io`;
      try {
        const res = await fetch(`${MUVLK_HOST}/api/v1/keys?email=${encodeURIComponent(email)}`);
        const data = await res.json();
        if (data.keys && data.keys.length > 0) {
          const keyList = data.keys.map((k) => `• \`${k.masked}\` (${k.name})`).join('\n');
          return await sock.sendMessage(from, { text: `🔑 *Your Active API Keys:* (${email})\n${keyList}\n\nConsole: https://muvlk.vercel.app/console` }, { quoted: msg });
        }

        // Auto-create first key
        const issueRes = await fetch(`${MUVLK_HOST}/api/v1/keys`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: `WhatsApp Key (${cleanFrom})`, email }),
        });
        const issueData = await issueRes.json();
        if (issueData.apiKey) {
          const keyCreated = [
            `🔑 *NEW MUVLK API KEY ISSUED!*`,
            `━━━━━━━━━━━━━━━━━━━━━`,
            `Account: \`${email}\``,
            `\`\`\`${issueData.apiKey}\`\`\``,
            ``,
            `⚠️ *Copy and store securely* (shown once).`,
            `Header: \`Authorization: Bearer ${issueData.apiKey}\``,
          ].join('\n');
          return await sock.sendMessage(from, { text: keyCreated }, { quoted: msg });
        }
        return await sock.sendMessage(from, { text: `Notice: ${issueData.error || 'Open Console to create key'}` }, { quoted: msg });
      } catch (err) {
        return await sock.sendMessage(from, { text: `⚠️ API error: ${err.message}` }, { quoted: msg });
      }
    }

    // 6. INSTANT ROOM CREATION
    if (subCommand === 'room') {
      const title = args.slice(1).join(' ') || 'WhatsApp Instant Room';
      try {
        const res = await fetch(`${MUVLK_HOST}/api/v1/rooms`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title, expiresInMinutes: 120 }),
        });
        const data = await res.json();
        if (data.success) {
          const roomMsg = [
            `🔒 *MUVLK ENCRYPTED P2P ROOM*`,
            `━━━━━━━━━━━━━━━━━━━━━`,
            `Room Code: *${data.roomId}*`,
            `• Host Link: ${data.hostUrl}`,
            `• Guest Link: ${data.roomUrl}`,
            `• Expires: 120 minutes`,
            ``,
            `Zero data stored · Browser-to-browser WebRTC · ML-KEM-1024`,
          ].join('\n');
          return await sock.sendMessage(from, { text: roomMsg }, { quoted: msg });
        }
      } catch (err) {
        return await sock.sendMessage(from, { text: `Room error: ${err.message}` }, { quoted: msg });
      }
    }

    // Fallback forward to standard webhook
    try {
      const res = await fetch(`${MUVLK_HOST}/api/wa/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: cleanFrom, text: args.join(' ') }),
      });
      const data = await res.json();
      if (data.replies && data.replies.length > 0) {
        for (const reply of data.replies) {
          await sock.sendMessage(from, { text: reply.text }, { quoted: msg });
        }
        return;
      }
    } catch {}

    return await sock.sendMessage(from, { text: `Type \`!muvlk help\` for options.` }, { quoted: msg });
  },
};
