# MUVLK HIGH-ASSURANCE RECOVERY GUIDE

**Architecture**: High-assurance encrypted recovery architecture compatible with MUVLK's post-quantum protocol stack  
**Specification Version**: Phase 5  
**Effective Date**: September 6, 2026  
**Implementation Source**: `src/lib/crypto/production/recovery.js`  

> [!IMPORTANT]
> **STATUS**: Threshold recovery architecture implemented.  
> **Production 3-of-5 Shamir activation currently BLOCKED pending a verified fixed dependency.**  
> Recovery architecture supports a 3-of-5 design once an approved implementation is activated. Object format status (`RECOVERY_SHARE_FORMAT`) is `ACTIVE` and testable, but production generation and reconstruction are gated with `RecoveryDependencyUnavailableError`.

---

## 1. Security Boundary & Forward-Secrecy Invariant

MUVLK recovery is architecturally separated from the real-time communications security subsystem. 

### Invariant: RECOVERY MUST NOT DEFEAT FORWARD SECRECY

- **What Recovery Restores**:
  - Persistent identity seed and private material
  - Cryptographic identity certificates
  - Pinned peer certificates and trust pins
  - Authorized identity rotation history
  - Encrypted Vault Master Key (VMK) wrappers
  - Non-secret application preferences
- **What Recovery Strictly NEVER Restores**:
  - Historical message keys
  - Consumed Triple Ratchet chain keys
  - Old ML-KEM Braid epoch secrets or shared keys
  - Ephemeral X25519 DH private keys
  - Consumed skipped message keys
  - Previous ExtremeRoots
  - WebRTC media call keys
  - Historical FileDEKs

> [!CAUTION]
> **Forward Secrecy Bound**: Under the tested recovery and state-compromise model, recovered persistent material did not enable derivation of consumed historical Triple Ratchet message keys. Consumed ratchet state is zeroized upon message receipt and is never committed to persistent recoverable storage.
>
> **Explicit Exclusions (Threats Outside Forward Secrecy Invariant)**:
> 1. Intentionally retained skipped message keys (retained temporarily in volatile cache awaiting out-of-order delivery).
> 2. Persistent encrypted chat history if explicitly enabled in vault preferences by the user.
> 3. Endpoint malware or spyware active during message transmission or display.
> 4. Plaintext already captured on the endpoint prior to encryption or after decryption.
> 5. Screenshots, video recordings, or screen-sharing capture.
> 6. Hardware or software keyloggers.
> 7. Full runtime compromise of host memory or operating system process space.

---

## 2. Independent RecoveryRoot Architecture

The recovery root is generated exclusively as 32 bytes from a cryptographically verified CSPRNG:
$$\text{RecoveryRoot} = \text{CSPRNG}(32\text{ bytes})$$

- Strictly independent of `SessionRoot`, `IdentityPrivateKey`, ML-KEM keys, Triple Ratchet roots, `ExtremeRoot`, `FileDEK`, and `MediaCallRoot`.
- **Never derived from**: user password, room secret, username, peer ID, or session key.
- **Never used to derive**: live messaging keys or packet encryption keys.

---

## 3. Threshold Recovery Architecture (Theoretical Construction vs. Current Deployment)

Recovery architecture supports a 3-of-5 design once an approved implementation is activated.

### 3.1 Theoretical Construction
In ideal Shamir secret sharing theory over Galois Field $GF(2^8)$, a polynomial of degree $k-1 = 2$ requires at least $k=3$ distinct points $(x_i, y_i)$ to interpolate the constant term $a_0 = \text{secret}$, while any fewer than 3 shares yield zero statistical information regarding the secret.

### 3.2 Current Candidate Status: BLOCKED FOR PRODUCTION
The intended recovery construction is 3-of-5. The currently evaluated dependency (`shamir-secret-sharing@0.0.4`) failed the threshold-integrity release gate due to defect **PVY-01-002** (failure to guarantee a non-zero highest polynomial coefficient $a_{k-1} \neq 0$), resulting in empirical threshold collapse (2 shares reconstructing the secret in ~0.47% of test splits). **Consequently, production Shamir activation is BLOCKED.**

