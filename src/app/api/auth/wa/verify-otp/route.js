import { NextResponse } from 'next/server';
import { verifyWhatsAppOTP } from '@/lib/server/whatsappAuth';
import { signSession, SESSION_COOKIE, cookieOptions } from '@/lib/server/session';
import { getSubscription, markPaidByEmail } from '@/lib/server/billing';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  try {
    let body = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }

    const { phone, code, email } = body;
    if (!code) {
      return NextResponse.json(
        { error: 'Please enter the 6-digit WhatsApp verification code.' },
        { status: 400 }
      );
    }

    const verification = verifyWhatsAppOTP({ phone, code, email });
    const userEmail = verification.email;
    const userPhone = verification.phone;

    // Check if account has an existing subscription; if not, activate Developer Plan automatically
    let sub = getSubscription(userEmail);
    if (!sub) {
      // Auto-activate Developer tier for WhatsApp authenticated developers (free/direct access)
      await markPaidByEmail(userEmail, 'developer');
      sub = getSubscription(userEmail);
    }

    const plan = sub?.planId || 'developer';

    const token = signSession({
      email: userEmail,
      phone: userPhone,
      plan,
      authMethod: 'whatsapp',
    });

    const response = NextResponse.json({
      success: true,
      message: 'WhatsApp authentication successful.',
      user: {
        email: userEmail,
        phone: userPhone,
        plan,
        authMethod: 'whatsapp',
      },
    });

    response.cookies.set(SESSION_COOKIE, token, cookieOptions());

    return response;
  } catch (err) {
    return NextResponse.json(
      { error: err.message || 'Invalid or expired verification code.' },
      { status: 400 }
    );
  }
}
