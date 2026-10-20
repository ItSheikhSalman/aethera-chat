import { NextResponse } from 'next/server';
import { markPaidByEmail, getSubscription } from '@/lib/server/billing';
import { getPlan } from '@/lib/payments/plans';
import { dispatchWhatsAppNotification } from '@/lib/server/whatsappAuth';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  try {
    let body = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }

    const { email, phone, planId = 'developer', transactionId = '', method = 'WhatsApp Verification' } = body;

    const targetEmail = email ? String(email).trim().toLowerCase() : (phone ? `${phone}@whatsapp.muvlk.io` : '');
    if (!targetEmail) {
      return NextResponse.json({ error: 'Email or WhatsApp phone number is required.' }, { status: 400 });
    }

    const plan = getPlan(planId);
    if (!plan) {
      return NextResponse.json({ error: `Unknown plan: ${planId}` }, { status: 400 });
    }

    // Activate the plan for this account
    await markPaidByEmail(targetEmail, planId);
    const sub = getSubscription(targetEmail);

    // Send WhatsApp confirmation if phone is provided
    if (phone) {
      const confirmMsg = [
        `🎉 *MUVLK Plan Activation Confirmed!*`,
        ``,
        `Your subscription has been activated:`,
        `• Plan: *${plan.name}*`,
        `• Account: ${targetEmail}`,
        `• API Key Quota: *${plan.apiKeyQuota} keys*`,
        transactionId ? `• Reference / TRX: \`${transactionId}\`` : null,
        ``,
        `Open Console to generate your keys:`,
        `https://muvlk.vercel.app/console`,
      ].filter(Boolean).join('\n');

      try {
        await dispatchWhatsAppNotification(phone, confirmMsg);
      } catch (e) {
        console.log('[wa-activate] Notice: WhatsApp dispatch error:', e.message);
      }
    }

    return NextResponse.json({
      success: true,
      message: `Plan ${plan.name} activated successfully for ${targetEmail}.`,
      plan: planId,
      planName: plan.name,
      quota: plan.apiKeyQuota,
      subscription: sub,
    }, { status: 200 });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Failed to activate plan' }, { status: 500 });
  }
}
