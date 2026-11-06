# Muvlk WhatsApp bot

For the current Render deployment, use the website's `/owner/whatsapp` page and
the [simple bot guide](../../docs/SIMPLE_WHATSAPP_BOT.md). One WhatsApp number can
run the bot and approve plans in Message yourself. The combined worker always
starts; environment feature flags do not hide the controls. The standalone
local service and panel described below remain available for local use.

This folder is a standalone Node.js service and administrator control panel. Customers never receive the panel password or access to settings. The bot talks to the Muvlk website through an authenticated HTTP bridge.

Private control/bridge endpoints authenticate before reading request bodies. The panel rejects
cross-site/malformed-host requests, bounds JSON by bytes, and applies request and connection limits.
Administrator sessions keep token hashes in memory; logout and an administrator password change revoke
old cookies. Sessions reset on a bot restart. `npm test` includes isolated control-API attack checks.

## Run and control

In the standalone bot repository, run `npm ci` and then `npm start`. Inside the
website repository you can also run `npm run bot` from its root. Node.js 24 is
recommended. Open **http://127.0.0.1:3001**.

The first start creates `settings.json` and `admin-password.txt` in this folder. Open the password file to sign in to the panel. Both files and the WhatsApp session are excluded from Git. Do not commit or share them.

1. In the panel, enter the customer website URL and the website API URL. Locally both are `http://localhost:3000`.
2. Enter the payment administrator's WhatsApp number(s), with country code and separated by commas. Only these senders can approve payments.
3. Add real payment methods: a stable ID, display name and complete account instructions. No example account is activated automatically.
4. Save settings. Click **Connect WhatsApp** and scan the QR from your bot account under **WhatsApp > Linked devices**. The bot number is detected after pairing. If a number was configured first, it must match the linked account.
5. Turn on automatic reconnection if desired. Use **Disconnect** to stop delivery without removing the linked WhatsApp session.

The QR appears automatically in the panel after connecting. If a saved session cannot reconnect, click **Generate fresh QR** and scan again. The previous local session is moved to an `auth_session.backup-*` folder before pairing; it is not deleted. Logged-out or invalid sessions are also backed up on the next Connect attempt. A network failure or connection timeout now appears in the panel instead of leaving Connect stuck. The bot fetches the current WhatsApp Web revision with a five-second deadline and uses a supported Chrome companion identity.

Pairing requires the account owner's phone. The bot does not impersonate an account or fabricate payment details.

## Customer workflow

- Enter your WhatsApp number at /developer and send only login or otp to the bot. Matching is case insensitive; ordinary messages, commands with extra words and attachments are ignored.
- Enter the eight-digit code on the website with the same number. It expires in 10 minutes and works once. Successful website sign-in sends a Login successful message automatically.
- Select a monthly or yearly plan on the website, or send `plans`, `methods` and `buy <plan> <month|year> <method>` to the bot. Both channels use the same orders, prices and payment instructions.
- Enter only the payment transaction ID. There is no screenshot upload or receipt storage.
- Click Confirm payment, or send `pay <order ID> <transaction ID>`. Review details go only to configured administrators, with the customer name and verified phone number. No unsolicited customer payment-details notification is sent.
- Wait for approval. The website refreshes payment status and the bot sends a Plan activated successfully message when the plan is active.
- Send `orders`, `order <order ID>` or `account` for your own status. `keys` links to secure website key management. Send `help` for the complete command list.

## Administrator workflow

The review message contains the customer number, selected plan and period, amount, payment method and transaction ID. Check the transaction in the actual receiving account. Reply directly to that specific WhatsApp message with the single word done to approve the order, or `reject <reason>` to reject it and notify the customer.

Only configured administrators can approve, and the quoted WhatsApp message ID must match a recorded review request delivered to that administrator. A standalone done, a fabricated quoted message, an ordinary customer reply, or an old approve command cannot activate a plan. Repeating done does not extend a plan twice. The bot's own account may act as an administrator only if its number is explicitly configured as one.

The website stores the order and pending notifications together. The bot polls the authenticated outbox and acknowledges sent WhatsApp message IDs. A local delivery ledger avoids resending a message when acknowledgement needs retrying, including after a bot restart. Keep notification-delivery.json with the bot state. No receipt upload, download or media delivery is used.

## Separate deployment

The bot requires a long-running Node.js process for its WhatsApp WebSocket.
It cannot run continuously inside Vercel request functions. The website can
stay on Vercel and talk to this separate bot through the HTTPS bridge.

No database service is required by the bot. Authentication is stored in
encrypted local files; settings and delivery acknowledgements also use local
files. Without persistent disk, redeploys/restarts can lose pairing and pending
acknowledgements. A five-minute HTTP health check does not make disk persistent.

Hosted platforms' `PORT` takes precedence over `WHATSAPP_PORT`. Set
`WHATSAPP_HOST=0.0.0.0` when hosting. `GET /healthz` and `HEAD /healthz` return
only process liveness without exposing a QR, phone number or configuration.
`WHATSAPP_CONTROL_ORIGIN` is required for the public panel; on Render it falls
back to the platform's `RENDER_EXTERNAL_URL`. This keeps origin checks and
Secure administrator cookies enabled.

