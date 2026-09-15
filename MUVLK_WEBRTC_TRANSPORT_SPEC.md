# MUVLK Native WebRTC Transport Specification

## 1. Scope & Architecture

`NativeWebRTCTransport` provides direct, low-latency, secure peer-to-peer data and media transport utilizing browser-native `RTCPeerConnection` and `RTCDataChannel`. It replaces all third-party libraries (specifically `peerjs`) and operates independently of application cryptography.

```
+-------------------------------------------------------------+
|             Application Layer (MUVLK UI / Chat)             |
+-------------------------------------------------------------+
|       Crypto Layer (V3 Handshake, Triple Ratchet, ML-KEM)   |
+-------------------------------------------------------------+
|    NativeWebRTCTransport (Binary Framing, Flow Control)     |
+-------------------------------------------------------------+
|    RTCDataChannel (SCTP/DTLS)    |     Media Tracks (SRTP)  |
+-------------------------------------------------------------+
```

---

## 2. Separation of Concerns: TransportState vs CryptoState

Transport connectivity is strictly decoupled from cryptographic security state:

### 2.1 Transport State (`TransportState`)
Reflects physical ICE and DataChannel connectivity:
* `IDLE`: No connection initiated.
* `CONNECTING`: ICE candidate gathering and SDP exchange in progress.
* `CONNECTED`: DataChannel is open and responsive.
* `RECONNECTING`: Transient network loss; ICE restart in progress.
* `CLOSED`: Connection terminated.
* `FAILED`: Unrecoverable ICE failure.

### 2.2 Crypto State (`CryptoState`)
Reflects cryptographic verification and key derivation:
* `NONE`: Unauthenticated transport.
* `TRANSPORT_CONNECTED`: DataChannel open, zero cryptographic guarantees.
* `CRYPTO_HANDSHAKE_INITIATED`: Ephemeral X25519 / ML-KEM exchange in progress.
* `CRYPTO_HANDSHAKE_COMPLETE`: Session root derived, identity verification pending.
* `TRIPLE_RATCHET_ACTIVE`: End-to-end forward secrecy and post-compromise security active.
* `SAS_VERIFIED`: Out-of-band short authentication string verified by user.

> **Resilience Invariant:** During transient transport drops (`RECONNECTING`), the crypto state remains `TRIPLE_RATCHET_ACTIVE`. Ratchet chain states are NEVER destroyed or downgraded by network interruptions.

---

## 3. W3C Perfect Negotiation Protocol

To eliminate SDP collision and glare in mesh topologies, `NativeWebRTCTransport` implements the standardized W3C Perfect Negotiation pattern:

1. **Role Assignment:**
   * Initiator/Responder roles are determined dynamically via lexicographic comparison of the 128-bit ephemeral `TransportPeerID`s:
     * $\text{localPeerId} < \text{remotePeerId} \implies \text{IMPOLITE}$
     * $\text{localPeerId} > \text{remotePeerId} \implies \text{POLITE}$
2. **Offer Collisions:**
   * When an offer is received while `makingOffer` is true:
     * **Polite Peer:** Rolls back its local offer (`setLocalDescription({ type: 'rollback' })`) and accepts the incoming remote offer.
     * **Impolite Peer:** Ignores the incoming remote offer and maintains its local offer.

---

## 4. Binary Framing Format (V2: 34-Byte Header)

All data channel payloads are wrapped in a 34-byte binary header followed by raw payload bytes:

```
 0                   1                   2                   3
 0 1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6 7 8 9 0 1
+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+
|    Version    |   FrameType   |                               |
+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+                               +
|                    TransportSessionID (16 bytes)              |
|                               +-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+
|                               |                               |
+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+                               +
|                       FrameID (uint64 BE)                     |
|                               +-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+
|                               |          Chunk Index          |
+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+
|          Total Chunks         |         Payload Length        |
+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+
|       Payload Length          |                               |
+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+                               +
|                       Payload Data ...                        |
+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+
```

| Field | Offset | Type | Description |
| :--- | :--- | :--- | :--- |
| `Version` | 0 | uint8 | Protocol framing version (`2`) |
| `FrameType` | 1 | uint8 | Enum: `CONTROL` (1), `CHAT_ENVELOPE` (2), `FILE_CHUNK` (3), `MEDIA_SIGNAL` (4), `ACK` (5), `KEEPALIVE` (6) |
| `TransportSessionID` | 2–17 | bytes (16B) | Unique session identifier binding reassembly to active connection |
| `FrameID` | 18–25 | uint64 (BE) | Monotonic identifier for the logical frame |
| `ChunkIndex` | 26–27 | uint16 (BE) | Index of this chunk (0-indexed) |
| `TotalChunks` | 28–29 | uint16 (BE) | Total chunks comprising the full frame |
| `PayloadLength` | 30–33 | uint32 (BE) | Byte length of following payload data |

*Note: Backward-compatible decoding of V1 (14-byte header with uint32 FrameID) is supported by checking `Version === 1`.*

---

## 5. Flow Control, SCTP Sizing & Reassembly DoS Controls

1. **Dynamic Chunk Sizing:** Payloads are split dynamically using `min(16 KiB, pc.sctp.maxMessageSize)` to respect underlying SCTP buffers while avoiding fragmentation.
2. **Buffer Monitoring:**
   * High Watermark: $1\text{ MiB}$ (`1048576 bytes`). If `bufferedAmount` exceeds this threshold, outgoing writes pause.
   * Low Watermark: $256\text{ KiB}$ (`262144 bytes`). Writes resume when `bufferedamountlow` triggers.
3. **Deduplication:** A bounded ring buffer of 10,000 entries tracks `(TransportSessionID:FrameID:ChunkIndex)` to discard duplicate deliveries.
4. **Strict Reassembly DoS Boundaries:**
   * Maximum Logical Frame Size: $16\text{ MiB}$ (`MAX_LOGICAL_FRAME_BYTES`)
   * Maximum Chunk Size: $64\text{ KiB}$ (`MAX_CHUNK_BYTES`)
   * Maximum Chunks per Frame: $4,096$ (`MAX_TOTAL_CHUNKS`)
   * Maximum Concurrent Reassemblies per Peer: $16$
   * Maximum Reassembly Bytes per Peer: $32\text{ MiB}$ (`MAX_REASSEMBLY_BYTES_PER_PEER`)
   * Reassembly Timeout: $30\text{ seconds}$ with automatic eviction and quota reclamation
   * Conflict Detection: Mismatches in `frameType`, `totalChunks`, `transportSessionId`, or conflicting payload bytes for identical `chunkIndex` cause immediate rejection and reassembly buffer purge.


---

## 6. Media Track Management & Renegotiation

* **Supported Tracks:** Audio (Opus, 48 kHz stereo, DTX/FEC), Video (VP8 / VP9 / H.264), Screen Share (`getDisplayMedia`).
* **Dynamic Track Replacement:** Calling `replaceTrack` updates `RTCRtpSender` in-place without triggering full renegotiation when possible.
* **E2EE Frame Encryption Support:** Compatible with WebRTC Insertable Streams (`attachPeerConnectionE2EE`) for end-to-end media frame encryption.
