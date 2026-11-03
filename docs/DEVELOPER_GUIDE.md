# Muvlk developer guide

Add encrypted chat, voice, video and screen sharing using the room API and an embed. The website, signaling service and WhatsApp bot can be operated separately.

## Account access

1. Enter your WhatsApp number at `/developer`.
2. Open the configured bot and send only `login` or `otp`.
3. Enter its eight-digit code on the website using the same number. It expires after 10 minutes and works once.
4. Choose a plan on the website, pay using the account instructions, and confirm the payment with its transaction ID. There is no screenshot upload. The bot sends payment details only to the administrator, with your name and verified number.
5. After an administrator replies `done` to the review message, create API keys at `/console`.

Customers cannot configure the bot, view other accounts, review payments or activate their own plans. The separate bot control panel is for administrators only. See [bot setup](../services/whatsapp-bot/README.md).

## Provision from your backend

Use `POST /api/v1/rooms` with a valid API key in the Authorization header. [API.md](API.md) contains the full contract. Community room creation without a key is supported with a lower shared limit. A supplied invalid key is rejected.

Store the returned management token privately. Give the private `hostUrl` only to your meeting host. Send guests the `roomUrl` or six-character `roomId`. A configured room password is required for both code and invite joins. Approval is optional and off by default.

Keep the API key in a backend environment secret. Your backend sends `Authorization: Bearer muvlk_sk_...`
over HTTPS; the browser receives only the room URLs it needs. Revoke a key in the console to immediately
disable subsequent authenticated requests. Developer logout also revokes the old session cookie.

The host must open the room to establish its peer connection. API provisioning alone does not start a call.

## Embed an existing room

Use the returned participant embed URL:

```jsx
export function Meeting({ embedUrl }) {
  return (
    <iframe
      src={embedUrl}
      title="Muvlk meeting"
      allow="camera; microphone; display-capture; autoplay; clipboard-write"
      style={{ width: '100%', height: 650, border: 0, borderRadius: 12 }}
    />
  );
}
```

Both the embedding website and service need HTTPS in production. The parent's Permissions-Policy must permit the Muvlk origin to use camera, microphone and display capture. Users must also grant browser permissions.

For a host embed, use the actual private returned `hostUrl` and add `embed=true` to its query while keeping its fragment. A `host=true` query flag cannot grant authority.

## Browser SDK

Load `sdk.js` from your configured Muvlk service (the canonical website is shown below). Its default service origin is derived from the script URL. Self-hosted integrations must substitute their configured HTTPS origin.

```html
<script src="https://muvlk.vercel.app/sdk.js"></script>
<div id="meeting"></div>
```

After your backend provisions a room:

```js
const instance = Muvlk.createRoom({
  container: '#meeting',
  url: room.embedUrl,
  theme: 'light',
  user: 'Guest',
  onReady(event) { console.log(event.event); },
});
// Later:
instance.destroy();
```

`createRoom` mounts an existing room; it does not provision a new API room. There is no implicit demo room. Alternatively pass `room: room.roomId`, or use the `<muvlk-room url="RETURNED_EMBED_URL">` custom element. `generateRoomCode()` proposes a code to use as API `customCode`; it does not register it.

Callbacks only accept events from the mounted iframe and its expected origin. They expose encrypted envelopes when archive integration is enabled. Do not put API keys into iframe query strings, browser localStorage or frontend source.

## Encryption and archives

Protocol V3 selects its cryptographic suite according to room policy. V3 uses hybrid X25519 and ML-KEM key establishment; the negotiated suite determines the ML-KEM variant and identity signatures. Message protection uses a hybrid ratchet and authenticated encryption. Host moderation uses ECDSA P-256 signatures.

Calls have WebRTC transport encryption. Extra per-frame AES-256-GCM encryption defaults ON in supported
browsers unless explicitly disabled. An ON/OFF mismatch blocks the call. Calls use DTLS-SRTP alone only
when both sides use OFF (including unsupported browsers). Verify safety numbers through an independent channel when
confirming identity. Files use independent random encryption keys and nonce prefixes per recipient.

To archive encrypted messages, send a base64 32-byte X25519 public key as `persistence.publicKey` and an HTTPS URL as `persistence.webhookUrl` during API creation. The returned embed URL carries these options. Keep archive private keys in your own trusted backend.

## Operation

- Configure the signaling server and coturn for users on different networks.
- Serve Next.js as a single long-running process. OTP codes and rate limits remain in memory.
- Persist `MUVLK_DATA_DIR` for encrypted room/account/billing/key records.
- Persist the encrypted session-revocation ledger in the same directory; logout revocations survive restart.
- Require HTTPS/WSS outside loopback. Set `TRUST_PROXY=1` only behind a trusted proxy that sanitizes forwarded headers and prevents direct app access.
- Directory rooms survive restart until expiry; outstanding OTP codes expire on restart.
- Keep a random persistent `SESSION_SECRET` of at least 32 characters. An optional independent `MUVLK_STORAGE_SECRET` encrypts account/room files. Retain these secrets separately from exported data backups.
- Keep bot auth sessions/settings private and durable. The bot folder has its own dependencies, tests and Dockerfile.
- Use shared storage before scaling to multiple Next.js instances.
- Room password derivation accepts at most four concurrent jobs and rejects excess work before scrypt starts.

See [SELF_HOSTING.md](SELF_HOSTING.md) for transport deployment.
