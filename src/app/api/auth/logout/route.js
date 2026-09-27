import { NextResponse } from 'next/server';
import { SESSION_COOKIE } from '@/lib/server/session';

// POST /api/auth/logout — clear the developer session.
export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE);
  return res;
}

// Allow a plain link-based logout too.
export async function GET(request) {
  const host = request.headers.get('host');
  const proto = request.headers.get('x-forwarded-proto') || 'https';
  const base = host ? `${proto}://${host}` : '';
  const res = NextResponse.redirect(`${base}/developer`);
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
