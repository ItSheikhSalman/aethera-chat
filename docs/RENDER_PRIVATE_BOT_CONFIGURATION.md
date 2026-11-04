# Private bot configuration for the existing Render service

Current status: the owner verified initialization of the private bot schema in
`muvlk-production`; no bot auth is imported and no worker is activated. See
[activation handoff](PRIVATE_BOT_ACTIVATION.md) for role credentials, pairing,
backup and exact remaining operator actions. Keep the existing single Free
service `muvlk`, signaling URL `https://muvlk.onrender.com`, `/healthz`, `/v1`,
one public port and Auto-Deploy OFF.

## Remote backend environment

The source supports `supabase-postgres-v1` with no local auth files or durable
Render disk. The older `persistent-volume` backend still requires its real
separate durable mount; its storage guards have not been weakened.

| Variable | Requirement |
| --- | --- |
| `PORT` | Already configured according to owner evidence. Preserve its value. |
| `NODE_ENV` / `NODE_VERSION` | Production / Node 24. |
| `MUVLK_BOT_ENABLED` | Keep `0` until separately approved activation. Unset also disables the bot. |
| `MUVLK_BOT_STORAGE_POLICY` | `supabase-postgres-v1`. |
| `MUVLK_BOT_SUPABASE_PROJECT_REF` | `eurbslkwzxlluwgmwtjs`; new mandatory project pin. |
| `MUVLK_BOT_DATABASE_URL` | Dedicated `muvlk_bot_runtime` URL, database postgres, actual project direct/pooler hostname. Never administrator/migrator/import credentials. |
| `MUVLK_BOT_DATABASE_CA_PEM_BASE64` | Optional verified PEM CA bundle if required by the provider; system certificate trust otherwise. TLS and hostname verification are always enabled. |
| `WHATSAPP_STATE_SECRET` | Exact new pairing root matching the separately approved fresh session/import. Preserve legacy roots independently. |
| `WHATSAPP_BRIDGE_SECRET` | Existing secret, privately confirmed equal to the website value. |
| `WHATSAPP_BOT_NUMBER` | Pinned normalized account; must match paired/imported state. |
| `WHATSAPP_ADMIN_NUMBERS` | Nonempty normalized comma-separated allowlist, exactly matching imported settings and approved website administrators. |
| `MUVLK_API_URL` | `https://muvlk.vercel.app`, bare HTTPS origin. |
| `MUVLK_BILLING_DURABILITY_CONFIRMED` | `1` only after actual website shared billing durability verification. |

Required non-environment state: registered auth, settings with approved
`autoConnect:true`, complete real inbox/ledger, initialized remote namespace and
no conflicting lease. The runtime validates all of these before connecting.

Do not set local path overrides (`MUVLK_BOT_STATE_DIR`, `MUVLK_BOT_SETTINGS_FILE`,
`WHATSAPP_AUTH_DIR`, `WHATSAPP_PASSWORD_FILE`, `MUVLK_BOT_DELIVERY_FILE`,
`MUVLK_BOT_INBOX_FILE`) in remote mode. Do not put import passwords, pairing or
import approval flags, backup keys, control passwords or owner credentials on
Render. The temporary import login is disabled after import/read-back.

Optional signaling, TURN and SDK integration variables retain existing source
contracts. Preserve `ALLOWED_ORIGINS`, `SIGNALING_HOST`, admission limits and
existing authorized integration registry. Do not invent TURN credentials or
copy website application encryption roots. Monitor interval defaults to 300000
milliseconds; the remote outbox poll is 15 seconds. No bot HTTP port is needed.

## Exact combined build and start

Use repository root (blank Render Root Directory), not the signaling subfolder.
Both service folders must be available. Existing provider settings still need
read-only comparison before any separately approved change.

```sh
npm --prefix services/signaling-server ci && npm --prefix services/whatsapp-bot ci --omit=dev
```

```sh
node --max-old-space-size=192 services/signaling-server/combined.mjs
```

The child worker has a 128 MiB heap cap and no HTTP listener or public QR.
Bot absence/refused startup/crash leaves signaling running. `/healthz` and
WebSocket `/v1` remain unchanged; health responses do not reveal bot credentials.
`/bot`, `/botwa`, `/v1/bot` and public pairing/control endpoints remain absent.
Heap limits are not total RSS limits; paired CPU/memory and Free sleep/restart
behavior still need real measurement after approved activation. Shared host OOM
can affect signaling too. No second service or paid resource is needed by code.

## Private administration and configuration provenance

This worker accepts only allowlisted contextual `done` approvals. Developer
`login`/`otp` commands and customer notifications are disabled, including for
admins. The website outbox filter in this feature release prevents customer
records from blocking admin reviews; existing excluded records stay untouched.
The website's existing OTP routes are not a replacement authentication channel.
The private bot cannot deliver their developer login messages.

`D:\MuvlkSecrets\render-private-bot-20261104\render.disabled.env` is the preserved
historical persistent-volume draft. Do not upload it as a completed remote
configuration. The separate owner-only candidate credential/root package is
`D:\MuvlkSecrets\private-bot-activation-20261104`; no values are installed.
A final private import cannot be completed until the actual custom-role host,
certificate trust and passwords work, and website bridge/account/allowlist
settings are privately confirmed. No Render settings were changed here.

See [fresh pairing](PRIVATE_BOT_FRESH_PAIRING.md) and
[Supabase state](SUPABASE_PRIVATE_BOT_STATE.md). Evidence is in
`artifacts/private-admin-bot-activation-20261104/FINAL_REPORT.md`.
