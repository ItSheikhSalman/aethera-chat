# Isolated interface deployment prerequisites

This guide prepares an optional controlled-origin service; it does not authorize
deployment. No infrastructure, DNS, production credentials or live service is
changed by this package. The initial interface supports ephemeral and encrypted
local text messaging only. Media, attachments, external/hybrid storage and recovery
are not isolated-interface features.

Production use requires the application-specific authentication, enrollment and
booking callbacks described here. Passing a local example is insufficient. Record
actual test and deployment evidence separately; this guide makes no readiness or
browser certification claim.

## Origin and ownership

Choose a dedicated HTTPS origin controlled by the Muvlk interface operator, such
as `https://private-chat.example`, and exact permitted application origins, such
as `https://gharwork.example`. These names are illustrative. The origins must be
different and must have distinct hostnames; changing the port alone is rejected
because cookies are not isolated by port. The embedding application must not be
able to modify files, scripts,
authentication configuration or deployments on the isolated origin.

Prefer a dedicated site when same-site subdomain administration would grant the
embedding party influence over cookies or neighboring applications. Production
authentication must use a `__Host-` session cookie with `Secure`, `HttpOnly`,
`SameSite=None`, `Path=/` and no `Domain` attribute. Avoid Domain cookies shared
with the parent. Cookie configuration and enforcement belong to the independent
authentication service; the package does not generate a production login cookie.

Do not share the origin with untrusted uploads, a CMS, tag managers, analytics,
third-party JavaScript or a service worker that can replace interface responses.
The deployment/CDN must serve reviewed local artifacts without script injection.
Keep DNS, TLS, hosting and release permissions under the same controlled boundary.

## Build artifacts

The isolated build deliberately consumes the existing built SDK without rebuilding
or modifying its shared source/output:

```powershell
npm.cmd --prefix packages/isolated-interface run build
```

Before building, provide reviewed `packages/sdk/dist/browser.js`, its declarations
and the isolated SDK build-tool dependencies already required by this workspace.
Select that SDK artifact explicitly in a release process. Do not treat a stale
local `dist` directory as evidence of the intended source version.

The build creates the parent mount bundle, frame bundle, declarations and a local
copy of the SDK browser bundle. `dist/manifest.json` records their SHA-256 digests
and sizes. Preserve the manifest with source revision and test evidence. Serve
only the declared frame assets through the service's route table; do not expose
the repository, test fixtures, source maps, environment files or arbitrary paths.
The package is private and must remain unpublished until separately authorized.

## Required backend policy

Create the service using the server-only `createIsolatedService` export. The
configuration requires `publicOrigin`, exact `parentOrigins`, `signalingUrl` and
the following callbacks. All callbacks must honor their `AbortSignal`; the service
also rejects late results, but cannot undo side effects in uncooperative callbacks.

| Callback | Required production responsibility |
| --- | --- |
| `authorizeLaunch` | Authenticate the integrating backend principal; derive current account, participant, approved device slot, booking/conversation, Muvlk session, expiry and exact parent origin. Reject unauthorized or completed bookings. |
| `authenticateFrame` | Verify an independent controlled-origin user login on every request and return trusted `accountId` and `subjectId`. Never authenticate with the parent-visible launch or frame bearer token alone. |
| `authorizeAccess` | Recheck current user/account binding, session/booking membership, revocation and the requested operation. Return literal `true` only when allowed. |
| `authorizeDevice` | Verify durable device approval and pinned public keys, then obtain a scoped Phase 1 grant for the controlled origin. Possession proof is necessary but is not approval of new keys. |
| `fetchSession` | Return the authoritative current registry for this authorized session; never accept participant identity from browser claims. |
| `historyAuthorization` | Required only for local mode: authorize this account/device/conversation and retained session registries using the SDK history contract. |

The caller must provide an authenticated backend route around `issueLaunch`.
The package supplies no public registration or launch-issuance endpoint. Enforce
backend authentication, business authorization, CSRF protection where cookies are
used, request limits and safe audit metadata there. Do not expose application
master credentials to the parent browser or frame.

Independent controlled-origin login must exist before redemption. Arrange and test
the account mapping between the integrating application and that login service.
An integrating application's ability to issue a launch must not let it impersonate
a controlled-origin subject, overwrite an approved device key or bypass explicit
enrollment verification. Store enrollment and revocation durably in the selected
authentication/backend system. New/replacement devices require an approved
workflow; unexpected key changes must fail rather than silently clear pins.

The reference UI does not implement login, federated identity, recovery or a
top-level enrollment ceremony. Supply those integrations separately. A public
mock role chooser or a callback that trusts request JSON is unsuitable here.

## Browser authentication and local storage

For cross-site embeds, the required `__Host-` session cookie uses
`SameSite=None; Secure` in addition to HttpOnly/host-only restrictions. This alone
does not override browser third-party cookie blocking. Partitioned cookies and
storage-access APIs also have distinct login, partition and user-gesture rules.
Do not assume a login established in a top-level tab will be available in every
embedded context.

