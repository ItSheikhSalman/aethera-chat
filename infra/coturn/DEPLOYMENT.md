# MUVLK Coturn (STUN/TURN) Deployment Guide

This guide describes deploying a production-grade, hardened STUN/TURN relay server using coturn.

---

## 1. Prerequisites

- Dedicated Linux server (1 vCPU, 1 GB RAM sufficient for small-to-medium deployment; scale network bandwidth for high concurrent media).
- Public IPv4 address (and IPv6 if desired).
- DNS records:
  - `turn.yourdomain.com` pointing to the public IP.
- Valid TLS certificates for `turn.yourdomain.com` (from Let's Encrypt / Certbot).

---

## 2. Directory Setup

```bash
mkdir -p /opt/muvlk-coturn/certs
cd /opt/muvlk-coturn
# Copy Dockerfile, docker-compose.yml, and turnserver.conf.example
```

---

## 3. Configuration

```bash
cp turnserver.conf.example turnserver.conf
chmod 600 turnserver.conf
```

Edit `turnserver.conf`:
1. `realm=turn.yourdomain.com`
2. `external-ip=<PUBLIC_IP>` (or `<PUBLIC_IP>/<PRIVATE_IP>` if behind 1:1 NAT).
3. `static-auth-secret=<SAME_SECRET_AS_IN_SIGNALING_SERVER>`
4. Copy fullchain.pem and privkey.pem into `/opt/muvlk-coturn/certs/`:
   ```bash
   cp /etc/letsencrypt/live/turn.yourdomain.com/fullchain.pem certs/
   cp /etc/letsencrypt/live/turn.yourdomain.com/privkey.pem certs/
   chmod 644 certs/fullchain.pem
   chmod 600 certs/privkey.pem
   ```

---

## 4. Launching with Docker Compose

```bash
docker compose up -d
docker compose logs -f
```

---

## 5. Verification

Test STUN binding and TURN relay allocation using `turnutils_uclient`:
```bash
# Test STUN
turnutils_uclient -s -u test -w test turn.yourdomain.com

# Test TURNS
turnutils_uclient -T -s -u test -w test turn.yourdomain.com
```

Or run the MUVLK transport verification suite (`test_turn_credentials.mjs`).
