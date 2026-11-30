# Muvlk hosted SDK operator setup

This is the one-time setup for the existing Muvlk deployments. Developers use
the hosted console, App ID and API key; never distribute these import files or
the shared registry secret to developers. No per-application import is needed.

## Existing import files

- Vercel Muvlk project, Production environment:
  `.local/sdk-integration/console.env`
- Render Muvlk signaling service:
  `.local/sdk-integration/render.env`

Import only the variables in each file into its designated service. Preserve
existing database, encryption, TURN and application configuration. Redeploy
the Vercel production website and the existing Render signaling service.
New developers then register through Create API key without a hosting change.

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

For documentation-only edits with unchanged SDK implementation, refresh and
check the guides while preserving the existing generated SDK signatures:

```sh
node scripts/generate-developer-docs.mjs --guides-only
node scripts/generate-developer-docs.mjs --guides-only --check
```

This does not build or validate the SDK package. Changes to SDK implementation
or public types require the normal SDK build and full documentation generation.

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

## Hosted verification

A configured registry must return HTTP 200, version 1 and an applications array
to a backend GET with Authorization: Bearer using the shared registry secret.
Log only status and counts, never the registry response or credentials. Opening
the registry URL in a browser is not this check: browser requests are rejected.
A valid account API key also does not prove that the SDK app was synchronized.

After Render is live, allow at least one 15-second polling interval. For an
authorized developer test application, read an existing SDK session from its
backend and verify the correct App ID is accepted. A missing synthetic session
is not a successful application check. Do not create or revoke customer sessions
just to test deployment. Render /healthz alone checks service health, not registry
synchronization.
