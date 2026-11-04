# Private bot configuration for the existing Render service

Current continuation: the opt-in remote backend is implemented in
[Supabase private bot state](SUPABASE_PRIVATE_BOT_STATE.md). It requires a new
private schema and dedicated roles in the existing project, plus approved import
and activation. None has been provisioned. The protected disabled import below
is preserved unchanged; its persistent-mount blocker describes that earlier
backend, not the newly implemented remote option.

Prepared 2026-11-04 against canonical commit
`7aed28ede8946f0705bb5d825e4d7a119124dba4`. This is preparation only: no Render
setting, deployment, live WhatsApp session, production record or GitHub branch
was changed. The owner reports that the `muvlk` Environment dashboard currently
contains only `PORT`; its value and inherited environment groups were not read.

**The existing bot cannot safely activate on Render Free with environment
variables alone.** `stateGuard.mjs` requires a separate durable Linux mount and
rejects the root filesystem, overlay, tmpfs and ramfs. The existing Free service
has no compatible persistent disk. Keep `MUVLK_BOT_ENABLED=0`. Declaring
`persistent-volume`, setting the billing assertion or choosing an arbitrary
directory does not create durable storage. No second service or paid resource
is proposed, and the storage guard has not been weakened.

## Prepared private import

`D:\MuvlkSecrets\render-private-bot-20261104\render.disabled.env` is outside the
canonical Git repository, restricted to the creating owner and SYSTEM. It is a
disabled-bot draft, not a completed activation configuration. It preserves the
existing `PORT` by omitting it. It contains an existing bridge secret and the
configured bot/admin numbers read from the preserved legacy bot settings. No
credential values, QR codes or account numbers belong in this document or Git.

The existing legacy bridge and numbers must be compared privately with the
website's deployed values before activation. Existing owner-only Vercel import
directories could not be read from the agent session; their ACLs remain intact.
The legacy `settings.json.sessionSecret` was deliberately not copied: the
effective encryption root for the intended pairing backup is not yet established.
No Supabase password, service-role key, migrator credential, website session
root, pairing data, fresh secret or placeholder credential is in the draft.

## Mandatory and already configured variables

| Variable | Requirement and prepared value |
| --- | --- |
| `PORT` | Already configured according to the owner. Preserve it; do not add a second bot port. Source prioritizes it over `SIGNALING_PORT`. |
| `NODE_ENV` | Set `production`; prepared. Required for intended production security behavior, although the code can boot without it. |
| `MUVLK_BOT_ENABLED` | `0` in the draft. Only `0`, `1` or unset are accepted. Unset disables the worker; `1` requires all following gates. |
| `MUVLK_API_URL` | `https://muvlk.vercel.app`; prepared. Worker requires a bare HTTPS origin, with no credentials, query, fragment or path. |
| `MUVLK_BOT_STATE_DIR` | Required for enabled worker: absolute path on an approved separate persistent mount. Omitted; no eligible Render Free mount exists. |
| `MUVLK_BOT_STORAGE_POLICY` | Must equal `persistent-volume`; prepared as the required policy, not proof of storage. |
| `MUVLK_BILLING_DURABILITY_CONFIRMED` | Must be `1` after actual website billing durability verification. Draft is `0` because readiness has not been reverified. |
| `WHATSAPP_STATE_SECRET` | Required stable existing pairing encryption root, at least 32 characters. Omitted pending provenance/matching backup verification. Never rotate it to make restoration pass. |
| `WHATSAPP_BRIDGE_SECRET` | At least 32 characters and identical to the website's private bridge secret. Existing legacy value copied; deployed equality remains unverified. |
| `WHATSAPP_BOT_NUMBER` | Prepared from existing settings. Operational identity pin; code otherwise falls back to `settings.json.botNumber` and can learn an unset identity. Confirm the intended linked account privately. |
| `WHATSAPP_ADMIN_NUMBERS` | Prepared from existing settings as comma-separated normalized country-code numbers. Code falls back to settings; an empty list permits no payment administrators. Must agree with the website's allowlist. |

Other mandatory state is not representable by environment variables: protected
`settings.json` with explicitly approved `autoConnect: true`, registered encrypted
`auth_session/creds.json` and keys, complete `event-inbox.json`,
`notification-delivery.json`, `.volume-id.json` and a valid matching
`.restore-verified.json` no older than 30 days. Directory/file ownership and
permissions, authenticated state contents and the exclusive `.bot-instance.lock`
are checked at startup. All earlier writers must be stopped before activation;
separate copies of a volume do not share a lease.

## Optional variables and defaults

