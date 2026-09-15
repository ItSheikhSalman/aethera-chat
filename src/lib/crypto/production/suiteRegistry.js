// ============================================================
// MUVLK Cryptographic Suite Registry
// Central authority for all supported cipher suites.
//
// Every suite defines an explicit, immutable algorithm selection.
// Suite negotiation is authenticated: the offered suite list, the
// required security floor, and the finally-selected suite are all
// bound into the handshake transcript (see handshake.js FIELD_ORDER).
// Downgrade below a room's required floor is refused (fail closed).
// ============================================================

/**
 * Suite status semantics:
 *  - ACTIVE        : may be freshly negotiated for new sessions.
 *  - LEGACY_COMPAT : still negotiable ONLY under an explicit compatibility
 *                    policy/user action. Not offered by default.
 *  - RESERVED      : defined but not yet implemented (future phase). Never negotiable.
 *
 * NOTE (correction #5): V2 is LEGACY_COMPAT, not READ_ONLY. New V2 sessions can
 * still be established for backward compatibility, so we do not claim READ_ONLY.
 */
export const SUITE_STATUS = {
  ACTIVE: 'ACTIVE',
  LEGACY_COMPAT: 'LEGACY_COMPAT',
  RESERVED: 'RESERVED',
};

export const SUITES = {
  MUVLK_V2_STANDARD: {
    id: 'MUVLK_V2_STANDARD',
    version: 2,
    securityLevel: 1, // relative ordering for downgrade detection
    kem: 'ML-KEM-768',
    classicalKex: 'ECDH-P256',
    transcriptHash: 'SHA-512',
    kdf: 'HKDF-SHA-512',
    messageAead: 'AES-256-GCM',
    fileAead: 'AES-256-GCM',
    mediaAead: 'AES-256-GCM',
    signature: null,
    backupSignature: null,
    status: SUITE_STATUS.LEGACY_COMPAT,
  },
  MUVLK_V3_STANDARD: {
    id: 'MUVLK_V3_STANDARD',
    version: 3,
    securityLevel: 2,
    kem: 'ML-KEM-768',
    classicalKex: 'X25519',
    transcriptHash: 'SHA3-512',
    kdf: 'HKDF-SHA-512',
    messageAead: 'XChaCha20-Poly1305',
    fileAead: 'AES-256-GCM',
    mediaAead: 'AES-256-GCM',
    signature: 'ML-DSA-87',
    backupSignature: null,
    status: SUITE_STATUS.ACTIVE,
  },
  MUVLK_V3_MAXIMUM_PQ: {
    id: 'MUVLK_V3_MAXIMUM_PQ',
    version: 3,
    securityLevel: 3,
    kem: 'ML-KEM-1024',
    classicalKex: 'X25519',
    transcriptHash: 'SHA3-512',
    kdf: 'HKDF-SHA-512',
    messageAead: 'XChaCha20-Poly1305',
    fileAead: 'AES-256-GCM',
    mediaAead: 'AES-256-GCM',
    signature: 'ML-DSA-87',
    backupSignature: 'SLH-DSA-SHA2-256s',
    status: SUITE_STATUS.ACTIVE,
  },
  MUVLK_V3_EXTREME100: {
    id: 'MUVLK_V3_EXTREME100',
    version: 3,
    securityLevel: 4,
    kem: 'ML-KEM-1024',
    classicalKex: 'X25519',
    transcriptHash: 'SHA3-512',
    kdf: 'HKDF-SHA-512',
    messageAead: 'EXTREME100_V2',
    fileAead: 'AES-256-GCM',
    mediaAead: 'AES-256-GCM',
    signature: 'ML-DSA-87',
    backupSignature: 'SLH-DSA-SHA2-256s',
    status: SUITE_STATUS.ACTIVE,
  },
};

/**
 * Room policy → the exact suite requirements (correction #6).
 *
 *  EXTREME100 room → requires MUVLK_V3_EXTREME100. No fallback.
 *  MAXIMUM_PQ room  → requires MUVLK_V3_MAXIMUM_PQ. No fallback.
 *  STANDARD room    → requires MUVLK_V3_STANDARD as the security floor;
 *                     MAXIMUM_PQ is accepted (it is strictly stronger).
 *  LEGACY room      → only through explicit compatibility policy/user action;
 *                     permits MUVLK_V2_STANDARD.
 */
