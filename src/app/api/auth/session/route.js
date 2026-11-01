import { withStateErrors } from '@/lib/server/stateResponse';
import { NextResponse } from 'next/server';
import { developerSession } from '@/lib/server/developerSession';
import { getSubscription } from '@/lib/server/billing';
import { botConfigured, botLink, getBotNumber } from '@/lib/server/whatsappAuth';
import { paymentConfiguration } from '@/lib/server/manualBilling';
export const dynamic = 'force-dynamic';
export const GET = withStateErrors(async (request) => {
  const session = (await developerSession(request));
  const subscription = session ? (await getSubscription(session.email)) : null;
  return NextResponse.json({ authed: Boolean(session), authConfigured: botConfigured(), whatsappConfigured: botConfigured(), whatsappUrl: botLink(), whatsappNumber: getBotNumber(), provider: 'whatsapp', paymentsConfigured: paymentConfiguration().configured, ...(session ? { phone: session.phone, name: session.name || '', email: session.email, authMethod: 'whatsapp', plan: subscription?.status === 'active' ? subscription.planId : 'community', subscription } : {}) }, { headers: { 'Cache-Control': 'no-store' } });
});
