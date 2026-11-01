# Phase 4 API additions

The private SDK remains version 0.2.0 with additive APIs. Existing Phase 1 grants,
Phase 2 text/ACKs and Phase 3 history contracts are retained. Use Phase 4 peers
for the new controls; no fallback exposes them as ordinary text. Direct SDK
JavaScript remains trusted with plaintext and unlocked keys.

## Live interactions and presence

Use `client.interactions` after a peer is connected:

| Method | Behavior |
| --- | --- |
| `typing(peerId, active)` | Sends typing activity; active updates limited to one per second and expire at receiver after five seconds |
| `read(peerId, messageId)` | Explicitly acknowledges a received live message as read; one event per ID |
| `react(peerId, messageId, reaction, remove = false)` | Adds/removes a UTF-8 reaction up to 64 bytes |
| `edit(peerId, messageId, text)` | Edits only a locally sent live message, increasing its revision |
| `delete(peerId, messageId)` | Deletes only a locally sent live message, increasing its revision |

`client.on('chat', event)` reports the authenticated peer and action. These
events update the integrator's UI; they do not rewrite stored history. The SDK
retains metadata for at most 4096 message references, scoped by peer and ID.
Invalid authorship, wrong peer, replayed revisions and edits after deletion fail.
State clears on peer departure/disconnect. `participant` joined/connected/left
events and `connectedPeerIds` provide presence; there is no durable last-seen feed.
Delivery remains a device ACK; read is a separate explicit application action.

Controls use the existing boxed envelope with kind `control`, a strict
`{version:1,topic,body}` payload, per-peer serialized handling, at most 64 queued
controls per peer and 256 inbound/outbound controls per second per peer. New
controls never persist in text history. They are live best-effort events over a
reliable ordered channel; reconnect does not replay them.

## Calls and screen sharing

```ts
client.on('media', event => {
  // Present an incoming call and let the user explicitly accept or reject it.
  if (event.remoteStream) remoteVideo.srcObject = event.remoteStream;
});
const callId = await client.media.call(peerId, { video: true });
// Receiver: await client.media.accept(incomingCallId)
client.media.mute(callId, true);
client.media.camera(callId, false);
await client.media.shareScreen(callId); // Must originate from a user gesture.
await client.media.stopScreen(callId);
client.media.end(callId);
```

`call(peerId)` starts voice; `{video:true}` adds camera. `accept`, `reject`,
`end`, `mute`, `camera`, `switchDevice(callId,'audio'|'video',deviceId)`,
`shareScreen` and `stopScreen` manage an active call. `calls` exposes bounded
call metadata. One call is allowed per client; incoming offers expire in 30
seconds. Camera replacement is blocked during screen sharing. Screen sharing
replaces the video sender, restores the camera when stopped, and excludes system
audio. Calls require a connected authorized data peer and inherit its ICE policy.

Supported browsers must supply RTCRtpScriptTransform and Worker. Unsupported
encryption fails before capture, and setup errors never enable plaintext fallback.
The dedicated worker reuses standard Muvlk's existing frame encryption. Every
new call uses a random root/call ID; reused IDs are refused, with 4096 IDs per
client lifetime. Sender counters survive track replacement within the call.

Serve `dist/media-worker.js` at the URL adjacent to the final SDK bundle, preserving
`new URL('./media-worker.js', import.meta.url)` when bundling. Allow only your own
worker origin in CSP. Media needs secure-context permissions for microphone,
camera and display capture; enable them only on your direct communication page.
Revocation, expiry, control loss, disconnect, failed negotiation and vault lock
stop SDK-owned tracks/connections/workers. Consumer-held copies cannot be erased.

## Encrypted attachments

```ts
client.on('attachment', event => {
  // Show metadata/progress. Ask the user before accepting an offered transfer.
});
const transfer = await client.attachments.send(peerId, file);
// Receiver: client.attachments.accept(offer.id)
const result = await transfer.completion; // completed, cancelled or failed
// Receiver after completion:
const download = client.attachments.createDownload(transferId);
anchor.href = download.url; anchor.download = download.name;
// When finished: download.revoke(); client.attachments.release(transferId)
```

`cancel(id)` or receipt `cancel()` stops a transfer. `download(id)` returns
`{blob,name,mime}` only after complete integrity validation. Use downloads rather
than executing or embedding untrusted files. MIME signatures are plausibility
checks, not antivirus/document sanitization. SVG/HTML executable MIME types are
rejected. Allowed: PNG/JPEG/GIF/WebP, PDF, DOCX, UTF-8 text, generic binary.

Limits: 8 MiB per nonempty file, four transfers and 16 MiB declared data per
client, 8192-byte chunks, 15-second ACK waits and 120-second transfer deadline.
The recipient approves before any file bytes are transferred. Each chunk and
metadata are authenticated/encrypted; order, exact lengths and final SHA-256
digest are checked. Names are sanitized. Completed incoming blobs expire after
120 seconds unless released earlier. Revocation and cleanup revoke SDK-created
object URLs. No attachment database persistence, offline transfer, resume after
reconnect or automatic preview is implemented.

## Recovery and storage

See [KEY_RECOVERY.md](KEY_RECOVERY.md) for export/import, scope restrictions,
backend approval, historical keys and fingerprint verification. See
[HYBRID_SYNC.md](HYBRID_SYNC.md) for cursor reset and cross-tab synchronization.
The preferred PostgreSQL/MongoDB package is
[`@muvlk/storage-server`](../../storage-server/README.md). Earlier overlapping
`packages/sdk/adapters` files remain preserved as unintegrated baseline prototypes;
do not combine their different schemas or cursor formats with the preferred path.

## Isolated interface boundary

`@muvlk/isolated-interface` loads the built SDK inside an independently controlled
origin and exposes lifecycle only. Its initial UI remains encrypted text with
Ephemeral/Local history. Media, attachments, richer controls, backup and external/
hybrid UI are not exposed. Never add parent callbacks carrying plaintext, private
keys, frame credentials or vault passphrases to use these direct SDK APIs.
