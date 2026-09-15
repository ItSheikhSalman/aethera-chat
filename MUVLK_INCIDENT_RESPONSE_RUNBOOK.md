# MUVLK Protocol V3 — Incident Response Runbook

**Document Version:** 1.0.0  
**Status:** Authoritative Operational Runbook  
**Last Updated:** 2026-09-07  
**Compliance Directive:** Requirement #18 (MUVLK Final Master Roadmap)

---

## 1. Incident Response Framework

All security events in MUVLK follow a rigorous 7-phase incident lifecycle:
1. **Detect:** Identification, logging, telemetry alerting, or external vulnerability intake.
2. **Contain:** Immediate isolation of compromised infrastructure, revocation of credentials, or session teardown.
3. **Rotate / Revoke:** Generation of fresh cryptographic secrets, invalidation of prior state, and key revocation.
4. **Recover:** Safe service restoration from verified immutable baselines.
5. **Notify:** Stakeholder, peer, and user advisory communication without premature disclosure of unpatched exploits.
6. **Verify:** Post-incident validation via regression suites and cryptographic proof tests.
7. **Postmortem:** Root-cause analysis, timeline reconstruction, and preventative engineering remediation.

---

## 2. Comprehensive 12-Scenario Response Procedures

### Scenario 1: Signaling & Room Secret Compromise
- **Architecture Invariant:** The signaling service operates under a content-blind model and does NOT possess a room's `RoomAuthSecret`. Therefore, `RoomAuthSecret` is never configured or rotated as a global signaling server environment variable.
- **Sub-Scenario 1A: Client / RoomAuthSecret Compromise:**
  - **Detect:** Unauthorized participant appears in room or fails SAS confirmation; room secret shared over insecure channel.
  - **Contain:** Participants immediately terminate the compromised room session; purge local room keys.
  - **Rotate/Revoke:** Invalidate the affected room entirely:
    * Generate a fresh high-entropy `RoomAuthSecret` (≥256-bit CSPRNG).
    * Generate a fresh 128-bit `RoomInstanceID`.
    * Derive fresh opaque `RendezvousID` and signaling roots.
    * Establish a fresh authenticated room/session with verified peers.
    * Warn all legitimate participants out-of-band to reject the old room invitation.
    * Never rotate room secrets as global server environment variables.
  - **Recover:** Re-connect peers in the fresh room; execute full SAS emoji verification.
  - **Notify:** Out-of-band advisory to verified participants detailing the room replacement.
  - **Verify:** Confirm old room RendezvousID rejects attempts to establish authenticated data channels.
- **Sub-Scenario 1B: Signaling-Server Operational Secret Compromise:**
  - **Detect:** Signaling server host compromised, administrative API key exposed, or TLS private key leaked.
  - **Contain:** Halt affected signaling daemon; isolate server host from network.
  - **Rotate/Revoke:** Rotate ONLY the actual server-side operational secret involved (e.g. server TLS certificate/key, coturn `TURN_SHARED_SECRET`, server administrative tokens). Do NOT touch client room secrets.
  - **Recover:** Redeploy signaling service with fresh credentials and TLS certificate.
  - **Notify:** Publish infrastructure status update advising clients of service restart.
  - **Verify:** Validate TLS certificate transparency and test WSS connection with fresh server secrets.
  - **Postmortem:** Audit server access logs and harden server host defenses.

### Scenario 2: Coturn Credential-Secret Compromise
- **Detect:** Traffic spike from unauthorized IP addresses on TURN relay; unexpected relay allocations.
- **Contain:** Revoke current `static-auth-secret` in `/etc/turnserver.conf`; terminate active relay allocations via `turnadmin`.
- **Rotate/Revoke:** Generate new 256-bit hexadecimal secret via `openssl rand -hex 32`; update signaling server's coturn configuration.
- **Recover:** Reload coturn daemon (`killall -HUP turnserver`); verify fresh HMAC-SHA-1 short-term credential generation.
- **Notify:** Log operational incident internally; no user plaintext was exposed because relay frames carry end-to-end encrypted DTLS.
- **Verify:** Run `test_turn_credentials.mjs` to ensure old credentials fail authentication and new credentials succeed.
- **Postmortem:** Inspect server configuration storage; ensure secret is injected via protected environment variables.

### Scenario 3: TLS Key Compromise (Web Server or Signaling WSS)
- **Detect:** Certificate transparency alert, unauthorized certificate issuance, or private key discovery in public scans.
- **Contain:** Revoke compromised TLS certificate via ACME / CA OCSP revocation API.
- **Rotate/Revoke:** Generate new RSA-4096 / ECDSA-P384 private key on secure HSM/isolated VM; issue new certificate.
- **Recover:** Deploy new certificate to Nginx / Caddy reverse proxy and restart TLS endpoints.
- **Notify:** Update certificate transparency monitoring; notify users to refresh browser session to receive updated certificate.
- **Verify:** Validate TLS configuration via automated SSL Labs / testssl.sh scan (verify A+ rating and HSTS preload).
- **Postmortem:** Audit server file permissions and SSH access logs to determine how the private key was exfiltrated.

