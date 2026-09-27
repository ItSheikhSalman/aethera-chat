import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { isOAuthConfigured, buildAuthorizeUrl } from '@/lib/server/whopAuth';

function origin(request) {
  const host = request.headers.get('host');
  const proto = request.headers.get('x-forwarded-proto') || 'https';
  return host ? `${proto}://${host}` : '';
}

// GET /api/auth/whop/login — start the "Sign in with Whop" flow.
export async function GET(request) {
  const base = origin(request);
  if (!isOAuthConfigured()) {
    return NextResponse.redirect(`${base}/developer?error=auth_not_configured`);
  }
  const redirectUri = process.env.WHOP_OAUTH_REDIRECT || `${base}/api/auth/whop/callback`;
  const state = crypto.randomBytes(16).toString('hex');

  const res = NextResponse.redirect(buildAuthorizeUrl(redirectUri, state));
  // Bind the state to this browser so the callback can defend against CSRF.
  res.cookies.set('muvlk_oauth_state', state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 600,
  });
  return res;
}
