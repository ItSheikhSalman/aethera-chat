# MUVLK Signaling Server Deployment Guide

This guide covers deploying the standalone MUVLK WebSocket Signaling Server in production with TLS termination via Caddy.

---

## 1. Architecture Overview

```
Client (Browser)
   |
   | WSS / HTTPS (port 443)
   v
[Caddy Reverse Proxy] — Automatic TLS (Let's Encrypt)
   |
   | HTTP / WS (internal port 8080)
   v
[MUVLK Signaling Server] (Node.js 24 Alpine, non-root)
   - Ephemeral in-memory room rendezvous
   - Opaque encrypted envelope routing
   - Rate limiting & DOS defenses
   - Short-lived HMAC-SHA1 TURN credential minting
```

---

## 2. Prerequisites

- Linux host (Ubuntu 22.04 LTS / Debian 12 recommended)
- Docker & Docker Compose v2+ installed
- Public domain pointing to host IP (e.g. `signal.yourdomain.com`)
- Ports open: 80/TCP (ACME challenge), 443/TCP (WSS/HTTPS)

---

## 3. Configuration Steps

### 3.1 Clone & Prepare Directory Structure

```bash
mkdir -p /opt/muvlk-signaling
cd /opt/muvlk-signaling
# Copy services/signaling-server and infra/signaling files
```

### 3.2 Configure Environment Variables

Create `.env` file from `.env.example`:

```bash
cp services/signaling-server/.env.example services/signaling-server/.env
chmod 600 services/signaling-server/.env
```

Set production values in `.env`:

> The variable names below are the exact names read by `services/signaling-server/server.js`.
> Setting a differently-named variable has **no effect** — the server silently uses its
> built-in default. Cross-check against `services/signaling-server/.env.example`.

```env
SIGNALING_HOST=0.0.0.0
SIGNALING_PORT=8080

# CORS / Origin validation — MUST exactly match the frontend origin
# (scheme://host[:port], no path, no trailing slash). Comma-separate multiple
# origins. Never '*'. Exact-match only (see auth.js validateOrigin).
ALLOWED_ORIGINS=https://app.yourdomain.com

# TURN Credential configuration.
# TURN_SHARED_SECRET must be identical to coturn's static-auth-secret and is
# NEVER sent to clients. Generate with: openssl rand -hex 32
TURN_SHARED_SECRET=GENERATE_A_64_CHAR_RANDOM_HEX_SECRET_HERE
TURN_HOST=turn.yourdomain.com
TURN_REALM=turn.yourdomain.com
TURN_CREDENTIAL_TTL_SECONDS=1800

# Room / connection limits:
MAX_ROOM_PEERS=50
MAX_ROOMS_PER_IP=20
ROOM_TTL_SECONDS=1800
MAX_JOINS_PER_IP_PER_MINUTE=30

# WebSocket / rate limits:
MAX_WS_FRAME_BYTES=131072
RATE_LIMIT_MESSAGES_PER_SECOND=60
RATE_LIMIT_TURN_CREDENTIALS_PER_SOCKET=5
```

> **TURN client ports** (`3478` STUN/TURN, `5349` TURNS) are emitted by
> `turnCredentials.js` in the ICE `urls` list and are not separately
> configurable via environment; change them there and in coturn together if
> your deployment differs.

Generate secure secret:
```bash
openssl rand -hex 32
```

### 3.3 Configure Caddy

Edit `infra/signaling/caddy/Caddyfile.example` and set your domain `signal.yourdomain.com`.

---

## 4. Starting the Service

```bash
cd infra/signaling
docker compose up -d --build
```

Verify service is up:
```bash
curl -i https://signal.yourdomain.com/healthz
# Expected: HTTP/2 200 OK, {"status":"healthy","uptime":...}
```

---

## 5. Security & Privacy Guarantees

1. **Zero Message Logging**: The signaling server processes only opaque signaling envelopes (SDP and ICE candidates). Chat messages and media packets **never** traverse the signaling server.
2. **No Persistent State**: All room mappings and peer tables exist purely in RAM. When a socket closes, all associated presence entries are cleaned immediately.
3. **TURN Secret Segregation**: `TURN_SHARED_SECRET` is known only to the signaling server and coturn. It is never transmitted to clients.
4. **Session-Bound Credentials**: TURN credentials can only be requested by actively connected WebSocket peers in valid rooms.
