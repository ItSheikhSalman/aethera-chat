// ============================================================
// MUVLK Signaling WebSocket Route Handler (Vercel Functions)
// Upgrades HTTP requests to WebSockets using @vercel/functions
// on Vercel Fluid Compute.
// ============================================================

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 300;

import { experimental_upgradeWebSocket, waitUntil } from '@vercel/functions';
import { connection } from 'next/server';
import { getSignalingHub } from '@/lib/signaling/signalingHub';

export async function GET(request) {
  try {
    await connection();
    const hub = getSignalingHub();
    return await experimental_upgradeWebSocket((ws) => {
      const clientIp = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '127.0.0.1';

      ws.send(JSON.stringify({ type: 'WELCOME', time: Date.now() }));

      ws.on('message', (data) => {
        try {
          ws.send(JSON.stringify({ type: 'DIRECT_ECHO', data: data.toString() }));
        } catch (e) {}
      });

      hub.handleConnection(ws, {
        headers: Object.fromEntries(request.headers.entries()),
        socket: { remoteAddress: clientIp },
      });

      const socketDone = new Promise((resolve) => {
        ws.once('close', resolve);
        ws.once('error', resolve);
      });

      try {
        waitUntil(socketDone);
      } catch (e) {
        // Fallback if waitUntil is not active in current context
      }
    });
  } catch (err) {
    console.warn('[API /api/signal] WebSocket upgrade notice:', err.message);
    return new Response(
      JSON.stringify({
        error: 'WebSocket upgrade not supported in current environment',
        message: err.message,
        hint: 'Use wss:// on Vercel deployment with Fluid Compute enabled',
      }),
      {
        status: 501,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
}