| Variables | Contract/default; draft decision |
| --- | --- |
| `NODE_VERSION` | Hosting toolchain selector, not read by application code. Prepared `24`, consistent with existing service configuration. |
| `SIGNALING_HOST` | Defaults to `0.0.0.0` with `PORT`, `RENDER` or production. Prepared explicitly. |
| `ALLOWED_ORIGINS` | Prepared `https://muvlk.vercel.app`. Source also defaults to two labeled development origins; confirm any additional authorized SDK website origins before applying. |
| `SIGNALING_PORT` | Fallback `8080` only when `PORT` is absent; omit on Render. |
| `WHATSAPP_MONITOR_INTERVAL_MS` | Integer 1000-3600000; prepared default `300000`. Combined worker always enables its monitor. |
| `MAX_ROOM_PEERS`, `ROOM_TTL_SECONDS`, `MAX_ROOMS_PER_IP` | Defaults `10`, `1800`, `20`; omitted/preserved. |
| `MAX_WS_FRAME_BYTES`, `RATE_LIMIT_MESSAGES_PER_SECOND`, `MAX_JOINS_PER_IP_PER_MINUTE` | Defaults `131072`, `60`, `30`; omitted/preserved. |
| `MAX_CONNECTIONS_PER_IP`, `MAX_MALFORMED_FRAMES_PER_WINDOW` | Defaults `50`, `10`; omitted/preserved. |
| `TURN_HOST`, `TURN_SHARED_SECRET`, `TURN_REALM` | Conditional on an actual configured TURN server. Defaults are local host/realm and empty secret, disabling issuance. No values invented or added. |
| `TURN_CREDENTIAL_TTL_SECONDS`, `RATE_LIMIT_TURN_CREDENTIALS_PER_SOCKET` | Defaults `1800`, `5`; only useful with verified TURN configuration. |
| `MUVLK_INTEGRATION_ENABLED`, `MUVLK_INTEGRATION_APPLICATIONS` | Developer SDK signaling is off unless enabled `1` with a valid private application registry. Omitted; never invent application secrets or replace a deployed registry. |
| `TRUST_PROXY` | Off unless `1`; only enable after verifying the trusted Render proxy/header boundary for integration HTTPS and client-IP checks. Omitted. |
| `RENDER`, `RENDER_EXTERNAL_URL` | Platform-provided context; do not fabricate them in the import. |

The guard derives `MUVLK_BOT_SETTINGS_FILE`, `WHATSAPP_AUTH_DIR`,
`WHATSAPP_PASSWORD_FILE`, `MUVLK_BOT_DELIVERY_FILE` and `MUVLK_BOT_INBOX_FILE`
under `MUVLK_BOT_STATE_DIR`. Omit custom values in combined mode; conflicting
paths are rejected. `settings.mjs` loads its local `.env` only after the worker
guard, so guard-required production secrets must be in the service environment.

Standalone-only controls: `WHATSAPP_HOST`, `WHATSAPP_PORT`,
`WHATSAPP_CONTROL_ORIGIN`, `WHATSAPP_CONTROL_PASSWORD`, `WHATSAPP_HEALTH_TOKEN`
and `WHATSAPP_MONITOR_ENABLED` are not required by the combined background worker.
Keep their existing private values for authorized local pairing; do not expose
the standalone control server through Render. `SESSION_SECRET` is a legacy
encryption fallback outside the production guard, not a replacement for the
required explicit `WHATSAPP_STATE_SECRET`.

Meta Cloud API tokens and `WHATSAPP_PHONE_NUMBER_ID` belong to a different
provider. They are not required by this Baileys worker. Do not configure
`WHATSAPP_BRIDGE_URL` to a removed public `/bot/api/send` endpoint.

## Supabase, encryption and administration

The worker has no direct Supabase/PostgreSQL client contract. It calls website
POST `/api/wa/webhook` and GET/POST `/api/wa/outbox` with the private bridge bearer
secret. The website owns OTP, account sessions, orders, payment approval and
encrypted shared-state persistence. Leave its existing `muvlk-production`
database, TLS settings, runtime credentials and encryption roots in Vercel.
The worker needs none of its database administrator/migrator passwords.

Pairing keys use the existing HKDF/AES-256-GCM format with
`WHATSAPP_STATE_SECRET`. The same root is used to authenticate offline recovery;
there is no separate `SUPABASE_RECOVERY_KEY` or invented recovery-key variable.
Settings, inbox and ledger are access-controlled operational files, not all
application-encrypted. Protect the entire durable volume and independent backup.
No remote Supabase storage adapter for these bot files/leases is implemented.

The runtime accepts only supported commands from resolved phone-number identities.
Contextual `done` is rejected before the website dispatch unless the sender is
allowlisted. Website code independently checks that administrator and the exact
recorded payment review. Duplicate events, uncertain sends and outbox ACKs retain
their existing fail-closed behavior. `login` and `otp` remain available for the
existing Developer Portal flow; **this is administrator-only payment control,
not administrator-only reception of every WhatsApp message**. Changing that
authentication policy requires choosing the replacement developer login flow.

