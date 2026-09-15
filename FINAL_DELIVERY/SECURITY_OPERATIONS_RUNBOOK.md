# MUVLK Protocol V3 — Security Operations Runbook (Day-2)

Operational security procedures for a running MUVLK deployment. Pairs with
`DEPLOYMENT_RUNBOOK.md` (day-0/1) and
[`../MUVLK_INCIDENT_RESPONSE_RUNBOOK.md`](../MUVLK_INCIDENT_RESPONSE_RUNBOOK.md).

---

## 1. Secret rotation — `TURN_SHARED_SECRET`

The secret is shared by the signaling server and coturn and gates TURN credential
minting. Rotate on a schedule (e.g. quarterly) and immediately on suspected
exposure or operator offboarding.

```bash
NEW=$(openssl rand -hex 32)
```

1. Set `static-auth-secret=$NEW` in coturn `turnserver.conf`; reload coturn.
2. Set `TURN_SHARED_SECRET=$NEW` in `services/signaling-server/.env`; restart the
   signaling service.
3. **Order matters:** brief credential-mint failures occur if the two disagree.
   Rotate coturn first, then signaling, within a short window; existing media
   sessions already allocated continue until their TTL (1800s) expires.
4. Confirm a fresh client can allocate TURN after rotation.

Never place this secret in any `NEXT_PUBLIC_*` variable, the frontend build, or
version control.

---

## 2. TLS certificate renewal

| Endpoint | Mechanism | Check |
|----------|-----------|-------|
| `signal.example.com` | Caddy automatic ACME renewal | `docker compose logs caddy` shows renewals; `echo | openssl s_client -connect signal.example.com:443` expiry |
| `turn.example.com` | Certbot/Let's Encrypt renewal → copy into coturn `certs/` and restart coturn | coturn does **not** auto-reload certs; renewal hook must `cp` fresh `fullchain.pem`/`privkey.pem` and `docker compose restart` |
| `app.example.com` | Frontend proxy ACME | proxy logs / expiry check |

Add a renewal hook for coturn (Certbot `--deploy-hook`) that copies the renewed
files into `/opt/muvlk-coturn/certs/` (preserving 644/600 perms) and restarts the
container — otherwise coturn serves an expired cert until manual restart.

---

## 3. Host log rotation & retention

By design there is **no application message logging** — the signaling server
routes opaque envelopes and does not persist content. Operational logs
(access/health/error, container stdout) still accrue and must be rotated:

- Configure `logrotate` (or the container runtime's log driver, e.g.
  `--log-opt max-size=10m --log-opt max-file=5`) for signaling, coturn, and the
  frontend proxy.
- Keep retention short and privacy-preserving; avoid logging client IPs beyond
  what is operationally necessary, and document any retention in the privacy model.
- coturn: keep `verbose` off (not `Verbose`) in production to limit relay logging.
- Ship logs to an access-controlled store; never to a location that would capture
  signaling envelope contents.

---

## 4. Monitoring & alerting

| Signal | Source | Alert on |
|--------|--------|----------|
| Signaling health | `GET /healthz` | non-200 or timeout |
| TURN reachability | periodic `turnutils_uclient` allocation | allocation failure (RELAY_ONLY means users cannot connect) |
| Cert expiry | s_client / ACME logs | < 14 days remaining |
| Rate-limit hits | signaling logs | sustained spikes (possible abuse/DoS) |
| Container liveness | Docker healthcheck / orchestrator | restarts, OOM |
| `npm audit` on deployed lockfile | scheduled CI | any new Critical/High advisory |

Because RELAY_ONLY is fail-closed, **TURN availability is a hard dependency for
user connectivity** — alert on it at the same severity as the signaling server.

---

## 5. Patch & dependency management

- Re-run `npm audit` on a schedule; treat any Critical/High on production deps as
  an incident. The build is currently Critical 0 / High 0 / 0 total on the pinned
  lockfile (`next@15.5.25`).
- Rebuild container images to pick up base-image security updates; **re-resolve
  and re-pin** the `@sha256:` digests (`docker buildx imagetools inspect`) and
  update `RELEASE_MANIFEST.json`.
- Regenerate and re-validate the SBOM after any dependency change; keep its pinned
  SHA-256 in sync with `RELEASE_MANIFEST.json`.
- Keep `next`/`react` pinned; apply patch upgrades deliberately and re-run the full
  local closure batch before promoting.

---

## 6. `security.txt` (blocker G13)

Publish `/.well-known/security.txt` with the owner-provided security contact once
available (RFC 9116). This value is intentionally not in the repo:

```
Contact: mailto:security@example.com
Expires: <YYYY-MM-DDT00:00:00Z>
Preferred-Languages: en
Canonical: https://app.example.com/.well-known/security.txt
```

---

## 7. Incident response

Follow [`../MUVLK_INCIDENT_RESPONSE_RUNBOOK.md`](../MUVLK_INCIDENT_RESPONSE_RUNBOOK.md).
Fast levers specific to this architecture:

- **Suspected TURN secret compromise:** rotate per §1 immediately; existing
  allocations expire within the 1800s TTL.
- **Abuse / DoS:** tighten `MAX_ROOMS_PER_IP`, `MAX_JOINS_PER_IP_PER_MINUTE`,
  `RATE_LIMIT_*` in signaling `.env`; restart. Consider upstream rate limiting at
  Caddy.
- **Malicious origin:** confirm `ALLOWED_ORIGINS` is exact-match and does not
  include unintended origins; never `*`.
- **Compromised build:** roll back to the previous pinned image digest / frontend
  artifact (see `DEPLOYMENT_RUNBOOK.md` §6). No user data is stored, so blast
  radius is limited to in-flight sessions.
- **Never** disable the CSP, re-add `unsafe-inline`/`unsafe-eval`, downgrade
  RELAY_ONLY to DIRECT, or introduce a plaintext fallback as an "emergency fix" —
  these violate the standing security invariants.

---

## 8. Standing invariants (must never be weakened in operations)

1. No `default-room-secret`.
2. Social/Shamir recovery stays `BLOCKED_PENDING_DEPENDENCY_VERIFICATION` in prod.
3. RELAY_ONLY stays fail-closed; never silently downgrade to DIRECT.
4. Production CSP: per-request nonce, `strict-dynamic`, no `unsafe-inline`, no
   `unsafe-eval`, `frame-ancestors 'none'`.
5. No plaintext fallback on encryption failure.
6. No PeerJS dependency / cloud signaling.
7. No public Google/Cloudflare/OpenRelay ICE fallback.
8. No secret material in `NEXT_PUBLIC_*` or the client bundle.
