import { phoneNumber } from './settings.mjs';
import { privateEndpoint } from './security.mjs';

export function isBotCommand(content) {
  const text = String(content?.conversation || content?.extendedTextMessage?.text || '').trim();
  const replyTo = content?.extendedTextMessage?.contextInfo?.stanzaId;
  return /^(login|otp)$/i.test(text) || (text.toLowerCase() === 'done' && typeof replyTo === 'string' && /^[a-zA-Z0-9_.:-]{1,200}$/.test(replyTo));
}

export function eventFromMessage(message, sender, content) {
  const phone = phoneNumber(sender);
  if (!phone || !message.key?.id || !isBotCommand(content)) return null;
  const text = String(content.conversation || content.extendedTextMessage?.text || '').trim();
  const replyTo = content.extendedTextMessage?.contextInfo?.stanzaId;
  const name = String(message.pushName || '').replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 80);
  return { id: message.key.id, from: phone, text, ...(name ? { name } : {}), ...(replyTo ? { replyTo } : {}) };
}

export async function sendEvent(event, config, fetcher = fetch) {
  const response = await fetcher(privateEndpoint(config.apiUrl) + '/api/wa/webhook', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + config.bridgeSecret },
    body: JSON.stringify(event), signal: AbortSignal.timeout(15000), redirect: 'error',
  });
  if (!response.ok) throw new Error('Website bridge returned ' + response.status + '. Check the API URL and shared bridge secret.');
  return response.json();
}
