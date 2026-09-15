# MUVLK PROTOCOL VERSION REGISTRY

**Specification**: MUVLK Protocol V3 — Phase 5 Crypto-Agility Registry  
**Document Version**: 1.0.0  
**Effective Date**: September 6, 2026  
**Implementation Source**: `src/lib/crypto/production/cryptoRegistry.js`  

---

## 1. Lifecycle Status Definitions

Every cryptographic object, suite, and format within MUVLK is strictly bound to one of five mutually-exclusive lifecycle states:

| Status | Read Operations | Write Operations | Downgrade Allowed | Description |
| :--- | :---: | :---: | :---: | :--- |
| **`ACTIVE`** | Allowed | Allowed | No | Current production standard. Full read/write support. |
| **`LEGACY_READ_ONLY`** | Allowed | Prohibited | No | Deprecated format retained solely to decrypt historical data or perform transactional migration to `ACTIVE`. |
| **`DEPRECATED`** | Prohibited | Prohibited | No | Phased-out version pending final sunset; will fail closed unless an explicit migration path exists. |
| **`DISABLED`** | Prohibited | Prohibited | No | Revoked or vulnerable version. Any read or write operation fails closed immediately. |
| **`EXPERIMENTAL`** | Explicit Flag | Explicit Flag | No | Non-production feature under active security review (e.g., pending dependency verification). |

---

## 2. Versioned Object Registry

All persistent or network-transported cryptographic data structures define explicit version bounds:

| Object / Subsystem | Current Version | Status | Min Read Version | Min Write Version | Canonical Magic / Description |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **`IDENTITY_CERTIFICATE`** | 1 | `ACTIVE` | 1 | 1 | `MCERT` (uint32) |
| **`IDENTITY_RECORD`** | 1 | `ACTIVE` | 1 | 1 | TLV structure with ML-DSA/SLH-DSA keys |
| **`RECOVERY_SHARE_FORMAT`** | 1 | `ACTIVE` | 1 | 1 | `MREC` (uint32: `0x4d524543`) binary wire format |
| **`RECOVERY_SHAMIR_ENGINE`** | 1 | `BLOCKED_PENDING_DEPENDENCY_VERIFICATION` | — | — | 3-of-5 generation/reconstruction gated by PVY-01-002 |
| **`RECOVERY_WRAPPER`** | 1 | `ACTIVE` | 1 | 1 | Type `0x02` in Vault Container |
| **`VAULT_CONTAINER`** | 1 | `ACTIVE` | 1 | 1 | JSON / TLV with CSPRNG `VaultID` |
| **`VAULT_RECORD`** | 1 | `ACTIVE` | 1 | 1 | Type-tagged per-record encryption |
| **`BACKUP_PACKAGE`** | 1 | `ACTIVE` | 1 | 1 | `MBAK` (uint32: `0x4d42414b`) |
| **`MIGRATION_MANIFEST`** | 1 | `ACTIVE` | 1 | 1 | Transactional audit record |
| **`AUDIT_ENTRY`** | 1 | `ACTIVE` | 1 | 1 | SHA3-512 Hash Chain |
| **`EXTREME100_ENVELOPE`** | 2 | `ACTIVE` | 1 | 2 | `M100` (Envelope v2 active, v1 read-only) |
| **`FILE_METADATA`** | 1 | `ACTIVE` | 1 | 1 | Domain-separated FileDEK envelope |

> [!NOTE]
> **ACTIVE object format status does not imply that the Shamir generation/reconstruction feature is available in production.**  
> The canonical `MREC` share serializer and parser are fully implemented, verified, and testable. However, the runtime Shamir engine remains `BLOCKED_PENDING_DEPENDENCY_VERIFICATION` due to defect PVY-01-002 in `shamir-secret-sharing@0.0.4`. All production invocations fail closed with `RecoveryDependencyUnavailableError`.

---

## 3. Cryptographic Suite Registry

| Suite ID | Numerical ID | Status | Classical Primitive | Post-Quantum Primitive | AEAD Cipher |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **`MUVLK_V3_STANDARD`** | 1 | `ACTIVE` | X25519 | ML-KEM-768 + ML-DSA-87 + SLH-DSA-256s | XChaCha20-Poly1305 |
| **`MUVLK_V3_MAXIMUM_PQ`**| 2 | `ACTIVE` | X25519 | ML-KEM-1024 + ML-DSA-87 + SLH-DSA-256s | XChaCha20-Poly1305 |
| **`MUVLK_V3_EXTREME100`** | 3 | `ACTIVE` | Cascaded | 100-Layer AEAD Cascade (ChaCha20 + AES-GCM) | Cascaded Multi-Cipher |
| **`MUVLK_V1_LEGACY`** | 0 | `DISABLED`| P-256 | None | AES-128-CBC (Broken) |

---

## 4. Fail-Closed Enforcement Rules

1. **Unknown Versions**: Any object with version $> \text{ObjectVersion}$ or $< \text{MinReadVersion}$ is strictly rejected without heuristic parsing or fallback decryption.
2. **No Downgrades**: Migration engines strictly prohibit transforming data from an `ACTIVE` format to a `LEGACY` or `DEPRECATED` format.
3. **Canonical Verification**: Every persistent object verifies its version and integrity before parsing child fields.