### 3.3 Coordinate Separation (`ShareNumber` vs `ShamirX`)
- **`ShareNumber` ($1..5$)**: The human-readable 1-indexed share identity.
- **`ShamirX` ($1..255$)**: The non-zero finite-field evaluation coordinate in $GF(2^8)$.
The MUVLK share format encodes both fields independently and verifies that $\text{ShamirX} \neq 0$ and all coordinates in a combination are mutually distinct.

### 3.4 Strict Wrapper Enforcement
The MUVLK recovery wrapper verifies all preconditions before any underlying reconstruction algorithm:
- Exactly 3, 4, or 5 shares must be provided.
- Combinations of 0, 1, or 2 shares are rejected fail-closed immediately.
- Duplicate shares, duplicate coordinates, or mismatched `ShareSetID` values are rejected before mathematical combination.
- In production, `assertRecoveryShamirAvailable()` strictly throws `RecoveryDependencyUnavailableError`. Test suites may exercise the wrapper only with explicit test opt-in (`allowTestDependency: true`).

---

## 4. Canonical Binary Recovery Share Envelope (`MREC`)

All recovery shares are formatted as canonical binary envelopes with a 41-byte immutable header:

```
+---------------+---------------------+--------------------+
| Field         | Type / Length       | Description        |
+---------------+---------------------+--------------------+
| Magic         | 4 bytes             | 'MREC' (0x4d524543)|
| RecoveryVer   | uint16 (BE)         | Format Version (1) |
| ShareSetID    | 16 bytes            | CSPRNG Set ID      |
| ShareNumber   | uint8               | 1 to 5             |
| ShamirX       | uint8               | 1 to 255 (non-zero)|
| Threshold     | uint8               | 3                  |
| TotalShares   | uint8               | 5                  |
| CreatedAt     | uint64 (BE)         | Millisecond epoch  |
| ProtocolVer   | uint16 (BE)         | Protocol Version(3)|
| ProtectionMode| uint8               | 0=Raw, 1=Encrypted |
| PayloadLength | uint32 (BE)         | Length of payload  |
| SharePayload  | variable bytes      | Encrypted / Raw    |
| Checksum      | 32 bytes (SHA3-256) | Accidental check   |
+---------------+---------------------+--------------------+
```

> [!NOTE]
> The trailing SHA3-256 checksum detects accidental bit-flips or truncated transmissions. Cryptographic authenticity is guaranteed by the XChaCha20-Poly1305 AEAD tag and the HMAC-SHA256 RecoveryVerifier.

---

## 5. Passphrase Protection (Argon2id + XChaCha20-Poly1305)

When shares are protected under user passphrases (the recommended default):
1. **Salt**: 32 CSPRNG random bytes.
2. **KDF**: Argon2id ($m=64\text{ MiB}, t=3, p=1, \text{dkLen}=32$) with explicit domain `muvlk-v3/recovery/share-wrap/v1`.
3. **AEAD**: XChaCha20-Poly1305 with random 24-byte nonce.
4. **AAD Binding**: The complete 41-byte immutable header is bound in the AEAD Associated Data. Any modification to `ShareNumber`, `ShareSetID`, or timestamps causes immediate Poly1305 authentication failure.

---

## 6. Recovery Verifier Authentication

After Shamir reconstruction, candidate recovery roots are not trusted implicitly. A constant-time HMAC-SHA256 verification tag is checked:

$$\text{RecoveryVerifierKey} = \text{HKDF}(\text{RecoveryRoot}, \text{info} = \text{"muvlk-v3/recovery/verifier/v1"}, L = 32)$$
$$\text{VerifierTag} = \text{HMAC-SHA256}(\text{RecoveryVerifierKey}, \text{canonicalContext})$$

Where `canonicalContext` binds `RecoveryVersion`, `RecoveryID`, `VaultID`, and `IdentityFingerprint`. It does not bind `ShareSetID`, ensuring share rotation does not invalidate root verification.

---

## 7. Operational Lifecycles: Rotation Engines

- **Share Rotation (`rotateRecoveryShares`)**:
  Generates a fresh `ShareSetID` and splits the existing `RecoveryRoot` into 5 new shares. Verifies all 10 possible 3-share combinations before retiring old shares. `RecoveryRoot` remains unchanged.
- **Recovery Root Rotation (`rotateRecoveryRoot`)**:
  Generates a brand new `RecoveryRoot`, rewraps vault master keys, generates new shares, verifies all 10 combinations, updates verifier context, and commits transactionally.
