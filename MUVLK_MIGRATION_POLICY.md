# MUVLK CRYPTOGRAPHIC MIGRATION POLICY & TRANSACTIONAL PIPELINE

**Specification**: MUVLK Protocol V3 — Phase 5 Crypto-Agility & Migration Engine  
**Document Version**: 1.0.0  
**Effective Date**: September 6, 2026  
**Implementation Source**: `src/lib/crypto/production/cryptoMigration.js`  

---

## 1. Architectural Principles

1. **Transactional Invariant (All-or-Nothing)**:
   A migration either succeeds completely with verified cryptographic correctness, or aborts leaving the existing data structures completely unmodified. No partial or corrupted states may ever persist.
2. **Coexistence Guarantee**:
   During migration execution, old data remains intact until new data has been written, re-read, decrypted, and verified against the original semantic payload.
3. **No Downgrades Policy**:
   The migration engine strictly rejects any request to transform an `ACTIVE` format to a `LEGACY`, `DEPRECATED`, or `DISABLED` format. Downward version migration is fundamentally prohibited.
4. **Audit Manifest Logging**:
   Every committed migration generates a cryptographically verifiable `MigrationManifest` that records the source version, target version, object type, transformation timestamp, and content digest.

---

## 2. 10-Step Transactional Migration Pipeline

Every cryptographic object migration undergoes the following sequential 10-step pipeline:

```
[1. Parse Source Object]
         ↓
[2. Verify Version & Lifecycle Status]
         ↓
[3. Authenticate Source Object (AEAD / Signature)]
         ↓
[4. Decrypt Source Object]
         ↓
[5. Semantic Validation of Decrypted Material]
         ↓
[6. Encrypt under Target Active Format]
         ↓
[7. Decrypt Target Object for Roundtrip Verification]
         ↓
[8. Byte-for-Byte Semantic Comparison]
         ↓
[9. Transactional Commit to Storage]
         ↓
[10. Safe Retirement of Source Object & Audit Log Append]
```

### Pipeline Step Details:
1. **Parse Source Object**: Extract envelope headers, salt, nonce, and ciphertext without altering state.
2. **Verify Version & Lifecycle**: Check `cryptoRegistry` to confirm source format is eligible for migration (`LEGACY_READ_ONLY` or older `ACTIVE` version). Fail closed if source is unknown, disabled, or target is older than source.
3. **Authenticate Source**: Verify MAC/AEAD tag or digital signature under source rules.
4. **Decrypt Source**: Recover plaintext payload in memory.
5. **Semantic Validation**: Verify inner data schema, length bounds, and field validity.
6. **Encrypt Target**: Re-encrypt payload under the current `ACTIVE` version using fresh CSPRNG salt, nonce, and domain-separated key.
7. **Roundtrip Decrypt**: Immediately decrypt the newly created object in memory before writing to disk.
8. **Semantic Comparison**: Assert `constantTimeEqual(decryptedNew, originalDecrypted)`. If false, abort immediately.
9. **Commit**: Write new object atomically to persistent storage.
10. **Retire & Audit**: Mark or purge old object and append migration event to `SecurityAuditLog`.

---

## 3. Legacy Extreme100 V1 to V2 Migration

- **Extreme100 v1 Status**: Classified as `LEGACY_READ_ONLY`.
- **v1 Limitations**: Relied on implicit sequential nonces and outer authentication without per-layer type binding.
- **Migration Path**:
  1. Decrypt v1 envelope using LayerKeys derived from base key.
  2. Verify v1 integrity check.
  3. Re-encrypt payload into Extreme100 v2 envelope with canonical header (`M100`), payload type binding, and dual-cipher cascade.
  4. Decrypt v2 envelope and verify identical payload.
  5. Commit v2 envelope.
- **Honest Claim Policy**: Documentation and audit logs must NOT retroactively claim post-quantum authenticated binding for v1; v1 integrity is validated only to the extent provided by the original v1 construction.
