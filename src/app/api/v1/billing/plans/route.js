import { NextResponse } from 'next/server';
import { PLANS } from '@/lib/payments/plans';
import { listProviders } from '@/lib/payments';
import { getSubscription } from '@/lib/server/billing';

// GET /api/v1/billing/plans[?email=] — plan catalogue + provider config state
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const email = searchParams.get('email');
  const providers = listProviders();
  return NextResponse.json({
    plans: PLANS,
    providers,
    paymentsConfigured: providers.some((p) => p.configured),
    subscription: email ? getSubscription(email) : null,
  }, { headers: { 'Cache-Control': 'no-store' } });
}
