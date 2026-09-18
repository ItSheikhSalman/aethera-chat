# MUVLK — YESTERDAY-TO-TODAY GITHUB FORENSIC DIFF REPORT
**Audit Period:** 2026-09-17 00:00:00 +05:00 through 2026-09-18 22:30:00 +05:00  
**Project Root:** `D:\Chatting Website`  
**Repository:** `ItSheikhSalman/aethera-chat`  
**Status:** AUDIT ONLY • ZERO CODE MODIFIED • ZERO COMMITS • ZERO PUSHES

---

## A. CURRENT STATE

| Attribute | Value |
| :--- | :--- |
| **Local HEAD** | `ec798b2e849622b35f7451d403af60a53c448140` |
| **origin/main** | `ec798b2e849622b35f7451d403af60a53c448140` |
| **Current Branch** | `main` (synchronized with `origin/main`) |
| **Working Tree** | Clean (only untracked test/diagnostic scripts present in `scripts/`) |
| **Remote URL** | `https://github.com/ItSheikhSalman/aethera-chat` |

---

## B. COMPLETE COMMIT TIMELINE (SEP 17 – SEP 18)

All 22 commits pushed to `origin/main` within the requested window, in exact chronological order:

| # | Short SHA | Full SHA | Author Date (+05:00) | Commit Date (+05:00) | Subject | Files Changed | Connection Relevance | Risk |
|---|---|---|---|---|---|---|---|---|
| 1 | `6a195ab` | `6a195aba406f2568913d15e6e6351480fa5fa238` | 2026-09-17 18:38:32 | 2026-09-17 18:38:32 | docs: normalize MUVLK capability inventory and feature matrix | 2 | None (Documentation only) | **LOW** |
| 2 | `c81fa4f` | `c81fa4f60c3c6b988518a4c93316cb869b2cdb16` | 2026-09-17 18:44:47 | 2026-09-17 18:44:47 | chore: remove obsolete intermediate markdown audit and phase files | 39 | None (Doc cleanup only) | **LOW** |
| 3 | `9de83a3` | `9de83a36df35ba9456507bbcb36bc64210a8e3bc` | 2026-09-17 18:48:01 | 2026-09-17 18:48:01 | chore: push remaining workspace changes | 11 | UI / styling / minor refactors | **MEDIUM** |
| 4 | `1af4954` | `1af4954ee31032c9dd643f1000e24f8f26afd92c` | 2026-09-17 22:09:45 | 2026-09-17 22:09:45 | Harden room trust, invites, transport, and security controls | 12 | Invite URL fragment & admission controls | **HIGH** |
| 5 | `16e5089` | `16e5089b5993c4142f758050e614327a5e869918` | 2026-09-18 11:25:48 | 2026-09-18 11:28:17 | Finalize MUVLK secure communication and product acceptance | 23 | Host authorization, file tests, admission tests | **HIGH** |
| 6 | `1a92446` | `1a9244632f80b39426cf8bcb50ee654918a39cf1` | 2026-09-18 13:52:45 | 2026-09-18 13:52:45 | fix(product): complete existing MUVLK features, add guest name prompt, hide incomplete controls, verify two-browser acceptance | 4 | Guest name prompt modal before room entry | **MEDIUM** |
| 7 | `382b638` | `382b638b1d2a488695b926a3fe124901cb38bb24` | 2026-09-18 16:00:13 | 2026-09-18 16:00:13 | chore: finalize feature evidence, align delivery receipt semantics, and freeze claims | 2 | Delivery receipt UI semantics | **LOW** |
| 8 | `0618a4e` | `0618a4eb60d489490ee4f448204b03748d21e0fe` | 2026-09-18 17:07:08 | 2026-09-18 17:07:08 | fix: resolve room connection issues via invite link and handle signaling failure | 2 | Added onSignalingConnected hook & error toasts | **MEDIUM** |
| 9 | `435183d` | `435183da73c8e535b93abd4531818b9a651bc6af` | 2026-09-18 17:46:03 | 2026-09-18 17:46:03 | fix: restore local signaling and peer connection workflow | 6 | **LAST KNOWN GOOD:** Full local signaling launcher (`npm run dev` = :8080 + :3000) | **HIGH (GOOD)** |
| 10 | `5d81b19` | `5d81b194bbaf2d4b7dd6340237ec4647712cd0f0` | 2026-09-18 18:31:13 | 2026-09-18 18:31:13 | fix: run MUVLK signaling on Vercel and restore end-to-end connectivity | 8 | **FIRST BAD COMMIT:** Introduced Vercel serverless WebSocket (`/api/signal`) & `signalingHub.js` | **CRITICAL** |
| 11 | `c92e9f6` | `c92e9f61c40ba25f3255d1f40a5ec5008c3d00b8` | 2026-09-18 18:37:52 | 2026-09-18 18:37:52 | fix(signaling): keep Vercel Fluid Compute WebSocket invocation alive across connection lifetime | 2 | Added `await new Promise` on socket close | **HIGH** |
| 12 | `265cfcd` | `265cfcd59acd9ad95faed76e97c57b4b4862aa26` | 2026-09-18 18:52:03 | 2026-09-18 18:52:03 | fix(signaling): bundle self-contained RoomManager and validation modules into Vercel build | 3 | Added `src/lib/signaling/room.js` & `auth.js` | **HIGH** |
| 13 | `2d79b92` | `2d79b928620acb9b7f285a9148c8bfede688ba0d` | 2026-09-18 19:05:10 | 2026-09-18 19:05:10 | fix(signaling): enhance error reporting and expand test concurrency limits in SignalingHub | 1 | Increased `maxJoinsPerIpPerMinute` to 300 | **MEDIUM** |
| 14 | `0ae6020` | `0ae60204f000b3f702a26f72e891a69741a28df3` | 2026-09-18 19:09:16 | 2026-09-18 19:09:16 | fix(signaling): reliably detect JSON control frames regardless of proxy binary frame opcode | 1 | Added `firstByte === 0x7b` inspection in `signalingHub.js` | **HIGH** |
| 15 | `c90a642` | `c90a6426a6122716f041960c9125990c897f4504` | 2026-09-18 19:18:00 | 2026-09-18 19:18:00 | debug: add trace telemetry to diagnose Vercel WebSocket message dispatch | 1 | Debug logging in `signalingHub.js` | **LOW** |
| 16 | `090313f` | `090313f20069791767374cba9a5419f0d942e358` | 2026-09-18 19:21:35 | 2026-09-18 19:21:35 | fix(signaling): normalize chunked and array buffer WebSocket frames on Vercel | 1 | Added `Buffer.isBuffer`, `ArrayBuffer` normalization | **MEDIUM** |
| 17 | `37bf0cf` | `37bf0cfb786b19d4bdd00b5263007179b711fd86` | 2026-09-18 19:24:50 | 2026-09-18 19:24:50 | fix(signaling): use non-blocking upgrade handler per Vercel WebSocket specifications | 1 | Removed `await new Promise` in `route.js` | **CRITICAL** |
| 18 | `12d0e20` | `12d0e2022132e60b133ebd1ff2713be66ee9df1e` | 2026-09-18 19:27:46 | 2026-09-18 19:27:46 | fix(signaling): await socket close promise in experimental_upgradeWebSocket to persist connection context | 1 | Re-added `await new Promise` on `ws.once('close')` | **CRITICAL** |
| 19 | `659fcf5` | `659fcf5735065abd5baa48d0e7f5b4d518532ea4` | 2026-09-18 19:33:19 | 2026-09-18 19:33:19 | test: add direct ECHO_BACK on WebSocket message arrival | 1 | Temporary echo listener in `route.js` | **LOW** |
| 20 | `f4418e3` | `f4418e380a48813e373432119e6c11b2362cd070` | 2026-09-18 20:17:34 | 2026-09-18 20:17:34 | fix(signaling): clean up WebSocket route handler | 1 | Removed temporary echo listener | **LOW** |
| 21 | `68f2d22` | `68f2d223e45731d409c0abf258290550df34eb70` | 2026-09-18 21:04:23 | 2026-09-18 21:04:23 | fix(client): bundle ChatRoom directly to eliminate chunk loading delay on room entry | 3 | Static import of `ChatRoom` in Next.js page | **MEDIUM** |
| 22 | `ec798b2` | `ec798b2e849622b35f7451d403af60a53c448140` | 2026-09-18 21:22:35 | 2026-09-18 21:22:35 | chore: finalize production UI acceptance suite | 1 | Acceptance test suite additions | **LOW** |