Test the intended authentication flow in each supported real browser and privacy
mode. If the independent session cookie is unavailable, reject the frame request
and show a blocked interface. Do not send the login cookie/token through the
parent, relax origin checks or use the launch token as an authentication fallback.
Any alternative authentication flow must preserve the independent controlled-
origin identity boundary and be separately reviewed.

Test IndexedDB/CryptoKey storage in the embed under the real top-level origin.
Storage may be denied, partitioned or evicted. Local mode requires explicit vault
creation/unlock within the frame and fresh history authorization. Record quota,
reload, private-browsing and data-clearing behavior. Standard session-based Muvlk
remains database-free; this optional local mode does not change that default.

## Signaling, TLS and network configuration

Use the existing long-running signaling service and opt-in integration authority.
Register the **controlled frame origin** in the Phase 1 application registry;
device grants originate there. The allowed parent origins belong in the isolated
service's `parentOrigins` configuration, not as a substitute for the frame origin
in grants. Keep app credentials in backend configuration and record a rotation
procedure. Do not put authority state in a serverless request instance.

Configure an exact `wss://.../v1` signaling URL without credentials or query
parameters. Set explicit STUN/TURN servers appropriate to the network. For relay-
only privacy, configure `iceTransportPolicy: 'relay'` and authenticated TURN
credentials; the service rejects relay configuration without them. TURN
availability, quotas and credential rotation need operational verification.
Loopback host-candidate tests do not prove connectivity through real NATs or
public TURN. The interface currently uses a static ICE configuration for the
short view lifetime; refresh expiring TURN credentials through an appropriate
backend service configuration/lifecycle.

Terminate HTTPS at the process or a controlled reverse proxy. Set `trustProxy:
true` only when the application port cannot be reached except through that proxy.
The proxy must remove attacker-supplied forwarding headers and set exactly
`X-Forwarded-Proto: https`. Preserve the configured Host, and reject unexpected
hosts at the edge. The service checks Host and secure transport but does not
authenticate a proxy merely because it sent a forwarding header.

Preserve the response CSP, Permissions Policy, no-store, no-referrer, nosniff and
HSTS headers. Do not append a weaker CSP, allow wildcard `frame-ancestors` or
inject scripts to work around integration failures. The configured CSP includes
Trusted Types enforcement and an HTTP sandbox; validate the actual delivered
headers through the production proxy. Do not add camera, microphone or screen
permissions for this initial interface.

## Capacity, health and safe monitoring

The service maintains bounded in-memory authority: up to 256 outstanding
launch/view entries; launch tokens last at most 30 seconds and views last at most
five minutes, both bounded by session expiry. Redeemed launches are single-use.
SDK grant refresh cannot extend an expired view. Issue a new authorized launch
for a new view; the frame cannot resume a consumed URL after navigation/reload.

The service bounds frame/API request sizes, response sizes, sequences, concurrent
operations, per-entry requests and address-rate entries. There are at most 32
pending launch authorizations and 64 in-flight HTTP requests. Reverse-proxied requests
share the TCP proxy address for its local address limiter. Add appropriately
scoped limits at the trusted edge and authenticated issuance route; do not
interpret the in-process limiter as distributed abuse protection.

`GET /healthz` requires readable frame assets and reports that the service is running. It does not test authentication
callbacks, booking policy, signaling readiness, TURN, vault access or browser
connectivity. Add separate synthetic checks using test accounts and safe sessions.
Monitor aggregate status/error counts and resource usage without bodies, bearer
tokens, application secrets, account identifiers, private keys, passphrases or
message content. Redact `/frame/<binding>` and `/config/<binding>` in access logs;
avoid logging frame API headers and payloads. Do not forward raw callback errors
to users or logs containing sensitive input.

Multiple replicas require shared transient authority with atomic token redemption
and sequence/revocation state, or a documented single-owner routing model. This
implementation supplies neither cross-replica coordination nor durable active
views. Do not load-balance an existing view arbitrarily between process instances.
WebRTC remains subject to the SDK's mesh/session limits and TURN resource costs.

## Restart, rollback and release evidence

A process restart invalidates its launches, frame access tokens and views. The
client fails closed when authorization/heartbeat fails; it does not recover the
old view from a new process. Durable user, booking and approved-device data belong
in the application authentication backend. Back up that metadata using its
operational procedures. Encrypted browser-local history is not backed up by this
service, and a lost vault may make retained ciphertext undecryptable.

Before upgrading, retain the prior reviewed bundles, server code and manifest.
Drain or close current views deliberately, restart the single owner with the new
version and issue fresh launches through current authorization. Rollback restores
the previous reviewed artifact/configuration and still requires new launches.
Never roll back to bypass a security gate or silently replace user device keys.

Release verification must cover independent login failure, launch replay,
cross-account/session/origin/source attempts, invalid sequences, revocation and
expiry, key substitution, CSP/Trusted Types enforcement, message content remaining
inside the frame, local vault lifecycle, storage denial, proxy headers and cleanup.
Record actual Chrome/Firefox/Safari and mobile-device evidence where available;
desktop emulation is not physical mobile validation. No deployment, production
validation or independent security audit is implied by successful local tests.

Review [the security boundary and remaining risks](SECURITY.md), especially
malicious-parent clickjacking, before selecting the embedded interface for a
high-assurance workflow.
