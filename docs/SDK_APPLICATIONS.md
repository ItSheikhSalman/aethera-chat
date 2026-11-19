# SDK integration for your application

Every console API key includes a stable **App ID**, including older keys.
The developer console registers a product directly from **Create API key**:
select create/read permissions and supply the website's exact browser origins.
Registration is automatic; there is no separate SDK checkbox. One action creates
the key and application together; the same backend key authorizes SDK control.
The **Applications** area also supports independent application credentials.
An active account and assigned, unexpired API plan are required. No GharWork
identities, origins or database are built into this onboarding path.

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
   App ID later and offers **Copy App ID** and **SDK setup**. Existing API-only
   keys can use SDK setup to attach browser origins without replacing their key,
   provided the key and plan already include the required permissions.
   No separate SDK
   secret is required for this path. The full key is shown once; only its SHA-256
   hash is retained. Revoking the key also revokes its linked SDK registration.
   Create a new integration key and revoke the old one when rotating access.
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
These downloads become available only after a release containing the new build
step is deployed. The browser bundle renders no Muvlk interface.

An App ID identifies the key's application; it is not a secret and does not grant
access by itself. SDK sessions additionally require registered origins, an active
plan/key with the correct permissions and the enabled signaling registry. Keys
and origins can be saved while the registry is disabled; the console reports
**Service setup pending** until the operator activates the bridge. API-only keys
keep their App ID but cannot authenticate SDK control until setup is completed.

## Backend authorization

```js
import { MuvlkServer } from '@muvlk/sdk/server';

const control = new MuvlkServer({
  appId: process.env.MUVLK_APP_ID,
  apiKey: process.env.MUVLK_API_KEY,
  controlOrigin: process.env.MUVLK_CONTROL_ORIGIN,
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

## One-time operator configuration

The website and Render signaling need the same **registry bridge secret**, a
random canonical 32-byte base64url value. This credential is distinct from all
developer application secrets and the existing database encryption root.
Keep it server-only. Never change the existing storage encryption root.

Website environment:

`npm run setup:integration` prepares matching private import files under
`.local/sdk-integration/console.env` and `render.env`. It preserves existing
database roots and a valid previously configured registry secret. This command
does not change provider settings. Import these files into the selected website
and signaling environments, then deploy the reviewed release.

```dotenv
MUVLK_INTEGRATION_ENABLED=1
MUVLK_INTEGRATION_CONTROL_ORIGIN=https://muvlk.onrender.com
MUVLK_INTEGRATION_REGISTRY_SECRET=<SHARED_REGISTRY_BRIDGE_SECRET>
```

Render signaling environment:

```dotenv
MUVLK_INTEGRATION_ENABLED=1
MUVLK_INTEGRATION_REGISTRY_URL=https://muvlk.vercel.app/api/integration-registry
MUVLK_INTEGRATION_REGISTRY_SECRET=<SAME_SHARED_REGISTRY_BRIDGE_SECRET>
TRUST_PROXY=1
MAX_ROOM_PEERS=10
```

Enable TRUST_PROXY only behind the trusted ingress that overwrites forwarding
headers and prevents direct public access to the process. Keep signaling-only
startup. Existing manually registered applications remain supported; their IDs
must not collide with console-managed IDs. With managed mode the static
MUVLK_INTEGRATION_APPLICATIONS may be absent or `[]`.

New registrations and policy changes normally reach the authority within 15
seconds. Unchanged snapshots preserve active sessions. Credentials, origins,
permissions, limits, account status and plan changes revoke affected sessions.
After 45 seconds without a valid registry snapshot, managed applications are
revoked; static operator applications remain available under their own policy.
This bounds stale access and introduces a console availability dependency.

Current capacity is 64 active console applications, at most ten per account
subject to the assigned plan's key quota. Retired credentials are pruned during
new registration so revocation cannot permanently fill capacity. Limits are
explicit; multi-replica authority is not implemented.
All managed applications belonging to one account share its SDK control budget,
capped at 240 requests/minute; public room API budgets remain a separate service.

The SDK still requires explicit ICE configuration. Valid STUN/TURN settings are
needed for the selected networks; registering an application does not provision
a relay or make disabled TURN credentials available.

## Release checks

After installing the existing dependencies, one command runs the package,
integration/registry, portal, SDK, storage, production build and browser checks:

```powershell
npm.cmd ci
if ($LASTEXITCODE -ne 0) { throw 'Root dependency installation failed' }
npm.cmd --prefix packages/sdk ci
if ($LASTEXITCODE -ne 0) { throw 'SDK dependency installation failed' }
npm.cmd run verify:integration
if ($LASTEXITCODE -ne 0) { throw 'Integration validation failed; do not deploy' }
```

Run validation in an isolated environment with synthetic accounts, no provider
credentials and only local client/server traffic. Chrome must be installed for
the SDK browser suites. The command stops at the first failure and records only
completed checks in `artifacts/sdk-integration-verification.json`. A missing
dependency or browser is a failed prerequisite, not a successful check.
`test:sdk:packages` installs the built tarballs into a fresh directory from the
local dependency cache with lifecycle scripts disabled, verifies checksums and
actual runtime resolution, and typechecks a separate consuming project. It does
not fetch dependencies from the network.

Packaging is part of `npm run build`; `npm run sdk:package` also builds the two
download artifacts. Registry polling has its own bounded middleware budget so
ordinary console reads do not prevent application updates. Key issuance uses
the stricter credential-write budget.
Test two independent applications, an outsider, secret rotation, origin changes,
revocation, registry outage, and ciphertext storage/recovery. Use synthetic
accounts and a separate database in an isolated local environment. Deployed
acceptance requires an observed release and authorized application test accounts.
