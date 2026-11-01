import { withStateErrors, isStateError } from '@/lib/server/stateResponse';
import { NextResponse } from 'next/server';
import { isBotRequest, normalizePhone } from '@/lib/server/whatsappAuth';
import { processBotEvent } from '@/lib/server/botEvents';
import { privateJSON } from '@/lib/server/privateRequest';
export const dynamic = 'force-dynamic';
export const POST = withStateErrors(async (request) => {
  if (!isBotRequest(request)) return NextResponse.json({ error: 'Unauthorized bot bridge.' }, { status: 401 });
  try {
    const body = await privateJSON(request, 16000);
    const phone = normalizePhone(body.from);
    if (!phone || !/^[a-zA-Z0-9_.:-]{1,160}$/.test(body.id || '') || typeof body.text !== 'string' || body.text.length > 4000) return NextResponse.json({ error: 'Invalid bot event.' }, { status: 400 });
    if (body.replyTo && (typeof body.replyTo !== 'string' || body.replyTo.length > 200)) return NextResponse.json({ error: 'Invalid reply context.' }, { status: 400 });
    const result = await processBotEvent({ id: body.id, from: phone, text: body.text, replyTo: body.replyTo, name: typeof body.name === 'string' ? body.name : '' });
    if (result.limited) return NextResponse.json({ error: 'Please slow down.' }, { status: 429 });
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (isStateError(error)) throw error;
    return NextResponse.json({ error: 'Invalid bot event.' }, { status: 400 });
  }
});
