import { NextResponse } from 'next/server';
import { privateJSON } from '@/lib/server/privateRequest';
import { sameOrigin } from '@/lib/server/developerSession';

if (!globalThis._muvlkRooms) {
  globalThis._muvlkRooms = new Map();
}
if (!globalThis._muvlkSubscribers) {
  globalThis._muvlkSubscribers = new Set();
}

export async function GET() {
  return NextResponse.json({
    status: 'operational', timestamp: new Date().toISOString(),
    scope: 'This HTTP endpoint only; no distributed monitoring or historical uptime.',
    services: [
      { id: 'rest_api', name: 'Application status endpoint', status: 'operational', detail: 'This request completed. Other API workflows are not probed.' },
      { id: 'signaling', name: 'WebSocket signaling', status: 'unknown', detail: 'Separate service; not probed by this endpoint.' },
      { id: 'stun_turn', name: 'STUN / TURN connectivity', status: 'unknown', detail: 'No connectivity probe performed.' },
      { id: 'billing_auth', name: 'Authentication and payment integrations', status: 'unknown', detail: 'No account or payment operation performed.' },
      { id: 'storage', name: 'Optional developer storage', status: 'unknown', detail: 'Developer-owned adapters are not monitored here.' },
    ],
  }, { headers: { 'Cache-Control': 'no-store, max-age=0', 'Access-Control-Allow-Origin': '*' } });
}

export async function POST(request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'Invalid origin.' }, { status: 403 });
  try {
    const { email } = await privateJSON(request, 512);
    if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: 'Please enter a valid email address' }, { status: 400 });
    }

    const cleanEmail = email.trim().toLowerCase();
    if (globalThis._muvlkSubscribers.size >= 10000) return NextResponse.json({ error: 'Please try again later.' }, { status: 503 });
    globalThis._muvlkSubscribers.add(cleanEmail);

    // NOTE: This is an in-memory Set that resets on restart. No emails are sent.
    return NextResponse.json({
      success: true,
      message: 'Saved locally for this demo only — this is an in-memory list that resets on restart and no emails are sent',
      subscriberCount: globalThis._muvlkSubscribers.size,
    });
  } catch {
    return NextResponse.json({ error: 'Failed to process request' }, { status: 500 });
  }
}