Copy this folder into its own repository or hosting directory. It has its own `package.json`, Dockerfile, static panel and tests. Run `npm test` to check the bridge parsing without sending WhatsApp messages.

The website, signaling and bot can be separate services. This monorepo's bot
blueprints now require a persistent disk and explicit paid-resource approval;
they are review configurations, not deployed resources. The original standalone
GitHub repository remains unchanged. Render Free's ephemeral filesystem is not
accepted for live billing or paired authentication state.

Set `MUVLK_API_URL` to the website's HTTPS URL and use the same
`WHATSAPP_BRIDGE_SECRET` in the bot and website environments. Open the panel
with the generated environment password and complete the number, payment and
QR setup. Repository publication alone does not deploy or pair the bot.

For a separate host, set the API URL to your HTTPS Muvlk server. Configure the website's environment with the matching `WHATSAPP_BRIDGE_SECRET` from `settings.json`, plus `WHATSAPP_BOT_NUMBER`, `WHATSAPP_ADMIN_NUMBERS`, `MANUAL_PAYMENT_METHODS`, and a durable `SESSION_SECRET`. These are server settings, never `NEXT_PUBLIC_*` values. `MANUAL_PAYMENT_METHODS` is a JSON array of `{ "id": "...", "name": "...", "instructions": "..." }`.

When bot and website share this project directory, the website reads `services/whatsapp-bot/settings.json` automatically. Panel changes apply on the next request. Environment variables override saved settings.

The service binds to loopback by default. To host behind an HTTPS reverse proxy, set `WHATSAPP_HOST=0.0.0.0`, `WHATSAPP_PORT=3001` and `WHATSAPP_CONTROL_ORIGIN=https://YOUR_BOT_ADMIN_HOST`. The configured public origin validates browser writes and enables Secure administrator cookies. Keep the internal port private behind the proxy. Set `WHATSAPP_CONTROL_PASSWORD` for a deployment-managed password.

Keep `settings.json`, `admin-password.txt` and `auth_session/` on persistent storage. Docker uses `/state/settings.json`, `/state/admin-password.txt` and `/state/auth_session`; mount `/state` as a persistent volume. Set `MUVLK_BOT_SETTINGS_FILE`, `WHATSAPP_PASSWORD_FILE` and `WHATSAPP_AUTH_DIR` for other paths. Set `WHATSAPP_BRIDGE_URL` on the website if its outbound notification bridge is remote.

This folder is prepared for separate hosting. Starting it locally does not publish a repository or public URL. Pairing, the real administrator numbers, payment account details and a hosting target must be configured by the operator.

## Monorepo hosting and recovery

`npm --prefix services/signaling-server start` runs the combined service with
the existing `/v1` WebSocket, `/healthz` and lightweight `/health`. Pairing and
controls live on the authenticated website, not a public `/bot` panel. The
worker sends text events to `/api/wa/webhook` and polls the website's outbox.

The combined owner worker uses encrypted Supabase state on Render Free and
requires matching channel, bridge and account credentials. There are no
enable/disable switches, manual restore receipts or separate runtime approvals
in the owner Connect flow. The legacy standalone hosted service still applies
its own persistent-storage checks. Existing local state is not migrated by
changing the start command; follow the current simple bot guide.

The optional monitor uses `WHATSAPP_MONITOR_ENABLED=1` and defaults to
`WHATSAPP_MONITOR_INTERVAL_MS=300000` (1000 to 3600000). Combined mode enables
it. It reports sanitized operational state, not customer messages or QR data.
Recovery is bounded; expired/replaced authentication requires administrator
action. Stop/disconnect never initiates a background reconnect.

`event-inbox.json` stores hashed event IDs and processing outcomes; duplicate or
ambiguous commands are not replayed after restart. `notification-delivery.json`
commits send intent before delivery and retains acknowledged IDs. Ambiguous
sends require reconciliation, not blind retries. The inbox caps at 10000 and
delivery ledger at 5000 records; capacity exhaustion fails closed and requires
operator archival with consistent backup/retention across the website and bot.
No automated reconciliation or indefinite retention is implemented.

The Next.js room directory and account stores use encrypted files on persistent disk. OTP codes expire on a Next.js restart; room entries survive until expiry or closure. Multi-instance hosting needs shared storage before deployment. This service uses an unofficial WhatsApp Web client; availability depends on WhatsApp and the linked account.

WhatsApp authentication records migrate to authenticated AES-256-GCM encrypted files when the bot connects. Keep the generated sessionSecret in settings.json, or configure a random persistent WHATSAPP_STATE_SECRET of at least 32 characters. Losing/changing it prevents reuse of the saved WhatsApp session. Store encryption secrets separately from exported state backups; settings and the administrator password are private deployment credentials. The bridge requires HTTPS for remote hosts and rejects redirects. Local loopback HTTP remains available.
