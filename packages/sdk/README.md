# @muvlk/sdk - Phase 4 continuation

Optional device-authorized encrypted text over existing
native WebRTC, with ephemeral (default), local, external and hybrid history.
Persistence requires an explicitly unlocked vault and separate application
history authorization. See [storage configuration](docs/PHASE3_STORAGE.md).
Private local package, version 0.2.0. Nothing has been published or deployed.
The website build now prepares installable SDK and encrypted database adapter
tarballs with checksums. The console's Applications area registers independent
products through a managed registry. See [SDK applications](../../docs/SDK_APPLICATIONS.md)
for installation, backend `@muvlk/sdk/server` authorization and deployment.
The SDK renders no Muvlk UI and requires no message database.

The Developer Portal is https://muvlk.vercel.app/developers; documentation is https://muvlk.vercel.app/docs. The source-checkout walkthrough is
[DEVELOPER_QUICKSTART.md](../../docs/DEVELOPER_QUICKSTART.md); the generated
[SDK reference](../../docs/DEVELOPER_SDK_REFERENCE.md) is checked with
`npm.cmd run test:docs` at the repository root. Console keys selected for SDK chat are registered with an application and can
authorize SDK control as the same backend credential. Ordinary room keys need
explicit application registration; independent SDK application secrets remain supported.

Phase 4 adds `client.interactions`, `client.media`, `client.attachments`, explicit
encrypted device backups, cross-tab vault locking and hardened hybrid cursor
recovery. See [Phase 4 APIs](docs/PHASE4.md) and the
[current implementation report](../../docs/INTEGRATION_PHASE4_REPORT.md).

## Build locally

From the repository root, with Node and the existing root/signaling dependencies
installed:

```powershell
npm.cmd --prefix packages/sdk ci
npm.cmd run sdk:build
npm.cmd run test:sdk
npm.cmd run test:sdk:browser
npm.cmd run test:sdk:storage
npm.cmd run sdk:example
```

Building needs this repository checkout because it bundles the existing
`src/lib/transport` implementation. The generated `dist/index.js` is an ESM
module with libsodium as its package dependency; `dist/browser.js` bundles
libsodium too. `dist/media-worker.js` bundles the unchanged standard media frame
encryptor; serve it next to the SDK bundle for calls. Neither main output imports
the Muvlk website, React or PeerManager.
Declarations are in `dist/types`. Output and test artifacts are ignored by Git.
Use the generated module through a local package dependency, or serve the
browser bundle from the integrating application's own origin.

If signaling joins but the data channel never opens, use the
[private ICE diagnostic procedure](../../docs/GHARWORK_ICE_DIAGNOSTIC.md).

## Minimal browser integration (Vite)

Set VITE_MUVLK_APP_ID to your operator-registered app ID and VITE_MUVLK_SIGNALING_URL to wss://muvlk.onrender.com/v1 in your frontend build environment. These two values are public; never prefix the application secret with VITE_ or NEXT_PUBLIC_. Other bundlers should pass the same values through their public configuration mechanism. The booking callback routes below are implemented by your backend and require authenticated membership.

