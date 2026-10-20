import { NextResponse } from 'next/server';
import { createWhatsAppOTP } from '@/lib/server/whatsappAuth';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  try {
    let body = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }

    const { phone, email } = body;
    if (!phone) {
      return NextResponse.json(
        { error: 'Phone number is required to receive WhatsApp verification code.' },
        { status: 400 }
      );
    }

    const result = await createWhatsAppOTP({ phone, email });

    return NextResponse.json({
      success: true,
      message: 'Verification code generated and sent via WhatsApp.',
      phone: result.phone,
      email: result.email,
      whatsappUrl: result.whatsappUrl,
      // Provide code and devCode in development or local preview for effortless testing
      code: process.env.NODE_ENV !== 'production' ? result.code : undefined,
      devCode: process.env.NODE_ENV !== 'production' ? result.code : undefined,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err.message || 'Failed to request WhatsApp OTP' },
      { status: 400 }
    );
  }
}
