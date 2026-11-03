# MUVLK User Guide

MUVLK lets two or more people chat, share files, and make audio/video calls directly between their
browsers, with end-to-end encryption. There is no account, no phone number, and no message history
stored on a server. This guide explains each feature in plain language.

Related reading: [ARCHITECTURE.md](ARCHITECTURE.md) for how it works, [SECURITY.md](SECURITY.md) for
what is and isn't protected.

## Creating a room

1. Open the app and choose **Create Room** (or **Start a Secure Room**).
2. Enter a display name. This name is not an account; it is only shown to the people you talk to.
3. A random 6-character room code is generated for you. You can copy it or generate a new one.
   (Codes use an unambiguous alphabet: the letters `O`, `I` and digits `0`, `1` are excluded.)
4. Optionally set a **room password** and pick a **connection mode** (see below).
5. Select **Initialize Room**.

When you create a room, your browser generates a fresh random 32-byte room secret and an ephemeral
**host authority** signing key. The secret is what actually secures the room; the 6-character code
alone is only a rendezvous label. This is why other people need your **invite link** (which carries
the secret), not just the code, to join.

## The Connection Mode picker

When creating or joining a room through the form, you choose how your traffic is routed:

- **Direct P2P (Default, Fastest).** Your browser tries to connect straight to the other peer. This
  gives the lowest latency, but as part of normal WebRTC networking each participant's network
  address can become visible to the other participant.
- **Relay-Only (Privacy, Hides IP).** All traffic is forced through a TURN relay so the other
  participant does not learn your direct network path. This mode **fails closed**: if the TURN relay
  is unavailable, the connection fails rather than silently falling back to a direct path. The relay
  operator still sees the network metadata needed to route packets.
- **LAN-Only (Same network, no STUN/TURN relays).** Connects only to peers on the same local network,
  using no STUN or TURN servers. Useful when everyone is on the same Wi-Fi/LAN and you want zero
  external infrastructure involved.

There is also an out-of-band **MANUAL** mode used for connecting without the normal signaling
workflow; it is not exposed in the standard create/join form.

> Note: invite links (`/j/<room>#<secret>`) carry only the room secret, so a guest who joins by
> clicking a link uses **Direct** mode by default. To pick Relay-Only or LAN-Only, join through the
> main form instead.

## Joining a room: code vs invite link

There are two ways to join:

- **Invite link** — the recommended way. The host shares a link shaped like
  `https://muvlk.vercel.app/j/<ROOMCODE>#<secret>`. The part after `#` is the room's secret key and never
  leaves your browser or gets sent to a server. Opening the link stores the secret locally and takes
  you straight into the room.
- **6-character code** — enter the code and your display name on the Join form. Because the bare code
  cannot authenticate the connection on its own, joining by code works only if you also supply the
  room secret: either paste the full invite link, or enter the **room password** if the host set one.
  If neither is present, MUVLK **fails closed** and shows a "Secure invite link required" screen
  rather than connecting insecurely.

Invite links can carry an expiry: the host's link may include an `_exp<timestamp>` suffix, and MUVLK
refuses an expired link and sends you back to the start.

## Room passwords

A host can set an optional room password when creating the room. The password is mixed into the
room's cryptographic secret, so it strengthens (rather than replaces) the random secret. A guest
joining by code must provide the same password. Passwords are never sent to a server; they are used
locally to derive the shared room secret.

## Host approval and the lobby

A host can require approval before anyone is admitted. When approval mode is on:

- A guest who completes the cryptographic handshake is **parked in a lobby** instead of joining. They
  see a "waiting for admission" screen and cannot see or receive any messages, files, or media.
- The host sees each waiting guest's display name and can **admit** or **reject** them.
- Pending join requests expire automatically after 60 seconds if the host does not act.
- If the host rejects a guest, that guest's session is torn down (fail closed).

Admission is a human decision on top of cryptographic authentication: holding the room secret proves
possession of the room capability, but it is not the same as the host letting you in.

The host also has moderation controls: **kick** a participant, request a participant to **mute** their
mic, or request a participant to turn their **camera off**. Privileged host commands (kick, room-ended,
admission decisions) are signed by the host's authority key and carry an anti-replay nonce and
timestamp, so they can't be spoofed or replayed by other peers.

## Video and audio calls

From inside a room you can start an audio or video call. MUVLK requests camera/microphone permission
from your browser, then negotiates a WebRTC media connection with the other peers. Media is encrypted
in transit; where your browser supports it, MUVLK additionally encrypts each media frame end-to-end so
that only the participating peers can decode it (see [SECURITY.md](SECURITY.md)).

During a call you can toggle your microphone and camera. If you leave or end the call, your local
camera and microphone tracks are stopped.

## Screen share

While in a call you can share your screen, an application window, or a browser tab (subject to your
browser's permission prompt). MUVLK swaps your outgoing video track for the screen track; when you stop
sharing, your camera track is restored. Screen share travels over the same encrypted media path as
camera video.

## File sharing

You can send files to peers over the encrypted WebRTC data channel. Files are encrypted with
AES-256-GCM and split into chunks for transfer, with each chunk cryptographically bound to the file
and session. Because transfer is peer-to-peer, there is no server upload; practical size limits come
from your browser, device memory, and network conditions.

## Disappearing / burn messages

You can set a burn timer so messages self-destruct after a chosen interval (for example 30 seconds,
1 minute, 5 minutes, or 1 hour). Messages with a timer show a countdown badge and are removed from
the conversation on both ends when the timer elapses. Turning the timer off returns to normal
messages. Note that disappearing messages are a convenience feature; a determined recipient can always
capture content while it is on screen.

## Safety numbers / SAS verification

For calls, MUVLK derives a **Short Authentication String (SAS)** — a short code shown as
`XXXX-XXXX` — from the shared call key. Both participants can read their SAS aloud (or compare it out
of band) to confirm they share the same key and there is no machine-in-the-middle intercepting the
call. If the two sides see the same SAS, the encrypted session is verified end to end.

Peer trust is also tracked at the session level (for example, anonymous-secret-verified after a
successful handshake, or manually SAS-verified once you compare the code).

## QR invites

Instead of copying a link, a host can display a **QR code** for the room from the room screen. A guest
can scan it with their phone to open the room. The REST API can also generate a room QR code as an
image (see [API.md](API.md)).

## Rotating an invite

A host can **rotate** the room's invite. This generates a fresh random secret and re-points the
rendezvous, so previously shared invite links can no longer authorize new participants. Existing,
already-connected sessions stay connected. If rotation fails, MUVLK keeps showing the previous invite
and tells you it is still active rather than pretending the old link was revoked.

## Leaving a room

Rooms are temporary. When the host ends the room, all participants are notified and disconnected, media
is stopped, and transient room state in the browser is cleared. There is no cloud archive of the
conversation to delete afterward.
