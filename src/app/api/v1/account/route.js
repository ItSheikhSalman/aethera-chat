import { NextResponse } from 'next/server';
import { verifyPortalKey } from '@/lib/server/portal.mjs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, x-api-key' };
export function OPTIONS() { return new NextResponse(null, { status: 204, headers }); }
export async function GET(request) {
  try {
    const raw = (request.headers.get('authorization') || request.headers.get('x-api-key') || '').replace(/^Bearer\s+/i, '').trim();
    const key = await verifyPortalKey(raw, 'account:read');
    return NextResponse.json({ user: key.user, plan: key.plan, permissions: key.allowedScopes, requestsPerMinute: key.rateLimit }, { headers });
  } catch (error) {
    return NextResponse.json({ error: error.name === 'StateUnavailable' ? 'Account storage is temporarily unavailable.' : error.message }, { status: error.name === 'StateUnavailable' ? 503 : error.status || 400, headers: { ...headers, ...(error.status === 429 ? { 'Retry-After': '60' } : {}) } });
  }
}
