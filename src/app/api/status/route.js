import { NextResponse } from 'next/server';
export const dynamic = 'force-dynamic';
export async function GET() {
  return NextResponse.json({
    status: 'operational', timestamp: new Date().toISOString(),
    scope: 'This HTTP endpoint only; no distributed monitoring or historical uptime.',
    services: [
      { id: 'rest_api', name: 'Application status endpoint', status: 'operational', detail: 'This request completed. Other API workflows are not probed.' },
      { id: 'signaling', name: 'WebSocket signaling', status: 'unknown', detail: 'Separate service; not probed by this endpoint.' },
      { id: 'stun_turn', name: 'STUN / TURN connectivity', status: 'unknown', detail: 'No connectivity probe performed.' },
      { id: 'accounts', name: 'Developer accounts and Supabase storage', status: 'unknown', detail: 'No account operation performed. Storage readiness is checked separately at /api/healthz.' },
      { id: 'storage', name: 'Optional developer storage', status: 'unknown', detail: 'Developer-owned adapters are not monitored here.' },
    ],
  }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
}
