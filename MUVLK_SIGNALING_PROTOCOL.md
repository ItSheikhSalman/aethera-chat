# MUVLK Signaling Protocol Specification (v1.0)

## 1. Architecture Overview

The MUVLK Signaling Service is a standalone, high-performance, content-blind rendezvous server designed to coordinate native WebRTC peer connections without observing plaintext metadata or message content.

* **Implementation:** Node.js + `ws` (`services/signaling-server`)
* **Endpoint:** `WSS /v1`
* **Port:** 8080 (internal) / 443 (reverse proxied via Caddy/TLS)
* **Cryptographic Layer:** Symmetric envelope encryption using **XChaCha20-Poly1305** with **122-byte canonical binary outer-header AAD binding**.
* **Content-Blind Guarantee:** The signaling server inspects only outer routing envelopes (`RendezvousID`, `RecipientTransportID`, `SenderTransportID`, `MessageTypeCode`). All SDP offers, SDP answers, and ICE candidate payloads are sealed end-to-end between room participants using session keys derived from the room's secret. The server never observes plaintext SDP or candidates.

---

## 2. Cryptographic Key Derivation

Signaling encryption keys and rendezvous identifiers are derived using NIST-compliant HKDF and HMAC constructions over the room authorization secret.

### 2.1 Room Instance & Secret Requirements
* Room secrets must possess high entropy ($\ge 32$ bytes / 256 bits).
* The room instance identifier `RoomInstanceID` is a 128-bit CSPRNG hex string generated per room inception.

### 2.2 Derivation Formulas
1. **Rendezvous ID ($256\text{ bits} / 32\text{ bytes}$):**
   $$\text{RendezvousID} = \text{HMAC-SHA256}(\text{RoomAuthSecret}, \text{"muvlk-v3/rendezvous/v1"} \mathbin{\Vert} \text{RoomInstanceID})$$
   *Function:* Identifies the ephemeral room queue in the signaling server without revealing the room ID, password, or master cryptographic secret.

2. **Signaling Root ($256\text{ bits}$):**
   $$\text{SignalingRoot} = \text{HKDF-SHA256}(\text{IKM}=\text{RoomAuthSecret}, \text{Salt}=\text{RoomInstanceID}, \text{Info}=\text{"muvlk-v3/signaling/root/v1"}, \text{Len}=32)$$

3. **Per-Session Signaling Key ($256\text{ bits}$):**
   $$\text{SignalingSessionKey} = \text{HKDF-SHA256}(\text{IKM}=\text{SignalingRoot}, \text{Salt}=\text{SignalSessionID}, \text{Info}=\text{"muvlk-v3/signaling/session-key/v1"} \mathbin{\Vert} \text{SenderTransportID} \mathbin{\Vert} \text{RecipientTransportID}, \text{Len}=32)$$
   *Function:* Ephemeral symmetric key established per signaling reconnect session, ensuring forward secrecy across signaling reconnections.

---

## 3. Wire Framing & Canonical Binary AAD

Every signaling message passed over the WebSocket connection consists of a cleartext outer header and an encrypted payload.

### 3.1 Envelope Schema
```json
{
  "type": "SIGNAL_FRAME",
  "version": 1,
  "rendezvousId": "<64-char-hex>",
  "from": "<32-char-hex-transport-id>",
  "to": "<32-char-hex-transport-id>",
  "messageType": "OFFER",
  "sessionId": "<32-char-hex>",
  "noncePrefix": "<32-char-hex>",
  "seq": 0,
  "expiry": 1772870430000,
  "ciphertext": "<base64>",
  "nonce": "<48-char-hex>"
}
```

### 3.2 Canonical Binary Authenticated Additional Data (AAD)
To completely prevent field ambiguity, string delimiters, truncation, frame transplantation, or cross-room relay attacks, the outer header is serialized into an exact **122-byte fixed-width binary AAD** block before AEAD computation:

