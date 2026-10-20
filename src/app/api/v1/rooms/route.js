import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { verifyKey } from '@/lib/server/apiKeys';
import { getPlan } from '@/lib/payments/plans';

// Initialize global room stores
if (!globalThis._muvlkRooms) {
  globalThis._muvlkRooms = new Map();
}
if (!globalThis._muvlkRoomMeta) {
  globalThis._muvlkRoomMeta = new Map(); // roomId -> { title, hasPassword, manageToken, createdAt, expiresAt, maxParticipants }
}

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // removed ambiguous characters O, 0, 1, I
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

// CORS headers for third-party API integration
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-api-key',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders });
}

// POST /api/v1/rooms — Create a secure P2P room programmatically
export async function POST(request) {
  try {
    const origin = request.headers.get('origin') || request.headers.get('host')
      ? `${request.headers.get('x-forwarded-proto') || 'https'}://${request.headers.get('host')}`
      : 'https://muvlk.vercel.app';

    const authHeader = request.headers.get('authorization') || request.headers.get('x-api-key') || '';
    // Real key verification against the issued-key store. A valid, active key
    // (issued via /api/v1/keys and paid for through billing) is genuinely
    // authenticated and gets its plan tier; anything else stays Community.
    const rawKey = authHeader.replace(/^Bearer\s+/i, '').trim();
    const keyRecord = rawKey ? await verifyKey(rawKey) : null;
    const keyVerified = Boolean(keyRecord);
    const credentialTier = keyRecord
      ? `${getPlan(keyRecord.plan)?.name || 'Developer'} (verified)`
      : 'Community (unauthenticated · self-hosted)';

    let body = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }

    const {
      title = 'Encrypted P2P Meeting',
      password = '',
      expiresInMinutes = 120,
      customCode = '',
      maxParticipants = 12,
      persistence = null,
    } = body;

    // Optional encrypted-archive binding. A developer may bind their X25519
    // archive PUBLIC key (+ optional https webhook) to the room so a room opened
    // by code self-configures sealed persistence. These are NOT secrets (a
    // public key + a URL), so keeping them in RAM is consistent with the
    // zero-knowledge model — MUVLK still never sees the secret key or any
    // plaintext, and stores no messages. Validate strictly, drop on any doubt.
    let persistPublicKey = '';
    let persistWebhook = '';
    if (persistence && typeof persistence === 'object') {
      const pk = typeof persistence.publicKey === 'string' ? persistence.publicKey.trim() : '';
      const wh = typeof persistence.webhookUrl === 'string' ? persistence.webhookUrl.trim() : '';
      // Public key must decode to exactly 32 bytes (X25519).
      if (pk) {
        try {
          const decoded = Buffer.from(pk, 'base64');
          if (decoded.length === 32) persistPublicKey = pk;
        } catch { /* invalid base64 → ignore */ }
      }
      // Webhook must be a syntactically valid https URL (opaque ciphertext only
      // is ever POSTed there; never plaintext).
      if (wh) {
        try {
          if (new URL(wh).protocol === 'https:') persistWebhook = wh;
        } catch { /* invalid URL → ignore */ }
      }
    }

    // Validate or generate room code
    let roomId = customCode ? customCode.trim().toUpperCase() : generateRoomCode();
    if (customCode && (!/^[A-Z0-9]{6}$/.test(roomId))) {
      return NextResponse.json(
        { error: 'customCode must be exactly 6 alphanumeric characters' },
        { status: 400, headers: corsHeaders }
      );
    }

    const now = Date.now();
    const expiresAt = now + (Number(expiresInMinutes) || 120) * 60 * 1000;

    // Register room in global store with an active placeholder so room verification passes
    if (!globalThis._muvlkRooms.has(roomId)) {
      globalThis._muvlkRooms.set(roomId, new Map());
    }
    const room = globalThis._muvlkRooms.get(roomId);
    room.set(`sv_${roomId}_host_init`, {
      username: title || 'Host',
      isHost: true,
      lastSeen: expiresAt,
    });

    // Management token: required to DELETE this room later. Without it, anyone
    // who can guess a 6-char code could close any room (unauthenticated DoS).
    const manageTokenBytes = new Uint8Array(24);
    crypto.getRandomValues(manageTokenBytes);
    const manageToken = Array.from(manageTokenBytes).map(b => b.toString(16).padStart(2, '0')).join('');

    // Save room metadata. We deliberately do NOT persist the room password:
    // it is never read back server-side (password admission is verified P2P,
    // client-side), so storing it would be needless plaintext-secret-at-rest —
    // against the zero-server-knowledge goal. We keep only a boolean flag.
    globalThis._muvlkRoomMeta.set(roomId, {
      title,
      hasPassword: Boolean(password),
      manageToken,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(expiresAt).toISOString(),
      maxParticipants: Math.min(Math.max(Number(maxParticipants) || 12, 2), 50),
      persistPublicKey, // non-secret X25519 archive public key (may be '')
      persistWebhook,   // non-secret https webhook URL (may be '')
    });

    // When archive persistence is bound, propagate the (non-secret) config into
    // the embed/iframe URLs so a room opened purely by code self-configures.
    const persistQuery = persistPublicKey
      ? `&persistKey=${encodeURIComponent(persistPublicKey)}${persistWebhook ? `&persistWebhook=${encodeURIComponent(persistWebhook)}` : ''}`
      : '';

    const hostUrl = `${origin}/chat/${roomId}?host=true`;
    const roomUrl = `${origin}/chat/${roomId}`;
    const embedUrl = `${origin}/chat/${roomId}?embed=true${persistQuery}`;

    // Generate high-resolution QR code
    let qrCode = '';
    try {
      qrCode = await QRCode.toDataURL(roomUrl, {
        width: 320,
        margin: 2,
        color: { dark: '#000000', light: '#ffffff' },
        errorCorrectionLevel: 'H',
      });
    } catch (qrErr) {
      console.error('API QR Generation error:', qrErr);
    }

    return NextResponse.json(
      {
        success: true,
        roomId,
        hostUrl,
        roomUrl,
        embedUrl,
        qrCode,
        title,
        authenticated: keyVerified,
        tier: credentialTier,
        manageToken, // keep this secret — required to DELETE the room
        hasPassword: Boolean(password),
        persistence: persistPublicKey
          ? { enabled: true, publicKey: persistPublicKey, webhookUrl: persistWebhook || null }
          : { enabled: false },
        createdAt: new Date(now).toISOString(),
        expiresAt: new Date(expiresAt).toISOString(),
        expiresInMinutes: Number(expiresInMinutes) || 120,
        iframeSnippet: `<iframe src="${embedUrl}" allow="camera; microphone; display-capture; autoplay" style="width:100%;height:650px;border:none;border-radius:16px;"></iframe>`,
      },
      { status: 201, headers: corsHeaders }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err.message || 'Internal Server Error' },
      { status: 500, headers: corsHeaders }
    );
  }
}

