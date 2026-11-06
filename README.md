# MUVLK

MUVLK (package name: `securevault-chat`) provides peer-to-peer encrypted chat and video/audio
calls, a developer workspace, and a standalone WhatsApp bot. Messages, files and media travel
between browsers using WebRTC. A signaling server helps peers connect; coturn provides a relay
when a direct path cannot be formed. Room access, OTPs, account billing, hashed API keys and
session revocations use encrypted local files for development and the shared PostgreSQL
backend on hosted deployments.

- **Tech stack:** Next.js 15.5.28 (App Router), React 18.3.1, native WebRTC, a standalone Node.js
  WebSocket signaling server, and a coturn TURN/STUN relay.
- **Cryptography:** hybrid post-quantum key establishment (X25519 + ML-KEM-768/1024, depending on the suite) via the
  [`@noble`](https://github.com/paulmillr/noble-curves) libraries, a continuous hybrid message
  ratchet, XChaCha20-Poly1305 for messages, and AES-256-GCM for files and per-frame media E2EE.

> This project performs its own internal testing only. Statements about security posture are
> self-assessments, not third-party certifications, and no independent audit has been completed.

## Key features

- End-to-end encrypted text chat, file transfer, and audio/video calls
- Per-frame media encryption over WebRTC (where the browser supports Insertable Streams)
- Screen sharing during calls
- Connection modes: Direct P2P, Relay-Only (hides your IP behind TURN, fails closed), LAN-Only
- Join by room code or invite, with passwords enforced on both paths
- Optional host approval (off by default), room locking and signed host moderation
- QR invites; legacy capability rooms also support invite rotation
- Disappearing / burn-after-read messages
- Call verification via a Short Authentication String (SAS)
- REST room API with authenticated developer keys and limited community provisioning
- WhatsApp number/OTP developer login, payment receipts and administrator plan approval
- Separate admin-only WhatsApp control panel in `services/whatsapp-bot`
- Embeddable via iframe

## Local Development quick start

The canonical checkout on this workstation is `D:\MuvlkSecrets\muvlk-call-ui`.
See [workspace layout and recovered history](docs/PROJECT_CONSOLIDATION.md) for
module locations, local configuration and the protected consolidation archives.

Install Node.js 22 or 24 LTS, open a terminal in this folder, and run:

```bash
npm run dev
```

The first run installs missing website, signaling and bot dependencies from their lockfiles;
internet access is needed for that installation. Later runs use the installed packages.
The launcher creates local settings once and starts all three services. Open the website
and WhatsApp panel URLs printed in the terminal (normally ports 3000 and 3001).
Occupied ports are handled automatically without stopping other projects.

The local bot panel password is in `.local/bot/admin-password.txt`; the terminal
prints its location. Configure your number and scan WhatsApp there. A fresh source copy
contains no logged-in WhatsApp account, provider keys, real payment details or production data.
WhatsApp requires internet and a real phone scan; relay-only calls require configured TURN.
Ctrl+C stops this launcher's services. `npm run dev -- --check` runs the local HTTP startup
checks and exits. See [portable setup](docs/PORTABLE_LOCAL_SETUP.md).

Local settings, encrypted account data and WhatsApp auth stay under `.local/`.
Older `data/` or bot settings folders are not imported automatically.

### Scripts

| Script | Command | Purpose |
|--------|---------|---------|
| `npm run dev` | `node scripts/dev-full.mjs` | Installs missing dependencies and runs website, signaling and local bot |
| `npm run signaling` | `node services/signaling-server/server.js` | Runs the signaling server on its own |
| `npm run bot` | `node services/whatsapp-bot/server.mjs` | Standalone bot and admin panel on :3001 |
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
