# WhatsApp bot: OTP and plans

The owner requested a simpler bot on November 6, 2026. This behavior supersedes
the manual recovery-receipt and separate pairing/runtime approvals described
in earlier owner setup and activation reports.

## Everyday use

1. Sign in at `/owner/whatsapp` with the existing owner account.
2. Save the bot number, administrator number and pooler hostname in **Bot
   settings** once. Existing saved settings continue to work.
3. Press **Connect WhatsApp** and scan the QR with the configured bot phone.
   The connected account starts OTP and plan handling automatically.
4. Developers send `otp` or `login`, or request a plan. The administrator
   approves a delivered plan request by replying `done` to that request in
   WhatsApp after checking payment.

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

The website needs its existing owner web/control settings, account numbers and
bridge secret. Render runs `services/signaling-server/combined.mjs` with
`MUVLK_BOT_OWNER_CONTROL_ENABLED=1` and matching channel/bridge/account settings.
The configured Supabase runtime connection, initialized bot state and encryption
key are still needed to retain the WhatsApp session on Render's ephemeral disk.
The normal `npm start` in `services/signaling-server` serves signaling only.

For the owner-controlled connection, `MUVLK_BOT_WEB_PAIRING_APPROVED` and
`MUVLK_BOT_ENABLED` are no longer additional approval gates. The owner Connect
action authorizes pairing and starts the OTP/plan runtime. The legacy standalone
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
