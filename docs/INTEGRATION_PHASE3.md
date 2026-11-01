# Muvlk Developer Integration - Phase 3

Phase 3 adds opt-in persistent messaging to the existing private TypeScript SDK.
Ephemeral remains the default; standard Muvlk stays session-based without a
mandatory message database. Existing Phase 1 authority/proof, Phase 2 WebRTC
and live envelopes, standard V3, UI, media and file transfer are preserved.
Nothing was deployed, published, committed or pushed.

## Implemented paths

```text
Participant UI -> own authenticated application backend -> Phase 1 authority
     |
     +==== unchanged boxed live WebRTC text/ACKs ==== other device
     |
     +-- passphrase-unlocked IndexedDB device vault (persistent modes)
     +-- encrypted local history/outbox (local/hybrid)
     +-- ciphertext adapter -> developer-owned storage (external/hybrid)
```

| Feature | Status |
| --- | --- |
| Default ephemeral live messaging and cleanup | IMPLEMENTED / TESTED |
| Local encrypted IndexedDB history, paging, retention and restoration | IMPLEMENTED / TESTED |
| Persistent device vault/pins and explicit loss/reset behavior | IMPLEMENTED / TESTED |
| External version 2 adapter and authenticated ciphertext reference backend | IMPLEMENTED / TESTED |
| Hybrid encrypted outbox/cache, idempotent sync and restart recovery | IMPLEMENTED / TESTED |
| Offline storage-mediated messages for known enrolled devices | PARTIALLY IMPLEMENTED; supported paths TESTED |
| Cross-device recovery, never-enrolled offline delivery, remote offline receipts | NOT IMPLEMENTED |
| Guaranteed delivery, independent audit, production reference service | NOT IMPLEMENTED |

Persistent modes require explicit vault create/unlock, authorized conversation,
fresh application history authorization callback, and an adapter for external/
hybrid. Invalid options fail; no downgrade to ephemeral storage occurs.

The vault stores a nonextractable Ed25519 CryptoKey directly in IndexedDB;
it is not password-protected against same-origin signing use. Curve25519 private
bytes and pins are AES-256-GCM wrapped under PBKDF2-HMAC-SHA-256 (600,000 rounds,
32-byte salt) with scope/enrollment AAD. No hardware-backed/nonextractable sodium
key or protection against malicious frontend deployment is claimed.

Historical envelopes use the existing libsodium box primitive with authenticated
conversation/device/time context. They are distinct from live envelopes. Live
expiry/replay remains unchanged; fresh history authorization, device approval
and retention govern history. Ending WebRTC does not delete retained messages.
Sender and recipient device copies remain locally decryptable after live expiry.

Hybrid queues survive restart and retry identical ciphertext; at most three
transient attempts, 25 uploads and 200 downloads per sync. External failed-write
retries are bounded encrypted memory only. Offline cache access requires valid
cached history authorization; restart/expiry requires fresh online authentication.
Loss of keys makes old ciphertext unavailable; no cross-device recovery exists.

## Guides and verification

- [Configuration/storage](../packages/sdk/docs/PHASE3_STORAGE.md)
- [SDK API](../packages/sdk/docs/API.md), [adapter](../packages/sdk/docs/STORAGE_ADAPTER.md)
- [Vault](../packages/sdk/docs/DEVICE_VAULT.md), [recovery limits](../packages/sdk/docs/KEY_RECOVERY.md)
- [Synchronization/offline](../packages/sdk/docs/HYBRID_SYNC.md)
- [Reference backend](../packages/sdk/docs/EXTERNAL_STORAGE_EXAMPLE.md)
- [Security/privacy](../packages/sdk/docs/SECURITY_PRIVACY.md)
- [GharWork-style demo](../packages/sdk/docs/GHARWORK_EXAMPLE.md)
- [Detailed implementation report](INTEGRATION_PHASE3_REPORT.md)

```powershell
npm.cmd run sdk:build
npm.cmd run test:sdk
npm.cmd run test:sdk:browser
npm.cmd run test:sdk:storage
npm.cmd run sdk:example
```

Actual results: 18 unit tests, 41 Phase 3 Chrome groups, 16 Phase 2 Chrome groups;
Phase 1 64, V3 315, transport 222, admission 33, ratchet 32, live Next API 4,
privacy/standard room file/media/screens and full production build passed.
These are local implementation/regression evidence, not independent certification,
all-browser coverage or guaranteed capacity/delivery. See the report for paths.
