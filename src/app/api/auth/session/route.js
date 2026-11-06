import { withStateErrors } from '@/lib/server/stateResponse';
import { NextResponse } from 'next/server';
import { developerSession } from '@/lib/server/developerSession';
import { getSubscription } from '@/lib/server/billing';
import { whatsappConfiguration } from '@/lib/server/whatsappAuth';
import { paymentConfiguration } from '@/lib/server/manualBilling';
export const dynamic = 'force-dynamic';
export const GET = withStateErrors(async (request) => {
  const session = (await developerSession(request));
  const subscription = session ? (await getSubscription(session.email)) : null;
  const bot = await whatsappConfiguration();
  return NextResponse.json({ authed: Boolean(session), authConfigured: bot.configured, whatsappConfigured: bot.configured, whatsappUrl: bot.botNumber ? 'https://wa.me/' + bot.botNumber + '?text=login' : null, whatsappNumber: bot.botNumber, provider: 'whatsapp', paymentsConfigured: (await paymentConfiguration()).configured, ...(session ? { phone: session.phone, name: session.name || '', email: session.email, authMethod: 'whatsapp', plan: subscription?.status === 'active' ? subscription.planId : 'community', subscription } : {}) }, { headers: { 'Cache-Control': 'no-store' } });
});
