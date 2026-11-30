# Optional local SDK walkthrough

For your hosted product, start with Create API key in the developer console and the
[universal SDK onboarding guide](SDK_APPLICATIONS.md). The production build
supplies installable SDK/storage tarballs; your backend can use
`MuvlkServer` from `@muvlk/sdk/server`. The local example below remains an
independent development/test fixture. A repository checkout or local signaling
service is not required for the hosted onboarding path above.

This walkthrough runs the existing mock customer/provider application locally. It creates random test credentials in its backend, starts an isolated signaling service, and exercises the real SDK. It never calls the live Muvlk site or the real GharWork application. The role chooser is test authentication and must never be deployed.

## Production configuration

The website is https://muvlk.vercel.app, documentation is https://muvlk.vercel.app/docs and the authenticated developer console is https://muvlk.vercel.app/developer. Register exact browser origins while creating a key with rooms:create and rooms:read. Your backend uses the resulting App ID and API key; MuvlkServer defaults to https://muvlk.onrender.com. The browser uses the public App ID and wss://muvlk.onrender.com/v1, with authorized device callbacks. The API key stays server-side. Muvlk handles application-registry synchronization; developers do not change Muvlk's hosting environment.

For same-origin website APIs, use relative paths such as /api/v1/rooms. The /api/authorize and /api/session callbacks below belong to your application, not to the hosted Muvlk website. Replace mock login with authenticated booking membership before production use.

## Local Development

### Prerequisites

Use this repository checkout, Node.js 24 (the locally tested runtime), npm, and two separate desktop Chrome profiles. The packages are private: `@muvlk/sdk` 0.2.0 and `@muvlk/isolated-interface` 0.1.0 have not been published to npm. Installation from a public package registry is not an available quickstart.

Run from the repository root. `npm ci` installs the pinned dependencies and needs registry access. The SDK build bundles the adjacent native WebRTC source; keep the repository layout intact.

```powershell
npm.cmd ci
npm.cmd --prefix services/signaling-server ci
npm.cmd --prefix packages/sdk ci
npm.cmd run sdk:build
npm.cmd run test:sdk
npm.cmd run sdk:example
```

### Connect two authorized devices

1. Open `http://127.0.0.1:3042` in two separate browser profiles, not two tabs sharing one login cookie.
2. Sign in as customer in one profile and provider in the other.
3. The provider accepts the booking. The backend now creates the integration session.
4. Choose Ephemeral and connect in each profile. Wait for a connected peer, not just signaling admission.
5. Send text. The receiver displays decrypted text, and the sender changes to delivered only after its encrypted device acknowledgment.
6. Refresh access before the grant expires. Try revoking the customer and ending the session using the demo controls; connections close and old grants cannot reconnect.

The example binds to loopback and uses same-origin authenticated HTTP endpoints. Its source is `packages/sdk/examples/gharwork/{server.mjs,app.js,storage-backend.mjs}`. Use `npm.cmd run test:sdk:browser` and `npm.cmd run test:sdk:storage` for its automated browser paths. No application master secret belongs in browser code.

## Browser client contract

The following TypeScript module is included as `examples/developer-portal/client.ts` and checked against actual SDK declarations. Its callback endpoints are implemented by the existing local booking example; your production backend must replace mock login with authenticated membership and approved device policy.

```ts
import { DeviceIdentity, MuvlkClient } from '@muvlk/sdk';
import type { Authorization, SessionSnapshot } from '@muvlk/sdk';

export async function openChat(user: {
  appId: string; participantId: string; signalingUrl: string;
}, deviceId: string, display: (text: string) => void) {
  const identity = await DeviceIdentity.generate(user.participantId, deviceId, location.origin);
  const client = new MuvlkClient({
    enabled: true, appId: user.appId, signalingUrl: user.signalingUrl,
    identity, iceServers: [], // Loopback only; configure STUN/TURN for real networks.
    authorize: async (enrollment, signal): Promise<Authorization> => {
      const response = await fetch('/api/authorize', {
        method: 'POST', credentials: 'same-origin', signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(enrollment),
      });
      if (!response.ok) throw new Error('Authorization denied');
      return response.json();
    },
    fetchSession: async (_sessionId, signal): Promise<SessionSnapshot> => {
      const response = await fetch('/api/session', { credentials: 'same-origin', signal });
      if (!response.ok) throw new Error('Session denied');
      return response.json();
    },
  });
  client.on('message', message => display(message.text)); // Render as text, never HTML.
  try { await client.connect(); }
  catch (error) { client.destroy(); identity.destroy(); throw error; }
  return { client, close: () => { client.destroy(); identity.destroy(); } };
}

export async function sendFirst(client: MuvlkClient) {
  const peer = client.connectedPeerIds[0];
  if (!peer) throw new Error('Wait for a connected participant');
  return client.sendText(peer, 'Hello from Muvlk').completion;
}
```

Call `sendFirst` from a send button after a `participant` event reports `connected`. A successful `connect()` alone does not mean that WebRTC is ready. Handle both delivered and failed completion. A timeout can mean uncertain delivery; do not silently resend.

## Bring your own backend

The [control API](/docs/api) accepts a server-only application secret plus `X-Muvlk-Application`. After authenticating its user, your backend checks the booking, creates or retrieves its mapped session, approves both device public keys, and returns `{grant, session}`. Unwrap Muvlk's `{success, data}` responses on the backend. Refresh replaces the device grant and closes its prior socket.

In the developer console, choose **Create API key**, select `rooms:create` and `rooms:read`, and enter your exact website origins. An eligible account receives a linked application with the same backend key. For an existing key, choose **Website origins** to update the list. Public origins require HTTPS. Local development supports HTTP loopback origins. Signaling checks the grant's scope and expiry and verifies possession of the enrolled device key.

For persistence use the existing sample's Local, External or Hybrid selector and create an explicit vault. Preserve the passphrase and device enrollment. Never replace keys automatically on unlock failure. See [storage](/docs/storage) and [device recovery](/docs/recovery).
