/**
 * MUVLK plan catalogue. Developer access is PAID-ONLY: there is no free signup.
 * The `community` plan is kept for reference/legacy self-hosting but marked
 * `hidden` so it is never offered for checkout or shown in the developer portal.
 * Prices are charged via the configured provider (Whop primary, Binance fallback).
 * `apiKeyQuota` is enforced by the API-key store.
 *
 * Each paid plan is billable monthly OR yearly. Yearly is priced at 10x the
 * monthly rate (i.e. 2 months free). Each (plan, interval) pair maps to its own
 * Whop plan id via whop.js (WHOP_PLAN_DEVELOPER / WHOP_PLAN_DEVELOPER_YEARLY …).
 * The top-level priceUsdt/interval mirror the monthly price for any legacy code.
 */
export const PLANS = [
  {
    id: 'community',
    name: 'Community',
    priceUsdt: 0,
    interval: 'forever',
    apiKeyQuota: 1,
    hidden: true,
    tagline: 'Self-hosted, unauthenticated demo access.',
    features: [
      '1 API key',
      'Programmatic room create / query / close',
      'Community support',
      'Rate limited',
    ],
  },
  {
    id: 'developer',
    name: 'Developer',
    priceUsdt: 19,
    interval: 'month',
    pricing: {
      month: { priceUsdt: 19 },
      year: { priceUsdt: 190 }, // 2 months free
    },
    apiKeyQuota: 5,
    tagline: 'For building real integrations.',
    features: [
      '5 API keys',
      'Authenticated room API (verified tier)',
      'Higher rate limits',
      'Email support',
    ],
  },
  {
    id: 'business',
    name: 'Business',
    priceUsdt: 99,
    interval: 'month',
    pricing: {
      month: { priceUsdt: 99 },
      year: { priceUsdt: 990 }, // 2 months free
    },
    apiKeyQuota: 50,
    tagline: 'Production workloads and teams.',
    features: [
      '50 API keys',
      'Priority authenticated API',
      'Highest rate limits',
      'Priority support',
    ],
  },
];

export function getPlan(id) {
  if (!id) return null;
  const cleanId = String(id).toLowerCase();
  if (cleanId === 'team' || cleanId === 'enterprise') {
    return PLANS.find((p) => p.id === 'business') || null;
  }
  return PLANS.find((p) => p.id === cleanId) || null;
}

/** Resolve the price for a plan at a given billing interval ('month'|'year'). */
export function getPlanPrice(plan, interval = 'month') {
  if (!plan) return 0;
  if (plan.pricing && plan.pricing[interval]) return plan.pricing[interval].priceUsdt;
  return plan.priceUsdt;
}
