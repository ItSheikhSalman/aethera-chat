import { withStateErrors, isStateError } from '@/lib/server/stateResponse';
import { NextResponse } from 'next/server';
import { issueKey, listKeys, revokeKey, countActiveKeys } from '@/lib/server/apiKeys';
import { getSubscription } from '@/lib/server/billing';
import { getPlan } from '@/lib/payments/plans';
import { developerSession, sameOrigin } from '@/lib/server/developerSession';
import { privateJSON } from '@/lib/server/privateRequest';
const unauthorized = () => NextResponse.json({ error: 'Sign in with WhatsApp first.' }, { status: 401 });
export const GET = withStateErrors(async (request) => {
  const session = (await developerSession(request));
  if (!session) return unauthorized();
  const sub = (await getSubscription(session.email)), plan = sub?.status === 'active' ? getPlan(sub.planId) : null;
  return NextResponse.json({ keys: (await listKeys(session.email)), plan: plan?.id || 'community', quota: plan?.apiKeyQuota || 0, used: (await countActiveKeys(session.email)) }, { headers: { 'Cache-Control': 'no-store' } });
});
export const POST = withStateErrors(async (request) => {
  const session = (await developerSession(request));
  if (!session || !sameOrigin(request)) return unauthorized();
  try {
    const { name } = await privateJSON(request, 1024);
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 80) return NextResponse.json({ error: 'Enter a key name of 1 to 80 characters.' }, { status: 400 });
    const { raw, record } = await issueKey({ name: name.trim(), email: session.email });
    return NextResponse.json({ success: true, apiKey: raw, key: record }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (isStateError(error)) throw error;
    return NextResponse.json({ error: error.message }, { status: 403 });
  }
});
export const DELETE = withStateErrors(async (request) => {
  const session = (await developerSession(request));
  if (!session || !sameOrigin(request)) return unauthorized();
  const id = new URL(request.url).searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Key ID is required.' }, { status: 400 });
  const ok = await revokeKey(id, session.email);
  return NextResponse.json(ok ? { success: true } : { error: 'Key not found.' }, { status: ok ? 200 : 404 });
});