export const ROOM_POLICIES = {
  EXTREME100: {
    name: 'EXTREME100',
    floor: 'MUVLK_V3_EXTREME100',
    offered: ['MUVLK_V3_EXTREME100'],
    allowLegacy: false,
  },
  MAXIMUM_PQ: {
    name: 'MAXIMUM_PQ',
    floor: 'MUVLK_V3_MAXIMUM_PQ',
    offered: ['MUVLK_V3_MAXIMUM_PQ'],
    allowLegacy: false,
  },
  STANDARD: {
    name: 'STANDARD',
    floor: 'MUVLK_V3_STANDARD',
    // Prefer the strongest first; both are >= floor.
    offered: ['MUVLK_V3_MAXIMUM_PQ', 'MUVLK_V3_STANDARD'],
    allowLegacy: false,
  },
  LEGACY: {
    name: 'LEGACY',
    floor: 'MUVLK_V2_STANDARD',
    offered: ['MUVLK_V3_MAXIMUM_PQ', 'MUVLK_V3_STANDARD', 'MUVLK_V2_STANDARD'],
    allowLegacy: true,
  },
};

export function getSuite(suiteId) {
  const suite = SUITES[suiteId];
  if (!suite) throw new Error(`Unknown suite: ${suiteId}`);
  return suite;
}

export function isNegotiable(suiteId, { allowLegacy = false } = {}) {
  const suite = SUITES[suiteId];
  if (!suite) return false;
  if (suite.status === SUITE_STATUS.ACTIVE) return true;
  if (suite.status === SUITE_STATUS.LEGACY_COMPAT) return allowLegacy;
  return false;
}

/**
 * Deterministic canonical serialization of the offered-suite list for the
 * transcript. Sorted so both peers produce identical bytes regardless of order.
 */
export function canonicalizeOfferedSuites(offeredList) {
  return [...offeredList].sort().join(',');
}

/**
 * Select the suite for a session given the local room policy and the peer's
 * offered list. Returns the strongest mutually-supported suite that is at or
 * above the local floor. Throws (fail closed) if none qualifies — never
 * silently downgrades (correction #6).
 *
 * @param {object} policy    a ROOM_POLICIES entry
 * @param {string[]} peerOffered  suite IDs the peer advertised
 */
export function selectSuite(policy, peerOffered) {
  const floor = getSuite(policy.floor);
  const peerSet = new Set(peerOffered);

  // Candidates: locally offered ∩ peer offered, at/above floor, negotiable.
  const candidates = policy.offered
    .filter((id) => peerSet.has(id))
    .map((id) => SUITES[id])
    .filter((s) => s && s.securityLevel >= floor.securityLevel)
    .filter((s) => isNegotiable(s.id, { allowLegacy: policy.allowLegacy }));

  if (candidates.length === 0) {
    throw new Error(
      `Suite negotiation failed: no mutually-supported suite at or above floor ${policy.floor}. ` +
        `Refusing to downgrade (fail closed).`
    );
  }

  // Strongest wins.
  candidates.sort((a, b) => b.securityLevel - a.securityLevel);
  return candidates[0];
}

/**
 * Enforce that a selected suite proposed by a remote peer meets our floor.
 * Used by the responder/initiator to reject any downgrade attempt.
 */
export function assertMeetsFloor(selectedSuiteId, policy) {
  const selected = getSuite(selectedSuiteId);
  const floor = getSuite(policy.floor);
  if (selected.securityLevel < floor.securityLevel) {
    throw new Error(
      `Downgrade rejected: peer selected ${selectedSuiteId} (level ${selected.securityLevel}) ` +
        `below required floor ${policy.floor} (level ${floor.securityLevel}).`
    );
  }
  if (!isNegotiable(selectedSuiteId, { allowLegacy: policy.allowLegacy })) {
    throw new Error(`Selected suite ${selectedSuiteId} is not negotiable under policy ${policy.name}.`);
  }
  return selected;
}
