# MUVLK Protocol V3 — Supply Chain Security & Dependency Risk Governance

**Document Version:** 1.0.0  
**Classification:** Security Architecture & Operational Policy  
**Last Updated:** 2026-09-07  
**CycloneDX SBOM Artifact:** `muvlk-sbom.cyclonedx.json` (CycloneDX Schema Version 1.5)

---

## 1. Executive Statement & Scope

Supply chain security is a critical pillar of MUVLK's zero-trust model. A vulnerability or malicious code injection in a third-party dependency can completely compromise client-side cryptography, key derivation, or memory isolation. 

> [!CAUTION]
> **Claim Discipline Rule:** Passing `npm audit` does NOT mean supply chain security is complete. Automated scanning detects only publicly reported CVEs and cannot detect zero-day backdoor injections, prototype pollution bypasses, or subtle algorithmic defects.

This policy defines the cryptographic, architectural, and operational controls applied across all MUVLK software artifacts.

---

## 2. Lockfile & Dependency Policy

1. **Frozen Lockfile Enforcement:**
   - All production builds and CI pipelines MUST execute `npm ci --ignore-scripts`.
   - `npm install` is strictly prohibited on production build servers.
   - `package-lock.json` is committed to version control and cryptographically signed within Git commits.
2. **Deterministic Version Pinning:**
   - Core cryptographic libraries (`@noble/hashes`, `@noble/curves`, `@noble/ciphers`, `@noble/post-quantum`) are pinned to exact versions without loose SemVer ranges (`^` or `~`).
3. **Dependency Update Cadence & Vetting:**
   - Dependency updates require manual dual-engineer review.
   - Any update to Noble or Web Crypto primitives requires re-running the full cryptographic regression suite (3,822 assertions) and the Known-Answer Consistency suite (`test_known_answer_consistency.mjs`).

---

## 3. Package Lifecycle Script Policy

1. **Prohibition of Arbitrary Execution:**
   - Many supply-chain attacks execute during package installation via `preinstall`, `install`, or `postinstall` shell scripts.
   - All CI and production environments build with:
     ```bash
     npm ci --ignore-scripts
     ```
2. **Exceptions:**
   - No runtime dependency in MUVLK requires native C++ node-gyp compilation during deployment.
   - Any dependency attempting to add lifecycle scripts will be blocked and rejected during PR audit.

---

## 4. Defective Dependency Gating: Shamir Case Study (PVY-01-002)

1. **Historical Context:**
   - The package `shamir-secret-sharing@0.0.4` was evaluated for Phase 5 social recovery.
   - Deep statistical and code evaluation revealed that `newCoefficients()` fails to ensure $a_{t-1} \ne 0$, causing threshold collapse in $\approx 1/256$ generations ($\approx 0.39\%$).
2. **Enforced Status:**
   - `shamir-secret-sharing` is **EXCLUDED** from production execution (`scope: "excluded"` in SBOM).
   - In `recoveryKeyEngine.js`, production entry points strictly throw `RecoveryDependencyUnavailableError`.
   - The dependency remains in the development lockfile ONLY to execute the 10,000-trial characterization harness and prevent regressions.
   - Status: `RECOVERY_SHAMIR_STATUS = BLOCKED_PENDING_DEPENDENCY_VERIFICATION`.

---

## 5. Secret Scanning & Vulnerability Management

1. **Automated Scanning:**
   - Secret scanning runs on all commits via git pre-commit hooks and CI pipelines to prevent accidental exposure of private keys, signaling tokens, or coturn credentials.
   - Regular `npm audit` scanning enforces 0 High and 0 Critical vulnerabilities.
2. **Container Image Scanning & Immutable Digest Pinning:**
   - Production container images MUST NOT use mutable tags like `:latest` or a bare `:alpine`.
   - The `infra/` Dockerfiles currently reference version tags for build convenience
     (`node:24.16.0-alpine` for the signaling base, `coturn/coturn:4.6.2-alpine` for
     TURN). **Before any production deploy these MUST be replaced by a digest pin**
     that is resolved and verified against the registry at build time — the digest is
     deploy-environment-specific and is therefore not committed as a literal here:
     - Frontend / Signaling Base: `node:24.16.0-alpine@sha256:<RESOLVE-AND-VERIFY-AT-DEPLOY>`
     - Coturn STUN/TURN: `coturn/coturn:4.6.2-alpine@sha256:<RESOLVE-AND-VERIFY-AT-DEPLOY>`
   - Resolve the current digest with `docker buildx imagetools inspect <image:tag>` (or
     `docker pull <image:tag>` then `docker inspect --format='{{index .RepoDigests 0}}' <image:tag>`),
     commit the pinned `@sha256:` reference, and re-resolve on every version bump.
   - Base images are scanned for OS-level CVEs using automated image scanners (e.g., Trivy / Grype) as a release gate.

---

## 6. CI/CD Permissions & Release Provenance

1. **Least Privilege CI Tokens:**
   - CI runner workflows use read-only repository permissions by default:
     ```yaml
     permissions:
       contents: read
     ```
   - Release publishing tokens are restricted to dedicated protected release branches with dual-owner approvals.
2. **Artifact Provenance & Limitations:**
   - Release bundles include SHA-256 checksums and CycloneDX SBOM.
   - **Limitation:** In the absence of an external SLSA Level 3 builder, MUVLK artifacts currently achieve SLSA Level 2 provenance (version-controlled source, authenticated build pipeline, deterministic dependencies).
