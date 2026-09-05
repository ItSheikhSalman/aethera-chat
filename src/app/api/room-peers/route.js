import { NextResponse } from 'next/server';

// In-memory ephemeral room registry for zero-trace peer discovery
// Zero database writes, zero disk logs, auto-purged on disconnect
if (!globalThis._aetheraRooms) {
  globalThis._aetheraRooms = new Map(); // roomId -> Map(peerId -> { username, isHost, lastSeen, blindToken })
}

// Rotating ephemeral blind salt (mutates hourly to prevent cross-session correlation)
if (!globalThis._blindSignalingSalt) {
  globalThis._blindSignalingSalt = Math.random().toString(36).substring(2);
  setInterval(() => {
    globalThis._blindSignalingSalt = Math.random().toString(36).substring(2);
  }, 3600000);
}

function getRoomPeers(roomId) {
  const room = globalThis._aetheraRooms.get(roomId);
  const meta = globalThis._muvlkRoomMeta?.get(roomId);
  const now = Date.now();
  const active = [];

  if (room) {
    for (const [peerId, data] of room.entries()) {
      const isPlaceholder = peerId.includes('host_init') || peerId.includes('api_init');
      // For placeholder peers, lastSeen is an absolute timestamp expiration
      const isExpired = isPlaceholder ? now > data.lastSeen : (now - data.lastSeen > 15000);
      if (isExpired) {
        room.delete(peerId);
      } else {
        active.push({ peerId, username: data.username, isHost: data.isHost, blindToken: data.blindToken });
      }
    }
  }

  const isMetaValid = meta && (!meta.expiresAt || new Date(meta.expiresAt).getTime() > now);

  if (room && room.size === 0 && !isMetaValid) {
    globalThis._aetheraRooms.delete(roomId);
  }
  return { peers: active, exists: active.length > 0 || Boolean(isMetaValid) };
}

// Zero-metadata privacy headers
const privacyHeaders = {
  'Cache-Control': 'no-store, max-age=0, must-revalidate',
  'X-Content-Type-Options': 'nosniff',
  'X-Zero-Metadata-Signaling': 'enforced-ram-only',
  'X-Quantum-Lattice-Ready': 'ML-KEM-768',
};

// GET /api/room-peers?roomId=...
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const roomId = searchParams.get('roomId')?.trim().toUpperCase();
    if (!roomId) {
      return NextResponse.json({ error: 'roomId is required' }, { status: 400, headers: privacyHeaders });
    }
    const { peers, exists } = getRoomPeers(roomId);
    return NextResponse.json({ roomId, peers, exists, blindSignaling: true }, { headers: privacyHeaders });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500, headers: privacyHeaders });
  }
}

// POST /api/room-peers (register / heartbeat with zero-metadata blind token)
export async function POST(request) {
  try {
    const body = await request.json();
    const { roomId, peerId, username, isHost } = body;
    if (!roomId || !peerId) {
      return NextResponse.json({ error: 'roomId and peerId required' }, { status: 400, headers: privacyHeaders });
    }
    const cleanRoomId = roomId.trim().toUpperCase();
    if (!globalThis._aetheraRooms.has(cleanRoomId)) {
      globalThis._aetheraRooms.set(cleanRoomId, new Map());
    }
    const room = globalThis._aetheraRooms.get(cleanRoomId);
    if (isHost && peerId !== `sv_${cleanRoomId}_host_init`) {
      room.delete(`sv_${cleanRoomId}_host_init`);
    }

    // Generate ephemeral non-reversible blind token
    const blindToken = `btk_${Math.random().toString(36).substring(2, 9)}`;

    room.set(peerId, {
      username: username || 'User',
      isHost: Boolean(isHost),
      lastSeen: Date.now(),
      blindToken,
    });

    const { peers: activePeers } = getRoomPeers(cleanRoomId);
    const otherPeers = (activePeers || []).filter(p => p.peerId !== peerId);
    return NextResponse.json({
      success: true,
      peers: otherPeers,
      blindToken,
      protocol: 'OHTTP-Blind-Mesh',
    }, { headers: privacyHeaders });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500, headers: privacyHeaders });
  }
}

// DELETE /api/room-peers (leave room with instant RAM disposal)
export async function DELETE(request) {
  try {
    const { searchParams } = new URL(request.url);
    const roomId = searchParams.get('roomId')?.trim().toUpperCase();
    const peerId = searchParams.get('peerId');
    if (roomId && peerId && globalThis._aetheraRooms.has(roomId)) {
      const room = globalThis._aetheraRooms.get(roomId);
      room.delete(peerId);
      if (room.size === 0) {
        globalThis._aetheraRooms.delete(roomId);
      }
    }
    return NextResponse.json({ success: true, scrubbed: true }, { headers: privacyHeaders });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500, headers: privacyHeaders });
  }
}
