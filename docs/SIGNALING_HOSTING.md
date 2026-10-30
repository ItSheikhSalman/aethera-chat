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

## Five-minute health checks

`.github/workflows/keep-alive.yml` requests the public health endpoint every
five minutes on a best-effort GitHub schedule. Set repository variable
`KEEPALIVE_URL` to the real HTTPS `/healthz` URL. A manual run is available under
Actions. The workflow now fails on HTTP/network errors and invalid health JSON
instead of reporting a broken service as healthy.

GitHub schedules can be delayed or skipped and private-repository Actions
consume the account's included minutes. Even a job shorter than one minute is
rounded up for billing, so roughly 8,640 runs per 30 days can exceed a free
private-repository allowance. Avoid three long sleep/ping loops per run.
For a private repository, an external free five-minute HTTP monitor or
cron-job.org can run `GET /healthz` without consuming GitHub Actions minutes;
its account and target URL must be configured by the operator.

An in-process five-minute public self-check uses `RENDER_EXTERNAL_URL` when
available. A stopped process cannot wake itself. Neither internal nor external
checks promise uninterrupted service or change Render's free-tier limits.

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
