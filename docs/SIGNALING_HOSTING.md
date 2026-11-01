# Signaling deployment: Vercel website, separate WebSockets

Keep the existing website on Vercel. Deploy only
`services/signaling-server` to a host that supports long-lived WebSockets.
The signaling service keeps temporary room/socket metadata in RAM and requires
no application database. It does not store chat, files or video.

## Render free configuration

The root `render.yaml` selects `plan: free`, Node.js 24, `npm ci`, `npm start`
and `/healthz`. Set `ALLOWED_ORIGINS` to the exact Vercel site origin, such as
`https://your-site.vercel.app`. Use comma-separated origins for additional
approved domains. Do not use `*`.

Set these variables in Vercel, then redeploy the website because public values
are included at build time:

```text
NEXT_PUBLIC_SIGNALING_URL=wss://YOUR_SIGNALING_HOST/v1
NEXT_PUBLIC_MUVLK_SIGNALING_ORIGIN=wss://YOUR_SIGNALING_HOST
```

`GET https://YOUR_SIGNALING_HOST/healthz` must return JSON with `status: ok`.
HTTP 503 alone does not identify the cause: check Render's deployment logs,
service status, free-hour allocation and whether the configured host exists.
Cold starts can initially fail, so retry after startup. Repeated health pings
cannot repair a crashed build or an exhausted allocation.

## Health diagnostics

`.github/workflows/keep-alive.yml` is now manual-only. It validates HTTP status
and health JSON against the configured HTTPS `KEEPALIVE_URL`. The former
five-minute Actions schedule and HTTP self-ping were removed. This change takes
effect in GitHub only after an approved default-branch update.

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
