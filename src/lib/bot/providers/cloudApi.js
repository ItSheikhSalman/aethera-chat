// ==============================================================================
// MUVLK Bot — WhatsApp Cloud API transport adapter (Meta official).
//
// This is ONE transport behind the provider-abstracted bot layer (see
// ./index.js). We own the conversation logic; the transport is swappable so the
// same bot can later run on Telegram, another WABA, or be resold to other
// businesses who plug in their own number/token.
//
// Config (env only — never hardcode):
//   WHATSAPP_ACCESS_TOKEN     permanent token from the Meta app
//   WHATSAPP_PHONE_NUMBER_ID  the sending number's id (NOT the phone number)
//   WHATSAPP_VERIFY_TOKEN     our chosen secret, echoed back on webhook setup
//   WHATSAPP_APP_SECRET       (optional) validates X-Hub-Signature-256 payloads
//   WHATSAPP_GRAPH_VERSION    (optional) defaults to v21.0
// ==============================================================================
import crypto from 'crypto';

export const providerId = 'whatsapp-cloud';
export const providerName = 'WhatsApp Cloud API';

const GRAPH = () => process.env.WHATSAPP_GRAPH_VERSION || 'v21.0';

export function isConfigured() {
  return Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

export function verifyToken() {
  return process.env.WHATSAPP_VERIFY_TOKEN || '';
}

/**
 * Validate Meta's X-Hub-Signature-256 (HMAC-SHA256 of the raw body with the app
 * secret). If no app secret is configured we cannot verify, so we return false
 * only when a secret IS set and the signature mismatches — callers decide policy.
 */
export function verifySignature(rawBody, signatureHeader) {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret) return { configured: false, valid: false };
  const expected =
    'sha256=' + crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(signatureHeader || '');
  const valid = a.length === b.length && crypto.timingSafeEqual(a, b);
  return { configured: true, valid };
}

/** Handle the GET webhook verification handshake. Returns the challenge or null. */
export function handleVerification({ mode, token, challenge }) {
  if (mode === 'subscribe' && token && token === verifyToken()) return challenge;
  return null;
}

/** Extract normalized inbound messages from a Cloud API webhook payload. */
export function parseIncoming(body) {
  const out = [];
  const entries = body?.entry || [];
  for (const entry of entries) {
    for (const change of entry.changes || []) {
      const value = change.value || {};
      const contactName = value.contacts?.[0]?.profile?.name || '';
      for (const msg of value.messages || []) {
        // Only handle text + interactive replies; ignore status callbacks.
        let text = '';
        if (msg.type === 'text') text = msg.text?.body || '';
        else if (msg.type === 'interactive') {
          text = msg.interactive?.button_reply?.id
            || msg.interactive?.list_reply?.id
            || msg.interactive?.button_reply?.title
            || '';
        }
        if (msg.from) out.push({ from: msg.from, text: text.trim(), name: contactName, raw: msg });
      }
    }
  }
  return out;
}

/** Send a plain text WhatsApp message. Throws on transport/config failure. */
export async function sendText(to, body) {
  if (!isConfigured()) {
    const e = new Error('WhatsApp transport not configured');
    e.code = 'NOT_CONFIGURED';
    throw e;
  }
  const url = `https://graph.facebook.com/${GRAPH()}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'text',
      text: { preview_url: true, body: String(body).slice(0, 4000) },
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`WhatsApp send failed ${res.status}: ${detail.slice(0, 300)}`);
  }
  return res.json().catch(() => ({}));
}
