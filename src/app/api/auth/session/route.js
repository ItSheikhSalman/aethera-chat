import { NextResponse } from 'next/server';
import { verifySession, SESSION_COOKIE } from '@/lib/server/session';
import { isOAuthConfigured } from '@/lib/server/whopAuth';
import { getSubscription } from '@/lib/server/billing';
import { getProvider, DEFAULT_PROVIDER } from '@/lib/payments';

// GET /api/auth/session — who am I, and is auth/payment configured on this host?
export async function GET(request) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const payload = verifySession(token);
  const provider = getProvider(DEFAULT_PROVIDER);

  const body = {
    authed: Boolean(payload),
    authConfigured: isOAuthConfigured(),
    paymentsConfigured: Boolean(provider && provider.isConfigured()),
    provider: provider ? provider.providerId : null,
  };

  if (payload) {
    const sub = getSubscription(payload.email);
    body.email = payload.email;
    body.username = payload.username || null;
    body.plan = payload.plan || (sub && sub.planId) || null;
    body.subscription = sub || null;
  }

  return NextResponse.json(body, { headers: { 'Cache-Control': 'no-store' } });
}
