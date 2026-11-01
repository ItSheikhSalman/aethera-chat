# Device identity guide

**IMPLEMENTED / TESTED:** ephemeral memory-only keys/pins and an opt-in persistent
vault for local/external/hybrid. Explicit encrypted backups can restore the
same scoped encryption identity with a new signing key. Automatic rotation and
arbitrary device/origin migration are **NOT IMPLEMENTED**. See [vault](DEVICE_VAULT.md) and
[key loss](KEY_RECOVERY.md).

Each identity has two independent keys generated on the browser device:

- WebCrypto Ed25519 signing key, generated with `extractable: false`; only the
  raw 32-byte public key is exported. The private key signs Phase 1 challenges.
- Libsodium Curve25519 encryption key pair, with CSPRNG-generated private bytes
  held behind a private class field; persistent modes AES-wrap them in a vault.
  Sodium needs JS/WASM key bytes for authenticated boxes. Nonextractable WebCrypto
  signing does not make the encryption key inaccessible to hostile frontend JS.

`participantId` must match the application's authenticated user, `deviceId`
identifies the specific enrollment, and `origin` is an exact approved origin.
Public keys alone do not prove a person's identity. The application backend
verifies login, booking membership, device policy and CSRF protection, fixes
the participant identity server-side, and forwards only approved enrollment.

The grant, approved registry and actual local enrollment must agree. Peer IDs
are recomputed using Phase 1's existing scoped SHA-256 derivation. Pins bind
both keys and origin to `(appId, participantId, deviceId)`. First observation
trusts the authenticated backend; subsequent changes fail closed. Reuse a pin
object for refresh/reconnect in the same page. This is not key transparency,
durable trust-on-first-use, or independent proof that the backend is honest.

## Loss, recovery and rotation

Ephemeral refresh loses keys/pins. Persistent modes explicitly unlock and restore
their original identity. Keeping the same participant/device
ID with newly generated keys does not bypass authority approval: Phase 1
returns 409 for changed keys/origin. There is no hidden localStorage backup,
private-key logging or password-reset recovery. The IndexedDB vault is not
cross-device recovery and never silently replaces established keys.

Explicit re-enrollment:

1. Authenticate again with the integrating application's backend; verify the
   user's right to replace that device. Surface the key change to affected users.
2. Disconnect/destroy the old client and destroy the old identity.
3. Backend revokes the old participant device using the Phase 1 DELETE endpoint.
4. Generate independent new keys and authorize them through the backend.
5. After policy/out-of-band approval, affected existing peers call
   `pins.allowReenrollment(appId, participantId, deviceId)` and reconnect to fetch
   the new registry. Never clear pins automatically after `key_changed`.

The local example exposes explicit own-device re-enrollment and a peer-key
approval button; it is a test workflow, not a secure production approval policy.
A newly chosen device ID is a new enrollment and consumes another capacity slot.
Backends must not allow unrestricted device-ID changes to evade their policy.

Revocation cannot erase delivered plaintext or previously copied keys. Lost
keys make sender-device ciphertext unreadable; there is no recovery service.
The encryption key is static for the identity lifetime. No automatic rotation,
ratchet, forward secrecy or post-compromise recovery is claimed.

`disconnect` and `MuvlkClient.destroy` clear session tokens, pending boxes and
channels but retain caller-owned device keys/pins so reconnect is possible.
On logout call both `client.destroy()` and `identity.destroy()`, then clear any
application UI/plaintext state. Sodium wipes owned key bytes; JS strings, engine
copies, WASM allocations and garbage collection prevent guaranteed memory erasure.

Phase 3 adds scoped durable enrollment and explicit unlock/reset without changing
the standard V3 vault/protocol. History migration/cross-device recovery remain
unsupported. `await client.logout()` provides awaited key/storage cleanup;
backend logout/revocation and application plaintext/UI clearing remain app duties.
