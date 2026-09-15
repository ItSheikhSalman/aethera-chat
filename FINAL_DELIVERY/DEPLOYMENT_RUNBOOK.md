# MUVLK Protocol V3 — Deployment Runbook

**Release state:** `AUDIT_READY_EXTERNAL_AUDIT_PENDING` — deploy to **staging** for
audit and live verification. Do not open to the public before blockers G10–G13 are
closed (see `FINAL_DELIVERY_README.md`).

Complete `PRODUCTION_ENVIRONMENT_CHECKLIST.md` first. Deploy order is
**TURN → signaling → frontend**, because each later stage depends on the earlier.

Placeholders: `app.example.com` (frontend), `signal.example.com` (signaling),
`turn.example.com` (TURN). Replace with your real domains throughout.

---

## 0. Topology

```
                        ┌──────────────────────────┐
  Browser  ── HTTPS ───▶│ Frontend host (Next.js)  │  app.example.com
     │                  └──────────────────────────┘
     │  WSS (443)
     ▼
┌──────────────────────────┐   HTTP/WS (127.0.0.1:8080)   ┌────────────────────────┐
│ Caddy (auto-TLS)         │ ───────────────────────────▶ │ Signaling server (Node)│
│ signal.example.com       │                              │ content-blind rendezvous│
└──────────────────────────┘                              └────────────────────────┘
                                                                     │ mints HMAC-SHA1
                                                                     │ TURN REST creds
  Browser ◀── media (SRTP/DTLS over TURN, fail-closed) ──▶ ┌────────────────────────┐
                                                           │ coturn  turn.example.com│
                                                           │ 3478 (STUN/TURN) 5349 T │
                                                           └────────────────────────┘
```

The `TURN_SHARED_SECRET` is identical on the signaling server and coturn, and is
**never** sent to the browser.

---

## 1. DNS (consolidated)

Create these records before requesting certificates:

| Host | Type | Value | Used by |
|------|------|-------|---------|
| `app.example.com` | A / AAAA | frontend host IP | web client |
| `signal.example.com` | A / AAAA | signaling host IP | WSS signaling |
| `turn.example.com` | A / AAAA | TURN host public IP | STUN/TURN/TURNS |

If coturn is behind 1:1 NAT, note both public and private IPs for
`external-ip=<PUBLIC>/<PRIVATE>`. Verify propagation (`dig +short <host>`) before
issuing TLS certificates — ACME HTTP-01 will fail otherwise.

---

## 2. TURN relay (coturn) — deploy first

Follow [`../infra/coturn/DEPLOYMENT.md`](../infra/coturn/DEPLOYMENT.md) and
[`../infra/coturn/FIREWALL.md`](../infra/coturn/FIREWALL.md). Summary:

```bash
mkdir -p /opt/muvlk-coturn/certs && cd /opt/muvlk-coturn
# copy infra/coturn Dockerfile, docker-compose.yml, turnserver.conf.example
cp turnserver.conf.example turnserver.conf && chmod 600 turnserver.conf
```

Edit `turnserver.conf`:
- `realm=turn.example.com`
- `external-ip=<PUBLIC_IP>` (or `<PUBLIC>/<PRIVATE>` behind NAT)
- `static-auth-secret=<TURN_SHARED_SECRET>`  ← **must equal** the signaling server's value
- Install TLS into `certs/` (`fullchain.pem` 644, `privkey.pem` 600).

**Base image digest pin (required before production):** replace the tag in
`infra/coturn/Dockerfile` with a resolved digest —
`coturn/coturn:4.6.2-alpine@sha256:<RESOLVE-AND-VERIFY-AT-DEPLOY>`
(resolve via `docker buildx imagetools inspect coturn/coturn:4.6.2-alpine`). See
`../MUVLK_SUPPLY_CHAIN_SECURITY.md` §5.2.

```bash
docker compose up -d && docker compose logs -f
# Verify STUN/TURN:
turnutils_uclient -s -u test -w test turn.example.com
turnutils_uclient -T -s -u test -w test turn.example.com
```

Firewall: open `3478/udp`, `3478/tcp`, `5349/tcp`, and the relay port range from
`turnserver.conf` (`min-port`–`max-port`).

---

## 3. Signaling server — deploy second

Follow [`../infra/signaling/DEPLOYMENT.md`](../infra/signaling/DEPLOYMENT.md).
Summary:

```bash
mkdir -p /opt/muvlk-signaling && cd /opt/muvlk-signaling
# copy services/signaling-server and infra/signaling files
cp services/signaling-server/.env.example services/signaling-server/.env
chmod 600 services/signaling-server/.env
```

Set production values in `services/signaling-server/.env` (names are the exact
ones read by `server.js`; any other name has no effect):