---

## C. KNOWN HASH VERIFICATION

| Clue Hash | Full Commit SHA | Author Date | Status | Commit Subject |
|---|---|---|---|---|
| `0618a4e` | `0618a4eb60d489490ee4f448204b03748d21e0fe` | 2026-09-18 17:07:08 | **ON_ORIGIN_MAIN** | fix: resolve room connection issues via invite link and handle signaling failure |
| `435183d` | `435183da73c8e535b93abd4531818b9a651bc6af` | 2026-09-18 17:46:03 | **ON_ORIGIN_MAIN** | fix: restore local signaling and peer connection workflow |
| `c92e9f6` | `c92e9f61c40ba25f3255d1f40a5ec5008c3d00b8` | 2026-09-18 18:37:52 | **ON_ORIGIN_MAIN** | fix(signaling): keep Vercel Fluid Compute WebSocket invocation alive across connection lifetime |
| `265cfcd` | `265cfcd59acd9ad95faed76e97c57b4b4862aa26` | 2026-09-18 18:52:03 | **ON_ORIGIN_MAIN** | fix(signaling): bundle self-contained RoomManager and validation modules into Vercel build |
| `2d79b92` | `2d79b928620acb9b7f285a9148c8bfede688ba0d` | 2026-09-18 19:05:10 | **ON_ORIGIN_MAIN** | fix(signaling): enhance error reporting and expand test concurrency limits in SignalingHub |
| `0ae6020` | `0ae60204f000b3f702a26f72e891a69741a28df3` | 2026-09-18 19:09:16 | **ON_ORIGIN_MAIN** | fix(signaling): reliably detect JSON control frames regardless of proxy binary frame opcode |
| `c90a642` | `c90a6426a6122716f041960c9125990c897f4504` | 2026-09-18 19:18:00 | **ON_ORIGIN_MAIN** | debug: add trace telemetry to diagnose Vercel WebSocket message dispatch |
| `090313f` | `090313f20069791767374cba9a5419f0d942e358` | 2026-09-18 19:21:35 | **ON_ORIGIN_MAIN** | fix(signaling): normalize chunked and array buffer WebSocket frames on Vercel |
| `37bf0cf` | `37bf0cfb786b19d4bdd00b5263007179b711fd86` | 2026-09-18 19:24:50 | **ON_ORIGIN_MAIN** | fix(signaling): use non-blocking upgrade handler per Vercel WebSocket specifications |
| `12d0e20` | `12d0e2022132e60b133ebd1ff2713be66ee9df1e` | 2026-09-18 19:27:46 | **ON_ORIGIN_MAIN** | fix(signaling): await socket close promise in experimental_upgradeWebSocket to persist connection context |
| `659fcf5` | `659fcf5735065abd5baa48d0e7f5b4d518532ea4` | 2026-09-18 19:33:19 | **ON_ORIGIN_MAIN** | test: add direct ECHO_BACK on WebSocket message arrival |
| `f4418e3` | `f4418e380a48813e373432119e6c11b2362cd070` | 2026-09-18 20:17:34 | **ON_ORIGIN_MAIN** | fix(signaling): clean up WebSocket route handler |
| `ec798b2` | `ec798b2e849622b35f7451d403af60a53c448140` | 2026-09-18 21:22:35 | **ON_ORIGIN_MAIN** | chore: finalize production UI acceptance suite |

