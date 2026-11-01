# Isolated interface security boundary

This package adds an optional communication interface on a separately controlled
Muvlk origin. It does not change standard Muvlk V3. Its initial interface supports
encrypted text and either ephemeral operation or encrypted local history. It does
not expose media, attachments, external storage, hybrid synchronization or backup
recovery through the isolated interface.

This document describes the implementation and its required deployment policy.
Test results must be recorded separately; no browser compatibility, release
readiness, production validation or independent audit is established by this guide.

## Direct SDK and isolated interface

The direct `@muvlk/sdk` runs in the integrating application's JavaScript origin.
That application's scripts can observe plaintext, obtain unlocked encryption keys
and invoke signing operations. Encryption does not remove this trust.

With `@muvlk/isolated-interface`, the composer, received plaintext, device identity,
vault passphrase entry and SDK execute inside a cross-origin frame served by a
controlled Muvlk origin. Browser same-origin enforcement prevents ordinary parent
scripts from reading that frame's DOM, JavaScript objects or IndexedDB. The parent
bundle contains the mount and lifecycle bridge; the frame loads its own SDK bundle.

This boundary depends on an uncompromised browser and controlled-origin server,
scripts and dependencies. It does not protect against compromised Muvlk-origin
JavaScript, browser extensions with sufficient permissions, endpoint malware or
users intentionally sharing content. A hostname alone is insufficient: the
integrating application must not control the isolated origin's hosting, scripts,
authentication service or deployment credentials.

## Independent authentication is mandatory

A parent-visible launch token is **not sufficient authentication** to use the
isolated service. Every frame API request calls the required `authenticateFrame`
callback, which must verify an independent controlled-origin user session. The
result must have the launch's account ID and a valid subject ID; the subject is
fixed on redemption. `authorizeAccess` separately rechecks current booking,
account, device and revocation policy.

Never implement `authenticateFrame` by accepting the launch token, the
`X-Muvlk-Frame` bearer value, parent-supplied account claims, `Origin`, a query
parameter or an unverified `postMessage` assertion. Never automatically log in a
controlled-origin account merely because the parent possesses a launch. Those
shortcuts would let a malicious parent use its own keys under a victim's identity.

The application backend requests a launch through the server-only `issueLaunch`
method. `authorizeLaunch` derives application, account, participant, device,
booking/session and exact allowed parent origin from authenticated server policy.
No public self-service launch issuance or registration endpoint is supplied.

Device authorization also requires a fresh single-use Ed25519 possession proof,
bound to controlled origin, frame binding, application, session, frame challenge,
enrollment and expiry. The SDK then performs its existing signaling device proof.
Possession alone does not approve a device: `authorizeDevice` must check a durable
approved enrollment and explicitly reject unexpected replacement keys.

First enrollment and account mapping remain trust decisions. Displayed key
fingerprints can support an independently authenticated comparison, but this
package implements no key transparency log or cross-device consensus service.

## Restricted browser bridge

After initialization, parent commands are exactly:

| Command | Effect |
| --- | --- |
| `ping` | Check frame liveness; used by the mount helper heartbeat. |
| `status` | Request the current coarse lifecycle state. |
| `disconnect` | Disconnect communication; it does not delete local history. |
| `close` | Close the interface and clean up its active resources. |

The frame emits only `ready` and enumerated lifecycle state messages. The bridge
has no send-message, read-history, clipboard, export-key, unlock-vault, enroll-key,
file or media command. Its one initialization credential is the one-use launch
token sent from parent to frame. SDK participant tokens, frame API access tokens,
device keys, passphrases and message plaintext are never returned to the parent.

Both directions check exact `event.origin` and expected `event.source`; messages
with transferred ports are rejected. Messages have bounded size and exact fields,
a protocol identifier, frame binding, session ID where applicable, fresh frame
challenge and strictly increasing sequence numbers. Posting uses a fixed target
origin, never `*`. The frame also limits parent request frequency. Invalid bound
commands fail closed; unrelated messages from other origins/sources are ignored.

Frame API requests have their own increasing sequence, fresh frame-only access
token, same-origin checks, independent authentication, request limits and deadlines.
They are serialized by the frame and reject concurrent server operations. The
server stores token hashes rather than reusable plaintext launch/access tokens.

Initial launch validity is at most 30 seconds. A launch is consumed before
asynchronous redemption policy runs, so failed redemption requires a new launch.
The frame view lasts at most five minutes from launch issuance and never beyond
the session deadline. Refreshing an SDK grant does not extend that view lifetime.
Parent/frame heartbeat loss, expiry, invalid bridge state, navigation and closure
stop the interface. Timers may be delayed in suspended browsers; this is not an
instantaneous remote-wipe guarantee.

