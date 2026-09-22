# MUVLK REST API — `/api/v1/rooms`

This is the full reference for the room-registry REST API implemented in
`src/app/api/v1/rooms/route.js`. It lets you create, inspect, and delete room entries, and returns the
links and QR codes needed to bring participants into a room.

## What this API is (and isn't)

Be honest with yourself about what this endpoint does:

- It is an **unauthenticated demo room registry**. There is no user database, no key store, and no way
  to verify a caller. Any `Authorization`/`x-api-key` header you send is accepted but ignored, and the
  response always reports `authenticated: false`.
- The registry is **in-memory and per-instance**. Room entries live in `globalThis` maps on the server
  process that handled the request. They are not shared across instances, do not survive a restart, and
  are pruned as they expire. Behind multiple instances or a serverless platform that spins processes up
  and down, a room created on one instance may not be visible on another.
- Rooms and peers are **peer-to-peer**. The actual chat/call security and connectivity happen directly
  between browsers (see [ARCHITECTURE.md](ARCHITECTURE.md)). This API does not carry any message, media,
  key, or password content — it only mints room codes, links, and QR images, and tracks lightweight
  presence for the `GET` status view.

Because of this, treat the API as a convenience for provisioning rooms and generating links, not as a
security boundary.

> **Important (Phase 2 Update):** Both the REST API endpoints and the WebSocket signaling server now require a Developer API Key for authentication. Generate a key from the Developer Console and pass it via the `Authorization: Bearer <KEY>` header (REST) or `?apiKey=<KEY>` query parameter (WebSocket).

## CORS

All responses include permissive CORS headers so the API can be called from any origin:

```
Access-Control-Allow-Origin: *
Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS
Access-Control-Allow-Headers: Content-Type, Authorization, x-api-key
```

### `OPTIONS /api/v1/rooms`

Preflight handler. Returns `204 No Content` with the CORS headers above.

---

## `POST /api/v1/rooms` — create a room

Creates a room entry and returns its links, QR code, and a management token.

### Request body (JSON, all fields optional)

| Field | Type | Default | Notes |
|-------|------|---------|-------|
| `title` | string | `"Encrypted P2P Meeting"` | Human-readable room title. |
| `password` | string | `""` | If set, the room is marked as password-protected (`hasPassword: true`). |
| `expiresInMinutes` | number | `120` | Room lifetime in minutes. Non-numeric values fall back to 120. |
| `customCode` | string | — | If provided, used as the room code. Must be **exactly 6 alphanumeric characters** (`^[A-Z0-9]{6}$`, upper-cased). Otherwise a random 6-char code is generated. |
| `maxParticipants` | number | `12` | Clamped to the range **2–50**. |

If `customCode` is provided but does not match `^[A-Z0-9]{6}$` (after trimming and upper-casing), the
API responds `400`:

```json
{ "error": "customCode must be exactly 6 alphanumeric characters" }
```

### Response — `201 Created`

```json
{
  "success": true,
  "roomId": "AB7K9M",
  "hostUrl": "https://your-host/chat/AB7K9M?host=true",
  "roomUrl": "https://your-host/chat/AB7K9M",
  "embedUrl": "https://your-host/chat/AB7K9M?embed=true",
  "qrCode": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg...",
  "title": "Encrypted P2P Meeting",
  "authenticated": false,
  "tier": "Community (unauthenticated · self-hosted demo)",
  "manageToken": "3f9a...<48 hex chars>",
  "hasPassword": false,
  "createdAt": "2026-09-22T10:00:00.000Z",
  "expiresAt": "2026-09-22T12:00:00.000Z",
  "expiresInMinutes": 120,
  "iframeSnippet": "<iframe src=\"https://your-host/chat/AB7K9M?embed=true\" allow=\"camera; microphone; display-capture; autoplay\" style=\"width:100%;height:650px;border:none;border-radius:16px;\"></iframe>"
}
```

Field reference:

