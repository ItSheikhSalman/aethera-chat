# Storage security and privacy boundaries

The browser encrypts for approved participant devices using existing libsodium
boxes. History verifies integrity and app/conversation/session/device context.
Backend auth derives trusted account scope; client IDs/CORS cannot grant access.
Live replay, expiry and Phase 1 proof remain unchanged and separate. No independent
audit or absolute zero-knowledge claim against developers is made.

- Applications control frontend JS and enrollment. Malicious frontend deployment,
  XSS, dependencies, extensions or device compromise can capture plaintext/keys.
  Pins detect unexpected later changes, not dishonest first-use enrollment.
- IndexedDB is not automatic encryption. Its nonextractable signing CryptoKey is
  usable by same-origin JS without vault password. Encryption bytes/pins are AES-
  wrapped; stolen profiles permit offline password guessing. No hardware-backed
  or nonextractable sodium encryption key is claimed.
- Historical static boxes have no forward secrecy/post-compromise security.
  Either applicable private key can expose recorded pairwise messages.
  Recipient-authenticated boxes are not public signatures/nonrepudiation.
- Metadata reveals app/conversation/session, stable IDs, participant/device public
  identities, routing, timestamps/retention, ciphertext sizes and nonces. Backend
  registries map accounts to users. Encryption does not provide anonymity.
- Browser clearing/eviction/private browsing, lost profiles/keys or forgotten
  passwords can lose history. Explicit password-encrypted backups restore a
  same-scope encryption identity; no cloud backup or unlimited durability exists.
  Memory erasure is best effort.
- Revocation denies fresh backend access and closes compliant live clients.
  Cached authorization permits bounded offline access until expiry. It cannot
  erase copied content or disk backups/remnants. Vault lock broadcasts cleanup
  to cooperating same-origin tabs; it cannot force hostile scripts to erase keys.
- Reference JSON/mock login is loopback-only, not production storage. RAM
  authority/grants, process-local cursor keys and full-mesh cost remain limits.

Use safe text rendering and sanitized errors/logs. Never place developer secrets,
DB credentials, vault passwords or private keys in frontend variables, backend
requests or URLs. Local tests do not certify all browsers/public networks,
malicious frontend deployments or independent product security.
