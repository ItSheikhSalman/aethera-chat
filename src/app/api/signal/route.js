// ============================================================
// MUVLK Signaling WebSocket Route Handler (Vercel Functions)
// Upgrades HTTP requests to WebSockets using @vercel/functions
// on Vercel Fluid Compute.
// ============================================================

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

import { experimental_upgradeWebSocket } from '@vercel/functions';
import { getSignalingHub } from '@/lib/signaling/signalingHub';

export async function GET(request) {
  try {
    const hub = getSignalingHub();
    return await experimental_upgradeWebSocket(async (ws) => {
      const clientIp = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '127.0.0.1';
      hub.handleConnection(ws, {
        headers: Object.fromEntries(request.headers.entries()),
        socket: { remoteAddress: clientIp },
      });

      // Keep the Fluid Compute invocation active for the lifetime of the WebSocket connection
      await new Promise((resolve) => {
        ws.once('close', resolve);
        ws.once('error', resolve);
      });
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
