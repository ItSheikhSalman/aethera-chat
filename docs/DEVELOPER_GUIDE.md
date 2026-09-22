# MUVLK Developer Guide

This guide is for developers who want to bring MUVLK's encrypted P2P rooms into their own product:
embedding a room in a page, creating rooms programmatically, and linking users directly into a room.

For the exact request/response contract, see [API.md](API.md). For deployment, see
[SELF_HOSTING.md](SELF_HOSTING.md).

> Reminder: the REST API is an **unauthenticated demo registry** with in-memory, per-instance state
> (see [API.md](API.md)). Design your integration accordingly, and host your own signaling + TURN
> before exposing rooms to real users.

## Integration overview

A typical integration has three steps:

1. **Obtain an API Key** — generate a developer API Key in the Developer Console (`/console`).
2. **Provision a room** — call `POST /api/v1/rooms` from your backend to get a `roomId`, the room
   URLs, a QR code, an `iframeSnippet`, and a `manageToken`.
3. **Bring users in** — either embed the room via iframe, or link users directly to a room URL.
4. **Clean up (optional)** — call `DELETE /api/v1/rooms?roomId=...` with the `manageToken` when done.

## API Authentication

All programmatic REST API and WebSocket connections require an API Key. 

To authenticate:
- In REST requests: Send the key as a Bearer token (`Authorization: Bearer muvlk_sk_...`)
- In WebSockets: Include the key in the URL query parameters (`wss://your-host/v1?apiKey=muvlk_sk_...`)
- In embedded iframes: the key can be passed via `localStorage` or URL query if your frontend integration uses the Client SDK.

## Embedding via iframe

`POST /api/v1/rooms` returns both an `embedUrl` (`/chat/<roomId>?embed=true`) and a ready-to-paste
`iframeSnippet`. The snippet already includes the media permissions a call needs:

```html
<iframe
  src="https://your-host/chat/AB7K9M?embed=true"
  allow="camera; microphone; display-capture; autoplay"
  style="width:100%;height:650px;border:none;border-radius:16px;">
</iframe>
```

The `allow` attribute is required so the embedded room can request camera, microphone, screen-share
(`display-capture`), and audio autoplay from within the iframe. Without it, calls and screen sharing
inside the embed will be blocked by the browser's permissions policy.

Serve the embedding page over HTTPS so the browser will grant camera/microphone access.

### React example

```jsx
import { useEffect, useState } from 'react';

export function MuvlkRoom({ apiBase }) {
  const [room, setRoom] = useState(null);

  useEffect(() => {
    // In production, create the room from your own backend so the manageToken
    // stays server-side rather than being exposed to the browser.
    fetch(`${apiBase}/api/v1/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Support call', expiresInMinutes: 30 }),
    })
      .then((r) => r.json())
      .then(setRoom);
  }, [apiBase]);

  if (!room) return <p>Creating secure room…</p>;

  return (
    <iframe
      title="MUVLK secure room"
      src={room.embedUrl}
      allow="camera; microphone; display-capture; autoplay"
      style={{ width: '100%', height: 650, border: 'none', borderRadius: 16 }}
    />
  );
}
```

## Creating rooms via the REST API

Create rooms from your **backend** so the `manageToken` never reaches untrusted clients.

```bash
curl -X POST https://your-host/api/v1/rooms \
  -H "Authorization: Bearer muvlk_sk_your_key_here" \
  -H "Content-Type: application/json" \
  -d '{ "title": "Support call", "expiresInMinutes": 30, "maxParticipants": 4 }'
```

```js
// Node / server-side
const res = await fetch('https://your-host/api/v1/rooms', {
  method: 'POST',
  headers: { 
    'Content-Type': 'application/json',
    'Authorization': 'Bearer muvlk_sk_your_key_here'
  },
  body: JSON.stringify({ title: 'Support call', expiresInMinutes: 30, maxParticipants: 4 }),
});
const room = await res.json();

// Persist what you need:
//   room.roomUrl      -> send to the participant
//   room.hostUrl      -> open for your agent/host
//   room.embedUrl     -> use in an <iframe>
//   room.qrCode       -> PNG data URL for a scannable invite
//   room.manageToken  -> keep secret; needed to DELETE the room
```

Useful body fields (full list in [API.md](API.md)):

- `title` — room title.
- `password` — mark the room password-protected.
- `expiresInMinutes` — room lifetime (default 120).
- `customCode` — supply your own 6-character alphanumeric code instead of a random one.
- `maxParticipants` — clamped to 2–50.

To close a room programmatically:

```js
await fetch(`https://your-host/api/v1/rooms?roomId=${room.roomId}`, {
  method: 'DELETE',
  headers: { 'x-manage-token': room.manageToken },
});
```

## Linking users directly

You can also drop users straight into a room without an iframe by navigating them to a room URL:

- `roomUrl` — `https://your-host/chat/<roomId>` — join as a participant.
- `hostUrl` — `https://your-host/chat/<roomId>?host=true` — enter as the host.
- `embedUrl` — `https://your-host/chat/<roomId>?embed=true` — the embed-optimized view.

### Secure invite links

For end-to-end security, participants generally need the room's **secret**, not just the code. MUVLK's
in-app invite link carries the secret in the URL fragment:

```
https://your-host/j/<ROOMCODE>#<secret>
```

The fragment (everything after `#`) is never sent to the server; the `/j/<roomId>` bootstrap page reads
it in the browser, stores it locally, and forwards the user into `/chat/<roomId>`. A room secret may
carry an expiry suffix (`<secret>_exp<epoch-ms>`); expired links are rejected.

The REST API mints room codes and links but does **not** generate this in-browser room secret — that is
created client-side when a host starts a room (see [ARCHITECTURE.md](ARCHITECTURE.md)). If you link a
user to a bare `roomUrl`/code with no secret and no password, MUVLK fails closed and asks for a secure
invite link. In practice, use the host flow to generate and share the `/j/<room>#<secret>` link, or set
a room `password` that guests enter when joining by code.

## Things to keep in mind

- **HTTPS + permissions.** Camera, microphone, and screen capture require a secure context and the
  iframe `allow` attribute shown above.
- **Same infrastructure.** The embedded/linked room connects to whatever signaling server and TURN the
  frontend was built to use (see [SELF_HOSTING.md](SELF_HOSTING.md)). Point the frontend at your own
  signaling/TURN before going live.
- **No server-side content.** Messages, files, and media never pass through the API or signaling
  server in plaintext; integrations cannot read conversation content by design.
