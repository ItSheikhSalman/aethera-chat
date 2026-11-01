import crypto from 'crypto';
import { readStore, updateStore } from './sharedStore.js';
import { getPlan } from '../payments/plans.js';

/**
 * Orders + subscriptions store. An order is created PENDING when checkout
 * starts and flips to PAID only when the payment provider confirms it
 * (webhook or a verified query) — never optimistically.
 */
const STORE = 'billing';
const FALLBACK = { orders: [], subscriptions: {} };

/** Binance Pay merchantTradeNo must be <=32 chars, alphanumeric. */
export function newOrderId() {
  return `MV${crypto.randomBytes(12).toString('hex')}`.slice(0, 32);
}

export async function createOrder({ orderId, planId, email, amount, currency, provider, interval }) {
  const record = {
    orderId,
    planId,
    email: String(email).toLowerCase(),
    amount,
    currency: currency || 'USDT',
    interval: interval === 'year' ? 'year' : 'month',
    provider,
    status: 'PENDING',
    prepayId: null,
    checkoutUrl: null,
    createdAt: new Date().toISOString(),
    paidAt: null,
  };
  await updateStore(STORE, FALLBACK, (data) => {
    data.orders.unshift(record);
  });
  return record;
}

export async function attachCheckout(orderId, { prepayId, checkoutUrl }) {
  return updateStore(STORE, FALLBACK, (data) => {
    const o = data.orders.find((x) => x.orderId === orderId);
    if (o) { o.prepayId = prepayId; o.checkoutUrl = checkoutUrl; }
    return o || null;
  });
}

export async function getOrder(orderId) {
  const data = (await readStore(STORE, FALLBACK));
  return data.orders.find((x) => x.orderId === orderId) || null;
}

export async function listOrders(email) {
  const data = (await readStore(STORE, FALLBACK));
  return data.orders.filter((o) => (email ? o.email === String(email).toLowerCase() : true));
}

/**
 * Mark an order paid and activate its subscription. Idempotent: calling twice
 * for the same order does not double-activate.
 */
export async function markPaid(orderId, status = 'PAID') {
  return updateStore(STORE, FALLBACK, (data) => {
    const o = data.orders.find((x) => x.orderId === orderId);
    if (!o) return null;
    if (o.status === 'PAID') return o; // already processed
    o.status = status;
    o.paidAt = new Date().toISOString();
    const plan = getPlan(o.planId);
    if (status === 'PAID' && plan) {
      data.subscriptions[o.email] = {
        planId: o.planId,
        status: 'active',
        startedAt: o.paidAt,
        orderId: o.orderId,
        apiKeyQuota: plan.apiKeyQuota,
      };
    }
    return o;
  });
}

export async function setOrderStatus(orderId, status) {
  return updateStore(STORE, FALLBACK, (data) => {
    const o = data.orders.find((x) => x.orderId === orderId);
    if (o) o.status = status;
    return o || null;
  });
}

/**
 * Activate (or refresh) a subscription directly by email. Used by providers
 * whose webhook correlates the buyer by email rather than by our order id
 * (e.g. Whop). Idempotent — re-activating an already-active plan is a no-op
 * beyond refreshing the timestamp.
 */
export async function markPaidByEmail(email, planId) {
  const plan = getPlan(planId);
  if (!plan) return null;
  const mail = String(email).toLowerCase();
  return updateStore(STORE, FALLBACK, (data) => {
    data.subscriptions[mail] = {
      planId,
      status: 'active',
      startedAt: new Date().toISOString(),
      apiKeyQuota: plan.apiKeyQuota,
    };
    return data.subscriptions[mail];
  });
}

/** Mark a subscription inactive by email (membership went invalid / refunded). */
export async function deactivateByEmail(email) {
  const mail = String(email).toLowerCase();
  return updateStore(STORE, FALLBACK, (data) => {
    if (data.subscriptions[mail]) data.subscriptions[mail].status = 'inactive';
    return data.subscriptions[mail] || null;
  });
}

export async function getSubscription(email) {
  const data = (await readStore(STORE, FALLBACK));
  const sub = data.subscriptions[String(email).toLowerCase()] || null;
  if (sub?.expiresAt && Date.parse(sub.expiresAt) <= Date.now()) return { ...sub, status: 'expired' };
  return sub;
}

/** Is there an ACTIVE paid subscription for this email? (paywall gate) */
export async function hasActiveSubscription(email) {
  const sub = (await getSubscription(email));
  return Boolean(sub && sub.status === 'active');
}
