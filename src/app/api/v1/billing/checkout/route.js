import { NextResponse } from 'next/server';
import { getPlan } from '@/lib/payments/plans';
import { getProvider, DEFAULT_PROVIDER } from '@/lib/payments';
import { newOrderId, createOrder, attachCheckout, markPaid } from '@/lib/server/billing';

function baseUrl(request) {
  const host = request.headers.get('host');
  const proto = request.headers.get('x-forwarded-proto') || 'https';
  return host ? `${proto}://${host}` : 'https://muvlk.vercel.app';
}

// POST /api/v1/billing/checkout  { planId, email }
export async function POST(request) {
  try {
    const { planId, email } = await request.json();

    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      return NextResponse.json({ error: 'A valid email is required' }, { status: 400 });
    }
    const plan = getPlan(planId);
    if (!plan) {
      return NextResponse.json({ error: 'Unknown plan' }, { status: 400 });
    }

    // Free plan: activate immediately, no payment.
    if (plan.priceUsdt <= 0) {
      const orderId = newOrderId();
      await createOrder({ orderId, planId, email, amount: 0, currency: 'USDT', provider: 'none' });
      await markPaid(orderId, 'PAID');
      return NextResponse.json({ free: true, orderId, status: 'PAID', planId });
    }

    const provider = getProvider(DEFAULT_PROVIDER);
    if (!provider || !provider.isConfigured()) {
      return NextResponse.json({
        error: 'Payments are not configured on this server yet.',
        hint: 'Set BINANCE_PAY_API_KEY and BINANCE_PAY_SECRET_KEY, then checkout will work automatically.',
        configured: false,
      }, { status: 503 });
    }

    const orderId = newOrderId();
    await createOrder({ orderId, planId, email, amount: plan.priceUsdt, currency: 'USDT', provider: provider.providerId });

    const origin = baseUrl(request);
    const data = await provider.createOrder({
      merchantTradeNo: orderId,
      amount: plan.priceUsdt,
      currency: 'USDT',
      goodsName: `MUVLK ${plan.name} (${plan.interval})`,
      referenceGoodsId: plan.id,
      returnUrl: `${origin}/console?checkout=success&order=${orderId}`,
      cancelUrl: `${origin}/console?checkout=cancelled&order=${orderId}`,
    });

    const checkoutUrl = data.checkoutUrl || data.universalUrl || data.deeplink || null;
    await attachCheckout(orderId, { prepayId: data.prepayId, checkoutUrl });

    return NextResponse.json({
      orderId,
      status: 'PENDING',
      planId,
      amount: plan.priceUsdt,
      currency: 'USDT',
      provider: provider.providerId,
      checkoutUrl,
      qrContent: data.qrContent || null,
      qrcodeLink: data.qrcodeLink || null,
      universalUrl: data.universalUrl || null,
      expireTime: data.expireTime || null,
    });
  } catch (err) {
    if (err.code === 'NOT_CONFIGURED') {
      return NextResponse.json({ error: err.message, configured: false }, { status: 503 });
    }
    console.error('[checkout] error:', err.message);
    return NextResponse.json({ error: 'Failed to start checkout', detail: err.message }, { status: 502 });
  }
}