// GET /api/v1/rooms?roomId=... — Inspect room status and active peers
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const roomId = searchParams.get('roomId')?.trim().toUpperCase();

    if (!roomId) {
      return NextResponse.json(
        { error: 'roomId query parameter is required' },
        { status: 400, headers: corsHeaders }
      );
    }

    const room = globalThis._muvlkRooms.get(roomId);
    const meta = globalThis._muvlkRoomMeta.get(roomId) || null;

    if (!room && !meta) {
      return NextResponse.json(
        { exists: false, error: 'Room not found or expired' },
        { status: 404, headers: corsHeaders }
      );
    }

    const now = Date.now();
    const activePeers = [];
    if (room) {
      for (const [peerId, data] of room.entries()) {
        if (now - data.lastSeen <= 15000) {
          activePeers.push({
            peerId,
            username: data.username,
            isHost: data.isHost,
            lastSeen: new Date(data.lastSeen).toISOString(),
          });
        } else {
          room.delete(peerId);
        }
      }
    }

    const isExpired = meta?.expiresAt ? new Date(meta.expiresAt).getTime() < now : false;

    return NextResponse.json(
      {
        exists: true,
        roomId,
        active: activePeers.length > 0 && !isExpired,
        isExpired,
        participantCount: activePeers.length,
        peers: activePeers,
        metadata: meta
          ? {
            title: meta.title,
            hasPassword: meta.hasPassword,
            createdAt: meta.createdAt,
            expiresAt: meta.expiresAt,
            maxParticipants: meta.maxParticipants,
            persistence: meta.persistPublicKey
              ? { enabled: true, publicKey: meta.persistPublicKey, webhookUrl: meta.persistWebhook || null }
              : { enabled: false },
          }
          : null,
      },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err.message || 'Internal Server Error' },
      { status: 500, headers: corsHeaders }
    );
  }
}

// DELETE /api/v1/rooms?roomId=... — Programmatically close a room
export async function DELETE(request) {
  try {
    const { searchParams } = new URL(request.url);
    const roomId = searchParams.get('roomId')?.trim().toUpperCase();

    if (!roomId) {
      return NextResponse.json(
        { error: 'roomId query parameter is required' },
        { status: 400, headers: corsHeaders }
      );
    }

    // Require the management token issued at creation. Prevents anyone from
    // closing a room just by knowing/guessing its code.
    const provided = request.headers.get('x-manage-token') || searchParams.get('manageToken') || '';
    const meta = globalThis._muvlkRoomMeta.get(roomId);
    if (meta && meta.manageToken) {
      // Constant-time-ish comparison over equal-length strings.
      const a = provided;
      const b = meta.manageToken;
      let mismatch = a.length ^ b.length;
      for (let i = 0; i < Math.max(a.length, b.length); i++) {
        mismatch |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
      }
      if (mismatch !== 0) {
        return NextResponse.json(
          { error: 'Invalid or missing management token' },
          { status: 403, headers: corsHeaders }
        );
      }
    } else if (!meta) {
      return NextResponse.json(
        { error: 'Room not found' },
        { status: 404, headers: corsHeaders }
      );
    }

    if (globalThis._muvlkRooms.has(roomId)) {
      globalThis._muvlkRooms.delete(roomId);
    }
    globalThis._muvlkRoomMeta.delete(roomId);

    return NextResponse.json(
      { success: true, message: `Room ${roomId} has been deleted.` },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err.message || 'Internal Server Error' },
      { status: 500, headers: corsHeaders }
    );
  }
}
