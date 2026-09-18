# MUVLK Protocol V3

Post-quantum, end-to-end encrypted WebRTC chat. A Next.js (App Router) web client, a
standalone Node.js WebSocket **signaling** server, and a **coturn** STUN/TURN relay.
Media and messages travel peer-to-peer over encrypted WebRTC data channels; the
signaling server only brokers opaque, content-blind rendezvous envelopes and never
sees plaintext, keys, or media.

> **Release state: `AUDIT_READY_EXTERNAL_AUDIT_PENDING`.**
> All local engineering gates are green. This build is **not** authorized for
> production release: it still requires an independent external security audit and
> verification on live infrastructure. See
> [`MUVLK_FINAL_RELEASE_GATE.md`](MUVLK_FINAL_RELEASE_GATE.md) and
> [`FINAL_DELIVERY/`](FINAL_DELIVERY/).

---

## What this is (and is not)

- It **is** a hybrid post-quantum E2EE messaging/calling app: X25519 + ML-KEM-768
  hybrid key establishment, a Triple-Ratchet message layer, and AEAD content
  encryption (AES-256-GCM / XChaCha20-Poly1305).
- It **is not** "serverless" — it depends on a signaling server and a TURN relay.
  Media does not flow through them, but they are required infrastructure.
- It **does not** claim to hide all metadata. Like any WebRTC system, TURN relays
  and ISPs can observe IP addresses and connection timing.
- It uses **FIPS-standardized** algorithms (ML-KEM-768 is FIPS 203; AES-256-GCM is
  FIPS-approved) but is **not** FIPS 140-3 validated as a cryptographic module.
- All compliance/readiness statements in the app and docs are **self-assessments**,
  not third-party certifications. No independent audit has been completed.

Authoritative, defensible wording lives in
[`MUVLK_A_TO_Z_INDUSTRY_COMPARISON_CLAIM_SAFE.md`](MUVLK_A_TO_Z_INDUSTRY_COMPARISON_CLAIM_SAFE.md).

---

## Repository layout

```
.
├── src/                          Next.js 15 App Router frontend
│   ├── app/                      Routes: /, /chat, /chat/[roomId], /console, /docs, /status
│   ├── middleware.js             Per-request nonce Content-Security-Policy
│   └── lib/
│       ├── transport/            ICE config, RELAY_ONLY policy, peer transport
│       └── crypto/production/    Hybrid handshake, ratchet, vault, + test suites
├── services/
│   └── signaling-server/         Standalone Node WS signaling server (no framework)
├── infra/
│   ├── signaling/                Dockerfile + compose + Caddy TLS termination
│   └── coturn/                   Dockerfile + compose + turnserver.conf.example
├── FINAL_DELIVERY/               Deployment / operations / audit-handoff package
├── .env.example                  Frontend environment template (this file's vars)
└── MUVLK_*.md                    Protocol spec, threat models, registries, gate
```

---

## Prerequisites

| Tool | Verified version |
|------|------------------|
| Node.js | v24.16.0 |
| npm | 11.13.0 |
| Next.js | 15.5.25 (pinned) |
| React | 18.3.1 (pinned) |

