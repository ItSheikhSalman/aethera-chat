// ==============================================================================
// MUVLK PROTOCOL V3 — CRYPTO-AGILITY REGISTRY
// Central authority for versioned cipher suites, object schemas, and lifecycle states.
//
// Governed by MUVLK Phase 5 Crypto-Agility & Version Migration Policy.
// Fail-Closed: Unregistered or unsupported object versions are strictly rejected.
// Heuristic decryption is prohibited.
// ==============================================================================

/**
 * Status lifecycle values for cipher suites and versioned object formats:
 *  - ACTIVE            : read + write; standard production selection
 *  - LEGACY_READ_ONLY  : read/decrypt only; never negotiate or create new instances
 *  - DEPRECATED        : read only with warning / migration recommendation
 *  - DISABLED          : reject all operations (read & write)
 *  - EXPERIMENTAL      : developer testing only; never negotiate in production
 */
export const CRYPTO_STATUS = Object.freeze({
  ACTIVE: 'ACTIVE',
  LEGACY_READ_ONLY: 'LEGACY_READ_ONLY',
  DEPRECATED: 'DEPRECATED',
  DISABLED: 'DISABLED',
  EXPERIMENTAL: 'EXPERIMENTAL',
});

/**
 * Known persistent cryptographic object types in MUVLK Protocol V3.
 */
export const OBJECT_TYPE = Object.freeze({
  IDENTITY_CERT: 'IDENTITY_CERT',
  IDENTITY_RECORD: 'IDENTITY_RECORD',
  RECOVERY_SHARE: 'RECOVERY_SHARE',
  RECOVERY_WRAPPER: 'RECOVERY_WRAPPER',
  VAULT_CONTAINER: 'VAULT_CONTAINER',
  VAULT_RECORD: 'VAULT_RECORD',
  BACKUP_PACKAGE: 'BACKUP_PACKAGE',
  MIGRATION_MANIFEST: 'MIGRATION_MANIFEST',
  AUDIT_ENTRY: 'AUDIT_ENTRY',
  EXTREME100_ENVELOPE: 'EXTREME100_ENVELOPE',
  FILE_METADATA: 'FILE_METADATA',
});

export const RECOVERY_SHARE_FORMAT = CRYPTO_STATUS.ACTIVE;
// PVY-01-002 RESOLVED: the defective external `shamir-secret-sharing@0.0.4`
// (zero leading coefficient → threshold collapse) has been removed from the
// execution path and replaced by the in-house, constant-time, structurally
// verified GF(256) engine (see shamirEngine.js). The feature is now ACTIVE.
export const RECOVERY_SHAMIR_FEATURE = 'ACTIVE';
export const RECOVERY_SHAMIR_STATUS = RECOVERY_SHAMIR_FEATURE;

/**
 * Object format version registry with read/write floor boundaries.
 */
