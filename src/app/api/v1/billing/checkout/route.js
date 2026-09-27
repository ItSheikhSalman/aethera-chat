import { NextResponse } from 'next/server';
import { getPlan, getPlanPrice } from '@/lib/payments/plans';
import { getProvider, DEFAULT_PROVIDER } from '@/lib/payments';
import { newOrderId, createOrder, attachCheckout, markPaid } from '@/lib/server/billing';

function baseUrl(request) {
  const host = request.headers.get('host');
  const proto = request.headers.get('x-forwarded-proto') || 'https';
  return host ? `${proto}://${host}` : 'https://muvlk.vercel.app';
}

// POST /api/v1/billing/checkout  { planId, email, interval }
export async function POST(request) {
  try {
    const { planId, email, interval: rawInterval } = await request.json();
    const interval = rawInterval === 'year' ? 'year' : 'month';

    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      return NextResponse.json({ error: 'A valid email is required' }, { status: 400 });
    }
    const plan = getPlan(planId);
    if (!plan) {
      return NextResponse.json({ error: 'Unknown plan' }, { status: 400 });
    }

    // Developer access is paid-only: there is no free/zero-price signup path.
    // A plan that is hidden or free cannot be checked out.
    const price = getPlanPrice(plan, interval);
    if (plan.hidden || price <= 0) {
      return NextResponse.json(
        { error: 'This plan is not available for purchase. Choose a paid developer plan.' },
        { status: 400 }
      );
    }

    const provider = getProvider(DEFAULT_PROVIDER);
    if (!provider || !provider.isConfigured()) {
      return NextResponse.json({
        error: 'Payments are not configured on this server yet.',
        hint: `Set the ${provider ? provider.providerName : 'payment provider'} environment variables, then checkout will work automatically.`,
        provider: provider ? provider.providerId : null,
        configured: false,
      }, { status: 503 });
    }

    const orderId = newOrderId();
    await createOrder({ orderId, planId, email, amount: price, currency: 'USDT', provider: provider.providerId, interval });

    const origin = baseUrl(request);
    const data = await provider.createOrder({
      merchantTradeNo: orderId,
      amount: price,
      currency: 'USDT',
      goodsName: `MUVLK ${plan.name} (${interval === 'year' ? 'yearly' : 'monthly'})`,
      referenceGoodsId: plan.id,
      interval,
      returnUrl: `${origin}/console?checkout=success&order=${orderId}`,
      cancelUrl: `${origin}/console?checkout=cancelled&order=${orderId}`,
    });

    const checkoutUrl = data.checkoutUrl || data.universalUrl || data.deeplink || null;
    await attachCheckout(orderId, { prepayId: data.prepayId, checkoutUrl });

    return NextResponse.json({
      orderId,
      status: 'PENDING',
      planId,
      interval,
      amount: price,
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
