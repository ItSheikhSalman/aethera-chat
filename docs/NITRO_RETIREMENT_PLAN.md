# Legacy Nitro disposition

> Archived provider observations: preview URLs, Nitro endpoints and recorded deployment hashes below are historical evidence, not current production configuration. Use [canonical production origins](PRODUCTION_ORIGINS.md). This record does not authorize enabling Nitro or changing services.

Date: 2026-11-02. Status: **RESOLVED: compatible dependency remediation;
INCOMPLETE: external consumer evidence; BLOCKED: operational isolation.**
No source was deleted and no live setting was changed.

## Verified dependency boundary

The official website's inspected public chat bundle embeds Render
`wss://muvlk.onrender.com/v1`. Its CSP permits Render, not the Nitro hostname.
Current source has no Nitro rewrite or proxy. The verified legacy Vercel project
remains `vercel-signaling`, root `services/vercel-signaling`, branch `main`,
Node 24, domain `muvlk-signaling.vercel.app`.

The prior read-only probe returned HTTP 200 at Nitro `/health`, but a WebSocket
upgrade at `/api/signal` returned 426. Health alone does not establish socket
compatibility. Current Vercel documentation supports WebSockets with Fluid
compute; this retained adapter's deployed behavior has not been validated.

The prior candidate updated Nitro to 2.13.5, node-forge to 1.4.2 and source-map-js
to 1.2.2. This candidate additionally pins tested overrides for `glob` 14.0.3 and
`minimatch` 11.0.3. The current audit reports zero moderate, high or critical
entries and three low affected-package entries, all tracing to one `deepmerge`
advisory, GHSA-gcqx-w48m-w2h4. This supersedes the earlier eight moderate/two low
result; npm counts transitive affected packages as well as the underlying issue.
No compatible patched deepmerge release was available (registry latest 4.3.1).
The suggested Nitro 0.0.0 downgrade was not applied.

The retained deepmerge call in `@rollup/plugin-node-resolve` merges an empty
object and its own static defaults during build. It is not part of the legacy
HTTP/WebSocket request handler. Limit builds to reviewed trusted source and
lockfiles. This narrows exposure; it does not erase the advisory. Runtime
authorization remains the larger risk. Offline `npm ci`, node-server and Vercel
preset builds, and real loopback HTTP/WebSocket lifecycle tests pass. HTTPS
download failures were resolved using checksum-matching cached packages; TLS
verification was retained. This is source remediation; the live
deployment was not changed. The JSON handler trusts caller-supplied rendezvous IDs without the
supported Render room/grant authority. A dependency-only fix would not establish
equivalent authorization or cross-instance behavior.

Unknown cached/external consumers cannot be excluded from repository source or
safe public probes. No automatic redirect, route removal, Git disconnection,
deployment protection change or domain retirement has been applied.

`scripts/audit-legacy-consumers.mjs` summarizes a bounded, normalized JSON-lines
operator export with `timestamp`, `path`, `status` and optional `origin` fields.
It counts `/api/signal` requests, upgrades, 426 responses and owned/unknown/missing
origins without emitting query strings, addresses or raw origins. Synthetic
tests verify counts, privacy and bounds. Empty logs never prove consumer absence.

```text
node scripts/audit-legacy-consumers.mjs --input <private-normalized-export> --start <ISO-start> --end <ISO-end> --output <new-summary>
```

Missing evidence is the actual Vercel deployment/alias inventory and rollback
IDs, aggregate request/WebSocket coverage over the agreed client-retention
window, export completeness, and acknowledgements from owners of cached/SDK or
external integrations. Source search found no official website dependency.
No production request log or consumer inventory was accessed here.

## Safe operator sequence

1. Review aggregate request/upgrade logs over the supported client-retention
   window and inventory owned integrations. Avoid exporting customer identities,
   messages or credentials. Record source commit, deployment ID and effective
   configuration for rollback.
2. If consumers exist, migrate them to Render's actual `/v1` protocol and
   authentication, then validate expiry/revocation, origin/room authority,
   cross-application isolation, reconnect and load. A URL replacement is not
   protocol migration. Keep the old service available until that migration is
   verified; do not describe the current prototype as secure production signaling.
3. When evidence establishes that no required consumers remain, obtain approval
   to isolate automatic deployments **and** public access, then retire the alias
   safely. Merely stopping new builds leaves the vulnerable deployment public.
4. Preserve its source/history and rollback reference. Do not fold this change
   into the signaling-only Render service or enable the combined bot on Free.

If Nitro must remain a supported production service, address the remaining
dependency advisories, implement supported admission/grant/revocation semantics, verify
the effective Vercel upgrade adapter and shared instance state, then run the same
authorization/transport acceptance tests. These are not certified or completed
by this retirement plan. No active-service rewrite was justified by the available
consumer evidence.

The current target keeps the Vercel website, Render signaling and approved
Supabase shared state. No website move or provider change is automatic.
Retiring the older Vercel project is an operational action requiring approval;
publishing this plan does not perform it.