```ts
import { MuvlkClient, DeviceIdentity } from '@muvlk/sdk';
import type { Authorization, SessionSnapshot } from '@muvlk/sdk';

const identity = await DeviceIdentity.generate('authenticated-user', 'this-device', location.origin);
const client = new MuvlkClient({
  enabled: true,
  appId: import.meta.env.VITE_MUVLK_APP_ID,
  signalingUrl: import.meta.env.VITE_MUVLK_SIGNALING_URL,
  identity,
  authorize: async (enrollment, signal): Promise<Authorization> => {
    const response = await fetch('/booking/chat/authorize', {
      method: 'POST', credentials: 'same-origin', signal,
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(enrollment),
    });
    if (!response.ok) throw new Error('Authorization denied');
    return response.json();
  },
  fetchSession: async (sessionId, signal): Promise<SessionSnapshot> => {
    const response = await fetch(`/booking/chat/session/${encodeURIComponent(sessionId)}`, {
      credentials: 'same-origin', signal,
    });
    if (!response.ok) throw new Error('Session denied');
    return response.json();
  },
  // Supply your existing STUN/TURN policy for non-loopback networks.
  iceServers: [],
});
client.on('message', message => {
  const row = document.createElement('p');
  row.textContent = `${message.sender.participantId}: ${message.text}`;
  document.querySelector('#messages')?.append(row);
});
client.on('status', status => console.info('Chat status:', status));
client.on('error', error => console.warn('Chat error:', error.code));
await client.connect(); // Signaling admission; a recipient channel may still be connecting.
client.on('participant', event => {
  if (event.state === 'connected') console.info('Recipient channel ready');
});
// After selecting an authorized connected recipient:
const peerId = client.connectedPeerIds[0];
if (peerId) {
  const receipt = client.sendText(peerId, 'Hello');
  const final = await receipt.completion; // delivered or failed; never an assumed receipt.
  console.info(final.status);
}
// Before grant expiry: await client.refresh(); obtains fresh backend authorization.
// On logout/page cleanup:
client.destroy();
identity.destroy();
```

Your backend authenticates users, checks booking membership, creates a Phase 1
session, approves device public keys, and returns `{grant, session}`. It must
unwrap Muvlk's `{success, data}` API response and validate errors. Browsers never
receive the application master secret. `fetchSession` returns only the verified
session's approved public device registry. See the
[backend API](../../docs/INTEGRATION_PHASE1.md) and
[working local example](docs/GHARWORK_EXAMPLE.md).

## Status and boundaries

| Status | Capability |
| --- | --- |
| IMPLEMENTED / TESTED | Ed25519 device proof, separate encryption keys, approved registry pins, scoped grants and encrypted WebRTC text/ACKs |
| IMPLEMENTED / TESTED | Explicit refresh/reconnect, grant/session expiry, revocation/control-loss channel cleanup, bounded queues and duplicate rejection |
| IMPLEMENTED / TESTED | Ciphertext IndexedDB history, password-wrapped keys/pins and restored nonextractable signing keys |
| IMPLEMENTED / TESTED | Version 2 authenticated external adapter and bounded reference JSON backend |
| IMPLEMENTED / TESTED | Hybrid encrypted cache/outbox, idempotent retries, pagination and browser restart recovery |
| PARTIALLY IMPLEMENTED | Offline messages for enrolled devices; durable sender outage recovery requires hybrid |
| PARTIALLY IMPLEMENTED | Browser compatibility: tested desktop Chrome; other browsers/mobile and real TURN networks need verification |
| IMPLEMENTED / TESTED | Live typing/read/reaction/edit/delete controls; encrypted voice/video/screens and approved file transfers |
| IMPLEMENTED / TESTED | Password-encrypted encryption-key backups with fresh signing identity and same-scope restore |
| PARTIALLY IMPLEMENTED | PostgreSQL/MongoDB reference drivers: automated driver-boundary tests; real engine deployment gates remain |
| NOT IMPLEMENTED | Automatic multi-device migration/fan-out, cloud backup service, guaranteed delivery or independent audit |

Ephemeral remains the default. Persistent configuration needs a vault,
conversation and authorization callback; external/hybrid also need an adapter.
Invalid options fail explicitly. Static authenticated boxes provide no forward
secrecy or post-compromise security. This implementation has no independent
security certification and is not declared production-ready.

- [API reference](docs/API.md)
- [Device identity and re-enrollment](docs/DEVICE_IDENTITY.md)
- [Encryption and trust model](docs/ENCRYPTION.md)
- [Testing and evidence](docs/TESTING.md)
- [Phase 3 storage](docs/PHASE3_STORAGE.md) and [adapter guide](docs/STORAGE_ADAPTER.md)
- [Vault](docs/DEVICE_VAULT.md), [recovery](docs/KEY_RECOVERY.md), [hybrid sync](docs/HYBRID_SYNC.md)
- [Security limitations](docs/SECURITY_PRIVACY.md)
- [Full implementation report](../../docs/INTEGRATION_PHASE3_REPORT.md)
