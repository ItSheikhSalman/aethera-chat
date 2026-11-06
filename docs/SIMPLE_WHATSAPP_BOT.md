# WhatsApp bot: OTP and plans

The owner requested a simpler bot on November 6, 2026. This behavior supersedes
the manual recovery-receipt and separate pairing/runtime approvals described
in earlier owner setup and activation reports.

## Everyday use

1. Sign in at `/owner/whatsapp` with the existing owner account.
2. Save your WhatsApp number and pooler hostname in **Bot settings** once.
   The same number is used for the bot and administrator. Existing separate
   administrator settings remain supported until you save the one-number form.
3. Press **Connect WhatsApp** and scan the QR with that phone.
   The connected account starts OTP and plan handling automatically.
4. Developers send `otp` or `login`, or request a plan. The administrator
   approves a delivered plan request by replying `done` to that request in
   WhatsApp after checking payment. With one number, these requests appear in
   **Message yourself**. You can also send `otp` or `plans` in that self-chat.

Saving settings, connecting, cancelling pairing and disconnecting use the
existing owner session; they no longer ask for a second authenticator code.
The screen no longer includes restoration receipts, manual prerequisite
verification, separate runtime activation, web payment review or audit panels.
Optional offline backup tools remain available but do not gate connection.

Account sign-in, same-origin/CSRF validation, sender-bound single-use OTPs,
administrator-only plan approvals, bridge authentication and encrypted WhatsApp
session storage remain. Reconnecting reuses the saved account. A different
account, unavailable database or ambiguous writer lease is reported rather
than overwriting saved state or approving the wrong customer's plan.

## Existing server configuration

The owner page, its controls and the combined bot worker are always enabled.
`MUVLK_OWNER_WEB_ENABLED`, `MUVLK_OWNER_CONTROL_ENABLED`,
`MUVLK_BOT_OWNER_CONTROL_ENABLED`, `MUVLK_BOT_WEB_PAIRING_APPROVED` and
`MUVLK_BOT_ENABLED` do not disable this flow, even if old deployments set them
to `0`. Owner sign-in still authorizes access. The old durability-confirmation
boolean is not required; the actual database and encrypted state are checked.

The root `render.yaml` starts the combined service on the existing Free plan:

```text
Root directory: repository root (leave the Render field empty)
Build: npm --prefix services/signaling-server ci
Start: npm --prefix services/signaling-server start
Health check: /healthz
```

`npm start` in `services/signaling-server` now starts both signaling and the
owner worker. `npm run start:signaling` explicitly runs signaling alone.
The signaling package's install hook installs the bot's locked dependencies
in its own folder and imports the controller, QR connection and OTP/plan runtime
before the build succeeds. Its start hook repairs missing packages and runs
the same check. This also covers older Render settings that still run only
`npm ci` inside `services/signaling-server`; no second manual install command
is needed. The bot carries the shared owner protocol inside its own package.
If the live service still uses `node server.js`, update its start command and
build/root settings; changing a checked-in Blueprint does not update a manually
configured Render service automatically.

Keep the matching website/worker `WHATSAPP_BRIDGE_SECRET`, initialized
Supabase state, database credentials and
stable `WHATSAPP_STATE_SECRET`. These are connection credentials, not on/off
switches. For one-number operation, `WHATSAPP_BOT_NUMBER` and
`WHATSAPP_ADMIN_NUMBERS` must both match the saved number on the website, worker
and encrypted bot settings. Saving the web form does not rewrite existing
provider credentials or migrate a previously initialized bot identity.

The worker channel always derives its own key from the existing
`WHATSAPP_BRIDGE_SECRET`. The legacy `MUVLK_OWNER_CONTROL_SECRET` override is
ignored, so stale or one-sided overrides cannot block a matching bridge.
There is no new secret to create just to make the worker appear online.
Both deployments must run this revision. If authentication still fails, copy
the existing bridge value from the authoritative website configuration into
the Render service, confirm Vercel's Production environment uses that same
value, and redeploy both. Source edits cannot synchronize provider secrets.

**Wake connection service** now wakes the Render host and sends an authenticated
request to start an exited owner worker. It never replaces a live worker or
replays an old command. The page checks for a real worker heartbeat, retries
cold starts at 15-second intervals with bounded attempts, and handles a wake
rate limit separately from sign-in. Missing deployments, mismatched secrets
and worker startup failures appear as specific messages instead of indefinite
"Server is awake" waiting. Render logs include a safe failure code, not secrets.
Both the website and Render need this revision; an older Render deployment has
no `/internal/owner-worker/wake` endpoint. The endpoint requires signed owner
requests; public health responses and the absent `/bot` panel are unchanged.

The owner Connect action authorizes pairing and starts the OTP/plan runtime.
The legacy standalone
worker's configuration is unchanged. No provider settings or production
credentials are installed by changing this source.

Temporary website network failures and HTTP 408/429/500/502/503/504 cause
5/10/20/30-second retries capped at 30 seconds without terminating WhatsApp.
Completion acknowledgements survive these retries; an executed command is not
replayed. Invalid authentication/control data still stops that worker.
Connection status comes directly from WhatsApp instead of waiting for the
five-minute background monitor.

Render's three-minute public health self-ping is described in
[SIGNALING_HOSTING.md](SIGNALING_HOSTING.md). It needs no GitHub Actions. If the
server is already asleep, the owner **Wake connection service** button sends an
external request. Self-pings cannot promise uninterrupted Free-plan uptime.

## Verification

Run `npm run test:owner`, `npm --prefix services/signaling-server test`,
`npm run test:developer:bot`, `npm run test:owner:browser`, and `npm run build`.
These local tests use synthetic accounts and storage. They do not pair or send
messages through a real WhatsApp account. Deploy the matching website and
combined worker code before checking a real OTP or plan request.