### Scenario 4: Dependency Compromise
- **Detect:** Security advisory (CVE), automated Dependabot/Snyk alert, or unexpected package-lock hash mutation.
- **Contain:** Freeze CI build pipeline; halt new production deployments; isolate affected dependency.
- **Rotate/Revoke:** Revert lockfile to last known safe commit; remove or pin back the compromised dependency.
- **Recover:** If no clean upstream release exists, vendor a safe patch or disable the dependent feature.
- **Notify:** Publish security bulletin in `SECURITY.md` detailing affected versions and remediation.
- **Verify:** Run full master test suite (`run_all_suites.mjs` - 3,822 assertions) and Known-Answer tests.
- **Postmortem:** Review why the dependency was trusted and strengthen `MUVLK_SUPPLY_CHAIN_SECURITY.md` evaluation gates.

### Scenario 5: Malicious Package / Supply-Chain Update
- **Detect:** An npm dependency publishes a version containing backdoors or data-exfiltration scripts.
- **Contain:** Immediate halt of CI runners; `npm ci --ignore-scripts` prevents execution of lifecycle scripts.
- **Rotate/Revoke:** Invalidate any build tokens or environment secrets present on the build runner.
- **Recover:** Pin dependency to verified immutable commit hash; purge npm cache.
- **Notify:** Report malicious package to npm security team; issue advisory to developers.
- **Verify:** Confirm clean build via `npm run build` and verify SBOM hash matching `muvlk-sbom.cyclonedx.json`.
- **Postmortem:** Enforce hash-checking and offline vendor mirrors for critical crypto packages.

### Scenario 6: Identity Signing-Key Compromise
- **Detect:** User reports unauthorized messages signed by their identity; mismatch during out-of-band SAS verification.
- **Contain:** User triggers "Revoke Identity" within local application settings; mark identity certificate revoked in local vault.
- **Rotate/Revoke:** Persistent identity is strictly ML-DSA-87 (Category 5 lattice signature). Generate fresh ML-DSA-87 identity keypair and fresh SLH-DSA-SHA2-256s checkpoint keypair. Issue an updated identity certificate with incremented `keyGeneration` and previous certificate digest binding.
- **Recover:** Distribute new public identity certificate to verified contacts; re-verify SAS emojis with all peer contacts out-of-band.
- **Notify:** Broadcast signed identity rotation certificate to active peers; display key rotation badge in UI.
- **Verify:** Test peer verification fails for the revoked key and succeeds for the new identity certificate.
- **Postmortem:** Inspect client device for malware or physical extraction vectors.

### Scenario 7: Audit-Signing-Key Compromise
- **Detect:** Tampered audit log entries detected with invalid signatures; verification fails SHA3-512 hash chain integrity check.
- **Contain:** Suspend automated log rotation; freeze the compromised audit key in `securityAuditLog.js`.
- **Rotate/Revoke:** Generate fresh ML-DSA-87 audit signing key; seal the previous log segment with a final cryptographic tombstone block.
- **Recover:** Initialize fresh SHA3-512 hash chain sequence starting from the tombstone checkpoint with the new ML-DSA-87 audit signing key.
- **Notify:** Alert compliance and security operations team; flag unverified historical log segment.
- **Verify:** Run `test_security_audit_log.mjs` to ensure the new SHA3-512 hash chain and ML-DSA-87 checkpoint signatures validate correctly.
- **Postmortem:** Identify how the audit signing private key was accessed from persistent storage.

### Scenario 8: Vault Compromise (Passphrase vs Master Key Compromise)
- **Sub-Scenario 8A: Passphrase Compromise (VaultMasterKey Remains Secret):**
  - **Detect:** Passphrase exposed via phishing, shoulder surfing, or weak user selection, but encrypted vault storage was not decrypted.
  - **Contain:** Lock vault immediately; zeroize active in-memory session keys.
  - **Rotate/Revoke:**
    * Prompt user for fresh high-entropy passphrase.
    * Derive fresh Argon2id wrapper Key Encryption Key (KEK) using new salt.
    * Re-wrap the existing 32-byte random VaultMasterKey (VMK) under the new Argon2id KEK.
    * Invalidate the old PassphraseWrapper.
    * Do NOT re-encrypt all stored vault records (since the underlying VMK remains secret and uncompromised).
  - **Recover:** Unlock vault using new passphrase; confirm records decrypt normally.
  - **Notify:** Advise user to avoid password reuse across services.
  - **Verify:** Verify old passphrase fails to unlock vault and new passphrase succeeds.
