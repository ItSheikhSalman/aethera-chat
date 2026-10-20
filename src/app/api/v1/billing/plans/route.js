import { NextResponse } from 'next/server';
import { PLANS } from '@/lib/payments/plans';
import { listProviders } from '@/lib/payments';
import { getSubscription } from '@/lib/server/billing';

import { getBotNumber } from '@/lib/server/whatsappAuth';

// GET /api/v1/billing/plans[?email=] — plan catalogue + provider config state
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const email = searchParams.get('email');
  const providers = listProviders();
  return NextResponse.json({
    // Hidden plans (e.g. the legacy free tier) are never offered for signup.
    plans: PLANS.filter((p) => !p.hidden),
    providers,
    paymentsConfigured: true, // WhatsApp manual & instant verification is always live
    whatsappPaymentActive: true,
    whatsappNumber: getBotNumber(),
    manualMethods: ['JazzCash', 'EasyPaisa', 'Binance Pay (USDT)', 'Bank Transfer', 'Direct WhatsApp Bot'],
    subscription: email ? getSubscription(email) : null,
  }, { headers: { 'Cache-Control': 'no-store' } });
}
