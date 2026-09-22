# MUVLK

MUVLK (package name: `securevault-chat`) is a serverless-first, peer-to-peer, end-to-end-encrypted
chat and video/audio calling web app. Messages, files, and media travel browser-to-browser over
encrypted WebRTC data channels and media streams. There is no database and no third-party media
server: a lightweight signaling server only helps two browsers find each other, and a self-hosted
TURN/STUN relay is used only when a direct path cannot be formed.

- **Tech stack:** Next.js 15.5.25 (App Router), React 18.3.1, native WebRTC, a standalone Node.js
  WebSocket signaling server, and a coturn TURN/STUN relay.
- **Cryptography:** hybrid post-quantum key establishment (X25519 + ML-KEM-768) via the
  [`@noble`](https://github.com/paulmillr/noble-curves) libraries, a continuous hybrid message
  ratchet, XChaCha20-Poly1305 for messages, and AES-256-GCM for files and per-frame media E2EE.

> This project performs its own internal testing only. Statements about security posture are
> self-assessments, not third-party certifications, and no independent audit has been completed.

## Key features

- End-to-end encrypted text chat, file transfer, and audio/video calls
- Per-frame media encryption over WebRTC (where the browser supports Insertable Streams)
- Screen sharing during calls
- Connection modes: Direct P2P, Relay-Only (hides your IP behind TURN, fails closed), LAN-Only
- Room passwords, a host approval lobby, host moderation (kick, remote mute/camera-off)
- Rotatable invite links and QR invites
- Disappearing / burn-after-read messages
- Call verification via a Short Authentication String (SAS)
- An unauthenticated demo REST API to mint rooms, links, and QR codes programmatically
- Embeddable via iframe

## Quick start

```bash
npm install

# Start the full local stack (Next.js on :3000 + signaling server on :8080)
npm run dev
```

Then open http://localhost:3000.

### Scripts

| Script | Command | Purpose |
|--------|---------|---------|
| `npm run dev` | `node scripts/dev-full.mjs` | Runs Next.js **and** the local signaling server together |
| `npm run signaling` | `node services/signaling-server/server.js` | Runs the signaling server on its own |
| `npm run build` | `next build` | Production build |
| `npm start` | `next start` | Serve the production build |
| `npm run test:security` | crypto V3 suite | Cryptographic protocol tests |
| `npm run test:transport` | transport suite | Transport / WebRTC signaling tests |
| `npm run test:admission` | admission + rotation suite | Host-approval and secret-rotation tests |

Running `next dev` alone (`npm run dev:next`) starts only the frontend; without a signaling server
peers cannot rendezvous.

## Documentation

| Document | What's inside |
|----------|---------------|
| [docs/USER_GUIDE.md](docs/USER_GUIDE.md) | Using MUVLK: rooms, connection modes, invites, calls, privacy features |
| [docs/DEVELOPER_GUIDE.md](docs/DEVELOPER_GUIDE.md) | Embedding MUVLK, creating rooms via the API, linking users |
| [docs/API.md](docs/API.md) | Full REST reference for `/api/v1/rooms` |
| [docs/SELF_HOSTING.md](docs/SELF_HOSTING.md) | Deploying the frontend, signaling server, and coturn; environment variables |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How it works: WebRTC, signaling, Protocol V3 crypto, media E2EE |
| [docs/SECURITY.md](docs/SECURITY.md) | Security model and threat model |
