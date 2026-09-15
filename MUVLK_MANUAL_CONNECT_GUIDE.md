# MUVLK Zero-Signaling Manual Connection Guide

## 1. Overview & Use Cases

Manual Signaling provides an out-of-band, zero-signaling-server connection mechanism. It allows two peers to establish an encrypted WebRTC data and media channel without connecting to any signaling server or internet rendezvous point.

* **Key Distinction:**
  * `MANUAL` mode eliminates the **signaling server** entirely (exchanging connection parameters out-of-band). If deployed across WAN, it may still use STUN/TURN relays unless paired with `LAN_ONLY` mode.
  * `LAN_ONLY` mode eliminates **STUN/TURN relays** entirely (direct local subnet IP exchange only).
  * `MANUAL + LAN_ONLY` achieves true zero-infrastructure, air-gapped peer connectivity.

* **Ideal for:**
  * Air-gapped facilities and classified networks
  * Internet blackouts or active censorship events
  * Optical QR-based establishment between mobile devices
  * Secure copy-paste over pre-existing trusted channels (Signal, PGP email)

---

## 2. Protocol & Encrypted Bundle Format (`MUVLK_MANUAL_SIGNAL_V1`)

Signaling parameters (SDP description and gathered ICE candidates) are encrypted with **XChaCha20-Poly1305** using a key derived from the shared room secret via HKDF (`"muvlk-v3/manual-signal/v1"`). The bundle binds a **61-byte canonical binary AAD** block:

```json
{
  "_magic": "MUVLK_MANUAL_SIGNAL_V1",
  "version": 1,
  "bundleId": "<32-char-hex-uuid>",
  "bundleType": "OFFER",
  "senderTransportPeerId": "<32-char-hex>",
  "recipientTransportPeerId": "<32-char-hex>",
  "keyId": "<16-char-hex>",
  "expiresAt": 1772874000000,
  "ciphertext": "<base64>",
  "nonce": "<48-char-hex>"
}
```

### Security & Replay Protections
1. **AEAD Encryption:** The SDP and candidate list are fully encrypted. An observer of the QR code or clipboard text cannot inspect internal IP addresses or media codecs without the room auth secret.
2. **Canonical Binary AAD:** A 61-byte binary AAD structure binds `bundleType`, `bundleId`, `senderTransportPeerId`, `recipientTransportPeerId`, `expiresAt`, and `ciphertextLength`. Modifying any metadata causes authentication failure.
3. **Replay Rejection:** `seenBundleIds` cache ensures each bundle ID can only be imported once per transport instance.
4. **Expiry Enforcement:** Bundles are rejected if `expiresAt < Date.now()` (5-minute TTL).

### Optical Safety Analysis
Standard QR codes degrade in optical readability when data density exceeds 2,500 characters. `manualSignaling.js` incorporates `checkQrSafety(encodedBundle)`:
* Bundles $\le 2,500$ characters are rated `SAFE` for standard camera scanning.
* Bundles $> 2,500$ characters produce a `SIZE_WARNING` recommending copy-paste or candidate filtering (e.g. host-only candidates in LAN mode).

---

## 3. Step-by-Step Connection Flow

```
Alice (Initiator)                                    Bob (Responder)
+-----------------------+                          +-----------------------+
| 1. Select MANUAL Mode |                          | 1. Select MANUAL Mode |
| 2. Click "Create Offer"|                          |                       |
| 3. Wait for ICE gather |                          |                       |
| 4. Display Offer QR   | ===== [Optical Scan] ==> | 2. Scan Offer QR      |
|                       |                          | 3. Click "Accept"     |
|                       |                          | 4. Display Answer QR  |
| 5. Scan Answer QR     | <==== [Optical Scan] === |                       |
| 6. Click "Finalize"   |                          |                       |
+-----------------------+                          +-----------------------+
           |                                                   |
           +============ WebRTC DataChannel Open =============+
           |                                                   |
           +======== MUVLK V3 Handshake (ML-KEM + X25519) =====+
           |                                                   |
           +============ Triple Ratchet E2EE Chat =============+
```

1. **Step 1 (Alice):** Generates Offer. The browser gathers local host/relay ICE candidates until completion.
2. **Step 2 (Alice $\to$ Bob):** Alice presents the Offer bundle as a QR code or text string. Bob imports it.
3. **Step 3 (Bob):** Sets Alice's remote offer, generates an Answer bundle with Bob's local candidates, and presents the Answer QR.
4. **Step 4 (Bob $\to$ Alice):** Alice scans or pastes Bob's Answer bundle.
5. **Step 5 (Establishment):** Both browsers connect directly over the negotiated candidates. Once the DataChannel opens, the standard post-quantum cryptographic handshake completes automatically.