- **Sub-Scenario 8B: VaultMasterKey (VMK) Compromise:**
  - **Detect:** Raw 32-byte VMK exfiltrated from memory or persistent vault records decrypted by unauthorized entity.
  - **Contain:** User invokes "Purge Local Vault" immediately; all IndexedDB partitions and cache keys zeroized.
  - **Rotate/Revoke:**
    * Generate fresh random 32-byte VMK from CSPRNG (`crypto.getRandomValues`).
    * Decrypt and authenticate each surviving record under the old VMK.
    * Re-encrypt all records transactionally under new RecordKeys derived from the fresh VMK (`HKDF-SHA3-512(freshVMK, recordSalt, keyInfo)`).
    * Create fresh wrapper(s) (PassphraseWrapper with fresh Argon2id KEK, optional RecoveryWrapper) for the new VMK.
    * Commit updated vault atomically to persistent storage.
    * Invalidate and securely overwrite old VMK and old wrappers.
  - **Recover:** Verify full vault integrity and confirm all records decrypt with fresh VMK.
  - **Notify:** Warn user of device-level compromise; recommend full OS malware audit.
  - **Verify:** Run `test_secure_vault.mjs` ensuring zero plaintext persistence and old VMK invalidation.
  - **Postmortem:** Audit runtime environment isolation and enforce shorter auto-lock timeout.

### Scenario 9: Suspected Endpoint Compromise
- **Detect:** An active participant's endpoint displays anomalous behavior (e.g., packet injection, memory tampering).
- **Contain:** Immediately terminate affected WebRTC peer connections; block the affected peer ID from the room.
- **Rotate/Revoke:** Suspected endpoint compromise invalidates all active session keys on that endpoint.
  * Terminate all affected sessions immediately.
  * Do NOT rely on automatic in-band session recovery or continue using compromised session state.
  * If identity keys may be compromised, perform the implemented identity rotation and out-of-band reverification workflow (Scenario 6).
- **Recover:** Once the endpoint is confirmed clean (malware removed / device sanitized):
  * Establish a fresh authenticated MUVLK session using new ephemeral handshake material (`X25519` + `ML-KEM` + fresh random nonces).
  * Re-verify peer identities via out-of-band SAS confirmation.
- **Notify:** Out-of-band notification to room participants explaining the exclusion and subsequent re-establishment.
- **Verify:** Ensure excluded peer cannot decrypt new session messages.
- **Postmortem:** Document incident in security audit log and review endpoint device security policies.

### Scenario 10: Protocol Vulnerability (Cryptographic or State-Machine Defect)
- **Detect:** Vulnerability disclosed by external audit, security researcher, or internal fuzzing failure.
- **Contain:** Assess exploitability; if critical, disable affected protocol negotiation suite via `suiteRegistry.js`.
- **Rotate/Revoke:** Release urgent patch bump; increment protocol minor/patch version; fail closed on older vulnerable protocol version.
- **Recover:** Deploy patched web application bundle; browsers reload and enforce updated security floor.
- **Notify:** Coordinated disclosure advisory published in `SECURITY.md` with CVE assignment.
- **Verify:** Run new regression test specifically reproducing and verifying mitigation of the reported defect.
- **Postmortem:** Comprehensive design review; update threat models and expand Phase 7 fuzzing corpora.

### Scenario 11: Replay or Denial-of-Service (DoS) Campaign
- **Detect:** Surge in duplicate sequence packets, memory allocation alerts, or WebSocket connection floods.
- **Contain:** `MessageReplayGuard` drops duplicate packets without allocation; signaling server throttles flood IPs.
- **Rotate/Revoke:** If replay indicates key compromise, advance session epoch immediately.
- **Recover:** Automatic recovery via sliding window (512 packets); signaling server rate-limiter resets clean clients.
- **Notify:** Log DoS campaign metrics to operational monitoring dashboard.
- **Verify:** Run `test_resource_exhaustion_dos.mjs` and `test_state_machine_abuse.mjs`.
- **Postmortem:** Adjust IP rate-limiting rules, reassembly timeouts, and connection concurrency limits.

### Scenario 12: Infrastructure Seizure or Unplanned Cloud Outage
- **Detect:** Signaling server or coturn VPS goes offline abruptly or fails integrity heartbeat.
- **Contain:**
  * Preserve relay privacy fail-closed: If the client is configured in `RELAY_ONLY` mode and the TURN relay becomes unavailable, the connection **MUST NOT** silently downgrade to `DIRECT` (as that would leak the client's public IP to the peer). The connection strictly fails closed.
  * The UI may offer the user explicit choices:
    1. **Retry Relay:** Attempt reconnecting to backup TURN relays.
    2. **Manual Connect:** Switch to out-of-band manual signaling (`MUVLK_MANUAL_SIGNALING_BUNDLE`).
    3. **Switch to Direct:** Fall back to direct peer-to-peer P2P connection, which **requires explicit, informed user action** acknowledging network metadata / IP address exposure.
- **Rotate/Revoke:** Assume observable server-side metadata and infrastructure secrets may have been exposed; inventory affected material and rotate/revoke accordingly (e.g., server TLS keys, coturn static auth secrets).
- **Recover:** Deploy new signaling daemon and coturn instances to alternative cloud provider or bare metal.
- **Notify:** Publish infrastructure status update; users can continue communicating via Manual Connect.
- **Verify:** Run `test_manual_signaling.mjs` and `test_signaling_outage.mjs`. Established DataChannel continuity was verified under the tested signaling-outage scenario.
- **Postmortem:** Enhance multi-provider redundancy; assume observable server-side metadata and infrastructure secrets may have been exposed, inventory affected material, and rotate/revoke accordingly.