## Exact combined build/start configuration

Prepare the service with the repository root as its root directory (blank in
Render), so both service folders are available. The current live root/build/start
settings have not been inspected and must not be inferred from the Blueprint.

Build command:

```sh
npm --prefix services/signaling-server ci && npm --prefix services/whatsapp-bot ci --omit=dev
```

Start command:

```sh
node --max-old-space-size=192 services/signaling-server/combined.mjs
```

One public listener uses the existing `PORT`, `/healthz` and WebSocket `/v1`.
Combined `/health` is generic. Public `/bot`, `/bot/*`, `/botwa`, `/v1/bot` and
`/api/send` are 404. The child has no HTTP server and a 128 MiB V8 heap cap; it
does not forward raw output or QR images. Bot absence/startup refusal/crash leaves
signaling available; invalid top-level configuration can still refuse startup.
Heap caps are not total RSS limits, and a shared service OOM can affect both
processes. Paired Free-plan memory/CPU, external connectivity and spin-down
behavior are not verified by synthetic tests. Keep Auto-Deploy OFF.

## Private pairing and recovery procedure (not executed)

1. Resolve durable storage and authoritative state first. Recover the existing
   account's real inbox/ledger and exact encryption root; historical evidence
   reports a missing legacy inbox. A missing history file is not an empty history.
   For a fresh identity, obtain explicit approval for that distinct account and
   its legitimately empty initial stores. Do not touch old state or production
   records to bootstrap it.
2. After separate pairing/connection approval, use a protected local owner
   directory with all five standalone paths explicitly configured. Supply the
   approved account, allowlist, bridge, state key and existing control password
   privately. Keep `autoConnect: false` before the operator's deliberate connect.
   Use a separate local process environment, `WHATSAPP_HOST=127.0.0.1`, an unused
   local `WHATSAPP_PORT`, and a matching loopback `WHATSAPP_CONTROL_ORIGIN`.
   No inherited Render `PORT`/`RENDER`/public origin or production guard-bypass
   configuration should be used for local first-pairing development mode.
3. In that private local environment, the existing entry is
   `node services/whatsapp-bot/server.mjs`. The owner opens the authenticated
   loopback panel and scans the QR using the intended account's Linked devices.
   Do not tunnel, reverse proxy or publish this panel, share the QR/password,
   attach it to signaling, or run it on Render. This step connects to WhatsApp
   and is not authorized by configuration preparation alone.
4. Verify the linked number. Approve future automatic reconnection explicitly,
   then stop the local process normally and drain auth/inbox/ledger writes.
   Prove every previous writer is stopped; never steal a crash lease. Reconcile
   uncertain sends and preserve a private consistent offline backup.
5. On the authorized persistent Linux destination, use the existing bounded
   recovery command with the original key supplied privately in the environment:

   ```text
   node services/whatsapp-bot/recover-state.mjs restore --source <offline-state-backup> --destination <new-empty-private-state-directory-on-persistent-mount> --profile large-session-v1 --quiesced
   ```

   The source must be a reviewed complete state tree, including settings and
   actual inbox/ledger. This command does not pair/send; it verifies authenticated
   records and a matching copy, preserves the source and creates restore markers.
   The 16384-entry profile supports the historical large session. Failed copies
   stay uncertified; no forced retry into a partial destination. Keep the backup
   independent of the only live volume.
6. Only after storage, website durability, secret/number equality, source release
   and single-writer checks pass, request activation approval. Then complete the
   two omitted import variables, set billing confirmation and bot enablement to
   `1`, and apply the reviewed combined configuration. Render Free currently
   cannot pass the mount requirement, so stop before this step. No environment
   flag, fake receipt, public pairing endpoint or development mode fixes that.

## Evidence and remaining operator inputs

Sanitized current test/import evidence is in
`artifacts/render-bot-config-20261104/FINAL_REPORT.md`. The private draft has not
been uploaded. Current missing inputs are compatible durable storage; the exact
existing pairing root and complete authoritative offline state; privately
confirmed deployed bridge/account/allowlist equality and website durability;
and separate pairing/activation authorization. If every WhatsApp contact must
be admin-only, the developer OTP replacement is also a product decision.

Source contracts: `services/signaling-server/{server.js,combined.mjs,botWorker.mjs}`,
`services/whatsapp-bot/{worker.mjs,stateGuard.mjs,stateRecovery.mjs,settings.mjs,
runtime.mjs,security.mjs,bridge.mjs}` and `src/lib/server/whatsappAuth.js`.
