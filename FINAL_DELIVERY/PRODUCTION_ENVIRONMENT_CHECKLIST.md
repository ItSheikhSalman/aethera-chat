# MUVLK Protocol V3 — Production Environment Checklist

Complete every item **before** `DEPLOYMENT_RUNBOOK.md`. Items requiring an
owner-controlled value that cannot be produced from the codebase are marked
**[OWNER]**, **[INFRA]**, or **[DEVICE]** and correspond to release blockers.

---

## 1. Owner inputs & external prerequisites

- [ ] **[INFRA]** Linux host(s) provisioned for frontend, signaling, and TURN
      (TURN needs a public IPv4; a small 1 vCPU / 1 GB host suffices, scale
      bandwidth for concurrent media). *(Blocker G11)*
- [ ] **[INFRA]** Docker + Docker Compose v2 installed on signaling and TURN hosts.
- [ ] **[OWNER]** Domain + DNS control for `app.`, `signal.`, `turn.` subdomains.
- [ ] **[OWNER]** Production `security.txt` security-contact email/URL to publish at
      `/.well-known/security.txt`. *(Blocker G13 — not committed to the repo.)*
- [ ] **[DEVICE]** Apple hardware (Safari/iOS) for native WebRTC verification.
      *(Blocker G12.)*
- [ ] **[INFRA]** A second network / ISP (or equivalent) for cross-ISP / real-NAT
      relay traversal testing. *(Blocker G12.)*
- [ ] **[OWNER]** Independent third-party security auditor engaged. *(Blocker G10 —
      hand over `MUVLK_EXTERNAL_AUDIT_HANDOFF.md`.)*

---

## 2. DNS

- [ ] `app.example.com` A/AAAA → frontend host.
- [ ] `signal.example.com` A/AAAA → signaling host.
- [ ] `turn.example.com` A/AAAA → TURN host public IP.
- [ ] Propagation confirmed (`dig +short <host>` returns the expected IP) before
      requesting any certificate.

---

## 3. TLS

- [ ] Certificate for `signal.example.com` (Caddy automatic ACME, port 80 reachable).
- [ ] Certificate for `turn.example.com` (Let's Encrypt/Certbot) installed into
      coturn `certs/` (`fullchain.pem` 644, `privkey.pem` 600).
- [ ] Certificate for `app.example.com` at the frontend's TLS terminator.
- [ ] Auto-renewal configured (see `SECURITY_OPERATIONS_RUNBOOK.md`).

---

## 4. Secrets

- [ ] `TURN_SHARED_SECRET` generated with `openssl rand -hex 32`.
- [ ] Same secret set in **both** `services/signaling-server/.env`
      (`TURN_SHARED_SECRET`) and coturn `turnserver.conf` (`static-auth-secret`).
- [ ] Secret stored in an owner secret manager; **never** committed, **never**
      placed in any `NEXT_PUBLIC_*` variable.
- [ ] `.env` files are `chmod 600` and outside version control.

---

## 5. Frontend build-time environment (`.env` — baked at build)

> Every `NEXT_PUBLIC_*` value is inlined into the client bundle at build time and
> is public. Names below are the exact ones read by source; verify against
> [`../.env.example`](../.env.example).

- [ ] `NODE_ENV=production`
- [ ] `NEXT_PUBLIC_SIGNALING_URL=wss://signal.example.com/v1` (includes `/v1`).
- [ ] `NEXT_PUBLIC_MUVLK_SIGNALING_ORIGIN=wss://signal.example.com`
      — **exactly equals** the origin of `NEXT_PUBLIC_SIGNALING_URL` (CSP
      `connect-src` linkage; mismatch silently blocks the WebSocket).
- [ ] `NEXT_PUBLIC_TURN_HOST=turn.example.com`
- [ ] (Optional) `NEXT_PUBLIC_STUN_URL` / `NEXT_PUBLIC_TURN_URL` only if a
      non-default URL shape is needed.
- [ ] `MUVLK_ALLOW_TEST_SHAMIR` is **unset** (test-only; must never be set in prod).

---

## 6. Signaling server environment (`services/signaling-server/.env`)

- [ ] `SIGNALING_HOST=0.0.0.0`, `SIGNALING_PORT=8080`.
- [ ] `ALLOWED_ORIGINS=https://app.example.com` — exact match, no trailing slash,
      never `*` (comma-separate if multiple).
- [ ] `TURN_HOST`, `TURN_REALM` set to `turn.example.com`.
- [ ] `TURN_CREDENTIAL_TTL_SECONDS=1800`.
- [ ] Rate/limit values reviewed: `MAX_ROOM_PEERS`, `MAX_ROOMS_PER_IP`,
      `ROOM_TTL_SECONDS`, `MAX_JOINS_PER_IP_PER_MINUTE`, `MAX_WS_FRAME_BYTES`,
      `RATE_LIMIT_MESSAGES_PER_SECOND`, `RATE_LIMIT_TURN_CREDENTIALS_PER_SOCKET`.

---

## 7. Container supply chain

- [ ] `infra/signaling/Dockerfile` base pinned to
      `node:24.16.0-alpine@sha256:<resolved-digest>`.
- [ ] `infra/coturn/Dockerfile` base pinned to
      `coturn/coturn:4.6.2-alpine@sha256:<resolved-digest>`.
- [ ] Digests resolved with `docker buildx imagetools inspect` and recorded in
      `RELEASE_MANIFEST.json`. *(See `../MUVLK_SUPPLY_CHAIN_SECURITY.md` §5.2.)*
- [ ] `npm ci` used (not `npm install`) so the pinned lockfile is honored.
- [ ] `npm audit` re-confirmed Critical 0 / High 0 / 0 total on the deploy host.
- [ ] SBOM (`muvlk-sbom.cyclonedx.json`) SHA-256 matches
      `RELEASE_MANIFEST.json`.

---

## 8. Firewall

- [ ] Frontend host: 443/tcp in; 80/tcp only if its proxy does ACME.
- [ ] Signaling host: 443/tcp in, 80/tcp in (ACME); 8080 **not** publicly exposed.
- [ ] TURN host: 3478/udp, 3478/tcp, 5349/tcp, and the relay UDP port range
      (`min-port`–`max-port`) in. *(See `../infra/coturn/FIREWALL.md`.)*

---

## 9. Pre-public gates (must all hold before opening traffic)

- [ ] `curl https://signal.example.com/healthz` → 200.
- [ ] Live-origin CSP check: nonce-based, `strict-dynamic`, no `unsafe-inline` /
      `unsafe-eval`, 0 `script-src` violations across all routes.
- [ ] TURN allocation succeeds from a real client network.
- [ ] `RELAY_ONLY` confirmed fail-closed (no direct-path downgrade when TURN blocked).
- [ ] Blockers G10–G13 tracked and owned; **public launch remains gated on G10 & G11.**