| Field | Type / Offset | Length | Description |
| :--- | :--- | :--- | :--- |
| `protocolVersion` | uint16 BE (0..1) | 2 bytes | Value: `0x0001` |
| `signalingVersion` | uint16 BE (2..3) | 2 bytes | Value: `0x0001` |
| `rendezvousId` | bytes (4..35) | 32 bytes | Ephemeral room identifier |
| `senderTransportPeerId` | bytes (36..51) | 16 bytes | Sender transport peer ID |
| `recipientTransportPeerId` | bytes (52..67) | 16 bytes | Recipient transport peer ID |
| `messageTypeCode` | uint16 BE (68..69) | 2 bytes | Fixed integer enum code |
| `signalSessionId` | bytes (70..85) | 16 bytes | Ephemeral session generation ID |
| `sessionNoncePrefix` | bytes (86..101) | 16 bytes | CSPRNG session nonce prefix |
| `sequenceNumber` | uint64 BE (102..109) | 8 bytes | Monotonic message counter |
| `expiry` | uint64 BE (110..117) | 8 bytes | Millisecond unix timestamp |
| `ciphertextLength` | uint32 BE (118..121) | 4 bytes | Byte count of payload ciphertext |

Total: **122 bytes**. Modifying any bit of any outer header field causes AEAD verification to fail, immediately aborting frame processing.

---

## 4. Replay Protection & Deterministic Nonce Validation

The signaling client implements a generation-tracked replay defense:
1. **Deterministic Nonce Construction ($192\text{ bits} / 24\text{ bytes}$):**
   $$\text{Nonce} = \text{sessionNoncePrefix (16 bytes)} \mathbin{\Vert} \text{sequenceNumber (8 bytes Big-Endian)}$$
   The decryptor independently reconstructs this nonce from the outer header and asserts exact bitwise equality against the wire nonce. Arbitrary or transplanted nonces are unconditionally rejected.
2. **Timestamp Window:** Frames with `expiry < Date.now()` are rejected immediately.
3. **Sliding Window:** A 1,024-entry sliding bitmask tracks received sequence numbers within the active generation, allowing out-of-order arrival while strictly rejecting duplicates.
4. **Generation Tracking:** Fresh `signalSessionId` and `sessionNoncePrefix` are negotiated per reconnection, separating sequence state.

---

## 5. Message Types & Routing Rules

| Type | Code | Direction | Description |
| :--- | :--- | :--- | :--- |
| `ROOM_JOIN` | 0x0001 | Client $\to$ Server | Request entry to rendezvous room with ephemeral `TransportPeerID` |
| `ROOM_LEAVE` | 0x0002 | Client $\to$ Server | Voluntary departure from room |
| `PEER_LIST` | 0x0003 | Server $\to$ Client | Active ephemeral transport peer IDs currently in room |
| `OFFER` | 0x0004 | Client $\to$ Peer | End-to-end encrypted WebRTC SDP offer |
| `ANSWER` | 0x0005 | Client $\to$ Peer | End-to-end encrypted WebRTC SDP answer |
| `ICE_CANDIDATE` | 0x0006 | Client $\to$ Peer | End-to-end encrypted ICE candidate |
| `ICE_COMPLETE` | 0x0007 | Client $\to$ Peer | End-of-candidates notification |
| `RENEGOTIATE` | 0x0008 | Client $\to$ Peer | Perfect negotiation re-negotiation trigger |
| `ICE_RESTART` | 0x0009 | Client $\to$ Peer | ICE connection restart trigger |
| `PING` / `PONG` | 0x000A / 0x000B | Bidirectional | Liveness heartbeat (15s interval, 10s timeout) |
| `ERROR` | 0x000C | Server $\to$ Client | Error notification |
| `TURN_CREDENTIALS` | 0x000D | Server $\to$ Client | Ephemeral REST TURN credential response |

### Strict Boundary Enforcement
The signaling service enforces transport-only routing. **Application chat messages, files, and crypto handshakes are strictly forbidden on the signaling channel** and cause immediate socket termination (`CloseCode: 1008 / POLICY_VIOLATION`).

---

## 6. Ephemeral TURN REST Credentials (RFC 8656 / RFC 8489)

To eliminate hardcoded credentials and prevent unauthorized third-party relay usage, the signaling server exposes an ephemeral TURN credential issuer conforming to RFC 8656 (obsoleting RFC 5766) and RFC 8489 (obsoleting RFC 5389):
* **Username:** `<timestamp + 1800>:<transportPeerId>`
* **Password:** `Base64(HMAC-SHA1(turnSharedSecret, username))`
* **TTL:** 1,800 seconds (30 minutes)
* **Rate Limits:** Maximum 5 credential issuances per WebSocket session, 20 per IP per hour. Only authenticated, active WebSocket sessions in a room may request TURN credentials.