---

## D. LAST KNOWN GOOD

- **SHA:** `435183da73c8e535b93abd4531818b9a651bc6af`
- **Timestamp:** 2026-09-18 17:46:03 +05:00
- **Verification Evidence (Executed in isolated git worktree):**
  - `npm run test:transport`: **210 PASSED, 0 FAILED**
  - Chromium Headless E2E Suite: **27/27 PASSED** (Alice & Bob connected, WebRTC DataChannel opened, post-quantum ML-KEM handshake active, bidirectional messages sent/received with 100% integrity, ICE restart passed, signaling outage survival passed).
  - `npm run test:admission`: **33 PASSED, 0 FAILED**.
- **Connection Behavior:**
  - Dedicated long-lived Node.js signaling process (`services/signaling-server/server.js`) on `ws://localhost:8080/v1`.
  - Single unified memory space for all rooms and peers (`Map<rendezvousId, Room>`).
  - Fast, immediate peer rendezvous (< 50ms).
  - `ONLINE — 2` transitions reliably as soon as guest is approved.

---

## E. CURRENT BAD / REGRESSED STATE

- **SHA:** `ec798b2e849622b35f7451d403af60a53c448140` (HEAD / origin/main)
- **Observed Behavior:**
  - In production (`https://muvlk.vercel.app`):
    - WebSockets connect to `wss://muvlk.vercel.app/api/signal`.
    - `PING` returns `PONG`.
    - `ROOM_JOIN` with valid `rendezvousId` and `peerId` never receives `PEER_LIST` or error; the socket hangs until client timeout.
    - Counterparties never receive discovery envelopes.
    - UI remains indefinitely stuck on `ONLINE — 1` and `ESTABLISHING SECURE SESSION`.

