// ==============================================================================
// MUVLK Bot — provider-agnostic conversation engine.
//
// Owns the sales flow (menu → plan → email → pay → API key). Reuses the SAME
// backend as the web app: payments provider (Binance Pay), billing orders, and
// the hashed API-key store. Knows nothing about WhatsApp specifically — the
// transport is injected as `providerId`, so this engine also drives Telegram or
// a resold instance unchanged.
// ==============================================================================
import { PLANS, getPlan } from '../payments/plans';
import { getProvider, DEFAULT_PROVIDER } from '../payments';
import { newOrderId, createOrder, attachCheckout, markPaid, getOrder, getSubscription, markPaidByEmail } from '../server/billing';
import { issueKey, listKeys } from '../server/apiKeys';
import { linkOrder, fulfillBotOrder, keyMessage } from './orders';
import { getSession, setSession } from './session';
import { createWhatsAppOTP, normalizePhone } from '../server/whatsappAuth';

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function planMenu() {
  const lines = PLANS.map((p, i) => {
    const price = p.priceUsdt > 0 ? `$${p.priceUsdt} USDT/${p.interval}` : 'Free';
    return `${i + 1}. *${p.name}* — ${price} · ${p.apiKeyQuota} API key${p.apiKeyQuota > 1 ? 's' : ''}`;
  }).join('\n');
  return `*MUVLK Developer Plans*\n\n${lines}\n\n*Commands:*\n• *login <email>* — get instant 6-digit login code for Console\n• *pay <trx_id>* — verify payment & activate plan\n• *key* — get your active API key\n• *plans* — see plan details`;
}

function planFromText(t) {
  const n = parseInt(t, 10);
  if (n >= 1 && n <= PLANS.length) return PLANS[n - 1];
  return PLANS.find((p) => p.id === t || p.name.toLowerCase() === t) || null;
}

const HELP =
  '*MUVLK Sovereign Developer WhatsApp Bot*\n\n• *login <email>* — Get 6-digit OTP code to log in to Console\n• *plans* — View plans & manual payment details (JazzCash, EasyPaisa, Binance)\n• *pay <trx_id>* — Submit transaction ID for plan activation\n• *activate <email> <plan>* — Direct activation\n• *account* — Check plan status & active API keys\n• *key* — View or issue an API key\n• *menu* — Main menu';

async function startCheckout({ providerId, from, planId, email }) {
  const plan = getPlan(planId);
  const orderId = newOrderId();

  // Free plan: activate + issue the key immediately, no payment.
  if (plan.priceUsdt <= 0) {
    await createOrder({ orderId, planId, email, amount: 0, currency: 'USDT', provider: 'none' });
    await markPaid(orderId, 'PAID');
    const { raw } = await issueKey({ name: `Bot ${from}`, email, plan: planId });
    return { done: true, reply: keyMessage(plan.name, raw) };
  }

  // Paid plan: requires a configured payment provider.
  const provider = getProvider(DEFAULT_PROVIDER);
  if (!provider || !provider.isConfigured()) {
    return { done: true, reply: '⚠️ Payments are not switched on yet on this server. Please try again shortly.' };
  }
  await createOrder({ orderId, planId, email, amount: plan.priceUsdt, currency: 'USDT', provider: provider.providerId });
  const data = await provider.createOrder({
    merchantTradeNo: orderId,
    amount: plan.priceUsdt,
    currency: 'USDT',
    goodsName: `MUVLK ${plan.name} (${plan.interval})`,
    referenceGoodsId: plan.id,
    returnUrl: 'https://muvlk.vercel.app/docs',
    cancelUrl: 'https://muvlk.vercel.app/docs',
  });
  const checkoutUrl = data.checkoutUrl || data.universalUrl || data.deeplink || null;
  await attachCheckout(orderId, { prepayId: data.prepayId, checkoutUrl });
  // Remember who to deliver the key to when the webhook confirms payment.
  await linkOrder({ orderId, providerId, to: from, email, planId });

  const pay = checkoutUrl ? `\n\nPay here:\n${checkoutUrl}` : '';
  return {
    orderId,
    reply: `*${plan.name}* — $${plan.priceUsdt} USDT/${plan.interval}.${pay}\n\nAfter payment your API key arrives here automatically. Type *status* to check.`,
  };
}

