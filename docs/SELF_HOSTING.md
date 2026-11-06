# MUVLK Self-Hosting Guide

A working MUVLK deployment has three moving parts:

1. **The Next.js frontend** — the web app users load in their browser.
2. **The signaling server** (`services/signaling-server`) — a standalone Node.js WebSocket server that
   helps two browsers rendezvous and exchange SDP/ICE. It never sees plaintext, keys, or media.
3. **A coturn TURN/STUN server** — used for NAT traversal and required for **Relay-Only** mode.

All three are needed for reliable connectivity across real networks. See [ARCHITECTURE.md](ARCHITECTURE.md)
for how they fit together.

## Frontend environment variables

The frontend reads exactly the variables documented in the repository's `.env.example`, with source
line references. **A variable set under any other name has no effect.** Every `NEXT_PUBLIC_*` value is
inlined into the client bundle at build time and is therefore public — never put a secret in one.

Copy the template and edit it:

```bash
cp .env.example .env.local
```

| Variable | Read by | Required | Purpose |
|----------|---------|----------|---------|
| `NODE_ENV` | `src/middleware.js` | yes (prod) | `production` switches on the strict, nonce-based CSP and `upgrade-insecure-requests`. `next build`/`next start` set this automatically. |
| `NEXT_PUBLIC_SIGNALING_URL` | `src/lib/peer.js` | yes (prod) | Full `wss://` URL of the signaling server **including the `/v1` path**, e.g. `wss://signal.example.com/v1`. If unset, public pages use `wss://muvlk.onrender.com/v1`; Local Development loopback pages use their own host on port 8080. Self-hosted deployments must override this with their own service. |
| `NEXT_PUBLIC_MUVLK_SIGNALING_ORIGIN` | `src/middleware.js` | yes (prod) | The **origin only** (scheme://host[:port], no path, no trailing slash) of the signaling server, injected into the CSP `connect-src`. It **must equal the origin of `NEXT_PUBLIC_SIGNALING_URL`**, or the browser's CSP blocks the WebSocket and every connection silently fails. Example: URL `wss://signal.example.com/v1` → origin `wss://signal.example.com`. |
| `NEXT_PUBLIC_TURN_HOST` | `src/lib/transport/iceConfig.js` | yes (prod) | Hostname of your coturn server. ICE URLs are derived from it: `stun:<host>:3478`, `turn:<host>:3478?transport=udp`, `turns:<host>:5349?transport=tcp`. There is **no public STUN/TURN fallback** by design. |
| `NEXT_PUBLIC_STUN_URL` | `src/lib/transport/iceConfig.js` | optional | Explicit STUN URL override, e.g. `stun:turn.example.com:3478`. When unset, derived from `NEXT_PUBLIC_TURN_HOST`. |
| `NEXT_PUBLIC_TURN_URL` | `src/lib/transport/iceConfig.js` | optional | Explicit TURN URL override, e.g. `turns:turn.example.com:5349?transport=tcp`. When unset, derived from `NEXT_PUBLIC_TURN_HOST`. |

### Why the two signaling variables must agree

`NEXT_PUBLIC_SIGNALING_URL` tells the client where to open the WebSocket;
`NEXT_PUBLIC_MUVLK_SIGNALING_ORIGIN` tells the Content-Security-Policy which origin the browser is
allowed to connect to. If they disagree, the socket URL is valid but the CSP rejects it and connections
fail with no obvious error. Always set both, and make the origin exactly match the URL's origin.

The middleware also always allows the app's **own host** over `ws:`/`wss:`, so same-host signaling
(app and signaling behind one domain) works regardless of which variable is set.

### `NEXT_PUBLIC_TURN_HOST` and fail-closed relay

There is intentionally no third-party STUN/TURN (no Google STUN, no OpenRelay). If you do not configure
your own TURN, **Relay-Only mode fails closed** — it will not silently downgrade to a direct path. So
for Relay-Only to work at all, `NEXT_PUBLIC_TURN_HOST` (or the explicit URL overrides) must point at a
reachable coturn server, and the signaling server must be able to issue TURN credentials (below).

### Test-only variable

`MUVLK_ALLOW_TEST_SHAMIR` gates a test harness only and is never read by runtime code. Leave it unset
everywhere except when deliberately running that harness locally. It must not be set in production.

## Signaling server environment

The signaling server (`services/signaling-server/server.js`) loads a `.env` via `dotenv` and reads its
own variables (defaults shown). **These are server-side and are not `NEXT_PUBLIC_*`.** In particular,
`TURN_SHARED_SECRET` must never be exposed to the browser.

| Variable | Default | Purpose |
|----------|---------|---------|
| `SIGNALING_HOST` | `0.0.0.0` | Bind address. |
| `PORT` / `SIGNALING_PORT` | `8080` | Listen port. WebSocket path is `/v1`; health check is `GET /healthz`. |
| `ALLOWED_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000,https://muvlk.vercel.app` | Comma-separated allowlist of browser origins. Connections from other origins are rejected (`403`). Set this to your frontend's origin(s). |
| `MAX_ROOM_PEERS` | `10` | Max peers per rendezvous. |
| `ROOM_TTL_SECONDS` | `1800` | Room inactivity TTL. |
| `MAX_ROOMS_PER_IP` | `20` | Per-IP room cap. |
| `MAX_WS_FRAME_BYTES` | `131072` | Max WebSocket frame size. |
| `RATE_LIMIT_MESSAGES_PER_SECOND` | `60` | Per-socket message rate limit. |
| `MAX_JOINS_PER_IP_PER_MINUTE` | `30` | Per-IP join rate limit. |
| `MAX_CONNECTIONS_PER_IP` | `50` | Per-IP concurrent connection cap. |
| `MAX_MALFORMED_FRAMES_PER_WINDOW` | `10` | Malformed frames before a socket is terminated. |
| `TURN_HOST` | `localhost` | Hostname baked into issued TURN credentials. Point at your coturn. |
| `TURN_SHARED_SECRET` | *(empty)* | **Server-side only.** Shared secret for time-limited TURN credential generation (must match coturn's `static-auth-secret`). If unset or left at the `CHANGE_ME_...` placeholder, TURN credential issuance is disabled and a warning is logged. |
| `TURN_CREDENTIAL_TTL_SECONDS` | `1800` | Lifetime of issued TURN credentials. |
| `TURN_REALM` | `muvlk.local` | TURN realm, must match coturn's `realm`. |
| `RATE_LIMIT_TURN_CREDENTIALS_PER_SOCKET` | `5` | Per-socket TURN credential request cap. |

The server preserves WebSocket PING/PONG liveness and expires inactive sockets.
Public health self-pings are restored, independent of GitHub Actions. Render's
`RENDER_EXTERNAL_URL` enables an immediate `/healthz` request and one every
180000 ms while the server runs. `SELF_PING_URL` accepts an HTTPS origin or
full `/healthz` override; `SELF_PING_INTERVAL_MS` accepts 60000-600000 ms and
`SELF_PING_ENABLED=0` disables the loop. Without a public URL it stays off.
An internal timer cannot wake a sleeping instance. See `SIGNALING_HOSTING.md`.

Run it directly with:

```bash
npm run signaling        # node services/signaling-server/server.js
```

## coturn TURN/STUN server

MUVLK expects a self-hosted coturn reachable at your `NEXT_PUBLIC_TURN_HOST`, serving:

- `stun:<host>:3478`
- `turn:<host>:3478` (UDP and TCP)
- `turns:<host>:5349` (TLS/TCP)

coturn must be configured for **time-limited credentials** using the same shared secret the signaling
server holds. Key `turnserver.conf` settings to align:

- `use-auth-secret`
- `static-auth-secret=<the same value as the signaling server's TURN_SHARED_SECRET>`
- `realm=<the same value as the signaling server's TURN_REALM>`
- TLS certificate/key for `turns:` on 5349

The client requests short-lived TURN credentials from the signaling server after connecting (except in
LAN-Only mode); the signaling server generates them from `TURN_SHARED_SECRET`, and coturn validates
them against the same secret. If any of these three (frontend TURN host, signaling secret, coturn
secret/realm) are misaligned, relayed connections fail.

## Production checklist

- [ ] Frontend served over **HTTPS** (required for camera/microphone/screen and for `wss:`).
- [ ] `NODE_ENV=production` in the frontend runtime (set automatically by `next build`/`next start`).
- [ ] `NEXT_PUBLIC_SIGNALING_URL` points at your signaling server **including `/v1`**.
- [ ] `NEXT_PUBLIC_MUVLK_SIGNALING_ORIGIN` set to the **exact origin** of that URL.
- [ ] `NEXT_PUBLIC_TURN_HOST` (and/or the explicit STUN/TURN URL overrides) point at your coturn.
- [ ] Signaling server `ALLOWED_ORIGINS` includes your frontend origin(s) only.
- [ ] Signaling server `TURN_SHARED_SECRET` and `TURN_REALM` **match coturn** (`static-auth-secret`,
      `realm`), and the secret is not the placeholder.
- [ ] `TURN_SHARED_SECRET` exists **only** server-side; it is never a `NEXT_PUBLIC_*` variable.
- [ ] coturn reachable on 3478 (UDP/TCP) and 5349 (TLS), with a valid TLS certificate for `turns:`.
- [ ] Relay-Only verified end to end (it fails closed if TURN is unreachable — that is expected).
- [ ] Reverse proxy / load balancer forwards `Host` and `X-Forwarded-Proto` so room URLs are built
      with the correct scheme and host.
- [ ] `MUVLK_ALLOW_TEST_SHAMIR` **unset** in all production environments.

## Local development

`npm run dev` (which runs `scripts/dev-full.mjs`) starts both the signaling server (`:8080`) and the
Next.js dev server (`:3000`) together. No `.env` is required for a same-machine test: the client
defaults to `ws://localhost:8080/v1`, the signaling server allows `http://localhost:3000` by default,
and Direct mode connects over host candidates with no STUN/TURN needed.
