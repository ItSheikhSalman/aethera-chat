import { NextResponse } from 'next/server';
import { botLink, botConfigured } from '@/lib/server/whatsappAuth';
export async function POST() {
  return NextResponse.json({ success: false, whatsappUrl: botLink('login'), error: botConfigured() ? 'Send login to the WhatsApp bot to receive your code.' : 'WhatsApp sign-in is not configured yet.' }, { status: botConfigured() ? 400 : 503, headers: { 'Cache-Control': 'no-store' } });
}
