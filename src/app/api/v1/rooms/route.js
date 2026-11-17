import { withStateErrors, isStateError } from '@/lib/server/stateResponse';
import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { verifyKey } from '@/lib/server/apiKeys';
import { generateHostAuthority } from '@/lib/crypto/production/hostAuth';
import { registerRoom, publicRoom, manageDirectoryRoom, rateLimitRoom } from '@/lib/server/roomDirectory';
import { privateJSON } from '@/lib/server/privateRequest';
import { requestOrigin } from '@/lib/server/developerSession';
export const dynamic = 'force-dynamic';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-api-key, x-manage-token', 'Cache-Control': 'no-store' };
const json = (body, status = 200) => NextResponse.json(body, { status, headers: cors });
export function OPTIONS() { return new NextResponse(null, { status: 204, headers: cors }); }
export const POST = withStateErrors(async (request) => {
  try {
    const rawKey = (request.headers.get('authorization') || request.headers.get('x-api-key') || '').replace(/^Bearer\s+/i, '').trim();
    const key = await verifyKey(rawKey, 'rooms:create');
    const body = await privateJSON(request, 8192);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'Send a JSON object.' }, 400);
    const origin = requestOrigin(request);
    const params = new URLSearchParams({ embed: 'true' });
    if (body.persistence?.publicKey) {
      const publicKey = String(body.persistence.publicKey);
      if (Buffer.from(publicKey, 'base64').length !== 32) return json({ error: 'Archive publicKey must be a base64-encoded 32-byte X25519 key.' }, 400);
      params.set('persistKey', publicKey);
      if (body.persistence.webhookUrl) {
        const webhook = new URL(body.persistence.webhookUrl);
        if (webhook.protocol !== 'https:') return json({ error: 'Archive webhookUrl must use HTTPS.' }, 400);
        params.set('persistWebhook', webhook.href);
      }
    }
    const authority = await generateHostAuthority();
    const room = await registerRoom({ ...body, hostPub: authority.pubKeyHex, customCode: typeof body.customCode === 'string' ? body.customCode.trim().toUpperCase() : '' });
    const setup = Buffer.from(JSON.stringify({ ...room, hostPriv: authority.privKeyJwk, username: 'Host' })).toString('base64url');
    const hostUrl = `${origin}/chat/${room.roomId}#host=${setup}`;
    const roomUrl = `${origin}/j/${room.roomId}`;
    const embedUrl = `${origin}/chat/${room.roomId}?${params}`;
    return json({
      success: true, roomId: room.roomId, title: room.title, hostUrl, roomUrl, embedUrl,
      qrCode: await QRCode.toDataURL(roomUrl, { width: 320, margin: 2 }),
      manageToken: room.manageToken, hasPassword: room.hasPassword, requiresApproval: room.requiresApproval,
      authenticated: true, tier: key.planName,
      createdAt: new Date().toISOString(), expiresAt: room.expiresAt,
      expiresInMinutes: Math.round((Date.parse(room.expiresAt) - Date.now()) / 60000),
      iframeSnippet: `<iframe src="${embedUrl.replace(/&/g, '&amp;')}" title="Muvlk room" allow="camera; microphone; display-capture; autoplay" style="width:100%;height:650px;border:0;border-radius:12px;"></iframe>`,
    }, 201);
  } catch (error) {
    if (isStateError(error)) throw error;
    return json({ error: error.message || 'Could not create room.' }, error.status || (/Too many/.test(error.message) ? 429 : 400));
  }
}, { headers: cors });
export const GET = withStateErrors(async (request) => {
  try { await verifyKey((request.headers.get('authorization') || request.headers.get('x-api-key') || '').replace(/^Bearer\s+/i, '').trim(), 'rooms:read'); }
  catch (error) { if (isStateError(error)) throw error; return json({ error: error.message }, error.status || 401); }
  const room = (await publicRoom(new URL(request.url).searchParams.get('roomId')));
  return room ? json({ exists: true, roomId: room.roomId, metadata: room }) : json({ exists: false, error: 'Room not found or expired.' }, 404);
}, { headers: cors });
export const DELETE = withStateErrors(async (request) => {
  try {
    await verifyKey((request.headers.get('authorization') || request.headers.get('x-api-key') || '').replace(/^Bearer\s+/i, '').trim(), 'rooms:delete');
    const url = new URL(request.url);
    await manageDirectoryRoom(url.searchParams.get('roomId'), request.headers.get('x-manage-token') || '', { end: true });
    return json({ success: true, message: 'Room closed to new participants.' });
  } catch (error) {
    if (isStateError(error)) throw error;
    return json({ error: error.message }, error.status || 403);
  }
}, { headers: cors });
