import { NextResponse } from 'next/server';
import { isOAuthConfigured, exchangeCode, fetchUser, fetchHasValidMembership } from '@/lib/server/whopAuth';
import { signSession, SESSION_COOKIE, cookieOptions } from '@/lib/server/session';
import { hasActiveSubscription, getSubscription, markPaidByEmail } from '@/lib/server/billing';

function origin(request) {
  const host = request.headers.get('host');
  const proto = request.headers.get('x-forwarded-proto') || 'https';
  return host ? `${proto}://${host}` : '';
}

// GET /api/auth/whop/callback?code=..&state=.. — finish "Sign in with Whop".
export async function GET(request) {
  const base = origin(request);
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const savedState = request.cookies.get('muvlk_oauth_state')?.value;

  const fail = (reason) => {
    const r = NextResponse.redirect(`${base}/developer?error=${encodeURIComponent(reason)}`);
    r.cookies.delete('muvlk_oauth_state');
    return r;
  };

  if (!isOAuthConfigured()) return fail('auth_not_configured');
  if (!code) return fail('missing_code');
  if (!state || !savedState || state !== savedState) return fail('bad_state');

  try {
    const redirectUri = process.env.WHOP_OAUTH_REDIRECT || `${base}/api/auth/whop/callback`;
    const { accessToken } = await exchangeCode(code, redirectUri);
    if (!accessToken) return fail('no_token');

    const user = await fetchUser(accessToken);
    if (!user.email) return fail('no_email');

    // Paywall gate: the developer must actually hold a paid membership. We accept
    // a live Whop membership OR a subscription our webhook already activated.
    const whopValid = await fetchHasValidMembership(accessToken);
    let sub = getSubscription(user.email);
    if (whopValid && !hasActiveSubscription(user.email)) {
      // Whop says they're paid but our store hasn't caught the webhook yet —
      // reconcile so the console reflects access immediately.
      sub = await markPaidByEmail(user.email, sub?.planId || 'developer');
    }

    if (!whopValid && !hasActiveSubscription(user.email)) {
      // Signed in with Whop but not paid → send them to buy access.
      const r = NextResponse.redirect(`${base}/developer?error=payment_required&email=${encodeURIComponent(user.email)}`);
      r.cookies.delete('muvlk_oauth_state');
      return r;
    }

    const token = signSession({
      email: user.email.toLowerCase(),
      whopId: user.id,
      username: user.username,
      plan: (sub && sub.planId) || 'developer',
    });

    const res = NextResponse.redirect(`${base}/console`);
    res.cookies.set(SESSION_COOKIE, token, cookieOptions());
    res.cookies.delete('muvlk_oauth_state');
    return res;
  } catch (err) {
    console.error('[whop-callback] error:', err.message);
    return fail('login_failed');
  }
}