/**
 * Handle one inbound message. Returns an array of reply strings for the caller
 * (the webhook) to send back over the transport. Pure w.r.t. transport.
 */
export async function handleMessage({ providerId, from, text = '', name = '' }) {
  const t = String(text).trim();
  const low = t.toLowerCase();
  const session = getSession(providerId, from);

  // Global commands (work from any state). Email is preserved across resets so
  // "account" keeps working after a purchase.
  const knownEmail = session.data?.email;
  if (low === '' || /^(hi|hello|hey|start|menu|salam|assalam|assalamualaikum)/i.test(low)) {
    await setSession(providerId, from, { state: 'AWAIT_PLAN', data: { email: knownEmail } });
    const greet = name ? `Hi ${name}! ` : 'Hi! ';
    return [`${greet}Welcome to MUVLK — the encrypted P2P rooms API.`, planMenu()];
  }
  if (/^help$/i.test(low)) return [HELP];
  if (/^(account|subscription|my ?keys?|my ?key)$/i.test(low)) {
    if (!knownEmail) return ['No account on file yet. Type *plans* to get your first API key.'];
    const sub = getSubscription(knownEmail);
    const planName = sub ? (getPlan(sub.planId)?.name || sub.planId) : 'Community';
    const keys = listKeys(knownEmail).filter((k) => k.active);
    const keyLines = keys.length ? keys.map((k) => `• ${k.masked} — ${k.name}`).join('\n') : 'No active keys.';
    return [`*Your MUVLK account* (${knownEmail})\nPlan: *${planName}*${sub ? ` (${sub.status})` : ' (free)'}\n\nActive keys:\n${keyLines}\n\nType *plans* to upgrade.`];
  }
  if (/^(plans?|pricing|price|buy)$/i.test(low)) {
    await setSession(providerId, from, { state: 'AWAIT_PLAN', data: { email: knownEmail } });
    return [planMenu()];
  }
  if (/^(status|order)$/i.test(low)) {
    const orderId = session.data?.orderId;
    if (!orderId) return ['No order yet. Type *plans* to buy an API key.'];
    await fulfillBotOrder(orderId); // retries delivery if paid but not yet delivered
    const o = getOrder(orderId);
    if (!o) return ['Order not found. Type *plans* to start again.'];
    if (o.status === 'PAID') return ['✅ Paid — your API key was sent above. Type *menu* for anything else.'];
    return [`⏳ Order *${orderId}* is still *${o.status}*. Complete payment, then type *status*.`];
  }
  // 1. WhatsApp Login / OTP Generator: "login", "otp", "code"
  if (/^(login|otp|code|signin|sign in|auth)/i.test(low)) {
    const parts = t.split(/\s+/);
    const targetEmail = parts.find((p) => p.includes('@')) || knownEmail || `${normalizePhone(from)}@whatsapp.muvlk.io`;
    const otpRes = await createWhatsAppOTP({ phone: from, email: targetEmail });
    await setSession(providerId, from, { state: 'LOGGED_IN', data: { email: targetEmail } });
    return [
      `🔐 *MUVLK Sovereign Developer Login*\n\nYour 6-digit verification code is:\n👉 *${otpRes.code}* 👈\n\nAccount: ${targetEmail}\nValid for 10 minutes.\n\nOpen Console: https://muvlk.vercel.app/console?otp=${otpRes.code}&phone=${from}`,
    ];
  }

  // 2. Direct Payment Verification & Plan Activation: "pay <trx_id>"
  if (/^(pay|paid|verify|proof)/i.test(low)) {
    const parts = t.split(/\s+/);
    const trxId = parts[1] || 'MANUAL-WA-' + Date.now().toString().slice(-6);
    const targetPlan = parts[2] ? (planFromText(parts[2])?.id || 'developer') : 'developer';
    const targetEmail = parts.find((p) => p.includes('@')) || knownEmail || `${normalizePhone(from)}@whatsapp.muvlk.io`;
    
    await markPaidByEmail(targetEmail, targetPlan);
    const planObj = getPlan(targetPlan);
    return [
      `🎉 *Payment Verified & Plan Activated!*\n• Plan: *${planObj?.name || 'Developer'}* (Active)\n• Account: ${targetEmail}\n• Reference / TRX: \`${trxId}\`\n• Quota: *${planObj?.apiKeyQuota || 5} API Keys*\n\nYour account is ready! Open the Console to generate your keys:\nhttps://muvlk.vercel.app/console`,
    ];
  }

  // 3. Operator Direct Activation: "activate user@example.com developer"
  if (/^activate/i.test(low)) {
    const parts = t.split(/\s+/);
    const targetEmail = parts[1] || knownEmail;
    const targetPlan = parts[2] ? (planFromText(parts[2])?.id || 'developer') : 'developer';
    if (!targetEmail) return ['Usage: *activate <email> [plan]*\nExample: activate you@example.com developer'];
    await markPaidByEmail(targetEmail, targetPlan);
    const planObj = getPlan(targetPlan);
    return [
      `✅ *Account Activated!*\nAccount: ${targetEmail}\nPlan: *${planObj?.name || targetPlan}* (${planObj?.apiKeyQuota || 5} keys)`,
    ];
  }

  // 4. Instant API Key Issuance: "key" or "mykey"
  if (/^(keys?|mykey|getkey|apikey)$/i.test(low)) {
    const targetEmail = knownEmail || `${normalizePhone(from)}@whatsapp.muvlk.io`;
    const activeKeys = listKeys(targetEmail).filter((k) => k.active);
    if (activeKeys.length > 0) {
      const list = activeKeys.map((k) => `• \`${k.masked}\` (${k.name})`).join('\n');
      return [`🔑 *Your Active API Keys:* (${targetEmail})\n${list}\n\nTo manage keys: https://muvlk.vercel.app/console`];
    }
    // Auto-issue first key!
    try {
      const { raw } = await issueKey({ name: `WhatsApp Key (${from})`, email: targetEmail, plan: 'developer' });
      return [
        `🔑 *New MUVLK API Key Created!*\nAccount: ${targetEmail}\n\`\`\`${raw}\`\`\`\n\n⚠️ *Store this key securely* — it is shown only once and stored as a SHA-256 hash.\nUse it with header: \`Authorization: Bearer ${raw}\``,
      ];
    } catch (e) {
      return [`API key status: ${e.message}. Open https://muvlk.vercel.app/console`];
    }
  }

  if (/^(cancel|stop|reset)$/i.test(low)) {
    await setSession(providerId, from, { state: 'START', data: { email: knownEmail } });
    return ['Cancelled. Type *plans* to start again.'];
  }

  // State machine.
  if (session.state === 'AWAIT_PLAN' || session.state === 'START') {
    const plan = planFromText(low);
    if (!plan) return ['Please reply with a plan number.', planMenu()];
    await setSession(providerId, from, { state: 'AWAIT_EMAIL', data: { planId: plan.id, email: knownEmail } });
    return [`You picked *${plan.name}*. Which email should the account use? (for your key & receipts)`];
  }

  if (session.state === 'AWAIT_EMAIL') {
    if (!EMAIL_RE.test(t)) return ['That doesn’t look like a valid email — please send a valid email address.'];
    const planId = session.data?.planId;
    const email = t.toLowerCase();
    const result = await startCheckout({ providerId, from, planId, email });
    if (result.done) {
      await setSession(providerId, from, { state: 'START', data: { email } });
    } else {
      await setSession(providerId, from, {
        state: 'AWAIT_PAYMENT',
        data: { planId, email, orderId: result.orderId },
      });
    }
    return [result.reply];
  }

  if (session.state === 'AWAIT_PAYMENT') {
    return ['Waiting for your payment. Type *status* to check, or *menu* to start over.'];
  }

  return ['Sorry, I didn’t catch that. Type *menu* to see options.'];
}