```env
SIGNALING_HOST=0.0.0.0
SIGNALING_PORT=8080
ALLOWED_ORIGINS=https://app.example.com          # exact origin, no path/slash, never '*'
TURN_SHARED_SECRET=<64-hex from: openssl rand -hex 32>   # == coturn static-auth-secret
TURN_HOST=turn.example.com
TURN_REALM=turn.example.com
TURN_CREDENTIAL_TTL_SECONDS=1800
MAX_ROOM_PEERS=50
MAX_ROOMS_PER_IP=20
ROOM_TTL_SECONDS=1800
MAX_JOINS_PER_IP_PER_MINUTE=30
MAX_WS_FRAME_BYTES=131072
RATE_LIMIT_MESSAGES_PER_SECOND=60
RATE_LIMIT_TURN_CREDENTIALS_PER_SOCKET=5
```

**Base image digest pin (required before production):** pin
`infra/signaling/Dockerfile` to `node:24.16.0-alpine@sha256:<RESOLVE-AND-VERIFY-AT-DEPLOY>`
(resolve via `docker buildx imagetools inspect node:24.16.0-alpine`).

Configure Caddy for `signal.example.com` (auto-TLS, terminates 443 → internal
8080), then:

```bash
cd infra/signaling && docker compose up -d --build
curl -i https://signal.example.com/healthz     # expect HTTP 200 {"status":"healthy",...}
```

---

## 4. Frontend — deploy last

The frontend must be built with the production environment variables inlined
(every `NEXT_PUBLIC_*` is baked at **build** time). Set them from
[`../.env.example`](../.env.example):

```bash
# On the build host / CI, with production env present:
export NODE_ENV=production
export NEXT_PUBLIC_SIGNALING_URL=wss://signal.example.com/v1
export NEXT_PUBLIC_MUVLK_SIGNALING_ORIGIN=wss://signal.example.com   # MUST equal the origin above
export NEXT_PUBLIC_TURN_HOST=turn.example.com
npm ci
npm run build
npm start        # or serve the standalone output behind your TLS-terminating proxy on app.example.com
```

**Critical CSP linkage:** `NEXT_PUBLIC_MUVLK_SIGNALING_ORIGIN` is injected into the
production CSP `connect-src`. If it does not exactly equal the origin of
`NEXT_PUBLIC_SIGNALING_URL`, the browser CSP will **block** the signaling
WebSocket and every connection fails silently. Verify both match before shipping.

---

## 5. Post-deploy verification (staging)

```bash
# CSP + hydration on the live origin (adapt the repo verifier or use browser devtools):
#   - script-src is nonce-based, strict-dynamic, no unsafe-inline / unsafe-eval
#   - 0 script-src violations across /, /chat, /console, /docs, /status, /chat/<id>
# Signaling reachability:
curl -i https://signal.example.com/healthz
# TURN allocation from a real client network (see G12 cross-ISP/real-NAT testing).
```

End-to-end cross-ISP / real-NAT relay traversal and Safari native WebRTC are
**blocker G12** (external infra + Apple hardware) and are not closable here.

---

## 6. Rollback

Frontend and both services are stateless (rooms are in-RAM only), so rollback is a
redeploy of the previous artifact — no data migration.

| Layer | Rollback |
|-------|----------|
| Frontend | Redeploy the previous build artifact / previous image tag. Because env is baked at build time, roll back to the artifact built with the known-good env. |
| Signaling | `docker compose down && docker compose up -d` on the prior image digest. In-RAM rooms are dropped by design; clients reconnect and re-establish. |
| coturn | Re-deploy prior config/image; restart drops active allocations (clients re-negotiate, fail-closed until TURN is back). |
| Secrets | If rolling back across a `TURN_SHARED_SECRET` rotation, restore the matching secret on **both** signaling and coturn together, or credential minting breaks. |

Keep the previous image digests and the previous `.env` (600-perm, off-repo)
recorded in your secret store so rollback is deterministic.

---

## 7. Backup & disaster recovery

There is **no application database** and **no persistent room state** — rooms,
peer tables, and keys exist only in client RAM and (transiently) in signaling-server
RAM. DR therefore covers *configuration and secrets*, not user data:

| Asset | Backup target | Recovery |
|-------|---------------|----------|
| `TURN_SHARED_SECRET` | Owner secret manager (encrypted, off-host) | Restore identically to signaling `.env` **and** coturn `static-auth-secret`. |
| TLS certs / keys | Re-issuable via ACME; back up account key | Re-request via Caddy/Certbot; DNS must resolve first. |
| Signaling `.env`, `turnserver.conf` | Encrypted config backup (600 perms) | Redeploy from backup; never commit to git. |
| Image digests | `RELEASE_MANIFEST.json` + registry | Redeploy pinned digests. |
| Frontend build env | CI secret store | Rebuild reproducibly. |

RPO for user data is not applicable (none stored). RTO is bounded by
infrastructure re-provisioning + DNS/TLS; target and rehearse it during staging.

---

## 8. Ports reference

| Service | Port | Proto | Exposure |
|---------|------|-------|----------|
| Frontend (via proxy) | 443 | TCP | public |
| Signaling (via Caddy) | 443 | TCP | public |
| Signaling (internal) | 8080 | TCP | localhost only |
| ACME challenge | 80 | TCP | public (signaling host) |
| coturn STUN/TURN | 3478 | UDP+TCP | public |
| coturn TURNS | 5349 | TCP | public |
| coturn relay range | per `turnserver.conf` | UDP | public |