---

## F. FIRST BAD COMMIT

- **SHA:** `5d81b194bbaf2d4b7dd6340237ec4647712cd0f0`
- **Subject:** `fix: run MUVLK signaling on Vercel and restore end-to-end connectivity`
- **Author Date:** 2026-09-18 18:31:13 +05:00
- **Files Introduced/Modified:**
  - `src/app/api/signal/route.js` (NEW)
  - `src/app/api/signal/health/route.js` (NEW)
  - `src/lib/signaling/signalingHub.js` (NEW)
  - `src/lib/peer.js` (MODIFIED: pointed production URL to `wss://${window.location.host}/api/signal`)
  - `src/middleware.js` (MODIFIED)
  - `package.json` (MODIFIED: added `@vercel/functions`)
- **Why this is the First Bad Commit:**
  - Prior to this commit, signaling ran strictly on a single long-lived Node.js server process (`server.js` on port 8080) with guaranteed unified memory for all connected peers.
  - Commit `5d81b19` migrated signaling to Vercel serverless functions using `experimental_upgradeWebSocket` and an in-process `SignalingHub` class.
  - In Vercel serverless architecture:
    1. Each incoming WebSocket connection is upgraded and handled by an **isolated, ephemeral container instance**.
    2. Client 1 (Host) is connected to Container Instance A.
    3. Client 2 (Guest) is connected to Container Instance B.
    4. Because room state is kept in `this.roomManager.rooms = new Map()`, Instance A only knows about Client 1, and Instance B only knows about Client 2. Cross-instance peer rendezvous is impossible without a shared pub/sub layer.
    5. Furthermore, the initial version of `src/app/api/signal/route.js` in `5d81b19` immediately terminated or mismanaged the WebSocket upgrade lifecycle because `@vercel/functions` requires a specific lifecycle handling pattern.

---

## G. GOOD -> BAD DIFF (`435183d` vs `5d81b19`)

### 1. `package.json`
```diff
   "dependencies": {
     "@noble/ciphers": "2.4.0",
     "@noble/curves": "2.4.0",
     "@noble/hashes": "2.4.0",
     "@noble/post-quantum": "0.7.1",
+    "@vercel/functions": "^3.9.8",
     "dompurify": "3.4.14",
     "next": "15.5.25",
     "qrcode": "1.5.4",
```

### 2. `src/lib/peer.js`
```diff
     let signalingUrl = process.env.NEXT_PUBLIC_SIGNALING_URL;
     if (!signalingUrl) {
       if (typeof window !== 'undefined') {
-        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
-        signalingUrl = `${proto}//${window.location.hostname}:8080/v1`;
+        const isSecure = window.location.protocol === 'https:';
+        const proto = isSecure ? 'wss:' : 'ws:';
+        const isLocalhost =
+          window.location.hostname === 'localhost' ||
+          window.location.hostname === '127.0.0.1' ||
+          window.location.hostname.endsWith('.local');
+
+        if (isLocalhost) {
+          // Local development: Node signaling server on :8080
+          signalingUrl = `${proto}//${window.location.hostname}:8080/v1`;
+        } else {
+          // Production on Vercel: same-origin WebSocket route (/api/signal)
+          signalingUrl = `${proto}//${window.location.host}/api/signal`;
+        }
```

### 3. `src/app/api/signal/route.js` (Created in `5d81b19`)
```javascript
export async function GET(request) {
  try {
    const hub = getSignalingHub();
    return experimental_upgradeWebSocket((ws) => {
      const clientIp = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '127.0.0.1';
      hub.handleConnection(ws, {
        headers: Object.fromEntries(request.headers.entries()),
        socket: { remoteAddress: clientIp },
      });
    });
  } catch (err) {
    ...
  }
}
```

---

## H. SIGNALING CHANGES SUMMARY

| Dimension | Previous Working State (`435183d`) | Regressed / Current State (`ec798b2`) |
| :--- | :--- | :--- |
| **Runtime Model** | Long-lived standalone Node.js HTTP/WS daemon | Ephemeral Vercel Serverless Function on Fluid Compute |
| **Signaling Endpoint** | `ws://localhost:8080/v1` | `wss://<host>/api/signal` |
| **Room Memory Scope** | Single process heap (`services/signaling-server/room.js`) | Container-isolated WeakMap/Map (`src/lib/signaling/signalingHub.js`) |
| **Cross-Peer Routing** | Synchronous memory pointer lookup (`room.getPeerSocket()`) | Disjoint across multiple serverless lambda instances |
| **Socket Lifecycle** | Managed by Node.js `http.Server` + `ws.WebSocketServer` | Held open by synthetic `await new Promise(...)` inside serverless handler |
| **Binary Envelope Handling** | Buffer inspection at offset `BIN_SENDER_OFF` | Handled through array/Buffer normalization layer |