## Controlled-origin content policy

The server sends an exact per-launch `frame-ancestors` origin and a restrictive
CSP. Scripts and styles are local; network fetches are restricted to the same
origin and configured signaling origin. Images, media, child frames, objects,
forms and workers are disabled. The small `wasm-unsafe-eval` exception supports
the bundled cryptographic dependency; general `unsafe-eval` and inline script
execution are not enabled.

The policy includes `require-trusted-types-for 'script'` and
`trusted-types 'none'`. The interface uses text rendering rather than HTML
insertion and requires no application-defined Trusted Types policy. Trusted Types
support differs by browser; it supplements the cross-origin and CSP boundaries.
Do not remove other defenses when testing a browser without that support.

Both the HTTP CSP and iframe attribute specify
`sandbox allow-scripts allow-same-origin`. Preserving the frame's actual isolated
origin is necessary for its vault and authenticated requests. This combination
requires a truly cross-origin parent with a distinct hostname. Merely changing
ports is rejected because cookies do not have port isolation. Production
authentication must use a `__Host-` session cookie with `Secure`, `HttpOnly`,
`SameSite=None`, `Path=/` and no `Domain` attribute. The
parent can modify its own DOM, but cannot remove the server's CSP sandbox. Camera,
microphone, screen capture, location, clipboard, payments and USB are denied by
Permissions Policy; do not add permissions for unimplemented features.

Referrers are suppressed, responses are not cached, MIME sniffing is disabled,
and HTTPS responses include HSTS. No analytics or third-party scripts belong on
the controlled origin. Do not let a service worker, CDN injection feature or
unrelated application route acquire authority to replace its scripts.

## Vault, storage and cleanup

Ephemeral is a supported configuration with no persisted message history. Local
mode keeps the existing SDK encrypted IndexedDB history and vault inside the
controlled origin. The user creates or unlocks the vault in that frame. Storage
access and backend-approved history authorization must both succeed; there is no
automatic plaintext, parent-origin or ephemeral fallback after storage failure.

The SDK signing private key remains a nonextractable WebCrypto key. Its encryption
private bytes are password-wrapped for storage. Nonextractable is not equivalent
to hardware isolation: same-origin JavaScript can use the signing key, and trusted
frame code accesses encryption keys and plaintext while unlocked. Browser storage
can be evicted or partitioned and is not a backup service.

Closing clears active identity references, locks the vault, destroys the SDK,
aborts in-flight frame requests and removes displayed text. Encrypted saved local
records remain unless separately removed through an authorized SDK workflow.
Disconnect alone leaves the interface open. JavaScript strings, browser internals
and copies cannot be proven erased, and revocation cannot recall content already
delivered to another device.

## Remaining attack surfaces and limits

An embedding page can hide, resize, cover or remove its frame and can display a
fake chat or passphrase prompt. Real pointer/keyboard events and a trusted-event
check do not eliminate clickjacking. The frame's displayed origin/session context
helps informed users but is not browser chrome and cannot authenticate a parent-
drawn imitation. Use a separately visited controlled-origin authentication page,
clear user consent and an independently verified enrollment process. Stronger
protection for sensitive actions requires an additional trusted top-level flow;
this initial embedded UI does not supply one.

The parent learns launch/session binding metadata, coarse lifecycle state,
timing and whether the user interacts with the frame. Network endpoints and
authorized servers can observe routing and traffic metadata. This is not a
zero-knowledge service or a defense against traffic analysis.

The SDK's documented static authenticated-box security properties remain. This
wrapper does not add forward secrecy, post-compromise security, post-quantum
protection or a new ratchet, and it does not upgrade standard V3. No independent
cryptographic audit is claimed.

Third-party cookie restrictions may prevent independent controlled-origin
authentication inside an embed, and storage partitioning may separate local
vaults for different top-level sites. Authentication failure must block redemption
and use. Do not replace missing authentication with parent-controlled tokens.
Any supported top-level login, partitioned-cookie or storage-access integration
needs browser-specific testing and is a deployment prerequisite, not an automatic
capability of this package.

The service is a bounded single-process reference: at most 256 launch/view
entries, 32 concurrent launch authorizations, 64 in-flight HTTP requests,
short-lived in-memory authority and no distributed session store. A
restart invalidates active launches/views. Full-mesh WebRTC, TURN requirements
and the existing SDK's connectivity limits still apply. See
[deployment prerequisites](DEPLOYMENT.md) before exposing the service.
