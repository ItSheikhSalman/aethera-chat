import { withStateErrors, isStateError } from '@/lib/server/stateResponse';
import { NextResponse } from 'next/server';
import { verifyWhatsAppOTP } from '@/lib/server/whatsappAuth';
import { signSession, SESSION_COOKIE, cookieOptions } from '@/lib/server/session';
import { sameOrigin } from '@/lib/server/developerSession';
import { queueWhatsAppNotification } from '@/lib/server/whatsappOutbox';
import { privateJSON } from '@/lib/server/privateRequest';
export const dynamic = 'force-dynamic';
export const POST = withStateErrors(async (request) => {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'Invalid origin.' }, { status: 403 });
  try {
    const body = await privateJSON(request, 2048);
    // Account identity comes only from the bot-verified sender.
    const identity = (await verifyWhatsAppOTP({ code: body.code, phone: body.phone, rateKey: process.env.TRUST_PROXY === '1' ? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local' : 'local' }));
    const token = signSession({ email: identity.email, phone: identity.phone, name: identity.name, authMethod: 'whatsapp' });
    const response = NextResponse.json({ success: true }, { headers: { 'Cache-Control': 'no-store' } });
    response.cookies.set(SESSION_COOKIE, token, cookieOptions());
    await queueWhatsAppNotification({ type: 'login_success', to: identity.phone, text: 'Login successful.\nYou are now signed in to your MUVLK workspace.' }).catch(() => console.error('[WhatsApp] Login-success notification could not be queued.'));
    return response;
  } catch (error) {
    if (isStateError(error)) throw error;
    return NextResponse.json({ error: error.message }, { status: /Too many/.test(error.message) ? 429 : 400 });
  }
});
