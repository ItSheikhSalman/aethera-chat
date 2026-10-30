import { NextResponse } from 'next/server';
import { PLANS } from '@/lib/payments/plans';
import { developerSession } from '@/lib/server/developerSession';
import { getSubscription } from '@/lib/server/billing';
import { paymentConfiguration, customerOrders, publicManualOrder } from '@/lib/server/manualBilling';
import { botLink } from '@/lib/server/whatsappAuth';
export async function GET(request) {
  const session = developerSession(request), config = paymentConfiguration();
  return NextResponse.json({ plans: PLANS.filter(p => !p.hidden), paymentsConfigured: config.configured, methods: config.methods, whatsappUrl: botLink('login'), subscription: session ? getSubscription(session.email) : null, orders: session ? customerOrders(session.phone).map(publicManualOrder) : [] }, { headers: { 'Cache-Control': 'no-store' } });
}
