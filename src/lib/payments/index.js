import * as binancePay from './binancePay';
import * as whop from './whop';

/**
 * Payment-provider registry. Whop is the primary provider (it also backs
 * developer login/identity); Binance Pay stays registered as a fallback.
 * To add another provider later, implement the same shape
 * ({ providerId, providerName, isConfigured, createOrder, queryOrder,
 *    closeOrder, verifyWebhook }) and register it here — the billing API
 * routes and console UI are written against this interface, so no other
 * code needs to change.
 */
const providers = {
  [whop.providerId]: whop,
  [binancePay.providerId]: binancePay,
};

export const DEFAULT_PROVIDER = whop.providerId;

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