export const OBJECT_REGISTRY = Object.freeze({
  [OBJECT_TYPE.IDENTITY_CERT]: {
    objectType: OBJECT_TYPE.IDENTITY_CERT,
    currentVersion: 1,
    minReadVersion: 1,
    minWriteVersion: 1,
    status: CRYPTO_STATUS.ACTIVE,
    description: 'Post-quantum ML-DSA-87 / SLH-DSA identity certificate',
  },
  [OBJECT_TYPE.IDENTITY_RECORD]: {
    objectType: OBJECT_TYPE.IDENTITY_RECORD,
    currentVersion: 1,
    minReadVersion: 1,
    minWriteVersion: 1,
    status: CRYPTO_STATUS.ACTIVE,
    description: 'Encrypted identity key material inside secure vault',
  },
  [OBJECT_TYPE.RECOVERY_SHARE]: {
    objectType: OBJECT_TYPE.RECOVERY_SHARE,
    currentVersion: 1,
    minReadVersion: 1,
    minWriteVersion: 1,
    status: CRYPTO_STATUS.ACTIVE,
    formatStatus: 'ACTIVE',
    featureStatus: 'ACTIVE',
    description: 'Canonical binary MREC recovery share envelope format (in-house verified GF(256) Shamir engine ACTIVE)',
  },
  [OBJECT_TYPE.RECOVERY_WRAPPER]: {
    objectType: OBJECT_TYPE.RECOVERY_WRAPPER,
    currentVersion: 1,
    minReadVersion: 1,
    minWriteVersion: 1,
    status: CRYPTO_STATUS.ACTIVE,
    description: 'VaultMasterKey wrapped via HKDF-derived RecoveryRoot KEK',
  },
  [OBJECT_TYPE.VAULT_CONTAINER]: {
    objectType: OBJECT_TYPE.VAULT_CONTAINER,
    currentVersion: 1,
    minReadVersion: 1,
    minWriteVersion: 1,
    status: CRYPTO_STATUS.ACTIVE,
    description: 'Secure encrypted local vault container metadata and wrappers',
  },
  [OBJECT_TYPE.VAULT_RECORD]: {
    objectType: OBJECT_TYPE.VAULT_RECORD,
    currentVersion: 1,
    minReadVersion: 1,
    minWriteVersion: 1,
    status: CRYPTO_STATUS.ACTIVE,
    description: 'Individual domain-separated encrypted record inside vault',
  },
  [OBJECT_TYPE.BACKUP_PACKAGE]: {
    objectType: OBJECT_TYPE.BACKUP_PACKAGE,
    currentVersion: 1,
    minReadVersion: 1,
    minWriteVersion: 1,
    status: CRYPTO_STATUS.ACTIVE,
    description: 'Encrypted MUVLK_BACKUP_V1 package container',
  },
  [OBJECT_TYPE.MIGRATION_MANIFEST]: {
    objectType: OBJECT_TYPE.MIGRATION_MANIFEST,
    currentVersion: 1,
    minReadVersion: 1,
    minWriteVersion: 1,
    status: CRYPTO_STATUS.ACTIVE,
    description: 'Cryptographic object migration audit record',
  },
  [OBJECT_TYPE.AUDIT_ENTRY]: {
    objectType: OBJECT_TYPE.AUDIT_ENTRY,
    currentVersion: 1,
    minReadVersion: 1,
    minWriteVersion: 1,
    status: CRYPTO_STATUS.ACTIVE,
    description: 'SHA3-512 hash-chained local security audit log entry',
  },
  [OBJECT_TYPE.EXTREME100_ENVELOPE]: {
    objectType: OBJECT_TYPE.EXTREME100_ENVELOPE,
    currentVersion: 2,
    minReadVersion: 1, // v1 is LEGACY_DECRYPT_ONLY
    minWriteVersion: 2,
    status: CRYPTO_STATUS.ACTIVE,
    description: 'Extreme100 100-layer cascade authenticated envelope',
  },
  [OBJECT_TYPE.FILE_METADATA]: {
    objectType: OBJECT_TYPE.FILE_METADATA,
    currentVersion: 1,
    minReadVersion: 1,
    minWriteVersion: 1,
    status: CRYPTO_STATUS.ACTIVE,
    description: 'FileDEK encrypted file transfer metadata header',
  },
});

/**
 * Suite-level cryptographic definitions.
 */
