# Muvlk room API

Provision rooms on your backend using `/api/v1/rooms`. Keep API keys, host links and management tokens private. Participants need only a room code or the returned participant link; configured passwords and host approval still apply.

## Authentication and limits

An active paid account can create API keys in `/console` after WhatsApp verification and payment approval. Send the key in `Authorization: Bearer YOUR_API_KEY` or `x-api-key`. Invalid, revoked or expired supplied keys return 401.

Community requests without a key are also supported. Creation is limited to 20 requests per minute across community callers, or 60 per minute per authenticated key. Both paid plans currently use the same creation limit.

Responses use `Cache-Control: no-store`. CORS permits GET, POST, DELETE and OPTIONS, with Content-Type, Authorization, x-api-key and x-manage-token headers. OPTIONS returns 204.

## POST /api/v1/rooms

Send a JSON object. All fields are optional.

| Field | Type | Default | Behavior |
| --- | --- | --- | --- |
| title | string | Private room | Display name, at most 100 characters |
| password | string | Empty | Required for every new participant when set; at most 128 characters |
| requiresApproval | boolean | false | Host reviews each join request when true |
| customCode | string | Generated | Six letters/numbers; an existing code is rejected |
| expiresInMinutes | number | 240 | Clamped to 5-1440 minutes |
| persistence.publicKey | string | Omitted | Base64 32-byte X25519 archive public key |
| persistence.webhookUrl | string | Omitted | HTTPS archive destination, used with publicKey |

`maxParticipants` is not enforced by this endpoint. Actual meeting capacity depends on browsers, available bandwidth and the full-mesh peer topology.

```js
// Run on your backend after authorizing a room-creation request.
// Explicit opt-in prevents this documentation snippet from creating a live room by accident.
if (process.env.MUVLK_ALLOW_ROOM_CREATION !== '1') throw new Error('Authorize room creation first');
const serviceOrigin = process.env.MUVLK_API_ORIGIN || 'https://muvlk.vercel.app';
if (!process.env.MUVLK_API_KEY) throw new Error('Configure your server-only API key, or use the documented community flow');
const response = await fetch(serviceOrigin + '/api/v1/rooms', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Authorization: 'Bearer ' + process.env.MUVLK_API_KEY,
  },
  body: JSON.stringify({
    title: 'Design review',
    password: 'a-private-room-password',
    requiresApproval: true,
    expiresInMinutes: 60,
  }),
});
if (!response.ok) throw new Error('Room creation failed: ' + response.status);
const room = await response.json();
// Give room.hostUrl only to the host. Share room.roomUrl with guests.
```

The 201 response includes:

| Field | Meaning |
| --- | --- |
| success | true |
| roomId | Six-character room code |
| hostUrl | Private host URL with a capability in its fragment |
| roomUrl | Participant invite at /j/CODE |
| embedUrl | Participant embed at /chat/CODE?embed=true |
| iframeSnippet | Ready-to-use participant iframe |
| qrCode | PNG data URL for the participant link |
| manageToken | Private room-management credential |
| hasPassword, requiresApproval | Current access policy |
| authenticated, tier | Whether an API key was verified and its plan |
| createdAt, expiresAt, expiresInMinutes | Provisioning timestamp and expiry |

`?host=true` does not grant host access. Open the actual returned `hostUrl`; the browser consumes its private fragment and removes it from the address bar.

Invalid input and duplicate codes return 400. Invalid supplied API keys return 401; creation rate limits return 429.

## GET /api/v1/rooms?roomId=CODE

Returns `{ exists: true, roomId, metadata }`. Public metadata contains roomId, title, hasPassword, requiresApproval, locked and expiresAt. It contains no password hash, room authentication secret or management credential. This endpoint does not report live participant counts.

An unknown or expired code returns 404.

## DELETE /api/v1/rooms?roomId=CODE

Send `x-manage-token: TOKEN` using the token from room creation. Valid requests return 200 and close directory access to new participants. Incorrect credentials return 403. Existing peer connections continue until the host ends the room or participants leave.

## Website room access

`/api/rooms` backs the browser's room-code join flow. The host's management token authorizes lock/unlock, password changes and approval-policy changes. Setting a password checks subsequent joins; it does not expel admitted participants. Passwords are salted and hashed with scrypt. The server provisions room authentication material after validating access.

## Accounts and payments

Customers enter their WhatsApp number at `/developer`, send `login` to the bot and submit the eight-digit OTP with the same number. Codes last 10 minutes, are single use and are throttled.

Only the single words login and otp request a code. Website verification sends a login-success notification automatically. Ordinary WhatsApp messages are ignored.

POST /api/v1/billing/checkout creates an account-owned order and returns paymentUrl (/checkout/ORDER_ID). POST /api/v1/billing/submit accepts same-origin authenticated JSON with orderId and transactionId (required). Uploads are rejected. Confirmation queues payment details only for the configured administrator, including the customer name and verified number; it does not activate a subscription.

An administrator replies done to the delivered review message. The authenticated bot bridge passes replyTo with that exact WhatsApp message ID. The server checks the administrator and recorded recipient/message/order before approval. Repeated approvals are idempotent. Screenshot storage and the receipt-download endpoint have been removed.

GET/POST /api/wa/outbox are private bot-bridge endpoints authenticated with the shared secret. The bot sends text notifications and acknowledges message IDs. The customer receives an activation-success message after approval, never the payment review details. Orders, approvals and pending notifications share durable billing storage. Whop checkout/login endpoints remain disabled.

See [the bot setup guide](../services/whatsapp-bot/README.md) for customer and admin commands.

## Storage and deployment

Keep developer API keys in your backend's secret configuration and send them only in the Authorization
header over HTTPS. Remote HTTP private routes and WS signaling are rejected. Browser credential
mutations require same-origin checks and bounded JSON bodies. Developer cookies are encrypted,
HttpOnly, SameSite Strict and Secure in production; logout persists hashed revocations, including
across restarts. Do not send API keys in SDK embeds or signaling query strings. Private host URLs and
management tokens grant authority and must only be shared with the intended host/backend.

Rate limits and OTP codes are in process memory and reset on restart. Room directory entries, subscriptions, billing audit records and hashed API keys use authenticated AES-256-GCM encrypted files under `MUVLK_DATA_DIR` (default `data/`). Rooms survive restart until expiry or closure. Keep the persistent server secret: changing or losing it makes records unreadable. Use a single persistent Next.js process and durable disk. Multiple instances need shared stores before deployment. Chat and call traffic uses browser-to-browser WebRTC; cross-network connectivity needs configured signaling and TURN.

See [DEVELOPER_GUIDE.md](DEVELOPER_GUIDE.md) and [SELF_HOSTING.md](SELF_HOSTING.md).
