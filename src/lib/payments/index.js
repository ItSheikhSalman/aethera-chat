import * as binancePay from './binancePay';

/**
 * Payment-provider registry. Binance Pay is the first real provider.
 * To add Stripe (or others) later, implement the same shape
 * ({ providerId, providerName, isConfigured, createOrder, queryOrder,
 *    closeOrder, verifyWebhook }) and register it here — the billing API
 * routes and console UI are written against this interface, so no other
 * code needs to change.
 */
const providers = {
  [binancePay.providerId]: binancePay,
};

export const DEFAULT_PROVIDER = binancePay.providerId;

export function getProvider(id = DEFAULT_PROVIDER) {
  return providers[id] || null;
}

export function listProviders() {
  return Object.values(providers).map((p) => ({
    id: p.providerId,
    name: p.providerName,
    configured: p.isConfigured(),
  }));
}
