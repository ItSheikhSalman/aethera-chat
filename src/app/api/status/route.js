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
  const startTime = Date.now();

  // Generic CPU hash micro-benchmark (FNV-1a, 10k iters). This is NOT the app's
  // real 100-layer client-side encryption; it is only a rough gauge of this
  // server instance's single-threaded CPU throughput at request time.
  const hashBenchStart = performance.now();
  let benchHash = 0x811c9dc5;
  for (let i = 0; i < 10000; i++) {
    benchHash = (benchHash ^ (i & 0xff)) * 0x01000193 >>> 0;
  }
  const hashBenchmarkUs = Math.round((performance.now() - hashBenchStart) * 1000);

  // Measure real active rooms and peers from in-memory store
  let activeRoomsCount = 0;
  let activePeersCount = 0;
  const now = Date.now();

  if (globalThis._muvlkRooms) {
    for (const [, peersMap] of globalThis._muvlkRooms.entries()) {
      if (peersMap && peersMap.size > 0) {
        let livePeers = 0;
        for (const [, meta] of peersMap.entries()) {
          if (meta.lastSeen && (now - meta.lastSeen) < 7200000) {
            livePeers++;
          }
        }
        if (livePeers > 0) {
          activeRoomsCount++;
          activePeersCount += livePeers;
        }
      }
    }
  }

  const mem = process.memoryUsage();
  const uptime = Math.floor(process.uptime());
  const responseTimeMs = Date.now() - startTime;

  return NextResponse.json({
    status: 'operational', // this server instance is responding to this request
    timestamp: new Date().toISOString(),
    deployment: 'single-instance self-hosted; no multi-region monitoring or historical uptime database',
    server: {
      uptimeSeconds: uptime,
      uptimeFormatted: `${Math.floor(uptime / 3600)}h ${Math.floor((uptime % 3600) / 60)}m ${uptime % 60}s`,
      heapUsedMB: Math.round(mem.heapUsed / 1024 / 1024 * 100) / 100,
      heapTotalMB: Math.round(mem.heapTotal / 1024 / 1024 * 100) / 100,
      rssMB: Math.round(mem.rss / 1024 / 1024 * 100) / 100,
      nodeVersion: process.version,
      platform: process.platform,
    },
    telemetry: {
      activeRooms: activeRoomsCount,
      activePeers: activePeersCount,
      totalSubscribers: globalThis._muvlkSubscribers.size,
      // Rough CPU gauge only — FNV-1a hash over 10k iterations, not real crypto.
      hashBenchmarkUs,
      apiLatencyMs: responseTimeMs,
    },
    services: [
      {
        id: 'rest_api',
        name: 'Muvlk REST API (this server instance)',
        status: 'Operational',
        detail: `Responded in ${Math.max(1, responseTimeMs)} ms this request`,
        description: 'Room lifecycle, signaling and status endpoints served by this Node process.',
      },
      {
        id: 'ephemeral_discovery',
        name: 'Ephemeral Peer Discovery (in-RAM presence registry)',
        status: 'Operational',
        detail: `${activeRoomsCount} active room(s) · ${activePeersCount} live peer(s)`,
        description: 'RAM-only presence heartbeat registry; nothing is persisted and it is cleared on restart.',
      },
      {
        id: 'blind_signaling',
        name: 'Content-Blind Encrypted Signaling',
        status: 'Operational',
        detail: 'Served by this instance',
        description: 'Signaling envelopes are brokered for rendezvous without inspecting message contents.',
      },
      {
        id: 'post_quantum_lattice',
        name: 'Post-Quantum Key Encapsulation (ML-KEM-768, FIPS 203)',
        status: 'Client capability',
        detail: 'Runs in the browser',
        description: 'Lattice-based key encapsulation performed client-side; not a server-monitored service.',
      },
      {
        id: 'layered_encryption',
        name: 'Layered Client-Side Encryption',
        status: 'Client capability',
        detail: 'Runs in the browser',
        description: 'Multi-stage key derivation and message encryption performed entirely on the client.',
      },
      {
        id: 'webrtc_mesh',
        name: 'WebRTC Mesh (peer-to-peer)',
        status: 'Client capability',
        detail: 'Established directly between peers',
        description: 'Peer-to-peer data and media sessions negotiated between clients; not routed through this server.',
      },
      {
        id: 'stun_turn',
        name: 'STUN / TURN (external relays)',
        status: 'Not monitored',
        detail: 'External dependency',
        description: 'NAT traversal via third-party STUN/TURN servers; their availability is not measured here. See the measured STUN RTT from your browser.',
      },
    ],
  }, {
    headers: {
      'Cache-Control': 'no-store, max-age=0',
      'Access-Control-Allow-Origin': '*',
    },
  });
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
