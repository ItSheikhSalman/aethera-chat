# MUVLK STUN/TURN Infrastructure & Deployment Guide

## 1. Overview & Operational Model

MUVLK requires fully self-hosted, sovereign STUN and TURN relay infrastructure to achieve zero reliance on commercial services (Google STUN, Cloudflare STUN, OpenRelay, etc.).

* **Server Software:** `coturn` ($\ge 4.6$)
* **Location:** `infra/coturn/`
* **Network Role:** Facilitate NAT traversal (STUN) and guarantee connection establishment behind symmetric NATs or corporate firewalls (TURN/TURNS).
* **Privacy Posture:** Ephemeral REST credentials; strict anti-abuse rules preventing relay traffic to private LANs or loopback addresses.

---

## 2. Firewall Requirements & Port Allocation

The following network rules must be configured on the coturn host firewall:

| Port / Protocol | Direction | Service | Purpose |
| :--- | :--- | :--- | :--- |
| `3478 UDP / TCP` | Inbound | STUN / TURN | Standard cleartext STUN binding & TURN allocation |
| `5349 UDP / TCP` | Inbound | STUNS / TURNS | TLS/DTLS-encrypted TURN allocation |
| `49152–65535 UDP` | Inbound / Outbound | Relay Dynamic Ports | Ephemeral media & data relay ports |
| `80 / 443 TCP` | Inbound | Reverse Proxy (Caddy) | TLS certificate acquisition (Let's Encrypt) |

---

## 3. Hardened `turnserver.conf` Configuration

```ini
# Listening Ports
listening-port=3478
tls-listening-port=5349

# Realm & Server Name
realm=turn.muvlk.internal
server-name=muvlk-turn

# Ephemeral REST Authentication (RFC 8656, obsoleting RFC 5766)
use-auth-secret
static-auth-secret=REPLACE_WITH_SECURE_RANDOM_256BIT_SECRET

# Ephemeral Relay Port Range
min-port=49152
max-port=65535

# Fingerprint & Security Options
fingerprint
no-tcp-relay
stale-nonce=600

# TLS / DTLS Certificates
cert=/etc/coturn/certs/cert.pem
pkey=/etc/coturn/certs/privkey.pem

# Anti-Abuse & SSRF Prevention: DENY ALL PRIVATE/RESERVED SUBNETS
# IPv4
denied-peer-ip=0.0.0.0-0.255.255.255
denied-peer-ip=10.0.0.0-10.255.255.255
denied-peer-ip=100.64.0.0-100.127.255.255
denied-peer-ip=127.0.0.0-127.255.255.255
denied-peer-ip=169.254.0.0-169.254.255.255
denied-peer-ip=172.16.0.0-172.31.255.255
denied-peer-ip=192.0.0.0-192.0.0.255
denied-peer-ip=192.0.2.0-192.0.2.255
denied-peer-ip=192.88.99.0-192.88.99.255
denied-peer-ip=192.168.0.0-192.168.255.255
denied-peer-ip=198.18.0.0-198.19.255.255
denied-peer-ip=198.51.100.0-198.51.100.255
denied-peer-ip=203.0.113.0-203.0.113.255
denied-peer-ip=224.0.0.0-239.255.255.255
denied-peer-ip=240.0.0.0-255.255.255.255
# IPv6
denied-peer-ip=::1
denied-peer-ip=::ffff:0:0-::ffff:ffff:ffff
denied-peer-ip=2001:10::-2001:1f:ffff:ffff:ffff:ffff:ffff:ffff
denied-peer-ip=2001:db8::-2001:db8:ffff:ffff:ffff:ffff:ffff:ffff
denied-peer-ip=fc00::-fdff:ffff:ffff:ffff:ffff:ffff:ffff:ffff
denied-peer-ip=fe80::-febf:ffff:ffff:ffff:ffff:ffff:ffff:ffff
denied-peer-ip=ff00::-ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff

# Quotas & Rate Limits
user-quota=10
total-quota=2000
bps-capacity=0
```

---

## 4. Docker Compose Deployment

The provided Compose configuration (`infra/coturn/docker-compose.yml`) deploys Coturn with host networking for maximum UDP throughput:

```yaml
version: '3.8'

services:
  coturn:
    image: coturn/coturn:4.6.2-alpine
    container_name: muvlk-coturn
    restart: unless-stopped
    network_mode: host
    volumes:
      - ./turnserver.conf:/etc/coturn/turnserver.conf:ro
      - ./certs:/etc/coturn/certs:ro
    environment:
      - DETECT_EXTERNAL_IP=yes
```

---

## 5. Client Integration & Verification

Clients obtain short-lived credentials via the MUVLK signaling service (`REQUEST_TURN`). Verification can be performed via the included test suite:
```bash
node src/lib/transport/tests/test_turn_credentials.mjs
```
All credentials strictly enforce 1-hour expiration and cryptographic signature matching the shared auth secret.
