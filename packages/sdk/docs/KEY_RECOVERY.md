# Device backups, replacement and recovery

**IMPLEMENTED / TESTED:** original vault unlock and explicit password-encrypted
backup export/import. Import restores the original Curve25519 encryption key,
pins and a bounded list of historical signing identities, but creates a new
nonextractable Ed25519 signing key. Historical recipient matching recognizes
the authenticated backup's old identity. Ciphertext alone cannot recover keys.

Backups use PBKDF2-HMAC-SHA-256 (600,000 iterations, random 32-byte salt),
AES-256-GCM (random 12-byte nonce), and authenticated scope/enrollment/format
metadata. Secrets must be 12-1024 characters; use a strong separate backup secret.
The JSON backup is at most 1 MiB, and never contains an unencrypted private key
or exported signing key. Possession of the backup enables offline guessing.
Neither the file nor its passphrase is uploaded by the SDK.

```ts
const backup = await vault.exportBackup(backupPassword);
// Store the encrypted JSON and its password separately under user control.
// On replacement: authenticate and revoke the former device in your backend,
// approve re-enrollment, and ensure the target local slot is empty.
const recovered = await DeviceVault.importBackup(scope, backup, backupPassword,
  newVaultPassword, 'backend-revoked-device-and-approved-reenrollment');
// Enroll recovered.identity.enrollment through the existing Phase 1 backend.
```

Import is restricted to the exact app/account/participant/device/origin scope.
It can restore that logical slot in a different browser profile at the same
origin; it is not arbitrary origin/device migration. An occupied vault is never
overwritten. Import does not itself revoke a remote device or approve its new
key. Other peers must approve the new signing-key fingerprint through an
authenticated channel. `identity.fingerprint(appId)` binds both keys and scope.
At most 16 historical identities can be retained across repeated restores.

On unlock failure retain records and show the error. Wrong password and damaged
AES-GCM material may share `vault_unlock_failed`; neither causes replacement.
Missing signing keys, wrong key types and changed public keys fail validation.
A retained marker blocks creation after established vault loss. Remote enrollment
policy must enforce the same rule after whole-origin browser data clearing.

Replacement without a backup:

1. Authenticate with the application's backend and approve re-enrollment.
2. Revoke the old device and history access there; disconnect peers/old handles.
3. Explain that local history/outbox will be deleted and old external ciphertext
   will be undecryptable with new keys.
4. Call `DeviceVault.reset(scope, newPassphrase,
   'backend-revoked-device-and-approved-reenrollment')` after locking old handles.
5. Enroll the new public keys; other peers explicitly approve their changed pins.

The confirmation string asserts caller-completed backend approval; it is not a
signed backend attestation. Failed reset retains the removed-device marker, so
creation can retry only through another explicit reset. Existing external records
are not overwritten; old unreadable messages return per-record failures.

`vault.lock()` immediately clears cooperating handles in the same JS realm and
broadcasts a scoped lock to other tabs. `vault.onLock(callback)` is available;
the client uses it to stop channels/media/transfers and cancel history work.
Unlock rechecks the stored vault after asynchronous derivation, preventing a
stale unlock from resurrecting a removed/reset identity. Untrusted scripts can
still copy keys before locking; memory erasure is best effort.

**NOT IMPLEMENTED:** cloud backup storage, password-reset decryption, automatic
rotation, automatic backend enrollment approval, arbitrary device migration,
multi-device history-key distribution or independent audit. Exporting a backup
does not establish those guarantees. Reset without a backup loses decryption.
