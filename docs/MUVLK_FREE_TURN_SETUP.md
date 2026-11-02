# Coturn on an existing free host

Status, 2026-11-02: preparation tested; no relay host provisioned or deployed.
The missing resource is **one operator-controlled Linux host with public UDP
reachability**, supplied without a hosting charge (for example a university VM).
Coturn is free software. Existing computer/network costs still apply; no hosted
provider capacity, perpetual uptime or unlimited bandwidth is promised.

## Available evidence and zero-cost choices

No accessible SSH/OCI host configuration, Docker runtime, WSL distribution,
actual coturn config, or local TURN secret was found. Current Render signaling
accepts WSS but explicitly returns `TURN credential service not configured`.
The website-host fallback gave no STUN UDP reply and TCP/TLS relay-port probes
timed out. The user's successful inter-city DIRECT path is preserved.

- Prefer an existing university Linux VM with a public address, DNS and permission
  to expose UDP. A home Linux machine can work only if its public-IP/port-forwarding
  policy permits it; CGNAT or blocked inbound UDP prevents this setup.
- [Oracle Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)
  documents eligible VM shapes, but regional capacity can be unavailable and idle
  instances can be reclaimed. No tenancy/slot was verified. Stay on explicitly
  Always-Free-eligible resources; do not upgrade to paid capacity to unblock this.
- [Cloudflare TURN](https://developers.cloudflare.com/realtime/turn/faq/) documents
  a 1,000 GB free allowance followed by usage billing. That is not an unlimited
  zero-cost commitment or permission to use its service. It was not enabled.
  No public shared credentials, unapproved relay or third-party STUN was added.

## Prepare the matching private configuration

The current issuer uses coturn's temporary REST credentials: expiry-prefixed
username and HMAC-SHA1 password. The shared root stays on coturn and Render only.
No changes to personal DIRECT/RELAY_ONLY or SDK encryption are needed.

1. Copy `infra/coturn/policy.example.json` to a private operator location. Replace
   the required host/IP fields with the real owned DNS name and public IPv4.
   If NAT maps a private interface, add its RFC1918 `privateIp`; configure the
   matching network mapping. Placeholder/reserved hosts and addresses are refused.
2. Supply the **existing** matching `TURN_SHARED_SECRET` in the operator process
   environment. If none exists, the explicit `--generate-new-turn-secret` switch
   creates a dedicated random root only for this new relay. It refuses to replace
   an existing environment secret. Never reuse website/session/database roots.
3. Generate into a new directory. No network connection or service start occurs:

```text
node scripts/turn/prepare.mjs --policy /private/turn-policy.json --output /private/new-turn-bundle
```

For a newly approved relay with no existing root, append
`--generate-new-turn-secret`. No real root was generated during preparation.
The directory is owner/SYSTEM-only on Windows, owner-only on Linux. Existing
output is never overwritten. It contains:

| File | Destination after explicit deployment approval |
| --- | --- |
| `turnserver.conf` | Private coturn server config; contains shared secret |
| `render-turn.env` | Render signaling env: matching host, realm, TTL and shared secret |
| `vercel-turn.env` | Website env: public `NEXT_PUBLIC_TURN_HOST` only |
| `manifest.json` | Ports and explicit unverified allocation/deployment status |

Keep all generated files outside Git; scanner/ignore guards reject accidental
publication. Preserve the earlier Vercel import; merge this public TURN variable
into a new reviewed import only after the real service is verified.

## Host installation after approval

Use a maintained Linux coturn package, or pin a reviewed upstream container image
by digest. The existing Docker example is Linux host-networking configuration;
its unpinned image tag is not a verified release artifact. Do not start it blindly.
For a native installation, install coturn from the distribution's maintained
repository, install the generated config at the service's configured path, and
restrict it to root plus the coturn service account (for example mode 0640).

Install a valid certificate/key for the host at `/etc/coturn/certs/fullchain.pem`
and `privkey.pem`; restrict key access to the service account. An existing domain
and ACME can supply a certificate without a certificate fee. Configure automatic
renewal and the required service reload; no domain was registered or certificate
issued here. The generated profile requires TLS; do not disable certificate
verification or use a fake hostname to satisfy it.

Open UDP/TCP 3478, TLS TCP 5349, and **UDP 49160-49259** in both host and provider
firewalls (or the reviewed policy range, maximum 1,000 ports). Keep the CLI
disabled. Private/link-local/loopback/multicast destinations are denied. TCP client
transport remains available; `no-tcp-relay` disables RFC6062 TCP peer allocations,
not WebRTC UDP relay reached over a TCP/TLS client connection. Quotas and bandwidth
caps limit concurrent abuse but do not guarantee a provider's monthly free quota.
Protect operational logs and monitor allocations/bandwidth without payload logs.

Render must retain signaling-only startup and existing origin/admission policy.
Set the generated `TURN_HOST`, `TURN_REALM`, `TURN_CREDENTIAL_TTL_SECONDS` and
`TURN_SHARED_SECRET` together. A Render restart drops RAM sessions; coordinate
that change. Never run coturn or the combined bot inside Render Free's HTTP
service as a substitute for a UDP-capable host.

## Acceptance, before claiming relay readiness

1. Confirm DNS, valid TLS and reachable UDP/client/relay ports from outside the
   host network. Confirm coturn actually accepts the generated profile.
2. In an approved isolated personal room, obtain a temporary credential through
   normal signaling admission. Verify its username expiry; allocate successfully
   with it and verify a tampered/expired credential cannot create a new allocation.
   An existing allocation may live until its lifetime expires; token expiry does
   not retroactively prove that all relay allocations instantly disappear.
3. Connect two approved devices on different networks in RELAY_ONLY. Verify the
   selected ICE candidate pair includes a relay, then voice/video, screen-share
   replacement, exact encrypted file transfer, reconnect and cleanup. Gathering
   one relay candidate alone is not an end-to-end media pass.
4. Stop only the test relay under the approved test scope; RELAY_ONLY must fail
   closed. Test DIRECT independently and retain its working host/srflx path.
5. SDK callers explicitly supply fresh authorized `iceServers`; the advanced SDK
   does not automatically retrieve personal-chat TURN credentials. See the
   [GharWork guide](GHARWORK_MUVLK_INTEGRATION_GUIDE.md).

Local tests: `node --test scripts/turn/prepare.test.mjs` covers configuration
injection/host/IP/port/TTL/secret bounds, matching temporary-credential generation,
server/public separation, private ACLs and overwrite refusal. Existing TURN
security/configuration tests have 25 passing assertions. A local synthetic Chrome
test exchanged data/audio/video via host/host candidates without STUN/TURN.
Authenticated live allocation, expiry rejection at coturn and two-network relay
media remain **INCOMPLETE** because no authorized host exists. No relay success
is inferred from the production Next.js build or synthetic tests.
