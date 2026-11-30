# SDK integration for your application

Every console API key includes a stable **App ID**, including older keys.
The developer console registers a product directly from **Create API key**:
select create/read permissions and supply the website's exact browser origins.
Registration is automatic; there is no separate SDK checkbox. One action creates
the key and application together; the same backend key authorizes SDK control.
The **Applications** area also supports independent application credentials.
An active account and assigned, unexpired API plan are required. No GharWork
identities, origins or database are built into this onboarding path.

Muvlk operates the hosted website and signaling registry. Developers register
their website in the console and use their own **App ID + API key**. They do not
import Muvlk's hosting environment files, configure its registry secret, or need
a per-application Vercel/Render redeploy. Registrations normally synchronize
within 15 seconds after the shared service has been activated.

## Register and install

1. Sign in at [/developer](https://muvlk.vercel.app/developer), open API keys,
   and choose Create API key. Keep rooms:create and rooms:read selected for SDK chat.
2. Enter a name and one to eight exact browser origins. Select rooms:create
   and rooms:read; rooms:delete additionally enables session/device revocation.
   The default is two device slots; edit it in Applications up to ten.
   Each enrolled browser/device occupies one slot. Public websites require HTTPS.
   HTTP localhost, 127.0.0.1 and [::1] development origins can connect to the
   production HTTPS/WSS authority; register the exact scheme, host and port.
3. Copy the App ID and API key's backend configuration. API keys lists the same
   App ID later and offers **Copy App ID** and **Website origins**. Active keys
   can save their origins. Chat also requires create/read access on the key and plan.
   No separate SDK
   secret is required for this path. The full key is shown once; only its SHA-256
   hash is retained. Revoking the key also revokes its linked SDK registration.
   Choose **Rotate key** to replace the credential while keeping the App ID
   and registered origins. Update the key on your backend and reconnect.
4. Confirm `/downloads/sdk.json` exists on your selected release. The production
   build generates versioned npm tarballs and their SHA-256 checksums:

```sh
npm install https://muvlk.vercel.app/downloads/muvlk-sdk-0.2.0.tgz
# Optional PostgreSQL/MongoDB ciphertext storage on your backend:
npm install https://muvlk.vercel.app/downloads/muvlk-storage-server-0.1.0.tgz
```

The packages are distributed as tarballs; bare `npm install @muvlk/sdk` from the
public npm registry is not the installation path. Install both tarballs in a
backend that uses the exported TypeScript storage types. The storage runtime
bundle includes the history validator and needs no sibling source checkout.
The [download manifest](/downloads/sdk.json) lists the files and SHA-256 checksums for the deployed release. The browser bundle supplies the SDK for your own interface.

An App ID identifies the key's application; it is not a secret and does not grant
access by itself. SDK sessions additionally require registered origins, an active
plan/key with the correct permissions and the enabled signaling registry. Keys
and origins can be saved while the registry is disabled; the console reports
**Service setup pending** until the operator activates the bridge. API-only keys
keep their App ID but cannot authenticate SDK control until setup is completed.

## Add another website to an existing app

1. Sign in to the account that owns the key. Open **API keys**, find its App ID and choose **Website origins**. An app with an independent secret is managed under **Applications**.
2. Keep each origin that still needs access. Add the new origin on its own line, using its exact scheme, hostname and port. For example, `https://chat.example.com` and `https://chat-dev.example.com` are separate entries. Save the complete list.
3. Keep your existing App ID and backend key. After the registry refresh, use your own signed-in test users on each allowed site. Request a fresh device grant through your backend and exchange a message in both directions.
4. A change in access policy can close sessions for this app. Your backend should re-establish the authorized conversation and issue fresh grants. Other applications retain their own registrations. To retire a site, remove only that origin and confirm its next device grant is denied.

Use **Rotate key** when replacing the credential itself. Update your backend's private environment with the newly issued key. **Revoke** withdraws access for that key and its linked registration. Existing static registrations continue under their configured credentials.

## Backend authorization

Save these two values in your backend's private environment:

```dotenv
MUVLK_APP_ID=<APP_ID_FROM_YOUR_CONSOLE>
MUVLK_API_KEY=<API_KEY_FROM_YOUR_CONSOLE>
```

The Node.js helper defaults to `https://muvlk.onrender.com`. Override
`controlOrigin` only when deliberately selecting another authority, such as
your own deployment. Your normal hosted integration needs no registry secret.

```js
import { MuvlkServer } from '@muvlk/sdk/server';

const control = new MuvlkServer({
  appId: process.env.MUVLK_APP_ID,
  apiKey: process.env.MUVLK_API_KEY,
});

// Only after authenticating a user and authorizing the conversation:
const session = await control.createSession({
  ttlSeconds: 3600, maxParticipants: 2,
  idempotencyKey: persistedConversationOperationId,
});
// Persist conversation -> session.sessionId in your backend.

// Enrollment comes from the SDK. Verify participant ownership, conversation
// membership, origin and explicit device-key approval before calling this:
const authorization = await control.authorizeDevice(session.sessionId, approvedEnrollment);
// Return authorization to that authenticated device. It contains {grant, session}.
```

The server helper sends credentials only to the configured HTTPS authority,
rejects redirects, unwraps the API envelope, bounds responses, sets deadlines and
returns sanitized errors. Never import it into your browser bundle or forward
browser cookies/Origin headers to the control API. Your callback routes must
derive account and participant ownership from trusted login records. SDK
authorization cannot replace your application's business authorization.

`control.getSession`, `control.revokeParticipant` and `control.endSession` provide
the other common backend operations. Preserve the same device keys on refresh;
approve changed keys through an explicit revoke/re-enrollment policy. Reconcile
missing session IDs after a signaling restart; authority is still RAM-backed.

The browser uses `DeviceIdentity` and `MuvlkClient`, with authenticated backend
`authorize` and `fetchSession` callbacks. See the quickstart for the full browser
contract. Supply the public application ID and `wss://muvlk.onrender.com/v1`.
Wait for an authorized connected peer before sending.

For a ready-made interface, use your backend key with `POST /api/v1/rooms` and
embed the returned `embedUrl` in an iframe. Create a room per authorized
conversation rather than sharing one global room across customers. Public room
credentials and SDK device grants are separate contracts. An API key must never
appear in the iframe URL or a public script. Persistent developer-owned database
history uses the SDK path below, rather than the room/embed contract.

## Store ciphertext in your own database

Ephemeral is the default. For External or Hybrid history, unlock a `DeviceVault`,
provide separate authenticated history authorization, and configure:

```ts
const storage = {
  mode: 'hybrid' as const,
  vault: unlockedVault,
  conversationId: authorizedConversationId,
  authorize: authorizeHistoryForCurrentDevice,
  adapter: new HttpEncryptedStorageAdapter('/api/history'),
};
// Pass storage and vault.identity to MuvlkClient.
```

Implement `/api/history/save`, `/list` and `/delete` on your backend. The provided
`PostgresEncryptedStorage`, `MongoEncryptedStorage` and `EncryptedStorageService`
are the database driver/HTTP boundary. Inject your own authenticated membership
and current device policy. Store `HistoryEnvelopeV1` ciphertext, nonce and scoped
metadata, never `message.text`, vault passphrases or device private keys. The
browser decrypts history locally. Database metadata such as participants and
timestamps remains visible. Your own frontend has access to plaintext while
displaying it; a malicious frontend or compromised endpoint defeats that boundary.

Messages have separate live-delivery and persistence receipts. Check
`receipt.completion` for an encrypted peer ACK and `receipt.persistence` for
local/synced/failed storage. A peer ACK is not a database-write acknowledgment.

## Hosted service availability

The console reports **Service setup pending** when Muvlk has not activated the
shared registry. Contact the Muvlk operator; your App ID, key and origins can be
saved in advance. After activation, eligible registrations normally synchronize
within 15 seconds. Developers do not configure or fetch this internal registry.

Account, plan, key and origin changes affect SDK access. If the registry is
unavailable for 45 seconds, managed application access is revoked until a valid
snapshot is restored. Your backend should handle unavailable or missing sessions
and require fresh device authorization after a signaling restart.

Current hosted capacity is 64 active console applications, at most ten per
account subject to the assigned plan. Device/session and API request limits
still apply; the hosted authority does not implement distributed replicas.

Browser SDK integrations need an explicit STUN/TURN policy appropriate to their
networks. Registration does not provision a relay. See [troubleshooting](/docs/troubleshooting)
for authorization, connection and history failures.
