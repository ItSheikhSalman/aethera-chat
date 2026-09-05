import { NextResponse } from 'next/server';

// In-memory room registry for instant peer discovery
if (!globalThis._aetheraRooms) {
  globalThis._aetheraRooms = new Map(); // roomId -> Map(peerId -> { username, isHost, lastSeen })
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
        active.push({ peerId, ...data });
      }
    }
  }

  const isMetaValid = meta && (!meta.expiresAt || new Date(meta.expiresAt).getTime() > now);

  if (room && room.size === 0 && !isMetaValid) {
    globalThis._aetheraRooms.delete(roomId);
  }
  return { peers: active, exists: active.length > 0 || Boolean(isMetaValid) };
}

// GET /api/room-peers?roomId=...
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const roomId = searchParams.get('roomId')?.trim().toUpperCase();
    if (!roomId) {
      return NextResponse.json({ error: 'roomId is required' }, { status: 400 });
    }
    const { peers, exists } = getRoomPeers(roomId);
    return NextResponse.json({ roomId, peers, exists });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// POST /api/room-peers (register / heartbeat)
export async function POST(request) {
  try {
    const body = await request.json();
    const { roomId, peerId, username, isHost } = body;
    if (!roomId || !peerId) {
      return NextResponse.json({ error: 'roomId and peerId required' }, { status: 400 });
    }
    const cleanRoomId = roomId.trim().toUpperCase();
    if (!globalThis._aetheraRooms.has(cleanRoomId)) {
      globalThis._aetheraRooms.set(cleanRoomId, new Map());
    }
    const room = globalThis._aetheraRooms.get(cleanRoomId);
    if (isHost && peerId !== `sv_${cleanRoomId}_host_init`) {
      room.delete(`sv_${cleanRoomId}_host_init`);
    }
    room.set(peerId, {
      username: username || 'User',
      isHost: Boolean(isHost),
      lastSeen: Date.now(),
    });

    const activePeers = getRoomPeers(cleanRoomId);
    const otherPeers = activePeers.filter(p => p.peerId !== peerId);
    return NextResponse.json({ success: true, peers: otherPeers });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// DELETE /api/room-peers (leave room)
export async function DELETE(request) {
  try {
    const { searchParams } = new URL(request.url);
    const roomId = searchParams.get('roomId')?.trim().toUpperCase();
    const peerId = searchParams.get('peerId');
    if (roomId && peerId && globalThis._aetheraRooms.has(roomId)) {
      globalThis._aetheraRooms.get(roomId).delete(peerId);
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