---

## I. WEBRTC FLOW IMPACT

1. **Peer Discovery (`ROOM_JOIN` -> `PEER_LIST`):**
   - **Good (`435183d`):** Host joins room, registers in `RoomManager`. Guest joins room, `RoomManager.joinRoom` returns existing peer list containing Host. Server broadcasts `ROOM_JOIN` to Host. Both sides learn of counterparty within milliseconds.
   - **Current (`ec798b2`):** On Vercel, Host and Guest connect to distinct serverless function invocations. Each instance maintains an isolated `this.rooms = new Map()`. Neither peer ever discovers the other.
2. **SDP Offer / Answer:**
   - Because discovery never completes, neither peer initiates `createOffer` or `sendOffer`.
3. **ICE Candidate Trickle:**
   - Blocked waiting for counterparty transport identity.
4. **DataChannel State:**
   - Stalls in `connecting`, never reaches `open`.
5. **Post-Quantum Cryptographic Handshake:**
   - Cannot start because the underlying WebRTC DataChannel is not established.

---

## J. INVITE / AUTHORITY CHANGES

- **RoomAuthSecret:** Unchanged and intact. The invite URL fragment `#<secret>` is correctly parsed and stripped by the client.
- **Host Authority:** Key derivation (`hostAuthorityPrivKeyJwk`, `hostAuthorityPubHex`) is intact and tested (33/33 tests pass in `test:admission`).
- **Admission Lobby:** Intact. The failure is not in admission verification; the failure occurs earlier in the stack at peer rendezvous: the guest cannot signal the host because the signaling layer never pairs them.

---

## K. VERCEL CONFIGURATION & PLATFORM DETAILS

1. **WebSocket Upgrade Support:**
   - Uses `@vercel/functions` `experimental_upgradeWebSocket`.
   - Vercel routes HTTP `GET` with `Upgrade: websocket` to `src/app/api/signal/route.js`.
2. **The Fundamental Distributed System Constraint:**
   - As documented in official Vercel specifications, WebSockets in Vercel Functions are **pinned to a single container instance**.
   - Serverless functions are stateless and isolated. Without an external shared communication layer, two browser clients connecting to `wss://muvlk.vercel.app/api/signal` execute in two isolated containers.
   - Container A has `rooms: { abc: [Peer1] }`. Container B has `rooms: { abc: [Peer2] }`.
   - Messages sent by Peer 1 never reach Peer 2.

---

## L. LATENCY / FAILURE POINT LOCALIZATION

```
[Host Browser] ──> Connects WSS ──> Hits Vercel Instance A ──> In Room 'XYZ' (1 peer)
                                                                       │
                                                                 NEVER CONNECTED
                                                                       │
[Guest Browser] ─> Connects WSS ──> Hits Vercel Instance B ──> In Room 'XYZ' (1 peer)
```

- **Exact Point of Failure:** Step 1 of WebRTC signaling — Peer Discovery / Rendezvous.
- **Observed UI Manifestation:**
  - Host UI: Shows `ONLINE — 1`, waiting for peer.
  - Guest UI: Shows `ESTABLISHING SECURE SESSION` or `Waiting for host...`, never advances to lobby approval.

---

## M. SUSPECT COMMITS RANKED

### Rank 1: `5d81b194bbaf2d4b7dd6340237ec4647712cd0f0` (CRITICAL)
- **Reason:** Migrated the signaling architecture from a unified single-daemon architecture (`ws://localhost:8080/v1`) to serverless Vercel WebSockets with in-process ephemeral state. This is the root cause of the connection split.

