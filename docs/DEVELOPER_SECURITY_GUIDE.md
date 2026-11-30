# Security and privacy boundaries

Muvlk has three distinct integration models. Cryptographic library implementations and passing automated tests are not independent certification. No independent application security audit is claimed.

## Compare the trust models

| Property | Standard Muvlk V3 | Direct SDK | Isolated interface |
| --- | --- | --- | --- |
| User interface | Muvlk room | Integrating application | Independently controlled cross-origin frame |
| Text encryption | V3 hybrid protocol | Libsodium authenticated boxes | Same SDK boxes inside frame |
| Key establishment | X25519 plus ML-KEM, negotiated V3 suite | Static Curve25519 device keys | Same as direct SDK |
| Parent application sees plaintext | Legacy embeds have their own configuration | Yes, its JavaScript is trusted | Ordinary parent JS cannot read frame DOM/keys |
| History | Session default; optional developer-readable archives | Ephemeral, Local, External, Hybrid | Ephemeral or Local only |
| Post-quantum SDK protection | Not an SDK property | NOT IMPLEMENTED | NOT IMPLEMENTED |

## Standard V3 cryptography

The V3 Standard suite uses X25519 plus ML-KEM-768; Maximum PQ uses X25519 plus ML-KEM-1024. Suite negotiation, hybrid derivation and project-specific ratchets are in the existing V3 code. Messages use XChaCha20-Poly1305. Optional persistent identity certificates use ML-DSA-87 and SLH-DSA-SHA2-256s checkpoints; a self-signed certificate alone does not prove a person's identity. The UI can also show a legacy compatibility suite: check the actual negotiated session, not a marketing badge.

ML-KEM parameter sets correspond to NIST security categories 3 and 5; these are not measured quantum attack costs, a universal bit-strength guarantee, FIPS module validation or government endorsement. V3 ratchets aim to limit key exposure through evolving state. Forward secrecy and post-compromise recovery depend on the actual suite, fresh uncompromised contributions, state deletion and endpoint security. They are not unconditional protection from active device compromise, and this is not Signal or MLS certification.

Standard files use authenticated AES-GCM chunks. Standard calls and direct SDK calls require supported per-frame encryption and fail closed when required transforms are missing. WebRTC also uses transport encryption. The media worker reuses existing frame encryption; that does not make the SDK text handshake post-quantum.

## Reading the room test results

The project ran 315 V3 checks on revision `484f62b`, including handshake authentication, message encryption and identity verification. The implementation uses `@noble/post-quantum` for ML-KEM and signatures, `@noble/curves` for X25519, `@noble/ciphers` for XChaCha20-Poly1305 and `@noble/hashes` for hashing and key derivation. [Download the commands, pinned versions and results](/verification/crypto-484f62b.json).

Extreme100 is a separate engine for text and small binary objects up to 256 KiB. It alternates 50 XChaCha20-Poly1305 and 50 Web Crypto AES-256-GCM layers. HKDF-SHA-512 derives a separate key for each layer from a single root. Its 284 local checks included 1,000 randomized round trips. The room launcher uses the V3 peer message ratchet. Calls, streamed file chunks and direct SDK text each have their own encryption paths.

The [integration verification record](/verification/484f62b.json) covers two developer websites, encrypted SDK delivery, account isolation and removal of access. Its passive HTTP review recorded an open medium-risk CSP finding for inline styles.

## Direct SDK encryption and identity

`crypto_box_curve25519xsalsa20poly1305` provides authenticated encryption using static device keys, fresh nonces, and authenticated inner context. The SDK validates application/session, sender/recipient, IDs, time limits and replay state. Ed25519 device proof authenticates signaling admission separately from encryption. Boxes are recipient-authenticated, not publicly verifiable sender signatures.

Static boxes provide **no forward secrecy or post-compromise security**. Later device encryption-key compromise can expose retained ciphertext. The SDK does not inherit V3 post-quantum properties. Key pins detect changes after a trusted first enrollment; they are not a key transparency service. Authenticate users and approve replacement keys independently, and compare fingerprints through a trusted channel.

## Vaults, backups and history

Local vaults store nonextractable Ed25519 signing CryptoKeys and password-wrapped Curve25519 encryption bytes/pins in IndexedDB. Wrapping and backups use PBKDF2-HMAC-SHA-256 at 600,000 iterations and AES-256-GCM with random salt/nonce. Strong passphrases matter because a copied vault or backup enables offline guessing. Nonextractability does not prevent same-origin JavaScript from using a signing key; encryption bytes are available while unlocked.

Storage administrators receive ciphertext and routing metadata. Developers controlling frontend scripts or identity enrollment remain trusted. Persistent ciphertext does not ensure recoverable keys, cross-device decryption, unlimited retention or successful recipient delivery. Recovery needs a usable backup and password, exact scope, and backend revocation/re-enrollment. No password-reset decryption or hosted backup exists.

## Isolated-origin boundary

The separate hostname must have independent hosting, scripts, release credentials and authentication. The parent gets a one-use launch and lifecycle states only. The frame owns composition, plaintext, vault input and device keys. The bridge never exports messages, private keys or vault passphrases. A launch token cannot replace the independent frame login.

The browser's same-origin policy, exact source/origin/sequence validation, restrictive CSP, HTTP sandbox, Trusted Types and denied media permissions protect that boundary. Malicious parents can still overlay, imitate or hide the frame. Cookie blocking can prevent authentication and must fail closed. See [isolated-interface requirements](/docs/isolated-interface).

## Metadata and retention

Signaling sees connection addresses, origin, session/device routing and timing. Peers can learn network addresses in direct mode; relay-only uses configured TURN to reduce peer IP exposure, while the relay still sees traffic metadata. Ciphertext length/timing, backend account/booking records and application logs can reveal metadata. Do not claim anonymity or zero metadata.

Standard messaging has no mandatory message database. Optional room/account/key/billing metadata uses encrypted files on the server, so database-free does not mean no disk writes. Legacy archive recipients hold decryption keys and can read their archives. Optional SDK storage adds explicit ciphertext retention. Browser caches, downloads, copies and backups cannot be remotely erased.

## Threat model and revocation

```text
Authenticated application backend -- application secret --> signaling authority
        |                                                   |
        +-- scoped grant --> device -- Ed25519 proof --------+
                              |
                     encrypted WebRTC / TURN
                              |
                         approved peer

Direct: application JS owns UI, plaintext and unlocked keys.
Isolated: parent -- launch/lifecycle --> independent frame owns UI and keys.
Storage: device -- ciphertext + separate authorization --> developer database.
```

Revocation, expiry and detected control loss close cooperating SDK connections, calls, workers and transfers. Silent partitions require heartbeat detection. Revocation cannot make hostile clients forget keys or previously delivered content. Backend history authorization must recheck revocation independently. Treat browser extensions, endpoint malware, compromised served JavaScript and malicious identity authorities as outside ciphertext-only protection.

## Validation boundaries

Local Chrome, synthetic media and injected database drivers supply reproducible engineering evidence. Physical mobile devices, Firefox/Safari, public NAT/TURN, live PostgreSQL/MongoDB failure recovery, independent security review and production infrastructure verification remain acceptance gates. No unlimited rooms, zero latency, guaranteed delivery, attack immunity or competitor superiority is promised.
