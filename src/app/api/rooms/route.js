import { withStateErrors, isStateError } from '@/lib/server/stateResponse';
import { NextResponse } from 'next/server';
import { registerRoom, publicRoom, joinDirectoryRoom, manageDirectoryRoom, rateLimitRoom } from '@/lib/server/roomDirectory';
import { sameOrigin } from '@/lib/server/developerSession';
import { privateJSON } from '@/lib/server/privateRequest';
export const dynamic = 'force-dynamic';
const clientId = request => process.env.TRUST_PROXY === '1' ? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local' : 'local';
const json = (body, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
export const GET = withStateErrors(async (request) => {
  try {
    (await rateLimitRoom('lookup:' + clientId(request), 120));
    const room = (await publicRoom(new URL(request.url).searchParams.get('roomId')));
    return json(room || { error: 'Room not found or expired. Check the code with your host.' }, room ? 200 : 404);
  } catch (error) {
    if (isStateError(error)) throw error;
    return json({ error: error.message }, 429);
  }
});
export const POST = withStateErrors(async (request) => {
  if (!sameOrigin(request)) return json({ error: 'Invalid origin.' }, 403);
  try {
    const body = await privateJSON(request, 8192), client = clientId(request);
    (await rateLimitRoom('write:' + client, 30));
    if (body.action === 'join') return json(await joinDirectoryRoom({ roomId: body.roomId, password: body.password, client }));
    if (body.action === 'manage') return json(await manageDirectoryRoom(body.roomId, body.token, body));
    return json({ error: 'Create rooms through /api/v1/rooms using an active developer API key.' }, 403);
  } catch (error) {
    if (isStateError(error)) throw error;
    return json({ error: error.message }, /Too many/.test(error.message) ? 429 : 400);
  }
});
