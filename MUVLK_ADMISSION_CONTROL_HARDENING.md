# MUVLK — Admission Control & Invite Revocation Hardening

**Date:** 2026-09-17
**Base commit:** `9de83a3`
**Status:** `INTERNAL_HARDENING_ROUND_COMPLETE` — external gates unchanged and still open.

This document records one round of security hardening covering §3–§16 and §33–§35
of the hardening program. It supplements, and does not replace,
`MUVLK_FINAL_REMEDIATION_TRACKER.md` and `MUVLK_EXTERNAL_AUDIT_HANDOFF.md`.

---

## 1. What prompted this round

An in-progress working tree contained new UI and helper code for Safety Numbers,
host approval, invite rotation and room expiration. Reviewing it against the
actual runtime paths found that **three of those controls were advertised in the
UI but non-functional**, in each case failing *open*. A control that fails open
while claiming to be enforcing is worse than an absent control, because it
transfers unearned confidence to the user.

### Finding 1 — Invite rotation did the opposite of what it claimed (P0)

The signaling RendezvousID is a deterministic function of the RoomAuthSecret:

```
rendezvousId = SHA-256("muvlk-v3/signaling-secret:<roomId>:<roomAuthSecretHex>")
```
— `src/lib/peer.js`, `init()`

`rotateInvite()` mutated only React state and the host's own `sessionStorage`.
It never re-pointed the signaling client. Consequences:

| Actor | Expected | Actual before fix |
|---|---|---|
| New guest with the **old** invite | rejected | **admitted** — host was still listening on the old rendezvous |
| New guest with the **new** invite | admitted | **could not connect** — host was not listening on the new rendezvous |

The UI simultaneously asserted *"Old invite links are now invalid for new joins."*
That is a false security claim on a control that revoked nothing.

### Finding 2 — Host approval was never implemented (P0)

`this.requiresApproval` was initialised, assigned from options and reassigned by
`setApprovalMode()`, but **never read in any decision**. `waitingGuests` was never
populated and `onLobbyWaiting` was never fired. There were no guest-side handlers
for `lobby-waiting`, `auth-approved` or `auth-rejected` — the host's `acceptGuest`
sent messages nobody received.

Separately, `src/app/chat/[roomId]/page.js` passed `options={{ password }}` with no
`requiresApproval`, so the flag defaulted to `false` regardless. The approval
lobby, the Approve/Reject buttons and the `joinApprovalEnabled` indicator were all
rendering on top of a gate that did not exist; **every guest was auto-admitted**.

### Finding 3 — Room expiration did not exist (P0)

`roomExpiresAt` and `roomTtlMinutes` were declared in `ChatRoom.js` and never read
anywhere. No enforcement at any layer.

### Finding 4 — Verification could be asserted on no evidence

`confirmSasVerification(peerId)` set `TRUST_LEVEL.MANUALLY_SAS_VERIFIED` even when
no authenticated identity pin existed for the peer — marking an identity
"verified" when there was no cryptographic material for the human to have
compared. "Reset Verification" only changed React state, leaving the peer manager
still anchored at `TRUST_ANCHOR.SAS`.

---

## 2. What was changed

### Invite rotation now actually revokes (§8–§11)

`PeerManager.rotateRoomSecret(newSecret)` performs the sequence that constitutes
revocation:

1. `leaveRoom()` on the **old** rendezvous — the old invite loses its meeting
   point, so it can no longer establish a *new* authenticated session.
2. Re-derive `roomAuthSecretHex` and re-point `rendezvousId` + `signalingKey`.
3. `joinRoom()` on the **new** rendezvous — current invites work.

Established `RTCPeerConnection`s / DataChannels are deliberately left untouched,
so already-admitted peers stay connected (§8). Guests still parked in the lobby
arrived under the revoked capability and are dropped. The new secret is fresh
CSPRNG output, **not** derived from the old one (§9). Rotation fails closed on
non-host callers, low-entropy secrets and a missing signaling client, and the UI
keeps displaying the previous invite on failure rather than claiming a rotation
that did not happen.

**Documented consequence (§18):** rotation re-keys signaling. An already-admitted
peer that later needs signaling again (ICE restart / renegotiation) still holds
the old secret and will fail closed; it must rejoin with a current invite. Data
already flowing peer-to-peer is unaffected.

### Host approval gate implemented (§12–§14)

A gate was added at the host's `handshake-confirm` handler — after authentication
(so the host can see who is asking) and before admission. When approval is on the
guest is parked in the lobby and:

- **removed from `this.connections`** — every room broadcast iterates that map, so
  leaving them in it would deliver messages, files and media to an unapproved
  guest (§14);
- **not registered in `peerPublicKeys`** — the roster and ONLINE count key off it,
  so the count does not move;
- `onPeerConnected` / `onEncryptionReady` are not fired.

