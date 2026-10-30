import { NextResponse } from 'next/server';
import { SESSION_COOKIE, cookieOptions, revokeSession } from '@/lib/server/session';
import { sameOrigin } from '@/lib/server/developerSession';

// POST /api/auth/logout - revoke the credential before clearing its cookie.
export async function POST(request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'Invalid origin.' }, { status: 403 });
  await revokeSession(request.cookies.get(SESSION_COOKIE)?.value);
  const res = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  res.cookies.set(SESSION_COOKIE, '', { ...cookieOptions(), maxAge: 0 });
  return res;
}

// State changes require POST and an origin check.
export async function GET(request) {
  return NextResponse.json({ error: 'Use POST to sign out.' }, { status: 405, headers: { Allow: 'POST', 'Cache-Control': 'no-store' } });
}
