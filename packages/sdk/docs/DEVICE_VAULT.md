# Persistent device vault

`DeviceVault` uses IndexedDB `muvlk-sdk-v1`, schema version 3, independently of
standard Muvlk V3. Its scope is application/authenticated account/participant/
device/exact origin; message records additionally include conversation.

WebCrypto generates an Ed25519 signing private `CryptoKey` with
`extractable:false`. IndexedDB structured-clones it without exporting raw bytes.
Restoration checks type/algorithm/nonextractability and signs/verifies a fresh
challenge against its public key. This key is stored directly, not password-
wrapped. Nonextractable blocks WebCrypto export; same-origin JS can still load
and use it without the vault password. No hardware-backed signing is claimed.

Libsodium Curve25519 private bytes and pins are AES-256-GCM encrypted under an
explicit user passphrase. WebCrypto PBKDF2-HMAC-SHA-256 uses a random 32-byte salt
and 600,000 iterations to derive a nonextractable AES key. Each write uses a
fresh 12-byte nonce, default 128-bit tag, and AAD binding vault domain, canonical
scope and public enrollment. Restoration recomputes the encryption public key.
Wrong password, substituted keys/enrollment or corrupted tags fail safely.

These are established primitives and a local implementation review, not an
independent certification. PBKDF2 is not memory-hard; stolen browser profiles
allow offline password guessing. The 12-character minimum is an input bound,
not an entropy guarantee. Use a high-entropy unlock passphrase, do not reuse a
login password or send the secret to a server. No nonextractable/hardware-backed
sodium encryption key is claimed. JS strings/copies cannot be reliably erased;
hostile frontend JS can capture unlocked keys and plaintext.

## Use and lifecycle

1. Authenticate and approve device enrollment on your application backend.
2. Explicitly `DeviceVault.create(scope, passphrase)` for a new identity; approve
   only `vault.identity.enrollment` through Phase 1. Private keys never leave.
3. On refresh use `DeviceVault.unlock(scope, passphrase)`, `vault.identity` and
   `vault.pins`. Public keys and retained approved pins are restored unchanged.
4. `vault.savePins()` writes authenticated pins with a revision check. Stale
   concurrent writers receive `vault_conflict` and must unlock again.
5. `await client.logout()` closes work and locks/destroys key references. Clear
   application plaintext/UI and invalidate the application's own login.
6. Explicit removal uses `await client.logout({removeLocalDevice:
   'delete-local-device-and-history'})` or `DeviceVault.remove(scope, confirmation)`
   after locking all handles. Revoke the backend enrollment separately.

Removal atomically deletes the vault, all scoped device conversations and sync
checkpoints, retaining a marker to block silent replacement. It does not revoke
server enrollment, delete external history or lock another tab's existing key
handle. Cross-tab lock broadcasting is absent; application policy must coordinate
tabs. Whole-origin clearing removes markers too; backend device policy must still
reject replacement until explicitly revoked/reapproved.

Live pins bind app/participant/device keys/origin. Historical pins preserve
immutable session/peer tuples so explicit re-enrollment cannot rewrite old
history identities. The backend retains historical approved registries and
checks current device approval separately. First enrollment trusts that backend.
After explicit peer approval call `pins.allowReenrollment` then `savePins`.

Missing/corrupt/locked/conflicting vaults, quotas and unavailable/blocked IndexedDB
surface `SdkError` codes. There is no automatic ephemeral fallback, hidden
localStorage private-key backup or silent generation of replacement keys.
See [recovery](KEY_RECOVERY.md) and [security boundaries](SECURITY_PRIVACY.md).
