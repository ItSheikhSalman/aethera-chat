# Signaling deployment: Vercel website, separate WebSockets

Keep the existing website on Vercel. Deploy signaling and the owner-controlled
WhatsApp worker together to Render, which supports long-lived WebSockets.
The signaling service keeps temporary room/socket metadata in RAM and requires
no application database. It does not store chat, files or video.

## Render free configuration

The root `render.yaml` selects `plan: free`, Node.js 24, the repository root,
and `/healthz`. `npm --prefix services/signaling-server ci` installs dependencies
in both service folders through the signaling package's install hook, then runs
`npm --prefix services/signaling-server start`. That default command starts
signaling and the owner worker without enable/disable flags. See
[SIMPLE_WHATSAPP_BOT.md](SIMPLE_WHATSAPP_BOT.md) for matching live root/build/start
settings and the bot's database credentials. Signaling alone remains available
with `npm --prefix services/signaling-server run start:signaling`.
Set `ALLOWED_ORIGINS` to the exact Vercel site origin, such as
`https://muvlk.vercel.app`. Use comma-separated origins for additional
approved domains. Do not use `*`.

Set these variables in Vercel, then redeploy the website because public values
are included at build time:

```text
NEXT_PUBLIC_SIGNALING_URL=wss://muvlk.onrender.com/v1
NEXT_PUBLIC_MUVLK_SIGNALING_ORIGIN=wss://muvlk.onrender.com
```

`GET https://muvlk.onrender.com/healthz` must return JSON with `status: ok`.
HTTP 503 alone does not identify the cause: check Render's deployment logs,
service status, free-hour allocation and whether the configured host exists.
Cold starts can initially fail, so retry after startup. Repeated health pings
cannot repair a crashed build or an exhausted allocation.

## Health checks without GitHub Actions

The owner has opted out of GitHub Actions. The previous workflow remains in
`.github/workflows-disabled/keep-alive.yml`. The server's original self-ping,
removed in commit `002952a`, is restored in `services/signaling-server/selfPing.js`.
After the listener starts it requests its public `/healthz` immediately and
every three minutes. Render provides `RENDER_EXTERNAL_URL` automatically.
The same mechanism runs in the signaling-only and combined bot entry points.

Optional settings: `SELF_PING_URL` overrides the HTTPS origin (or full `/healthz`
URL), `SELF_PING_INTERVAL_MS=180000` selects the interval, and
`SELF_PING_ENABLED=0` disables it. Intervals outside 60000-600000 ms fall back
to three minutes. Requests time out after 30 seconds, cannot overlap, release
their response body and stop with the server. Failures retry on the next tick.
Logs report `[KeepAlive] Health ping OK.` or a sanitized failure. No public URL
means no local ping. No new dependency, paid service or Actions runner is needed.

The old default-branch schedule remains until that branch archives its workflow
or the repository owner selects Settings > Actions > General > Actions permissions
> Disable actions > Save. Disabling Actions needs no website deployment or Render
setting change. A local archive is not proof the remote repository is disabled.

The public `/healthz` remains available for an ordinary on-demand health check.
Render Free can sleep when idle, take time to wake, or exhaust its free allocation.
Health pings cannot guarantee uninterrupted uptime or repair a crashed build.
A self-ping runs only while the process is running. After an actual spin-down,
the first external request must wake it. It cannot guarantee continuous uptime,
recover a crashed build or replenish Render's free-hour allocation.

Required client PING/server PONG handling remains. A 30-second sweep terminates
sockets with no application PING for 60 seconds; it is connection liveness,
not a hosting uptime guarantee. The optional bot monitor checks local state
every 300000 ms, makes no self-HTTP requests and cannot wake Render.
See [Render deployment](RENDER_DEPLOYMENT_GUIDE.md) for the combined option.

## Free alternative for signaling

Cloudflare Workers Free plus WebSocket Durable Objects is a suitable alternative
for signaling: there is no Render-style idle server to keep awake, and the
website can stay on Vercel. Free usage has daily request and compute limits;
it is not unlimited or a lifetime availability guarantee.

This requires a Worker-specific adapter. Vercel request functions and a plain
stateless Worker cannot replace the existing shared WebSocket room server just
by changing the URL. Use WebSocket hibernation and temporary room/socket state;
do not store application messages. On the Cloudflare Free plan, Durable Objects
require the provider's SQLite-backed namespace even when the application never
reads or writes a database. If absolutely no database-backed infrastructure is
acceptable, this option does not meet that stricter requirement.

The existing `services/vercel-signaling` prototype is not a verified production
replacement: it lacks parity for binary encrypted envelopes, targeted routing
and the existing protocol's security limits. Do not silently switch to it.

Official documentation:

- https://render.com/docs/free
- https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule
- https://docs.github.com/en/billing/concepts/product-billing/github-actions
- https://developers.cloudflare.com/workers/platform/pricing/
- https://developers.cloudflare.com/durable-objects/platform/pricing/
- https://developers.cloudflare.com/durable-objects/best-practices/websockets/