Production infrastructure additionally requires a Linux host, Docker + Docker
Compose v2, a domain with DNS control, and TLS certificates (Let's Encrypt).

---

## Deployment & Local Development

### Vercel Deployment (GitHub + Vercel Only)
MUVLK deploys entirely to Vercel with **zero third-party signaling services**:
- **Next.js frontend** and **Vercel native WebSocket signaling** (`/api/signal`) run on Vercel Fluid Compute.
- WebRTC connects directly peer-to-peer between browsers with hybrid post-quantum encryption.
- Pushing to GitHub `main` branch automatically deploys the complete stack.

### Local development

```bash
# Single command starts the complete local stack (Next.js + local signaling server):
npm run dev                         # or: npm run dev:full

# Frontend:  http://localhost:3000
# Signaling: ws://localhost:8080/v1
```

For Next.js frontend only (without signaling):
```bash
npm run dev:next
```

The frontend reads exactly the variables documented in [`.env.example`](.env.example).
A variable set under any other name has no effect.

---

## Build

```bash
npm run build      # next build — all routes render dynamically (ƒ) to carry the CSP nonce
npm start          # next start
```

---

## Test & verify

```bash
# Focused security suite (package.json script)
npm run test:security

# Full local closure batch (crypto master, transport master, fuzz, syntax, SBOM)
node src/lib/crypto/production/run_all_suites.mjs
```

Current local verification status (re-run 2026-09-15 on the Next 15 tree):

| Gate | Result |
|------|--------|
| Crypto master | TOTAL FAILED **0** — 1800 Category-A security checks / 2033 Category-B benchmark iterations *(reported separately, never summed)* |
| Transport master | **210 / 0** |
| Adversarial fuzz | **18 targets / 3210 mutations / 0 failure outcomes** |
| Browser | **121 headless + 27 Chromium E2E** |
| Static-route CSP + hydration | **7/7 routes, 0 `script-src` violations** (headless Chromium) |
| `npm audit` | **Critical 0 / High 0 / Moderate 0 / Low 0 / Total 0** |
| `next build` | **PASS** |

---

## Security model (summary)

- **Hybrid PQ handshake:** X25519 + ML-KEM-768; a classical break alone does not
  compromise the session.
- **RELAY_ONLY is fail-closed:** if the TURN relay is unavailable, connections
  fail — they never silently downgrade to a direct path.
- **Content-blind signaling:** the server relays opaque encrypted envelopes and
  rejects application message types; no chat/media passes through it.
- **Strict production CSP:** per-request nonce, `strict-dynamic`, no
  `unsafe-inline`, no `unsafe-eval` (`src/middleware.js`).
- **No plaintext fallback:** an encryption failure aborts; it never sends plaintext.
- **Social recovery is disabled in production:**
  `RECOVERY_SHAMIR_STATUS = BLOCKED_PENDING_DEPENDENCY_VERIFICATION`. The rejected
  dependency is a `devDependency` only and is absent from the production bundle.

Full detail: [`MUVLK_THREAT_MODEL.md`](MUVLK_THREAT_MODEL.md),
[`MUVLK_INFRASTRUCTURE_THREAT_MODEL.md`](MUVLK_INFRASTRUCTURE_THREAT_MODEL.md),
[`MUVLK_NETWORK_PRIVACY_MODEL.md`](MUVLK_NETWORK_PRIVACY_MODEL.md),
[`MUVLK_PROTOCOL_V3_SPEC.md`](MUVLK_PROTOCOL_V3_SPEC.md).

---

## Deployment

Do not deploy from this README alone. Follow, in order:

1. [`FINAL_DELIVERY/PRODUCTION_ENVIRONMENT_CHECKLIST.md`](FINAL_DELIVERY/PRODUCTION_ENVIRONMENT_CHECKLIST.md)
2. [`FINAL_DELIVERY/DEPLOYMENT_RUNBOOK.md`](FINAL_DELIVERY/DEPLOYMENT_RUNBOOK.md)
3. [`infra/signaling/DEPLOYMENT.md`](infra/signaling/DEPLOYMENT.md) and
   [`infra/coturn/DEPLOYMENT.md`](infra/coturn/DEPLOYMENT.md)
4. [`FINAL_DELIVERY/SECURITY_OPERATIONS_RUNBOOK.md`](FINAL_DELIVERY/SECURITY_OPERATIONS_RUNBOOK.md)

---

## Outstanding external blockers

These cannot be satisfied from the codebase and gate production release:

| ID | Blocker | Category |
|----|---------|----------|
| G10 | Independent external security audit (EXT-AUD-001 open) | `INDEPENDENT_AUDIT_REQUIRED` |
| G11 | Live WSS signaling + coturn TURN deployed & verified | `INFRA_ACCESS_REQUIRED` |
| G12 | Cross-ISP / real-NAT relay + Safari native WebRTC testing | `INFRA_ACCESS_REQUIRED` + `DEVICE_ACCESS_REQUIRED` |
| G13 | `security.txt` published owner security contact | `OWNER_INPUT_REQUIRED` |

See [`MUVLK_EXTERNAL_AUDIT_HANDOFF.md`](MUVLK_EXTERNAL_AUDIT_HANDOFF.md).

---

## License & contact

The published security contact (`/.well-known/security.txt`) is an owner-provided
value and is intentionally **not** committed (blocker G13). Set it during
deployment per the operations runbook.
