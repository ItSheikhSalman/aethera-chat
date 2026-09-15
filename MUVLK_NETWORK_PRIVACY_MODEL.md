# MUVLK Network Privacy Model & Privacy Modes

## 1. Threat Landscape & Privacy Objectives

In standard WebRTC applications, direct peer-to-peer communication exposes each participant's public IP address to the other party via ICE host and server-reflexive (`srflx`) candidates. For users operating under hostile network surveillance or seeking anonymity, IP disclosure is unacceptable.

The MUVLK Network Privacy Model addresses this by providing configurable connection modes, identifier decoupling, and active candidate filtering.

---

## 2. Connection Modes

| Mode | ICE Policy | STUN/TURN Usage | IP Exposure Guarantee | Use Case |
| :--- | :--- | :--- | :--- | :--- |
| `DIRECT` | `all` | Self-hosted STUN + TURN | IP shared directly with peer; lowest latency | Trusted contacts, high-speed gaming/media |
| `RELAY_ONLY` | `relay` | Self-hosted TURN exclusively | **Counterparty IP Hidden**: Peer only observes TURN relay IP (TURN and signaling servers observe client IP unless Tor/VPN is used) | Anonymous rooms, public chat, high-threat environments |
| `MANUAL` | `all` | None (LAN) or STUN/TURN (optional) | User-controlled out-of-band signaling; zero signaling server infrastructure required | Out-of-band exchange, air-gapped / offline workflows |
| `LAN_ONLY` | `all` | **Zero STUN, Zero TURN** | Direct local IP exchange only; zero WAN traffic | Local isolated networks, offline air-gapped facilities |

---

## 3. Ephemeral Transport Identifier Decoupling

A critical privacy vulnerability in P2P applications is identity linkage across network sessions. MUVLK prevents this through triple-tier identifier separation:

1. **Persistent Cryptographic Identity:** `ML-DSA-87` public key and signed certificate fingerprint. Stored in client-side vault only; never sent over signaling unencrypted.
2. **Human Display Name:** Free-text display handle chosen by the user per room.
3. **Ephemeral Transport Peer ID (`TransportPeerID`):** A fresh 128-bit CSPRNG hex string generated per WebRTC transport instantiation:
   ```javascript
   this.localPeerId = Array.from(crypto.getRandomValues(new Uint8Array(16)))
     .map(b => b.toString(16).padStart(2, '0')).join('');
   ```

There is **zero mathematical correlation** between `TransportPeerID`, `RendezvousID`, and the user's persistent cryptographic keys or IP address. Reconnecting to a room yields an entirely new `TransportPeerID`.

---

## 4. RELAY_ONLY Mode Verification & Candidate Sanitization

When `RELAY_ONLY` is enabled:
1. `iceTransportPolicy` is set strictly to `'relay'`. The browser WebRTC engine is instructed to suppress all `host` and `srflx` candidate generation.
2. If TURN credentials cannot be acquired, connection initiation **fails closed** rather than falling back to direct STUN.
3. Outgoing SDP offers and answers are sanitized to strip any stray host or server-reflexive candidates.
4. Active connection diagnostics verify via `getStats()` that the active pair type is `relay`, and warns the user if candidate type deviates.

