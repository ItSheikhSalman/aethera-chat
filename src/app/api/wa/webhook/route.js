import { NextResponse } from 'next/server';
import { isBotRequest, normalizePhone } from '@/lib/server/whatsappAuth';
import { handleMessage } from '@/lib/bot/engine';
import { privateJSON } from '@/lib/server/privateRequest';
export const dynamic = 'force-dynamic';
const cache = globalThis.__muvlkBotEvents ||= new Map();
const limits = globalThis.__muvlkBotLimits ||= new Map();
export async function POST(request) {
  if (!isBotRequest(request)) return NextResponse.json({ error: 'Unauthorized bot bridge.' }, { status: 401 });
  try {
    const body = await privateJSON(request, 16000);
    const phone = normalizePhone(body.from);
    if (!phone || !/^[a-zA-Z0-9_.:-]{1,160}$/.test(body.id || '') || typeof body.text !== 'string' || body.text.length > 4000) return NextResponse.json({ error: 'Invalid bot event.' }, { status: 400 });
    const now = Date.now();
    for (const [key, value] of cache) if (value.expiresAt < now) cache.delete(key);
    for (const [key, value] of limits) if (value.expiresAt < now) limits.delete(key);
    const eventKey = phone + ':' + body.id;
    if (cache.has(eventKey)) return NextResponse.json(await cache.get(eventKey).result, { headers: { 'Cache-Control': 'no-store' } });
    const bucket = limits.get(phone) || { count: 0, expiresAt: now + 60000 };
    limits.set(phone, bucket);
    if (++bucket.count > 30 || cache.size > 10000) return NextResponse.json({ error: 'Please slow down.' }, { status: 429 });
    if (body.replyTo && (typeof body.replyTo !== 'string' || body.replyTo.length > 200)) return NextResponse.json({ error: 'Invalid reply context.' }, { status: 400 });
    const result = handleMessage({ from: phone, text: body.text, replyTo: body.replyTo, name: typeof body.name === 'string' ? body.name : '' }).then(value => ({ ok: true, ...value })).catch(() => ({ ok: true, replies: ['Your request could not be completed. Wait one minute and try again.'], notifications: [], forwardProofTo: [] }));
    cache.set(eventKey, { result, expiresAt: now + 120000 });
    return NextResponse.json(await result, { headers: { 'Cache-Control': 'no-store' } });
  } catch { return NextResponse.json({ error: 'Invalid bot event.' }, { status: 400 }); }
}
