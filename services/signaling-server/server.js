// ============================================================
// MUVLK Signaling Server - Main Entry
// Self-hosted WebSocket signaling for WebRTC peer rendezvous.
//
// This server handles ONLY:
//   - Room rendezvous
//   - SDP/ICE forwarding (opaque ciphertext where encrypted)
//   - Peer presence
//   - Heartbeat
//   - TURN credential issuance
//
// It MUST NOT:
//   - Store chat messages
//   - Decrypt application payloads
//   - Decrypt chat or implement the V3 cryptographic protocol
//   - Act as a message relay after DataChannel establishment
// ============================================================

require('dotenv').config();

const http = require('node:http');
const { startSelfPing } = require('./selfPing.js');
const { WebSocketServer } = require('ws');
const { RoomManager } = require('./room.js');
const { IntegrationAuthority, IntegrationError, isIntegrationRoom, registryFromEnvironment } = require('./integration.js');
const { createIntegrationHttp, loopback } = require('./integrationHttp.js');
const { registryConfiguration, startRegistrySync } = require('./integrationRegistry.js');
const { generateTurnCredentials, TurnCredentialRateLimiter } = require('./turnCredentials.js');
const {
  validateMessageType,
  getSizeLimit,
  SIZE_LIMITS,
  RateLimiter,
  validateOrigin,
} = require('./auth.js');