export const SUITE_REGISTRY = Object.freeze({
  MUVLK_V3_STANDARD: {
    suiteId: 'MUVLK_V3_STANDARD',
    protocolVersion: 3,
    status: CRYPTO_STATUS.ACTIVE,
    kem: 'ML-KEM-768',
    classicalKex: 'X25519',
    signature: 'ML-DSA-87',
    hash: 'SHA3-512',
    kdf: 'HKDF-SHA-512',
    aead: 'XChaCha20-Poly1305',
    ratchet: 'TripleRatchet+SPQR',
    formatVersion: 1,
    minReadVersion: 1,
    minWriteVersion: 1,
  },
  MUVLK_V3_MAXIMUM_PQ: {
    suiteId: 'MUVLK_V3_MAXIMUM_PQ',
    protocolVersion: 3,
    status: CRYPTO_STATUS.ACTIVE,
    kem: 'ML-KEM-1024',
    classicalKex: 'X25519',
    signature: 'ML-DSA-87',
    hash: 'SHA3-512',
    kdf: 'HKDF-SHA-512',
    aead: 'XChaCha20-Poly1305',
    ratchet: 'TripleRatchet+SPQR',
    formatVersion: 1,
    minReadVersion: 1,
    minWriteVersion: 1,
  },
  MUVLK_V3_EXTREME100: {
    suiteId: 'MUVLK_V3_EXTREME100',
    protocolVersion: 3,
    status: CRYPTO_STATUS.ACTIVE,
    kem: 'ML-KEM-1024',
    classicalKex: 'X25519',
    signature: 'ML-DSA-87',
    hash: 'SHA3-512',
    kdf: 'HKDF-SHA-512',
    aead: 'Extreme100-v2-100LayerCascade',
    ratchet: 'TripleRatchet+SPQR',
    formatVersion: 2,
    minReadVersion: 1,
    minWriteVersion: 2,
  },
  MUVLK_V2_STANDARD: {
    suiteId: 'MUVLK_V2_STANDARD',
    protocolVersion: 2,
    status: CRYPTO_STATUS.LEGACY_READ_ONLY,
    kem: 'ML-KEM-768',
    classicalKex: 'ECDH-P256',
    signature: null,
    hash: 'SHA-512',
    kdf: 'HKDF-SHA-512',
    aead: 'AES-256-GCM',
    ratchet: 'DoubleRatchet-Classical',
    formatVersion: 1,
    minReadVersion: 1,
    minWriteVersion: 2, // Cannot write v1
  },
});

/**
 * Validate object version against registry floor and status.
 * Throws fail-closed exception if version or status is invalid.
 */
export function validateObjectVersion(objectType, version, mode = 'READ') {
  const reg = OBJECT_REGISTRY[objectType];
  if (!reg) {
    throw new Error(`[CryptoRegistry] Unknown cryptographic object type: ${objectType}`);
  }

  if (typeof version !== 'number' || !Number.isInteger(version) || version <= 0) {
    throw new Error(`[CryptoRegistry] Malformed object version: ${version} for ${objectType}`);
  }

  if (reg.status === CRYPTO_STATUS.DISABLED) {
    throw new Error(`[CryptoRegistry] Object type ${objectType} is DISABLED`);
  }

  if (mode === 'READ') {
    if (version < reg.minReadVersion) {
      throw new Error(
        `[CryptoRegistry] Version ${version} is below minimum read version ${reg.minReadVersion} for ${objectType}`
      );
    }
    if (version > reg.currentVersion) {
      throw new Error(
        `[CryptoRegistry] Unsupported cryptographic object version: ${version} (max supported: ${reg.currentVersion})`
      );
    }
  } else if (mode === 'WRITE') {
    if (reg.status === CRYPTO_STATUS.LEGACY_READ_ONLY || reg.status === CRYPTO_STATUS.DEPRECATED) {
      throw new Error(`[CryptoRegistry] Cannot create new objects of status ${reg.status} for ${objectType}`);
    }
    if (version < reg.minWriteVersion) {
      throw new Error(
        `[CryptoRegistry] Cannot write version ${version}; minimum write version is ${reg.minWriteVersion} for ${objectType}`
      );
    }
    if (version > reg.currentVersion) {
      throw new Error(
        `[CryptoRegistry] Cannot write unreleased future version ${version} for ${objectType}`
      );
    }
  } else {
    throw new Error(`[CryptoRegistry] Invalid validation mode: ${mode}`);
  }

  return true;
}

/**
 * Validate that a migration from fromVersion to toVersion is authorized.
 * Forbids downgrades: toVersion must be >= fromVersion and must be ACTIVE.
 */
export function validateMigrationPath(objectType, fromVersion, toVersion) {
  const reg = OBJECT_REGISTRY[objectType];
  if (!reg) {
    throw new Error(`[CryptoRegistry] Unknown object type for migration: ${objectType}`);
  }

  if (toVersion < fromVersion) {
    throw new Error(
      `[CryptoRegistry] Cryptographic downgrade rejected: cannot migrate ${objectType} from v${fromVersion} down to v${toVersion}`
    );
  }

  validateObjectVersion(objectType, fromVersion, 'READ');
  validateObjectVersion(objectType, toVersion, 'WRITE');

  return true;
}
