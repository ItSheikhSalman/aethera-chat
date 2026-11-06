import { withStateErrors } from '@/lib/server/stateResponse';
import { NextResponse } from 'next/server';
import { PLANS } from '@/lib/payments/plans';
import { developerSession } from '@/lib/server/developerSession';
import { getSubscription } from '@/lib/server/billing';
import { paymentConfiguration, customerOrders, publicManualOrder } from '@/lib/server/manualBilling';
import { botLink } from '@/lib/server/whatsappAuth';
export const GET = withStateErrors(async (request) => {
  const session = (await developerSession(request)), config = await paymentConfiguration();
  return NextResponse.json({ plans: PLANS.filter(p => !p.hidden), paymentsConfigured: config.configured, methods: config.methods, whatsappUrl: await botLink('login'), subscription: session ? (await getSubscription(session.email)) : null, orders: session ? (await customerOrders(session.phone)).map(publicManualOrder) : [] }, { headers: { 'Cache-Control': 'no-store' } });
});
