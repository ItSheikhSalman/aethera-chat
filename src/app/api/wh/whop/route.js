import { NextResponse } from 'next/server';
import * as whop from '@/lib/payments/whop';
import { markPaidByEmail, deactivateByEmail } from '@/lib/server/billing';

/**
 * Whop webhook. Whop POSTs here when a payment succeeds or a membership's
 * validity changes. We verify the signature, then activate/deactivate the
 * buyer's subscription by email — this is the ONLY place a developer becomes
 * "paid", so signup is genuinely payment-gated (never optimistic).
 *
 * Configure the webhook in the Whop dashboard to point at:
 *   https://<your-host>/api/wh/whop
 * and set WHOP_WEBHOOK_SECRET to the signing secret shown there.
 */
export async function POST(request) {
  if (!whop.isWebhookConfigured()) {
    // Fail closed but ack so Whop does not retry forever against an unconfigured host.
    return NextResponse.json({ ok: false, reason: 'not_configured' }, { status: 200 });
  }

  const rawBody = await request.text();
  const headers = Object.fromEntries(request.headers.entries());

  if (!whop.verifyWebhook(headers, rawBody)) {
    console.warn('[whop-webhook] signature verification failed');
    return NextResponse.json({ ok: false, reason: 'bad_signature' }, { status: 401 });
  }

  try {
    const { type, email, planId } = whop.parseWebhook(rawBody);
    if (!email) {
      // Can't correlate to a developer account without an email.
      return NextResponse.json({ ok: true, note: 'no_email' }, { status: 200 });
    }
    if (type === 'paid') {
      // Default to the developer plan if the event didn't name a known plan.
      await markPaidByEmail(email, planId || 'developer');
    } else if (type === 'canceled') {
      await deactivateByEmail(email);
    }
  } catch (err) {
    console.error('[whop-webhook] processing error:', err.message);
    // Still ack; we logged for investigation.
  }

  return NextResponse.json({ ok: true }, { status: 200 });
}
