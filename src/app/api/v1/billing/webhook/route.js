import { NextResponse } from 'next/server';
import { getProvider, DEFAULT_PROVIDER } from '@/lib/payments';
import { markPaid, setOrderStatus } from '@/lib/server/billing';
import { fulfillBotOrder } from '@/lib/bot/orders';

// Binance Pay expects this exact ack shape.
const ACK_OK = { returnCode: 'SUCCESS', returnMessage: null };
const ACK_FAIL = { returnCode: 'FAIL', returnMessage: 'verification failed' };

// POST /api/v1/billing/webhook — Binance Pay payment notification
export async function POST(request) {
  const provider = getProvider(DEFAULT_PROVIDER);
  if (!provider || !provider.isConfigured()) {
    return NextResponse.json(ACK_FAIL, { status: 200 });
  }

  const rawBody = await request.text();
  const headers = Object.fromEntries(request.headers.entries());

  // Reject unverified callbacks — never trust an unsigned "paid" claim.
  const ok = await provider.verifyWebhook(headers, rawBody);
  if (!ok) {
    console.warn('[webhook] signature verification failed');
    return NextResponse.json(ACK_FAIL, { status: 200 });
  }

  try {
    const notification = JSON.parse(rawBody);
    const inner = typeof notification.data === 'string'
      ? JSON.parse(notification.data)
      : (notification.data || {});
    const merchantTradeNo = inner.merchantTradeNo || notification.merchantTradeNo;

    if (merchantTradeNo) {
      if (notification.bizStatus === 'PAY_SUCCESS') {
        await markPaid(merchantTradeNo, 'PAID');
        // If this order was started from the bot, issue + deliver the key now.
        await fulfillBotOrder(merchantTradeNo);
      } else if (notification.bizStatus === 'PAY_CLOSED') {
        await setOrderStatus(merchantTradeNo, 'CANCELED');
      }
    }
  } catch (err) {
    console.error('[webhook] processing error:', err.message);
    // Still ack so Binance does not hammer us; we logged for investigation.
  }

  return NextResponse.json(ACK_OK, { status: 200 });
}
