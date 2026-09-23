/**
 * MUVLK plan catalogue. Prices are charged in crypto (USDT) via Binance Pay.
 * `apiKeyQuota` is enforced by the API-key store; `priceUsdt: 0` plans are
 * activated immediately without payment.
 */
export const PLANS = [
  {
    id: 'community',
    name: 'Community',
    priceUsdt: 0,
    interval: 'forever',
    apiKeyQuota: 1,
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
  return PLANS.find((p) => p.id === id) || null;
}
