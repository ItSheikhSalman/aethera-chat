# MUVLK Security Policy & Coordinated Vulnerability Disclosure

**Document Version:** 1.0.0  
**Last Updated:** 2026-09-07  
**Compliance Directive:** Requirement #17 (MUVLK Final Master Roadmap)

---

## 1. Supported Versions

Only the current active release candidate of MUVLK Protocol V3 receives security updates.

| Version | Protocol | Supported | Notes |
|---|---|---|---|
| `3.0.x-rc` | Protocol V3 | **YES** | Current engineering release candidate |
| `2.x.x` | Protocol V2 | **NO** | Legacy protocol deprecated |
| `1.x.x` | Legacy | **NO** | Third-party PeerJS dependent (removed) |

---

## 2. Reporting a Vulnerability

We welcome vulnerability reports from researchers, security practitioners, and the open-source community.

> [!IMPORTANT]
> **Publication Gate Notice:**  
> Direct publication of `security.txt` is currently marked:  
> **`SECURITY.TXT PUBLICATION BLOCKED — OWNER CONTACT REQUIRED`**  
> Official verified contact endpoints must be provided by the project owner prior to production deployment.

### 2.1 Coordinated Disclosure Procedure
1. **Initial Report:** Send encrypted vulnerability details using the project owner's PGP key (when configured) or through the designated private security advisory channel on GitHub.
2. **Required Information:**
   - Detailed description of the vulnerability and attack vector.
   - Affected protocol components or source files.
   - Minimal reproducible proof-of-concept (PoC) or fixture.
   - Any observed impact on confidentiality, integrity, or forward secrecy.
3. **TARGET RESPONSE TIMES (Non-contractual operational targets):**
   - **Initial Acknowledgement Target:** Within 48 hours.
   - **Triage & Severity Rating Target:** Within 5 business days.
   - **Remediation & Patch Target:** Critical (within 7 days), High (within 14 days), Medium (within 30 days).

---

## 3. Scope & Rules of Engagement

### In Scope
- Client-side cryptographic implementation (`src/lib/crypto/production/`)
- Triple Ratchet, ML-KEM Braid, SPQR, and state-machine transitions
- WebRTC native transport deframing, reassembly DoS limits
- Standalone WebSocket signaling server (`services/signaling-server/`)
- Stored vault encryption, IndexedDB isolation, and backup packages
- Content Security Policy (CSP) bypasses and cross-site scripting (XSS)

### Out of Scope
- Denial-of-Service attacks targeting physical network links or ISP bandwidth
- Social engineering attacks against end-users (phishing for passphrases)
- Attacks requiring physical device seizure or root-level compromise of the client OS
- Known blocked features currently marked disabled (e.g. `shamir-secret-sharing`)

---

## 4. Security Philosophy & Claim Discipline

MUVLK maintains strict claim discipline:
- We do **NOT** claim to be "100% unbreakable", "mathematically immune to all attacks", or "zero metadata" (WebRTC inherently traverses IP networks; coturn relays observe network IP addresses).
- MUVLK uses a hybrid classical/post-quantum ratcheting architecture designed and tested for forward-secrecy and post-compromise recovery properties under the documented threat model.
- We have performed the removal of the selected third-party PeerJS signaling and public STUN/TURN infrastructure from the production architecture. Self-hosted infrastructure still observes required transport metadata.
- MUVLK signaling is **content-blind / encrypted-payload signaling**: the signaling server may observe client network IP, connection timing, RendezvousID, ephemeral transport IDs, frame lengths, routing frequency, and room activity, but must not be able to inspect encrypted SDP/ICE payload content.
