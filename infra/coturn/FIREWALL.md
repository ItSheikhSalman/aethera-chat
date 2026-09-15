# MUVLK Coturn Firewall Requirements

To ensure direct P2P fallback and relay connectivity for all network topologies (NAT, symmetric NAT, restrictive firewalls), the host running coturn must have the following ports open on its public firewall (e.g., AWS Security Group, UFW, iptables).

---

## Port Allocation Table

| Port / Range | Protocol | Direction | Description | Mandatory |
|---|---|---|---|---|
| **3478** | UDP | Inbound | STUN over UDP / TURN allocation | **Yes** |
| **3478** | TCP | Inbound | STUN / TURN over TCP fallback | **Yes** |
| **5349** | UDP | Inbound | TURNS (TURN over DTLS) | **Yes** |
| **5349** | TCP | Inbound | TURNS (TURN over TLS) | **Yes** |
| **49152–65535** | UDP | Inbound | Dynamic UDP relay port range | **Yes** |

---

## UFW Configuration (Ubuntu / Debian)

```bash
# Allow STUN/TURN basic ports
sudo ufw allow 3478/tcp
sudo ufw allow 3478/udp

# Allow secure TURNS ports
sudo ufw allow 5349/tcp
sudo ufw allow 5349/udp

# Allow dynamic UDP relay port range
sudo ufw allow 49152:65535/udp

# Reload rules
sudo ufw reload
sudo ufw status verbose
```

---

## AWS / GCP / Azure Security Group Notes

- In cloud environments, security group rules must explicitly allow UDP `49152-65535` from source `0.0.0.0/0`.
- Verify MTU fragmentation settings if hosting in virtualized VPCs (standard 1500 or jumbo frames).
