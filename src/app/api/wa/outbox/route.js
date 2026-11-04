import { withStateErrors, isStateError } from '@/lib/server/stateResponse';
import { NextResponse } from 'next/server';
import { isBotRequest } from '@/lib/server/whatsappAuth';
import { claimWhatsAppNotifications, markWhatsAppNotificationDelivered } from '@/lib/server/whatsappOutbox';
import { privateJSON } from '@/lib/server/privateRequest';

export const dynamic = 'force-dynamic';
export const GET = withStateErrors(async (request) => {
  if (!isBotRequest(request)) return NextResponse.json({ error: 'Unauthorized bot bridge.' }, { status: 401 });
  const adminOnly = request.headers.get('x-muvlk-bot-scope') === 'admin-only';
  const notifications = (await claimWhatsAppNotifications({ adminOnly })).map(item => ({ id: item.id, to: item.to, text: item.text, type: item.type }));
  return NextResponse.json({ notifications }, { headers: { 'Cache-Control': 'no-store' } });
});
export const POST = withStateErrors(async (request) => {
  if (!isBotRequest(request)) return NextResponse.json({ error: 'Unauthorized bot bridge.' }, { status: 401 });
  try {
    const body = await privateJSON(request);
    await markWhatsAppNotificationDelivered({ id: body.id, messageId: body.messageId });
    return NextResponse.json({ success: true });
  } catch (stateFailure) {
    if (isStateError(stateFailure)) throw stateFailure;
    return NextResponse.json({ error: 'Notification acknowledgement failed.' }, { status: 400 });
  }
});