| Field | Description |
|-------|-------------|
| `roomId` | The 6-character room code (upper-case). |
| `hostUrl` | Room URL with `?host=true` — open this to enter as the host. |
| `roomUrl` | Plain room URL for participants. |
| `embedUrl` | Room URL with `?embed=true` — intended for iframe embedding. |
| `qrCode` | A PNG **data URL** (320px, high error correction) encoding `roomUrl`. May be an empty string if QR generation failed. |
| `authenticated` | Always `false` — this endpoint cannot authenticate callers. |
| `tier` | Always `"Community (unauthenticated · self-hosted demo)"`. |
| `manageToken` | Secret hex token (24 random bytes) **required to delete this room**. Keep it private; store it if you intend to close the room via the API later. |
| `hasPassword` | Whether a `password` was supplied at creation. |
| `iframeSnippet` | A ready-to-paste `<iframe>` referencing `embedUrl` with `allow="camera; microphone; display-capture; autoplay"`. |

The origin used to build the URLs is derived from the request's `Host` and `X-Forwarded-Proto`
headers, falling back to `https://muvlk.vercel.app`.

### Example — curl

```bash
curl -X POST https://your-host/api/v1/rooms \
  -H "Content-Type: application/json" \
  -d '{
        "title": "Design sync",
        "password": "hunter2",
        "expiresInMinutes": 60,
        "maxParticipants": 8
      }'
```

### Example — JavaScript

```js
const res = await fetch('https://your-host/api/v1/rooms', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ title: 'Design sync', expiresInMinutes: 60 }),
});
const room = await res.json();
console.log(room.roomUrl);       // share with participants
console.log(room.manageToken);   // keep secret — needed to DELETE
```

---

## `GET /api/v1/rooms?roomId=<CODE>` — inspect a room

Returns status and active presence for a room. The `roomId` query parameter is required (it is trimmed
and upper-cased). **The password is never returned.**

### Response — `200 OK`

```json
{
  "exists": true,
  "roomId": "AB7K9M",
  "active": true,
  "isExpired": false,
  "participantCount": 2,
  "peers": [
    {
      "peerId": "sv_AB7K9M_host_init",
      "username": "Host",
      "isHost": true,
      "lastSeen": "2026-09-22T10:04:59.000Z"
    }
  ],
  "metadata": {
    "title": "Encrypted P2P Meeting",
    "hasPassword": false,
    "createdAt": "2026-09-22T10:00:00.000Z",
    "expiresAt": "2026-09-22T12:00:00.000Z",
    "maxParticipants": 12
  }
}
```

| Field | Description |
|-------|-------------|
| `exists` | Whether the room is known to this instance. |
| `active` | `true` when there is at least one active peer and the room has not expired. |
| `isExpired` | `true` if the stored `expiresAt` is in the past. |
| `participantCount` | Number of peers seen within the last 15 seconds. |
| `peers` | Active peers (`peerId`, `username`, `isHost`, `lastSeen`). Peers not seen within 15 seconds are pruned. |
| `metadata` | `title`, `hasPassword`, `createdAt`, `expiresAt`, `maxParticipants`. Never includes the password. |

### Error responses

- `400` — `{ "error": "roomId query parameter is required" }`
- `404` — `{ "exists": false, "error": "Room not found or expired" }`

---

## `DELETE /api/v1/rooms?roomId=<CODE>` — close a room

Deletes a room entry. This requires the **management token** returned when the room was created, so an
attacker cannot close a room just by guessing its 6-character code.

Provide the token in **either**:

- the `x-manage-token` request header, or
- a `manageToken` query parameter.

The token is compared to the stored one in constant-ish time over the strings.

### Responses

- `200 OK` — `{ "success": true, "message": "Room <CODE> has been deleted." }`
- `403 Forbidden` — `{ "error": "Invalid or missing management token" }` (room exists but token wrong/absent)
- `404 Not Found` — `{ "error": "Room not found" }` (no such room)
- `400` — `{ "error": "roomId query parameter is required" }`

### Example — curl

```bash
curl -X DELETE "https://your-host/api/v1/rooms?roomId=AB7K9M" \
  -H "x-manage-token: 3f9a...<the token from creation>"
```

### Example — JavaScript

```js
await fetch(`https://your-host/api/v1/rooms?roomId=${roomId}`, {
  method: 'DELETE',
  headers: { 'x-manage-token': manageToken },
});
```

---

## Error format

Unexpected server errors return `500` with `{ "error": "<message>" }`. All responses (including errors)
carry the CORS headers described above.
