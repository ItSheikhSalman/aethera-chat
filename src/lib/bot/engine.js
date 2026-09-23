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
import { newOrderId, createOrder, attachCheckout, markPaid, getOrder, getSubscription } from '../server/billing';
import { issueKey, listKeys } from '../server/apiKeys';
import { linkOrder, fulfillBotOrder, keyMessage } from './orders';
import { getSession, setSession } from './session';

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function planMenu() {
  const lines = PLANS.map((p, i) => {
    const price = p.priceUsdt > 0 ? `$${p.priceUsdt} USDT/${p.interval}` : 'Free';
    return `${i + 1}. *${p.name}* — ${price} · ${p.apiKeyQuota} API key${p.apiKeyQuota > 1 ? 's' : ''}`;
  }).join('\n');
  return `*MUVLK API — plans*\n\n${lines}\n\nReply with a number (1-${PLANS.length}) to choose. Type *help* anytime.`;
}

function planFromText(t) {
  const n = parseInt(t, 10);
  if (n >= 1 && n <= PLANS.length) return PLANS[n - 1];
  return PLANS.find((p) => p.id === t || p.name.toLowerCase() === t) || null;
}

const HELP =
  'MUVLK bot commands:\n• *plans* — see plans & buy an API key\n• *account* — your plan & active keys\n• *status* — check your last order\n• *menu* — start over\n\nYou pay in USDT (Binance Pay) and get your API key right here in chat.';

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
