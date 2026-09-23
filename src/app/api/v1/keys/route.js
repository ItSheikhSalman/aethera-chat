import { NextResponse } from 'next/server';
import { issueKey, listKeys, revokeKey, countActiveKeys } from '@/lib/server/apiKeys';
import { getSubscription } from '@/lib/server/billing';
import { getPlan } from '@/lib/payments/plans';

// GET /api/v1/keys?email=  — list a user's API keys (no secrets returned)
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const email = searchParams.get('email');
  if (!email) return NextResponse.json({ error: 'email is required' }, { status: 400 });
  const sub = getSubscription(email);
  const planId = sub?.planId || 'community';
  const plan = getPlan(planId);
  return NextResponse.json({
    keys: listKeys(email),
    plan: planId,
    quota: plan?.apiKeyQuota ?? 1,
    used: countActiveKeys(email),
  }, { headers: { 'Cache-Control': 'no-store' } });
}

// POST /api/v1/keys  { name, email }  — issue a key (shown once), quota-enforced
export async function POST(request) {
  try {
    const { name, email } = await request.json();
    if (!name || !email) {
      return NextResponse.json({ error: 'name and email are required' }, { status: 400 });
    }
    const sub = getSubscription(email);
    const planId = sub?.planId || 'community';
    const plan = getPlan(planId);
    const quota = plan?.apiKeyQuota ?? 1;
    if (countActiveKeys(email) >= quota) {
      return NextResponse.json({
        error: `Key quota reached for the ${plan?.name || planId} plan (${quota}). Upgrade your plan or revoke an existing key.`,
        quota,
      }, { status: 403 });
    }
    const { raw, record } = await issueKey({ name, email, plan: planId });
    // The raw key is returned exactly once — it is never stored in plaintext.
    return NextResponse.json({ success: true, apiKey: raw, key: record }, { status: 201 });
  } catch (err) {
    console.error('[keys] issue error:', err.message);
    return NextResponse.json({ error: 'Failed to issue key' }, { status: 500 });
  }
}

// DELETE /api/v1/keys?id=&email=  — revoke a key
export async function DELETE(request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  const email = searchParams.get('email');
  if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });
  const ok = await revokeKey(id, email);
  if (!ok) return NextResponse.json({ error: 'Key not found' }, { status: 404 });
  return NextResponse.json({ success: true });
}