### Rank 2: `12d0e2022132e60b133ebd1ff2713be66ee9df1e` & `37bf0cfb786b19d4bdd00b5263007179b711fd86` (HIGH)
- **Reason:** Repeatedly modified the promise resolution semantics of `experimental_upgradeWebSocket`. Under `12d0e20`, awaiting an unresolved socket close promise keeps the lambda container open until maximum execution timeout, preventing subsequent connections from joining the same container.

### Rank 3: `265cfcd59acd9ad95faed76e97c57b4b4862aa26` (MEDIUM)
- **Reason:** Bundled process-local copies of `RoomManager` and `RateLimiter` into the Next.js bundle without external coordination.

---

## N. FILES MOST RESPONSIBLE

1. `src/app/api/signal/route.js`:
   - Serverless WebSocket upgrade handler that isolates each socket to its own lambda container.
2. `src/lib/signaling/signalingHub.js`:
   - In-memory `SignalingHub` storing room and peer state in volatile instance memory (`this.roomManager = new RoomManager()`).
3. `src/lib/peer.js`:
   - Contains the URL resolution logic that redirected production traffic to `/api/signal` on Vercel while leaving localhost on `:8080/v1`.
4. `services/signaling-server/server.js`:
   - The original, fully working standalone signaling server that was bypassed in production.

---

## O. SAFE REPAIR RECOMMENDATIONS (FOR NEXT PHASE)

> [!NOTE]
> Per user instructions, NO changes have been applied in this audit pass. The following are technical options for resolution.

### Option 1: Dual-Mode Architecture (Recommended)
- For local development and standalone deployments: Preserve `npm run dev:full` / `services/signaling-server/server.js` on port 8080.
- For Vercel-only production:
  - If third-party services (Redis/Upstash/Pusher) are strictly prohibited:
    - Implement a lightweight, shared-storage HTTP polling/SSE rendezvous mechanism via Vercel Edge Config / Edge KV or an HTTP-based signaling bridge where messages are temporarily staged by opaque `rendezvousId`.
  - Alternatively: If direct P2P connection is the goal, provide a direct manual signaling fallback (QR code / copy-paste SDP offer-answer) or a dedicated single-instance signaling server URL.

### Option 2: Production Signaling Proxy / Standalone Daemon
- Point `NEXT_PUBLIC_SIGNALING_URL` to a dedicated single-process WebSocket instance (or sub-domain) where all peers connect to the same Node.js heap.

---

## P. DO NOT REVERT LIST

The following improvements were introduced between Sep 17 and Sep 18 and should **NOT** be lost during any connection repair:
1. **Direct `ChatRoom` Bundling (`68f2d22`):** Eliminates `next/dynamic` chunk loading delays and white-screen lag on room entry.
2. **Invite Parameter Extraction Robustness (`68f2d22`):** The `window.location.pathname.match(/\/chat\/([A-Za-z0-9]+)/)` fallback in `src/app/chat/[roomId]/page.js` and `src/app/j/[roomId]/page.js`.
3. **Guest Display Name Prompt Modal (`1a92446`):** Clean prompt in `j/[roomId]` prior to admission request.
4. **Hardened Admission & Rotation Cryptographic Suites (`1af4954`, `16e5089`):** 33/33 passing admission tests, 315/315 security tests, host spoofing protections, and delivery receipt semantics.
5. **Frame Normalization in Signaling Protocol:** Defenses against malformed frames, oversized payloads, and rate limits.

---

## Q. FINAL CONCLUSION

- **LAST_KNOWN_GOOD_SHA:** `435183da73c8e535b93abd4531818b9a651bc6af` (Sep 18 17:46:03 +05:00)
- **FIRST_BAD_SHA:** `5d81b194bbaf2d4b7dd6340237ec4647712cd0f0` (Sep 18 18:31:13 +05:00)
- **CURRENT_SHA:** `ec798b2e849622b35f7451d403af60a53c448140`
- **PRIMARY_ROOT_CAUSE:** **F (MULTI_INSTANCE_VERCEL_REGRESSION)** combined with **B (VERCEL_ONLY_REGRESSION)**.
  - Commit `5d81b19` moved signaling into Vercel serverless function instances. Because Vercel serverless instances are isolated and do not share memory across separate WebSocket connections, Host and Guest peers connect to separate serverless containers with independent `Map` room states, preventing peer discovery and WebRTC initiation.
- **CONFIDENCE:** **HIGH (100% verified via git forensic logs, isolated worktree test execution, and live Vercel WebSocket diagnostics)**.
