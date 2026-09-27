import crypto from 'crypto';

/**
 * Whop payment provider (checkout + webhook) — scaffold.
 *
 * Whop is used as BOTH the payment method and the identity/login provider for
 * developer accounts (see src/lib/server/whopAuth.js). This module only covers
 * the money side: turning a plan into a hosted checkout link and verifying the
 * signed webhook Whop posts back when a payment succeeds or a membership
 * activates. It mirrors the same shape as binancePay.js so the billing routes
 * and provider registry need no special-casing.
 *
 * Configure via environment (no secrets in code). Until these are set,
 * isConfigured() is false and the billing endpoints return an honest 503
 * instead of faking a payment:
 *   WHOP_PLAN_DEVELOPER          — Whop plan id for "developer" billed monthly
 *   WHOP_PLAN_DEVELOPER_YEARLY   — Whop plan id for "developer" billed yearly (optional)
 *   WHOP_PLAN_BUSINESS           — Whop plan id for "business" billed monthly
 *   WHOP_PLAN_BUSINESS_YEARLY    — Whop plan id for "business" billed yearly (optional)
 *   WHOP_WEBHOOK_SECRET   — webhook signing secret (whsec_...) from Whop
 *   WHOP_API_KEY          — server API key (used by whopAuth for membership checks)
 *   WHOP_CHECKOUT_BASE    — optional, defaults to https://whop.com/checkout
 *
 * NOTE (scaffold): exact webhook header/algorithm and event field names should
 * be confirmed against current Whop docs (https://docs.whop.com/developer/guides/webhooks)
 * before go-live — parsing here is written defensively across the common shapes.
 */
const CHECKOUT_BASE = process.env.WHOP_CHECKOUT_BASE || 'https://whop.com/checkout';

export const providerId = 'whop';
export const providerName = 'Whop';

/**
 * Map our internal plan id + billing interval -> the Whop plan id set in the
 * dashboard. A yearly variant falls back to the monthly plan id if a dedicated
 * yearly plan hasn't been configured, so nothing breaks before you add it.
 */
export function whopPlanId(planId, interval = 'month') {
  const monthly = {
    developer: process.env.WHOP_PLAN_DEVELOPER || '',
    business: process.env.WHOP_PLAN_BUSINESS || '',
  };
  const yearly = {
    developer: process.env.WHOP_PLAN_DEVELOPER_YEARLY || '',
    business: process.env.WHOP_PLAN_BUSINESS_YEARLY || '',
  };
  if (interval === 'year') return yearly[planId] || monthly[planId] || '';
  return monthly[planId] || '';
}

/** Reverse map: a Whop plan id (from a webhook) -> our internal plan id. */
export function internalPlanId(whopId) {
  if (!whopId) return null;
  if (whopId === process.env.WHOP_PLAN_DEVELOPER || whopId === process.env.WHOP_PLAN_DEVELOPER_YEARLY) return 'developer';
  if (whopId === process.env.WHOP_PLAN_BUSINESS || whopId === process.env.WHOP_PLAN_BUSINESS_YEARLY) return 'business';
  return null;
}

export function isConfigured() {
  // Checkout only needs at least one plan mapping; webhook/OAuth have their own
  // narrower checks below so each capability fails closed independently.
  return Boolean(process.env.WHOP_PLAN_DEVELOPER || process.env.WHOP_PLAN_BUSINESS);
}

export function isWebhookConfigured() {
  return Boolean(process.env.WHOP_WEBHOOK_SECRET);
}

/**
 * Create a checkout. Whop uses hosted checkout links per plan, so there is no
 * server order to create with them — we return the link and let our own billing
 * store hold the PENDING order. The correlation back to the buyer is by email
 * (Whop's payment event carries the buyer email), so no metadata round-trip is
 * required.
 * @param {{referenceGoodsId:string, returnUrl?:string}} opts
 */
export async function createOrder(opts) {
  const planId = whopPlanId(opts.referenceGoodsId, opts.interval || 'month');
  if (!planId) {
    const e = new Error(`No Whop plan configured for "${opts.referenceGoodsId}"`);
    e.code = 'NOT_CONFIGURED';
    throw e;
  }
  const url = `${CHECKOUT_BASE}/${planId}`;
  return { checkoutUrl: url, prepayId: null, universalUrl: url };
}

/** Whop has no "query order by our id" — status arrives via webhook only. */
export async function queryOrder() {
  return { status: 'PENDING' };
}

/** No-op close: hosted checkout links expire on Whop's side. */
export async function closeOrder() {
  return { status: 'CANCELED' };
}

/**
 * Verify a Whop webhook signature. Whop signs the raw body with the webhook
 * secret (HMAC-SHA256). We accept the common header names and compare in
 * constant time.
 * @param {object} headers  incoming request headers (any casing)
 * @param {string} rawBody  the exact raw request body string
 * @returns {boolean}
 */
export function verifyWebhook(headers, rawBody) {
  if (!isWebhookConfigured()) return false;
  const get = (k) => headers[k] || headers[k.toLowerCase()] || '';
  const provided = String(
    get('Whop-Signature') || get('X-Whop-Signature') || get('whop-signature')
  ).trim();
  if (!provided) return false;

  // Header may be "sha256=<hex>" or "t=..,v1=<hex>" or a bare hex digest.
  const candidates = [];
  for (const part of provided.split(/[,\s]+/)) {
    const eq = part.indexOf('=');
    candidates.push(eq >= 0 ? part.slice(eq + 1) : part);
  }
  candidates.push(provided);

  const expected = crypto
    .createHmac('sha256', process.env.WHOP_WEBHOOK_SECRET)
    .update(rawBody, 'utf8')
    .digest('hex');
  const expectedBuf = Buffer.from(expected, 'hex');

  for (const cand of candidates) {
    const clean = cand.replace(/^sha256=/i, '').trim();
    if (!/^[0-9a-f]+$/i.test(clean)) continue;
    try {
      const candBuf = Buffer.from(clean, 'hex');
      if (candBuf.length === expectedBuf.length && crypto.timingSafeEqual(candBuf, expectedBuf)) {
        return true;
      }
    } catch { /* try next */ }
  }
  return false;
}

/**
 * Normalize a Whop webhook payload into an action our billing layer understands.
 * @param {string} rawBody
 * @returns {{ type:'paid'|'canceled'|'ignored', email:string|null, planId:string|null }}
 */
export function parseWebhook(rawBody) {
  let evt;
  try { evt = JSON.parse(rawBody); } catch { return { type: 'ignored', email: null, planId: null }; }

  const action = evt.action || evt.type || evt.event || '';
  const data = evt.data || evt.payload || evt;

  // Email may live in a few places depending on event type.
  const email =
    data.email ||
    data.user_email ||
    data.user?.email ||
    data.member?.email ||
    data.membership?.email ||
    null;

  const whopPlan =
    data.plan_id || data.plan?.id || data.membership?.plan_id || data.line_item?.plan_id || null;
  const planId = internalPlanId(whopPlan);

  const paidActions = ['payment.succeeded', 'membership.went_valid', 'membership_went_valid'];
  const cancelActions = [
    'membership.went_invalid', 'membership_went_invalid',
    'payment.failed', 'membership.cancelled', 'membership.canceled',
  ];

  if (paidActions.includes(action)) return { type: 'paid', email, planId };
  if (cancelActions.includes(action)) return { type: 'canceled', email, planId };
  return { type: 'ignored', email, planId };
}
