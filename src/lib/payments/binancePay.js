import crypto from 'crypto';

/**
 * Real Binance Pay (Merchant) integration — OpenAPI v3.
 *
 * Configure with environment variables (the merchant keys from your Binance
 * Merchant dashboard). Until these are set, `isConfigured()` is false and the
 * billing endpoints return an honest 503 instead of faking a payment:
 *   BINANCE_PAY_API_KEY     — your Merchant API key (also used as Certificate-SN)
 *   BINANCE_PAY_SECRET_KEY  — your Merchant API secret (used for HMAC signing)
 *   BINANCE_PAY_BASE_URL    — optional, defaults to https://bpay.binanceapi.com
 *
 * Docs: https://developers.binance.com/docs/binance-pay/api-order-create-v3
 */
const BASE_URL = process.env.BINANCE_PAY_BASE_URL || 'https://bpay.binanceapi.com';

export const providerId = 'binancepay';
export const providerName = 'Binance Pay';

export function isConfigured() {
  return Boolean(process.env.BINANCE_PAY_API_KEY && process.env.BINANCE_PAY_SECRET_KEY);
}

function nonce(len = 32) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  const bytes = crypto.randomBytes(len);
  for (let i = 0; i < len; i++) out += chars[bytes[i] % chars.length];
  return out;
}

function sign(timestamp, nonceStr, bodyStr) {
  const payload = `${timestamp}\n${nonceStr}\n${bodyStr}\n`;
  return crypto
    .createHmac('sha512', process.env.BINANCE_PAY_SECRET_KEY)
    .update(payload)
    .digest('hex')
    .toUpperCase();
}

/** Signed POST to a Binance Pay endpoint. Throws Error on transport/API failure. */
async function signedPost(pathname, payloadObj) {
  if (!isConfigured()) {
    const e = new Error('Binance Pay is not configured (missing BINANCE_PAY_API_KEY / BINANCE_PAY_SECRET_KEY)');
    e.code = 'NOT_CONFIGURED';
    throw e;
  }
  const body = JSON.stringify(payloadObj);
  const timestamp = Date.now().toString();
  const n = nonce();
  const signature = sign(timestamp, n, body);

  const res = await fetch(`${BASE_URL}${pathname}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'BinancePay-Timestamp': timestamp,
      'BinancePay-Nonce': n,
      'BinancePay-Certificate-SN': process.env.BINANCE_PAY_API_KEY,
      'BinancePay-Signature': signature,
    },
    body,
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.status !== 'SUCCESS') {
    const msg = json.errorMessage || json.code || `HTTP ${res.status}`;
    const e = new Error(`Binance Pay API error: ${msg}`);
    e.code = json.code || 'API_ERROR';
    e.raw = json;
    throw e;
  }
  return json.data;
}

/**
 * Create a checkout order. Returns Binance's checkout links + prepayId.
 * @param {{merchantTradeNo:string, amount:number, currency?:string,
 *          goodsName:string, referenceGoodsId:string, returnUrl:string,
 *          cancelUrl:string, webhookUrl?:string}} opts
 */
export async function createOrder(opts) {
  const payload = {
    env: { terminalType: 'WEB' },
    merchantTradeNo: opts.merchantTradeNo,
    orderAmount: Number(opts.amount),
    currency: opts.currency || 'USDT',
    goods: {
      goodsType: '02', // virtual goods / digital service
      goodsCategory: 'Z000',
      referenceGoodsId: opts.referenceGoodsId,
      goodsName: opts.goodsName,
      goodsDetail: opts.goodsName,
    },
    returnUrl: opts.returnUrl,
    cancelUrl: opts.cancelUrl,
  };
  if (opts.webhookUrl) payload.webhookUrl = opts.webhookUrl;
  return signedPost('/binancepay/openapi/v3/order', payload);
}

/** Query an order's current status by our merchantTradeNo. */
export async function queryOrder(merchantTradeNo) {
  return signedPost('/binancepay/openapi/v2/order/query', { merchantTradeNo });
}

/** Close an unpaid order. */
export async function closeOrder(merchantTradeNo) {
  return signedPost('/binancepay/openapi/v2/order/close', { merchantTradeNo });
}

// --- Webhook verification (RSA over the merchant's public certificate) ------
let _certCache = { at: 0, certs: [] };

async function getCertificates() {
  const now = Date.now();
  if (_certCache.certs.length && now - _certCache.at < 60 * 60 * 1000) {
    return _certCache.certs;
  }
  const data = await signedPost('/binancepay/openapi/certificates', {});
  // data: [{ certSerial, certPublic }]
  const certs = Array.isArray(data) ? data : [];
  _certCache = { at: now, certs };
  return certs;
}

/**
 * Verify a Binance Pay webhook. Binance signs the notification with its private
 * key; we verify with the merchant public certificate.
 * @param {object} headers  incoming request headers (lowercased keys ok)
 * @param {string} rawBody  the exact raw request body string
 * @returns {Promise<boolean>}
 */
export async function verifyWebhook(headers, rawBody) {
  if (!isConfigured()) return false;
  const get = (k) => headers[k] || headers[k.toLowerCase()] || '';
  const timestamp = get('BinancePay-Timestamp');
  const nonceStr = get('BinancePay-Nonce');
  const signatureB64 = get('BinancePay-Signature');
  if (!timestamp || !nonceStr || !signatureB64) return false;

  const payload = `${timestamp}\n${nonceStr}\n${rawBody}\n`;
  const certs = await getCertificates();
  for (const c of certs) {
    try {
      const verifier = crypto.createVerify('RSA-SHA256');
      verifier.update(payload);
      verifier.end();
      if (verifier.verify(c.certPublic, signatureB64, 'base64')) return true;
    } catch {
      // try next certificate
    }
  }
  return false;
}
