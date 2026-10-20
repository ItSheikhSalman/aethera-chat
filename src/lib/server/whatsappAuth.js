import crypto from 'crypto';

// In-memory OTP registry: phone -> { code, email, expiresAt, attempts, createdAt }
if (!globalThis._muvlkWaOtps) {
  globalThis._muvlkWaOtps = new Map();
}

// In-memory reverse lookup: code -> phone
if (!globalThis._muvlkWaCodes) {
  globalThis._muvlkWaCodes = new Map();
}

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes

/**
 * Clean and normalize a phone number into international digits format.
 * e.g. "0300 1234567" -> "923001234567"
 *      "+92-300-1234567" -> "923001234567"
 */
export function normalizePhone(phone) {
  if (!phone || typeof phone !== 'string') return '';
  let cleaned = phone.replace(/[^0-9]/g, '');
  // Pakistani numbers starting with 03xx
  if (cleaned.startsWith('03') && cleaned.length === 11) {
    cleaned = '92' + cleaned.slice(1);
  }
  return cleaned;
}

/**
 * Get configured WhatsApp bot number for click-to-chat links
 */
export function getBotNumber() {
  return process.env.WHATSAPP_BOT_NUMBER || process.env.NEXT_PUBLIC_WHATSAPP_BOT_NUMBER || '923001234567';
}

/**
 * Generate a cryptographically secure 6-digit numeric OTP.
 */
export function generateNumericOtp() {
  return String(crypto.randomInt(100000, 999999));
}

/**
 * Create a WhatsApp OTP request for a developer phone & email.
 * 
 * @param {object} params
 * @param {string} params.phone - WhatsApp number
 * @param {string} [params.email] - Developer account email
 * @returns {Promise<{ success: boolean, phone: string, code: string, whatsappUrl: string, expiresAt: number }>}
 */
export async function createWhatsAppOTP({ phone, email }) {
  const normPhone = normalizePhone(phone);
  if (!normPhone || normPhone.length < 8) {
    throw new Error('Please enter a valid WhatsApp phone number (with country code).');
  }

  const cleanEmail = email ? String(email).trim().toLowerCase() : `${normPhone}@whatsapp.muvlk.io`;
  const code = generateNumericOtp();
  const now = Date.now();
  const expiresAt = now + OTP_TTL_MS;

  const record = {
    phone: normPhone,
    email: cleanEmail,
    code,
    expiresAt,
    attempts: 0,
    createdAt: now,
  };

  globalThis._muvlkWaOtps.set(normPhone, record);
  globalThis._muvlkWaCodes.set(code, normPhone);

  const botNum = getBotNumber();
  const verificationText = `VERIFY ${code} ${cleanEmail}`;
  const whatsappUrl = `https://wa.me/${botNum}?text=${encodeURIComponent(verificationText)}`;

  // Attempt dispatch via local WhatsApp Bot / Baileys bridge or Meta API if available
  const messageBody = [
    `*MUVLK Sovereign Developer Authentication*`,
    ``,
    `Your 6-digit login verification code is:`,
    `👉 *${code}* 👈`,
    ``,
    `Account: ${cleanEmail}`,
    `Valid for 10 minutes. Enter this code on the Developer Portal to access the Console.`,
  ].join('\n');

  try {
    await dispatchWhatsAppNotification(normPhone, messageBody);
  } catch (err) {
    console.log('[whatsapp-auth] Note: Direct WhatsApp dispatch fallback to wa.me link:', err.message);
  }

  return {
    success: true,
    phone: normPhone,
    email: cleanEmail,
    code, // available in dev mode & response
    whatsappUrl,
    expiresAt,
  };
}

/**
 * Verify a 6-digit OTP code against the registered phone number.
 * 
 * @param {object} params
 * @param {string} params.phone - WhatsApp number
 * @param {string} params.code - 6-digit code
 * @param {string} [params.email] - Optional email override
 * @returns {{ success: boolean, phone: string, email: string }}
 */
export function verifyWhatsAppOTP({ phone, code, email }) {
  const normPhone = normalizePhone(phone);
  const cleanCode = String(code || '').trim();

  let record = globalThis._muvlkWaOtps.get(normPhone);

  // If not found by phone, try reverse lookup by code
  if (!record && globalThis._muvlkWaCodes.has(cleanCode)) {
    const linkedPhone = globalThis._muvlkWaCodes.get(cleanCode);
    record = globalThis._muvlkWaOtps.get(linkedPhone);
  }

  if (!record) {
    throw new Error('No active verification code found for this phone number. Please request a new code.');
  }

  if (Date.now() > record.expiresAt) {
    globalThis._muvlkWaOtps.delete(normPhone);
    globalThis._muvlkWaCodes.delete(record.code);
    throw new Error('Verification code has expired. Please request a new code.');
  }

  if (record.attempts >= 5) {
    globalThis._muvlkWaOtps.delete(normPhone);
    globalThis._muvlkWaCodes.delete(record.code);
    throw new Error('Too many invalid attempts. Please request a new code.');
  }

  if (record.code !== cleanCode) {
    record.attempts++;
    throw new Error('Invalid verification code. Please check and try again.');
  }

  // Success: Clean up OTP
  globalThis._muvlkWaOtps.delete(normPhone);
  globalThis._muvlkWaCodes.delete(cleanCode);

  const resolvedEmail = (email && String(email).includes('@'))
    ? String(email).trim().toLowerCase()
    : record.email;

  return {
    success: true,
    phone: normPhone,
    email: resolvedEmail,
  };
}

/**
 * Dispatch an outbound WhatsApp text message.
 * Tries:
 * 1. Local Baileys Bot Bridge (e.g. Yuxli bot on port 3001 or WHATSAPP_BRIDGE_URL)
 * 2. Meta Cloud API (if WHATSAPP_ACCESS_TOKEN is configured)
 */
export async function dispatchWhatsAppNotification(toPhone, messageText) {
  const bridgeUrl = process.env.WHATSAPP_BRIDGE_URL || 'http://localhost:3001/api/send';

  // 1. Try local Baileys bridge first
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2000);
    const bridgeRes = await fetch(bridgeUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: toPhone, text: messageText }),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (bridgeRes.ok) return true;
  } catch {
    // Local bridge not running or offline — fall through
  }

  // 2. Try Meta Cloud API if credentials present
  if (process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID) {
    const graphVer = process.env.WHATSAPP_GRAPH_VERSION || 'v21.0';
    const metaUrl = `https://graph.facebook.com/${graphVer}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
    const res = await fetch(metaUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: toPhone,
        type: 'text',
        text: { body: messageText },
      }),
    });
    return res.ok;
  }

  return false;
}
