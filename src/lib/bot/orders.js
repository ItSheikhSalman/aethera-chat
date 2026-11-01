import { readStore, updateStore } from '../server/sharedStore.js';
import { issueKey } from '../server/apiKeys';
import { getOrder } from '../server/billing';
import { getPlan } from '../payments/plans';
import { getBotProvider } from './providers';

/**
 * Links a billing order to the chat recipient who started it, so that when the
 * payment webhook confirms PAID we know which WhatsApp user to issue the key to
 * and message back. Fulfillment is idempotent — the webhook may fire twice.
 */
const STORE = 'bot_orders';
const FALLBACK = { links: {} };

export async function linkOrder({ orderId, providerId, to, email, planId }) {
  return updateStore(STORE, FALLBACK, (data) => {
    data.links[orderId] = {
      orderId, providerId, to, email, planId,
      fulfilled: false,
      createdAt: new Date().toISOString(),
    };
    return data.links[orderId];
  });
}

export async function getBotOrder(orderId) {
  const data = (await readStore(STORE, FALLBACK));
  return data.links[orderId] || null;
}

/** Shared message shown when a key is issued (free path and paid delivery). */
export function keyMessage(planName, raw) {
  return (
    `✅ Your *${planName}* plan is active.\n\n` +
    `Your API key (shown once — save it now):\n${raw}\n\n` +
    `Authenticate requests with:\nAuthorization: Bearer ${raw}\n\n` +
    `Docs: https://muvlk.vercel.app/docs`
  );
}

/**
 * Called after a payment is CONFIRMED PAID (by the verified billing webhook, or
 * the free-plan path). If the order was started from the bot, issue the API key
 * and deliver it over the same chat transport. No-ops for non-bot orders and is
 * safe to call multiple times (claims the link atomically before issuing).
 */
export async function fulfillBotOrder(orderId) {
  // Only fulfill against an order the billing layer has actually marked PAID.
  const order = (await getOrder(orderId));
  if (!order || order.status !== 'PAID') return { fulfilled: false, reason: 'not-paid' };

  // Atomically claim: flip fulfilled=true and grab the link in one update so a
  // duplicate webhook can't issue two keys.
  const claim = await updateStore(STORE, FALLBACK, (data) => {
    const link = data.links[orderId];
    if (!link || link.fulfilled) return null;
    link.fulfilled = true;
    link.fulfilledAt = new Date().toISOString();
    return { ...link };
  });
  if (!claim) return { fulfilled: false, reason: 'no-link-or-already-done' };

  const plan = getPlan(claim.planId);
  const { raw } = await issueKey({
    name: `WhatsApp ${claim.to}`,
    email: claim.email,
    plan: claim.planId,
  });

  const provider = getBotProvider(claim.providerId);
  const message = keyMessage(plan?.name || claim.planId, raw);
  try {
    if (provider?.isConfigured()) await provider.sendText(claim.to, message);
  } catch (err) {
    console.error('[bot] key delivery send failed:', err.message);
    // Key is issued and stored; delivery can be retried. Do not throw into the
    // payment webhook — the payment itself succeeded.
  }
  return { fulfilled: true };
}
