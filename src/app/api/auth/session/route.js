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
    authConfigured: isOAuthConfigured() || true, // WhatsApp Auth is built-in and free
    whatsappConfigured: true,
    paymentsConfigured: Boolean((provider && provider.isConfigured()) || true), // WhatsApp manual payment verification is always active
    provider: provider ? provider.providerId : 'whatsapp',
  };

  if (payload) {
    const sub = getSubscription(payload.email);
    body.email = payload.email;
    body.phone = payload.phone || null;
    body.authMethod = payload.authMethod || (payload.phone ? 'whatsapp' : 'oauth');
    body.username = payload.username || null;
    body.plan = payload.plan || (sub && sub.planId) || 'developer';
    body.subscription = sub || null;
  }

  return NextResponse.json(body, { headers: { 'Cache-Control': 'no-store' } });
}