Identity exchange is allowed to complete first: it is authentication material and
it is what lets the host see the requesting identity. Each request carries a
unique request ID bound to the transport peer; a replayed CONFIRM is idempotent
and does not create a second request. `acceptGuest` completes the deferred
admission exactly once; `rejectGuest` fails closed. Guest-side handlers for
`lobby-waiting` / `auth-approved` / `auth-rejected` were added, and a host ignores
these messages so a peer cannot spoof an admission decision at the host.

Approval now defaults **ON** for secure rooms (§15), and the UI toggle is wired to
`setApprovalMode()` so it is no longer decorative.

### Verification hardened (§4)

`confirmSasVerification` refuses and returns `false` when no authenticated pin
exists; the UI surfaces the refusal instead of displaying VERIFIED.
`resetSasVerification` clears the SAS anchor back to `TRUST_ANCHOR.ROOM_SECRET`
(→ `VERIFIED_PERSISTENT_IDENTITY`) while **keeping the pin**, since discarding the
pin would destroy the record that detects a later identity change.

### File bounds centralised (§33–§35)

`fileTransfer.js` now imports `FILE_LIMITS` / `sanitizeFilename` from
`src/lib/securityConstants.js` instead of redeclaring the limits inline. The
declared-size check was tightened from `fileSize && fileSize > MAX` — which let a
negative or non-numeric declared size through — to a strict integer range check
before allocation.

---

## 3. Evidence

Run with the repository's own scripts (§73, §91):

```
npm run test:security     # 315 passed, 0 failed
npm run test:admission    # 33 passed, 0 failed   (new this round)
npm run test:transport    # 210 passed, 0 failed  (incl. 27 Chromium E2E)
npm run build             # exit 0, all 10 routes dynamic
```

Security and transport counts are **identical to the pre-change baseline**, which
evidences no regression. Classification is kept separate per §92: these are
SECURITY CHECKS, not benchmarks, and the counts are never summed.

`src/lib/crypto/production/test_admission_and_rotation.mjs` covers: safety-number
determinism and order-independence (both peers derive the same value),
display-name independence, rejection of undersized fingerprints; that a rotated
secret maps to a different rendezvous and that rotation leaves-then-joins in that
order; rotation fail-closed guards; and that approval — not connection — is what
moves a guest into the roster, with duplicated approval idempotent and non-hosts
unable to admit.

Three assertions in the first draft of that file asserted properties of a fixture
rather than of the code (the MZ-TQ-002 assertion-inflation pattern) and were
replaced with a test that drives the real `acceptGuest` path.

---

## 4. Known limitations — NOT fixed this round

These are stated plainly rather than closed, per §74 and §76.

1. **Host authority is not cryptographically proven (§13).** The host role derives
   from `sessionStorage` (`muvlk:room:<id>:role`). A guest can set that key in
   devtools and self-declare host. The approval gate therefore binds admission to
   *the session that holds the host role in this browser*, not to a proven
   privileged identity. §13 explicitly anticipates this case and requires it be
   documented rather than overstated. Closing it properly requires a host
   authority key bound into the room capability — a protocol change, deliberately
   out of scope for a hardening round.

2. **Room TTL (§17–§19) remains unimplemented.** The dead `roomExpiresAt` /
   `roomTtlMinutes` state is still present and still drives nothing. No expiry is
   enforced at the client, host or signaling layer. It must not be described as a
   feature until built.

3. **Join-request expiry (§16) is not implemented.** A pending request sits in the
   lobby until the host acts or the connection drops; it does not time out.

4. **Rate limiting (§20–§23), fuzz expansion (§60–§65), RELAY_ONLY candidate
   verification (§51), and the full 20-document audit package (§70)** were not
   addressed in this round.

5. **Browser-level admission has not been end-to-end tested.** The approval gate is
   covered by unit-level checks against the real `PeerManager` methods; the
   two-context Chromium journey of §82–§85 has not been run against these changes.
   The existing 27-assertion Chromium E2E suite exercises the transport layer and
   passes, but it does not drive the approval UI.

6. Untracked working-tree artifacts (`audit_package/`, `muvlk_audit_package.zip`,
   `assemble_audit.mjs`, root `fuzz_harness.mjs`) were left untouched and are
   **not** committed. They appear to duplicate the established
   `MUVLK_EXTERNAL_AUDIT_HANDOFF.md` / `FINAL_DELIVERY/` convention and the real
   fuzz suite; §70 asks that existing accurate docs be reused rather than
   duplicated with conflicting ones.

---

## 5. External gate status — unchanged

| Gate | State |
|---|---|
| G10 independent external audit | `EXTERNAL_AUDIT_PENDING` |
| G11 live WSS / coturn deployed + verified | `INFRA_ACCESS_REQUIRED` |
| G12 cross-ISP / real-NAT relay, Safari native WebRTC | `INFRA_ACCESS_REQUIRED` |
| G13 `security.txt` owner contact | open |

Maximum defensible state remains `AUDIT_READY_EXTERNAL_AUDIT_PENDING`.
No independent audit, penetration test or production-infrastructure verification
was performed, and none is claimed.
