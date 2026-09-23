import * as cloudApi from './cloudApi';

/**
 * Bot transport registry — mirrors the payments provider pattern. Our
 * conversation engine is written against this interface, so adding Telegram or
 * a second WhatsApp provider later means implementing the same shape
 * ({ providerId, providerName, isConfigured, sendText, parseIncoming,
 *    handleVerification, verifySignature }) and registering it here.
 */
const providers = {
  [cloudApi.providerId]: cloudApi,
};

export const DEFAULT_BOT_PROVIDER = cloudApi.providerId;

export function getBotProvider(id = DEFAULT_BOT_PROVIDER) {
  return providers[id] || null;
}

export function listBotProviders() {
  return Object.values(providers).map((p) => ({
    id: p.providerId,
    name: p.providerName,
    configured: p.isConfigured(),
  }));
}
