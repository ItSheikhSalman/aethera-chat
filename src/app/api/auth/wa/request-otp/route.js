import { NextResponse } from 'next/server';
import { botLink, botConfigured } from '@/lib/server/whatsappAuth';
import { withStateErrors } from '@/lib/server/stateResponse';
export const POST = withStateErrors(async () => {
  const configured = await botConfigured();
  return NextResponse.json({ success: false, whatsappUrl: await botLink('login'), error: configured ? 'Send login to the WhatsApp bot to receive your code.' : 'WhatsApp sign-in is not configured yet.' }, { status: configured ? 400 : 503, headers: { 'Cache-Control': 'no-store' } });
});
