// ============================================================
// MUVLK Signaling Health Endpoint
// Operational status check — exposes zero secrets or peer metadata.
// ============================================================

import { NextResponse } from 'next/server';
import { getSignalingHub } from '@/lib/signaling/signalingHub';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const hub = getSignalingHub();
  const stats = hub.getStats();

  return NextResponse.json({
    status: 'ok',
    version: '3.0.0',
    deployment: process.env.VERCEL_DEPLOYMENT_ID || 'local',
    uptime: Math.round(process.uptime()),
    activeRooms: stats.activeRooms,
    activeConnections: stats.activeSockets,
  });
}
