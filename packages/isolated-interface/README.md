# Optional Muvlk isolated-origin interface

Private package `@muvlk/isolated-interface` 0.1.0. The separate controlled Muvlk
origin owns the composer, plaintext rendering, device keys and encrypted local
vault. The parent receives only coarse lifecycle states. The direct developer SDK
remains available with its original, different JavaScript trust model.

**Locally tested:** encrypted text, ephemeral/local modes, independent-origin
authentication, restricted lifecycle bridge, real Chrome origin isolation and
hostile-message cleanup. **Not production validated or independently audited.**
See [actual results](docs/REPORT.md), [security boundaries](docs/SECURITY.md),
[API](docs/API.md) and [deployment prerequisites](docs/DEPLOYMENT.md).

## Local Development: run the standalone reference

From the workspace root:

```powershell
npm.cmd --prefix packages/isolated-interface run build
npm.cmd --prefix packages/isolated-interface test
npm.cmd --prefix packages/isolated-interface run test:browser
npm.cmd --prefix packages/isolated-interface run example
```

The build consumes the existing reviewed `packages/sdk/dist/browser.js` and SDK
declarations, with the existing pinned SDK build tools. It does not modify SDK
source/output. Its manifest records exactly which SDK artifact was consumed.
The Phase 4 continuation rebuilds and tests this boundary against the current
SDK; see the [current report](../../docs/INTEGRATION_PHASE4_REPORT.md). Media,
files, backups and richer controls remain unavailable through the bridge and
blocked by its content/permissions policies. No publication was performed.

The example prints two **different hostnames**, with random local ports:
application on `http://localhost:...`, Muvlk on `http://127.0.0.1:...`.

1. Open the application URL in two separate browser profiles. Select customer in
   one and provider in the other; click **Log in to application**.
2. In each profile, follow **Authenticate separately on Muvlk origin**, select the
   matching role and authenticate. Return to the original application tab.
3. Provider clicks **Accept booking**. Both choose ephemeral or local mode, then
   **Open private interface**.
4. In local mode, enter a strong test passphrase inside the frame and explicitly
   create a saved device. For a later view use **Unlock saved device** instead.
5. Both click **Connect to session** inside the frame, wait for `connected`, then
   compose messages inside it. The outer application has no message callback.
6. **Load local history** retrieves authorized retained ciphertext and decrypts
   inside the frame. **Lock and close** removes the displayed plaintext and keys
   from the active view. A new launch is necessary to reopen it.

Both login screens are deliberate loopback-only mock authentication. Never deploy
them. Production requires independent controlled-origin authentication and
verified device enrollment. A parent launch token cannot replace that login.
Blocked third-party cookies fail closed; the example does not bypass them.

Views last at most five minutes; example SDK grants last three minutes. **Refresh
access** obtains a new SDK grant without extending the view. Reloading a consumed
frame URL cannot reopen it. Ephemeral key loss requires proper device replacement;
the demo does not silently re-enroll changed keys. Use local mode for repeated
same-device views, or a fresh test browser profile for a fresh mock enrollment.

## React / Next.js frontend

Use the reviewed private package locally in the application's build. Keep the
SDK and isolated package private; package publication is not required. Bundle
the parent entry into the integrating frontend; serve frame assets only from
the independently controlled origin.

```tsx
'use client';
import { useEffect, useRef } from 'react';
import { mountIsolated, type IsolatedHandle } from '@muvlk/isolated-interface';

export function BookingChat({ bookingId }: { bookingId: string }) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    let handle: IsolatedHandle | undefined;
    let cancelled = false;
    void (async () => {
      const response = await fetch('/api/private-chat/launch', {
        method: 'POST', credentials: 'same-origin', signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingId }),
      });
      if (!response.ok) throw new Error('Booking authorization denied');
      const launch = await response.json();
      if (!cancelled && container.current) {
        handle = mountIsolated({
          container: container.current,
          isolatedOrigin: 'https://private-chat.example', // trusted deployment config
          launch,
          onStatus: state => { /* Display only this coarse lifecycle state. */ },
        });
        handle.frame.width = '100%';
        handle.frame.height = '740';
      }
    })().catch(() => { /* Show a generic authorization/connection failure. */ });
    return () => { cancelled = true; controller.abort(); handle?.close(); };
  }, [bookingId]);
  return <div ref={container} />;
}
```

`isolatedOrigin` is a trusted deployment setting, not taken from an untrusted
message. The backend launch must match it. Use the application's CSRF defenses
on its launch route. Never return master credentials or independent Muvlk login
secrets to this component.

## Backend integration

Use `createIsolatedService` from the server export with real implementations of
all required policy callbacks. The integrating backend authenticates users and
accepted bookings, then obtains a launch through the server-only `issueLaunch`
method or an equivalently authenticated server-to-server wrapper you provide.
There is no public launch-issuance API in the isolated service.

The Muvlk-controlled service independently authenticates its own user session on
every frame API request. Map that verified subject to the trusted application
account; check booking/device access every time. Approve pinned device keys before
issuing Phase 1 grants for the **isolated origin**. The frame additionally proves
possession of its signing key. All database/application credentials remain on
backends. See the [typed callback contract](server/index.d.ts).

A launch is one-use, origin/session/account/device scoped, valid for up to 30
seconds. The frame-only access token never crosses to the parent. The bridge has
no plaintext, vault, key, arbitrary URL, message-send or arbitrary crypto command.

## Current limitations

- Isolated mode supports text with ephemeral or local history. It explicitly
  rejects external/hybrid modes and exposes no media, attachment or recovery UI.
  Their direct-SDK work is a separate capability and acceptance process.
- Independent authentication and durable device approval are required production
  integrations. Cookie/storage restrictions vary across browsers and top-level
  sites. Only desktop Chrome was exercised here.
- Malicious parents can hide, overlay, resize or imitate the interface. Origin
  isolation does not eliminate phishing, clickjacking or compromised extensions,
  devices, browsers or Muvlk-origin JavaScript.
- Existing SDK boxes retain their documented static-key limits. This interface
  adds no forward secrecy, post-compromise security, key transparency or audit.
- Authority is bounded and process-local. Restart loses launch/view state;
  multiple replicas require additional coordination. NAT/TURN still apply.

For upgrading a direct integration, replace its text UI and plaintext SDK event
subscriptions with this whole interface. Do not forward composer text or read
receipts through a new bridge. This is an opt-in trust-model change, not a way to
keep an arbitrary parent-owned chat UI while hiding its plaintext from that UI.
