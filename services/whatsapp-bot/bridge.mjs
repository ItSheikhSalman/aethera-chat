import { phoneNumber } from './settings.mjs';
import { privateEndpoint } from './security.mjs';
import { isAdmin, isAdminEvent } from './adminPolicy.mjs';

const MAX_RESPONSE_BYTES = 262144;
const MAX_MESSAGES = 20;
const MAX_TEXT_LENGTH = 4000;

async function readBridgeResponse(response) {
  const invalid = () => new Error('Invalid website bridge response.');
  const length = response.headers?.get('content-length');
  if (length !== null && length !== undefined && (!/^\d+$/.test(length) || !Number.isSafeInteger(Number(length)) || Number(length) > MAX_RESPONSE_BYTES)) {
    await response.body?.cancel().catch(() => {});
    throw new Error('Website bridge response exceeds its bound.');
  }
  if (!response.body?.getReader) throw invalid();
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) throw new Error('Website bridge response exceeds its bound.');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  let payload;
  try {
    payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, size)));
  } catch { throw invalid(); }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || payload.ok !== true) throw invalid();
  const text = value => typeof value === 'string' && value.length > 0 && value.length <= MAX_TEXT_LENGTH;
  const recipient = value => typeof value === 'string' && /^[1-9][0-9]{7,14}$/.test(value);
  for (const key of ['replies', 'notifications', 'forwardProofTo']) {
    if (payload[key] !== undefined && (!Array.isArray(payload[key]) || payload[key].length > MAX_MESSAGES)) throw invalid();
  }
  if (payload.replies?.some(value => !text(value)) ||
      payload.notifications?.some(value => !value || typeof value !== 'object' || Array.isArray(value) || !recipient(value.to) || !text(value.text)) ||
      payload.forwardProofTo?.some(value => !recipient(value))) throw invalid();
  return payload;
}

export function isBotCommand(content) {
  const text = String(content?.conversation || content?.extendedTextMessage?.text || '').trim();
  const replyTo = content?.extendedTextMessage?.contextInfo?.stanzaId;
  return text.toLowerCase() === 'done' && typeof replyTo === 'string' && /^[a-zA-Z0-9_.:-]{1,200}$/.test(replyTo);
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
  if (!isAdminEvent(event, config.adminNumbers)) throw new Error('Private administrator command required.');
  const response = await fetcher(privateEndpoint(config.apiUrl) + '/api/wa/webhook', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + config.bridgeSecret },
    body: JSON.stringify(event), signal: AbortSignal.timeout(15000), redirect: 'error',
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new Error('Website bridge returned ' + response.status + '. Check the API URL and shared bridge secret.');
  }
  // Validate the complete bounded response before any WhatsApp reply can be sent.
  const payload = await readBridgeResponse(response);
  if (payload.notifications?.some(item => !isAdmin(item.to, config.adminNumbers))
    || payload.forwardProofTo?.some(to => !isAdmin(to, config.adminNumbers))) throw new Error('Private administrator recipient required.');
  return payload;
}