// ---- Configuration ----
function createSignalingServer({ handleHttp, beforeClose = async () => {}, listen = true, signals = true } = {}) {
const config = {
  host: process.env.SIGNALING_HOST || (process.env.PORT || process.env.RENDER || process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1'),
  port: parseInt(process.env.PORT || process.env.SIGNALING_PORT || '8080', 10),
  allowedOrigins: (process.env.ALLOWED_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000,https://muvlk.vercel.app').split(',').map(s => s.trim()),
  maxRoomPeers: parseInt(process.env.MAX_ROOM_PEERS || '10', 10),
  roomTtlSeconds: parseInt(process.env.ROOM_TTL_SECONDS || '1800', 10),
  maxRoomsPerIp: parseInt(process.env.MAX_ROOMS_PER_IP || '20', 10),
  maxWsFrameBytes: parseInt(process.env.MAX_WS_FRAME_BYTES || '131072', 10),
  maxMessagesPerSecond: parseInt(process.env.RATE_LIMIT_MESSAGES_PER_SECOND || '60', 10),
  maxJoinsPerIpPerMinute: parseInt(process.env.MAX_JOINS_PER_IP_PER_MINUTE || '30', 10),
  turnHost: process.env.TURN_HOST || 'localhost',
  turnSharedSecret: process.env.TURN_SHARED_SECRET || '',
  turnCredentialTtl: parseInt(process.env.TURN_CREDENTIAL_TTL_SECONDS || '1800', 10),
  turnRealm: process.env.TURN_REALM || 'muvlk.local',
  rateLimitTurnPerSocket: parseInt(process.env.RATE_LIMIT_TURN_CREDENTIALS_PER_SOCKET || '5', 10),
  maxConnectionsPerIp: parseInt(process.env.MAX_CONNECTIONS_PER_IP || '50', 10),
  maxMalformedPerWindow: parseInt(process.env.MAX_MALFORMED_FRAMES_PER_WINDOW || '10', 10),
};
const rawPort = process.env.PORT || process.env.SIGNALING_PORT || '8080';
if (!/^\d+$/.test(rawPort) || !Number.isInteger(config.port) || config.port < 0 || config.port > 65535) throw new Error('Invalid signaling TCP port.');

// Validate TURN secret is not default
if (config.turnSharedSecret === 'CHANGE_ME_GENERATE_WITH_OPENSSL_RAND' || !config.turnSharedSecret) {
  console.warn('[WARN] TURN_SHARED_SECRET is not configured. TURN credential issuance will be disabled; peers on different networks may fail to connect.');
} else if (['localhost', '127.0.0.1', '::1'].includes(config.turnHost)) {
  console.warn('[WARN] TURN_HOST is a loopback address. Browsers on other devices cannot reach this relay; set TURN_HOST to the public TURN hostname.');
}

// ---- Services ----
const registry = process.env.MUVLK_INTEGRATION_ENABLED === '1' ? registryConfiguration(process.env) : null;
const applications = registry && !process.env.MUVLK_INTEGRATION_APPLICATIONS ? [] : registryFromEnvironment(process.env, Boolean(registry));
const integration = applications ? new IntegrationAuthority({ applications,
  limits: { devicesPerSession: Math.min(64, config.maxRoomPeers) }, disconnect: disconnectIntegration, allowEmpty: Boolean(registry) }) : null;
const integrationHttp = createIntegrationHttp(integration, { trustProxy: process.env.TRUST_PROXY === '1', production: process.env.NODE_ENV === 'production' });
const registrySync = registry ? startRegistrySync(integration, registry, applications) : null;
if (integration && process.env.NODE_ENV === 'production' && process.env.TRUST_PROXY !== '1') {
  console.warn('[Integration] TLS proxy forwarding is disabled. Behind Render TLS termination, configure TRUST_PROXY=1.');
}
const roomManager = new RoomManager({
  maxPeers: config.maxRoomPeers,
  roomTtlSeconds: config.roomTtlSeconds,
  maxRoomsPerIp: config.maxRoomsPerIp,
});

const rateLimiter = new RateLimiter({
  maxMessagesPerSecond: config.maxMessagesPerSecond,
  maxJoinsPerIpPerMinute: config.maxJoinsPerIpPerMinute,
  maxIceCandidatesPerPeer: 100,
});

const turnRateLimiter = new TurnCredentialRateLimiter({
  maxPerSocket: config.rateLimitTurnPerSocket,
  maxPerIpPerMinute: 10,
});

// ---- HTTP Server ----
const httpServer = http.createServer(async (req, res) => {
  try {
  if (handleHttp && await handleHttp(req, res)) return;
  if (await integrationHttp(req, res)) return;
  // Health endpoint
  if (req.method === 'GET' && req.url === '/healthz') {
    const stats = roomManager.getStats();
    // No sensitive data in health output
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({
      status: 'ok',
      uptime: process.uptime(),
      rooms: stats.activeRooms,
      connections: stats.activeSockets,
    }));
    return;
  }

  res.writeHead(404);
  res.end('Not Found');
  } catch {
    if (!res.headersSent) res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    if (!res.writableEnded) res.end('{"error":"Service unavailable"}');
  }
});
httpServer.requestTimeout = 10000;
httpServer.headersTimeout = 10000;
httpServer.maxConnections = 2048;

// ---- WebSocket Server ----
const wss = new WebSocketServer({
  server: httpServer,
  path: '/v1',
  maxPayload: config.maxWsFrameBytes,
  verifyClient: (info, cb) => {
    const origin = info.origin || info.req.headers.origin;
    if (!validateOrigin(origin, config.allowedOrigins) && !integration?.acceptsOrigin(origin)) {
      console.log('[Auth] Rejected connection origin.');
      cb(false, 403, 'Forbidden: Invalid origin');
      return;
    }

    // Discovery is public and rate-limited. Developer credentials belong only
    // on the HTTPS backend API, never in browser WebSocket URLs. Possession of
    // a demo/test prefix is not authentication; room payloads require E2EE.
    try {
      const url = new URL(info.req.url, `http://${info.req.headers.host || 'localhost'}`);
      const apiKey = url.searchParams.get('apiKey');

      if (apiKey?.startsWith('muvlk_sk_')) { cb(false, 400, 'Developer keys must not be sent to signaling'); return; }
      if (['token', 'integrationToken', 'authorization', 'secret'].some(key => url.searchParams.has(key))) { cb(false, 400, 'Credentials must not be sent in URLs'); return; }
      // Production TLS is terminated by a trusted, header-sanitizing proxy.
      const secure = info.req.socket.encrypted || (process.env.TRUST_PROXY === '1' && info.req.headers['x-forwarded-proto'] === 'https') ||
        (process.env.NODE_ENV !== 'production' && loopback(info.req.socket.remoteAddress));
      info.req.integrationSecure = Boolean(secure);
      if (integration && !validateOrigin(origin, config.allowedOrigins) && !secure) { cb(false, 426, 'Secure WebSocket required'); return; }
    } catch (e) {
      console.error('[Auth] Credential validation failed.');
      cb(false, 500, 'Internal Server Error');
      return;
    }

    cb(true);
  },
});

// Per-socket state
const socketState = new WeakMap(); // ws -> { ip, rendezvousId, peerId, lastPing, malformedCount, malformedResetAt }
const ipConnectionCounts = new Map(); // ip -> count

function getClientIp(req) {
  return (process.env.TRUST_PROXY === '1' ? req.headers['x-forwarded-for']?.split(',')[0]?.trim() : '') || req.socket.remoteAddress || 'unknown';
}

function trackIpConnect(ip) {
  const count = (ipConnectionCounts.get(ip) || 0) + 1;
  ipConnectionCounts.set(ip, count);
  return count;
}

function trackIpDisconnect(ip) {
  const count = (ipConnectionCounts.get(ip) || 1) - 1;
  if (count <= 0) ipConnectionCounts.delete(ip);
  else ipConnectionCounts.set(ip, count);
}

wss.on('connection', (ws, req) => {
  const clientIp = getClientIp(req);
  
  // Per-IP connection limit (section 14)
  const ipCount = trackIpConnect(clientIp);
  if (ipCount > config.maxConnectionsPerIp) {
    trackIpDisconnect(clientIp);
    ws.close(4429, 'Too many connections');
    return;
  }

  const state = { ip: clientIp, origin: req.headers.origin, integrationSecure: req.integrationSecure, pending: null, integration: false, rendezvousId: null, peerId: null, lastPing: Date.now(), malformedCount: 0, malformedResetAt: Date.now() + 60000 };
  socketState.set(ws, state);

  console.log('[WS] Connection opened.');

  ws.on('message', (rawData, isBinary) => {
    try {
      if (state.revoked) return;
      if (state.integration && !integration?.isActive(ws)) { disconnectIntegration(ws); return; }
      // Rate limit
      if (!rateLimiter.checkMessageRate(ws)) {
        sendError(ws, 'Rate limit exceeded');
        return;
      }

      if (isBinary) {
        // Binary message: encrypted signaling envelope
        // Forward as-is to target peer (server doesn't decrypt)
        handleBinaryMessage(ws, state, rawData);
        return;
      }

      // Text/JSON message
      const dataStr = rawData.toString();

      // Absolute size check (Correction #5)
      if (dataStr.length > SIZE_LIMITS.ABSOLUTE) {
        sendError(ws, 'Message exceeds absolute size limit');
        return;
      }

      const msg = JSON.parse(dataStr);
      if (!msg || !msg.type) {
        sendError(ws, 'Invalid message format');
        return;
      }

      // Validate message type (Correction #12)
      const typeCheck = validateMessageType(msg.type);
      if (!typeCheck.valid) {
        sendError(ws, typeCheck.reason);
        return;
      }

      // Per-type size check (Correction #5)
      const sizeLimit = getSizeLimit(msg.type);
      if (dataStr.length > sizeLimit) {
        sendError(ws, `Message type ${msg.type} exceeds size limit (${dataStr.length} > ${sizeLimit})`);
        return;
      }

      handleMessage(ws, state, msg, clientIp);
    } catch (err) {
      // Track malformed frames (section 14)
      const now = Date.now();
      if (now > state.malformedResetAt) {
        state.malformedCount = 0;
        state.malformedResetAt = now + 60000;
      }
      state.malformedCount++;
      if (state.malformedCount > config.maxMalformedPerWindow) {
        console.warn('[WS] Malformed connection terminated.');
        ws.terminate();
        return;
      }
      sendError(ws, 'Invalid message');
    }
  });

  ws.on('close', () => {
    integration?.detach(ws);
    state.pending = null;
    if (state.rendezvousId && state.peerId) {
      roomManager.leaveRoom(state.rendezvousId, state.peerId);
      rateLimiter.clearPeerIceCounts(state.rendezvousId, state.peerId);
    }
    trackIpDisconnect(clientIp);
    console.log('[WS] Connection closed.');
  });

  ws.on('error', (err) => {
    console.error('[WS] Socket error.');
  });
});

// ---- Message Handlers ----

function handleMessage(ws, state, msg, clientIp) {
  switch (msg.type) {
    case 'ROOM_JOIN':
      handleRoomJoin(ws, state, msg, clientIp);
      break;

    case 'ROOM_LEAVE':
      handleRoomLeave(ws, state, msg);
      break;

    case 'OFFER':
    case 'ANSWER':
    case 'ICE_CANDIDATE':
    case 'ICE_COMPLETE':
    case 'RENEGOTIATE':
    case 'ICE_RESTART':
      handleSignalingForward(ws, state, msg);
      break;

    case 'PING':
      handlePing(ws, state);
      break;

    case 'TURN_CREDENTIALS':
      handleTurnCredentialRequest(ws, state, clientIp);
      break;

    default:
      sendError(ws, `Unhandled message type: ${msg.type}`);
  }
}

function handleRoomJoin(ws, state, msg, clientIp) {
  if (!msg.rendezvousId || !msg.peerId) {
    sendError(ws, 'ROOM_JOIN requires rendezvousId and peerId');
    return;
  }

  // Rate limit joins
  if (!rateLimiter.checkJoinRate(clientIp)) {
    sendError(ws, 'Join rate limit exceeded');
    return;
  }

  let authorization = null;
  if (isIntegrationRoom(msg.rendezvousId) || msg.integration !== undefined) {
    try {
      if (!integration || !isIntegrationRoom(msg.rendezvousId) || !state.integrationSecure) throw new IntegrationError(403, 'Integration authorization failed.');
      if (!msg.integration || typeof msg.integration !== 'object' || Array.isArray(msg.integration) || Object.keys(msg.integration).some(key => !['token', 'signature'].includes(key))) throw new IntegrationError(403, 'Integration authorization failed.');
      authorization = integration.authorize(msg.integration.token, msg.rendezvousId, msg.peerId, state.origin);
      if (msg.integration.signature === undefined) {
        if (state.rendezvousId) throw new IntegrationError(403, 'Leave the current room before authenticating.');
        state.pending = integration.challenge(authorization, state.origin);
        sendJson(ws, { type: 'INTEGRATION_CHALLENGE', proof: state.pending.proof, expiresAt: state.pending.expiresAt });
        return;
      }
      const pending = state.pending;
      state.pending = null; // Socket-local, single-use challenge, including failed proofs.
      integration.verifyProof(authorization, pending, msg.integration.signature);
    } catch {
      state.pending = null;
      sendError(ws, 'Integration authorization failed.');
      return;
    }
  } else if (!validateOrigin(state.origin, config.allowedOrigins)) {
    sendError(ws, 'Standard room origin is not authorized.');
    return;
  }

  // Leave previous room if any
  if (state.rendezvousId && state.peerId) {
    roomManager.leaveRoom(state.rendezvousId, state.peerId);
    rateLimiter.clearPeerIceCounts(state.rendezvousId, state.peerId);
  }
  state.rendezvousId = null;
  state.peerId = null;
  state.pending = null;
  state.integration = false;
  integration?.detach(ws);

  if (authorization) {
    try { integration.attach(ws, authorization); }
    catch { sendError(ws, 'Integration authorization failed.'); return; }
  }

  const result = roomManager.joinRoom(msg.rendezvousId, msg.peerId, ws, clientIp);

  if (result.error) {
    integration?.detach(ws);
    sendError(ws, result.error);
    return;
  }
  state.rendezvousId = msg.rendezvousId;
  state.peerId = msg.peerId;
  state.integration = Boolean(authorization);

  // Send peer list to the joining peer
  sendJson(ws, {
    type: 'PEER_LIST',
    peers: result.peers,
  });

  // Notify existing peers about the new peer
  const notification = JSON.stringify({
    type: 'ROOM_JOIN',
    peerId: msg.peerId,
  });
  roomManager.broadcastToRoom(msg.rendezvousId, msg.peerId, notification);
}

function handleRoomLeave(ws, state, msg) {
  integration?.detach(ws);
  state.integration = false;
  state.pending = null;
  if (state.rendezvousId && state.peerId) {
    roomManager.leaveRoom(state.rendezvousId, state.peerId);
    rateLimiter.clearPeerIceCounts(state.rendezvousId, state.peerId);
    state.rendezvousId = null;
    state.peerId = null;
  }
}

function handleSignalingForward(ws, state, msg) {
  if (!integrationOperation(ws, state, 'signaling:send')) return;
  if (!state.rendezvousId || !state.peerId) {
    sendError(ws, 'Not in a room');
    return;
  }

  if (!msg.to && !msg.rendezvousId) {
    sendError(ws, 'Missing target peer');
    return;
  }

  // ICE candidate rate limit
  if (msg.type === 'ICE_CANDIDATE') {
    if (!rateLimiter.checkIceCandidateRate(state.rendezvousId, state.peerId)) {
      sendError(ws, 'ICE candidate rate limit exceeded');
      return;
    }
  }

  // Add sender info and forward
  const forwarded = JSON.stringify({
    ...msg,
    from: state.peerId,
  });

  if (state.integration && !integrationRecipientsActive(state, msg.to)) { sendError(ws, 'Target peer not found'); return; }

  if (msg.to) {
    // Targeted forward
    const sent = roomManager.forwardToPeer(state.rendezvousId, state.peerId, msg.to, forwarded);
    if (!sent) {
      sendError(ws, 'Target peer not found');
    }
  } else {
    // Broadcast to room
    roomManager.broadcastToRoom(state.rendezvousId, state.peerId, forwarded);
  }
}

// ---- Binary Signaling Envelope Routing (MZ-P3) ----
// Wire format (see src/lib/transport/signalingCrypto.js serializeSignalingEnvelope):
//   outerHeaderLen(2 BE) || outerHeader(122) || nonce(24) || ciphertext
// The 122-byte outer header is authenticated-but-cleartext AEAD AAD, so the
// server can read routing fields WITHOUT decrypting the payload. Header offsets
// (from buildOuterHeader): Sender[36..52), Recipient[52..68), MessageType[68..70).
const BIN_LEN_PREFIX = 2;
const BIN_HEADER_LEN = 122; // CANONICAL_AAD_LENGTH
const BIN_NONCE_LEN = 24;
const BIN_PEERID_LEN = 16;
const BIN_SENDER_OFF = BIN_LEN_PREFIX + 36; // 38
const BIN_RECIPIENT_OFF = BIN_LEN_PREFIX + 52; // 54
const BIN_MSGTYPE_OFF = BIN_LEN_PREFIX + 68; // 70
const BIN_MIN_LEN = BIN_LEN_PREFIX + BIN_HEADER_LEN + BIN_NONCE_LEN; // 148
const MSGTYPE_ICE_CANDIDATE = 6; // per buildOuterHeader typeMap

function handleBinaryMessage(ws, state, rawData) {
  if (!integrationOperation(ws, state, 'signaling:send')) return;
  if (!state.rendezvousId || !state.peerId) {
    return; // Not in a room: ignore binary
  }

  // Normalize to a single Buffer for header inspection (ws delivers a Buffer for
  // binary frames; guard the fragmented / typed-array cases defensively).
  let buf;
  if (Buffer.isBuffer(rawData)) buf = rawData;
  else if (Array.isArray(rawData)) buf = Buffer.concat(rawData);
  else buf = Buffer.from(rawData);

  // MZ-P3: targeted routing (was: broadcast to the whole room). The previous
  // implementation forwarded every encrypted envelope to ALL room peers, which
  // (a) delivered each peer's targeted OFFER/ANSWER/ICE to unintended peers,
  // breaking mesh signaling and spreading envelopes wider than necessary,
  // (b) bypassed the per-peer ICE-candidate rate limit the JSON path enforces,
  // and (c) never refreshed room activity, so a binary-only session could let
  // its own room TTL-expire underneath it. Binary signaling is ALWAYS targeted
  // (the client only sends OFFER/ANSWER/ICE via the encrypted binary path, each
  // with a recipient), so parse the cleartext outer header and forward ONLY to
  // the named recipient, failing closed on any malformed / non-canonical frame.
  if (buf.length < BIN_MIN_LEN) {
    sendError(ws, 'Malformed binary signaling envelope');
    return;
  }
  if (buf.readUInt16BE(0) !== BIN_HEADER_LEN) {
    // Only the canonical 122-byte signaling envelope is routable. Reject
    // anything else rather than broadcasting an unroutable blob.
    sendError(ws, 'Unsupported binary signaling envelope format');
    return;
  }

  // Anti-cross-wiring: the envelope's authenticated sender field MUST match the
  // peer identity this socket joined with. The header is AEAD AAD, so the server
  // cannot rewrite `from` the way it does on the JSON path; refusing envelopes
  // whose sender field disagrees with the authenticated socket is the closest
  // equivalent guarantee and prevents a peer from mislabeling its origin.
  const headerSenderHex = buf.toString('hex', BIN_SENDER_OFF, BIN_SENDER_OFF + BIN_PEERID_LEN);
  if (headerSenderHex !== state.peerId) {
    sendError(ws, 'Binary signaling envelope sender mismatch');
    return;
  }

  const recipientHex = buf.toString('hex', BIN_RECIPIENT_OFF, BIN_RECIPIENT_OFF + BIN_PEERID_LEN);
  if (state.integration && !integrationRecipientsActive(state, recipientHex)) { sendError(ws, 'Target peer not found'); return; }
  if (!recipientHex || recipientHex === state.peerId) {
    sendError(ws, 'Binary signaling envelope has no valid recipient');
    return;
  }

  // Apply the same per-peer ICE-candidate rate limit the JSON path enforces, so
  // binary ICE cannot bypass the cap.
  if (buf.readUInt16BE(BIN_MSGTYPE_OFF) === MSGTYPE_ICE_CANDIDATE) {
    if (!rateLimiter.checkIceCandidateRate(state.rendezvousId, state.peerId)) {
      sendError(ws, 'ICE candidate rate limit exceeded');
      return;
    }
  }

  // Forward the exact original bytes (the envelope is authenticated; any mutation
  // would break the AEAD tag). forwardToPeer also verifies room membership and
  // refreshes room activity.
  const sent = roomManager.forwardToPeer(state.rendezvousId, state.peerId, recipientHex, buf);
  if (!sent) {
    sendError(ws, 'Target peer not found');
  }
}

function handlePing(ws, state) {
  state.lastPing = Date.now();
  sendJson(ws, { type: 'PONG', timestamp: Date.now() });
}

function handleTurnCredentialRequest(ws, state, clientIp) {
  if (!integrationOperation(ws, state, 'turn:credentials')) return;
  if (!config.turnSharedSecret || config.turnSharedSecret === 'CHANGE_ME_GENERATE_WITH_OPENSSL_RAND') {
    sendError(ws, 'TURN credential service not configured');
    return;
  }

  if (!state.rendezvousId || !state.peerId) {
    sendError(ws, 'Must be in a room to request TURN credentials');
    return;
  }

  // Rate limit (Correction #8)
  const check = turnRateLimiter.checkAllowed(ws, clientIp);
  if (!check.allowed) {
    sendError(ws, check.reason);
    return;
  }

  const remaining = state.integration ? Math.floor((Math.min(integration.connections.get(ws).grant.expiresAt,
    integration.connections.get(ws).session.expiresAt) - Date.now()) / 1000) : config.turnCredentialTtl;
  if (remaining < 1) { sendError(ws, 'Integration access is expiring.'); return; }
  const credentials = generateTurnCredentials(
    config.turnHost,
    config.turnSharedSecret,
    Math.min(config.turnCredentialTtl, remaining),
    config.turnRealm,
    state.peerId
  );

  turnRateLimiter.recordIssuance(ws, clientIp);

  sendJson(ws, {
    type: 'TURN_CREDENTIALS',
    credentials,
  });
}

// ---- Helpers ----

function sendJson(ws, obj) {
  roomManager._send(ws, JSON.stringify(obj));
}

function sendError(ws, message) {
  sendJson(ws, { type: 'ERROR', message });
}

function integrationOperation(ws, state, operation) {
  if (!state.integration) return true;
  if (!integration?.isActive(ws)) { disconnectIntegration(ws); return false; }
  if (!integration.connections.get(ws).grant.operations.includes(operation)) { sendError(ws, 'Integration operation is not permitted.'); return false; }
  return true;
}

function integrationRecipientsActive(state, peerId) {
  const room = roomManager.rooms.get(state.rendezvousId);
  if (!room) return false;
  for (const [id, peer] of room.peers) if (id !== state.peerId && (!peerId || id === peerId) && !integration.isActive(peer.ws)) disconnectIntegration(peer.ws);
  return !peerId || room.hasPeer(peerId);
}

function disconnectIntegration(ws) {
  const state = socketState.get(ws);
  // Remove membership synchronously: do not wait for the closing handshake.
  if (state) {
    state.revoked = true;
    roomManager.removePeerBySocket(ws);
    if (state.rendezvousId && state.peerId) rateLimiter.clearPeerIceCounts(state.rendezvousId, state.peerId);
    state.rendezvousId = null;
    state.peerId = null;
    state.pending = null;
    state.integration = false;
  }
  integration?.detach(ws);
  sendJson(ws, { type: 'INTEGRATION_REVOKED', message: 'Integration access is no longer active.' });
  try { ws.close(4403, 'Integration access is no longer active.'); } catch {}
  const timer = setTimeout(() => { if (ws.readyState !== 3) ws.terminate(); }, 1000);
  timer.unref();
}

const integrationCleanup = integration ? setInterval(() => {
  integration.sweep();
  for (const ws of wss.clients) {
    const state = socketState.get(ws);
    if (state?.pending && Date.now() >= state.pending.expiresAt) state.pending = null;
  }
}, 1000) : null;
integrationCleanup?.unref();

// ---- Dead Socket Cleanup ----
const HEARTBEAT_TIMEOUT = 60000; // 60 seconds without ping
const heartbeatCleanup = setInterval(() => {
  wss.clients.forEach((ws) => {
    const state = socketState.get(ws);
    if (state && Date.now() - state.lastPing > HEARTBEAT_TIMEOUT) {
      console.log('[WS] Expired connection removed.');
      ws.terminate();
    }
  });
  turnRateLimiter.cleanup();
}, 30000);

// ---- Start Server ----
let stopSelfPing;
const startHealthPing = () => { stopSelfPing = startSelfPing(); };
httpServer.once('listening', startHealthPing);
if (listen) httpServer.listen(config.port, config.host, () => {
  console.log('============================================================');
  console.log('MUVLK SIGNALING SERVER');
  console.log(`Listening on ${config.host}:${httpServer.address().port}`);
  console.log(`WebSocket path: /v1`);
  console.log(`Allowed origins: ${config.allowedOrigins.join(', ')}`);
  console.log(`Max room peers: ${config.maxRoomPeers}`);
  console.log(`Room TTL: ${config.roomTtlSeconds}s`);
  console.log(`TURN host: ${config.turnHost}`);
  console.log(`TURN credentials: ${config.turnSharedSecret ? 'ENABLED' : 'DISABLED'}`);
  console.log('============================================================');
});

let closing;
async function close() {
  if (closing) return closing;
  closing = (async () => {
    httpServer.removeListener('listening', startHealthPing);
    stopSelfPing?.();
    clearInterval(heartbeatCleanup);
    if (integrationCleanup) clearInterval(integrationCleanup);
    await registrySync?.close();
    const httpClosed = new Promise(resolve => httpServer.close(resolve));
    httpServer.closeIdleConnections();
    for (const ws of wss.clients) ws.close(1001, 'Server restarting');
    const deadline = setTimeout(() => {
      for (const ws of wss.clients) ws.terminate();
      httpServer.closeAllConnections();
    }, 5000);
    deadline.unref();
    try { await beforeClose(); await httpClosed; }
    finally {
      clearTimeout(deadline);
      for (const ws of wss.clients) ws.terminate();
      wss.close(); roomManager.destroy(); rateLimiter.destroy(); integration?.destroy();
      process.removeListener('SIGINT', shutdown); process.removeListener('SIGTERM', shutdown);
    }
  })();
  return closing;
}
function shutdown() {
  const deadline = setTimeout(() => process.exit(1), 15000); deadline.unref();
  void close().then(() => { clearTimeout(deadline); }, () => { process.exitCode = 1; });
}
if (signals) { process.once('SIGTERM', shutdown); process.once('SIGINT', shutdown); }
return { httpServer, wss, roomManager, config, close };
}

module.exports = { createSignalingServer };
if (require.main === module) createSignalingServer();
