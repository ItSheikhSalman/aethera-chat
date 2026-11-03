# Standalone GharWork-style Phase 3 example

**IMPLEMENTED / TESTED:** separate mock customer/provider booking interface,
backend membership/device authorization and two real browser SDK peers.
No real GharWork repository, account or production configuration is used.

## Local Development: run two browsers

From the repository root (on this workstation, `D:\MuvlkSecrets\muvlk-call-ui`):

```powershell
npm.cmd --prefix packages/sdk ci
npm.cmd run sdk:build
npm.cmd run sdk:example
```

Open `http://127.0.0.1:3042` in two separate browser profiles (or one regular and
one private context). Tabs sharing a profile share the mock HttpOnly login
cookie and must not be used as two users. Keep the example server running.

1. In the first profile choose **Customer Ali**, then **Log in**.
2. In the second choose **Provider Ahmed**, then **Log in** and **Accept booking (provider)**.
   Authorization before acceptance fails. Outsider login cannot join the booking.
3. Click **Connect** in both profiles. Wait for status `connected` and one
   connected device before sending.
4. Type messages in both interfaces. The delivery line moves from `queued` to
   `sent` and then `delivered` after the other device's encrypted ACK.
5. Click **Refresh grant** before the 60-second grant expires. Old channels
   close and fresh proof reconnects. Alternatively wait for expiry: the SDK
   closes direct channels and blocks sends. The session lasts 180 seconds from
   acceptance; refresh never extends that session.
6. From the provider, click **Revoke customer** or **End session**. Channels
   close; messaging fails without fresh backend authorization. After ending
   or session expiration, restart the sample to create a new booking lifecycle.

In ephemeral mode reload loses keys. For the same `phone` slot, log in, click
**Re-enroll this device**, then **Connect**. On the still-running counterpart,
review the change and click **Approve peer re-enrollment** before reconnecting.
This explicit button models approval only; real applications need their own
secure verification policy. Do not turn key-change errors into automatic pin
clearing. Use **Disconnect** for a temporary disconnect without destroying keys.

## Persistent history demonstration

Keep the same loopback server/origin running; use separate browser profiles.

1. Customer/provider log in. Select **External encrypted history** (or local/
   hybrid), enter a strong device passphrase, and **Create saved device** on each
   first-use profile. The backend never receives the unlock secret.
2. Provider accepts booking. Both **Connect** and wait for data channels.
3. Customer sends; provider decrypts. Live delivered requires encrypted ACK;
   **Storage: synced** is a separate storage acknowledgment.
4. Inspect `artifacts/gharwork-history.json`: ciphertext/public metadata only;
   no message text, private keys or vault passwords.
5. Refresh both pages. Select the same mode, enter the original passphrase and
   **Unlock saved device**. **Load history** decrypts original messages locally
   without reconnecting, resending or sending ACKs. **Older messages** paginates.
6. Outsider login cannot authorize history. Automated checks also reject missing
   cookies/tokens and cross-account/conversation reads and writes.
7. Wait for live grant expiry: channels close but fresh authorized history loads.
   **End session** stops new offline creation and retains history. **Revoke
   customer** additionally denies customer history access.
8. **Log out and lock device** clears displayed text/keys. Explicit key reset
   makes old external history undecryptable; this is not cross-device recovery.

Hybrid **Synchronize history** resumes ciphertext outbox uploads. The offline
checkbox saves without a live channel for a previously enrolled recipient.
Actual network-offline creation needs still-valid cached authorization; external
failed-write retries are memory-only. See [sync/offline limits](HYBRID_SYNC.md).
Chrome process restart recovery is tested with persistent browser profiles.
Backend restart invalidates its process-local cursors/tokens; see the sync guide.

For ephemeral demonstration use the default mode and send. Refresh has no
history or saved SDK identity; reuse of `phone` requires explicit re-enrollment.
Backend public enrollment metadata remains, but no ephemeral message records.
Ending live transport does not automatically delete persistent history.

The example uses local host ICE candidates (`iceServers: []`), without paid
services. Tests prove loopback Chrome connectivity, not internet NAT traversal.
Do not expose this example's mock login to the internet.

## Backend workflow

`examples/gharwork/server.mjs` binds HTTP and an isolated instance of the existing
signaling implementation to loopback only. It generates one random application
master secret in server RAM; only its SHA-256 hash configures Phase 1. Neither
secret nor hash is returned to the browser. No credentials are in WebSocket URLs.

| Sample endpoint | Responsibility |
| --- | --- |
| `POST /api/login` | Test-only role selection; creates an expiring HttpOnly SameSite=Strict cookie |
| `POST /api/accept` | Logged-in provider accepts booking, then backend creates a Phase 1 session |
| `POST /api/authorize` | Checks cookie/membership/acceptance, fixes participant ID, validates device/origin, requests a short grant and returns `{grant, session}` |
| `GET /api/session` | Authenticated booking member obtains approved public device registry |
| `POST /api/reenroll` | Authenticated member explicitly revokes own device slot before new enrollment |
| `POST /api/revoke-customer` | Provider revokes the customer and disables current booking authorization |
| `POST /api/end` | Provider terminates session and booking authorization |

POST requires exact same-origin JSON requests, bounded bodies and a body deadline;
responses are no-store. Frontend text uses `textContent`, and CSP denies framing
and external scripts. The unprotected role chooser is deliberately mock
authentication. Its HTTP cookie omits `Secure` only for loopback development.
It is not a deployable production login or complete rate-limit/audit system.

Replace the sample backend with the application's existing authentication,
booking/device policy, secure cookies/CSRF protection and server-side session
mapping. Use the [Phase 1 API](../../../docs/INTEGRATION_PHASE1.md), with the
application credential exclusively on that backend:

1. Verify authenticated customer/provider membership in the accepted booking.
2. Create or find that booking's Muvlk session, bounded by configured capacity
   and lifetime. Persist only the application's booking mapping if needed;
   Muvlk itself has no required message database.
3. Approve each device's Ed25519/encryption public keys and exact frontend origin.
4. Return short-lived grants over authenticated HTTPS. Fetch registry metadata
   only for current authorized booking members. Never trust a submitted user ID.
5. Recheck business policy for refresh, revocation, device replacement and end.

Register exact HTTPS application origins and the existing signaling WSS endpoint
using operator-controlled Phase 1 configuration. One existing signaling process
must own both HTTP authority and participant sockets. Do not put its application
credential in `NEXT_PUBLIC_*`, URLs or frontend bundles. Configure the existing
STUN/TURN policy for intended networks; no new infrastructure was provisioned.

## Automated demonstration

```powershell
npm.cmd run test:sdk:browser
npm.cmd run test:sdk:storage
```

This starts ephemeral local test-only servers, two isolated Chrome browser
contexts and actual RTCDataChannels, then checks proof, encryption, delivery,
refresh, replay, key changes, revocation and expiry. It also verifies no session
exists before provider acceptance. Test fixture scripts are served only when
the test explicitly enables them. Servers/browsers are closed afterward.

The storage command runs vault, four modes, security/quota/retention, real
offline/process-restart hybrid and actual UI tests. See [reference backend](EXTERNAL_STORAGE_EXAMPLE.md),
[adapter](STORAGE_ADAPTER.md) and [report](../../../docs/INTEGRATION_PHASE3_REPORT.md).
