# Bounded offline WhatsApp recovery

Date: 2026-11-02. **RESOLVED: source recovery bounds. BLOCKED: live restoration.**
This process never starts Baileys, pairs a device or sends a message.

The `standard` profile retains its 10,000-auth-file cap. Explicit
`large-session-v1` permits at most 16,384 auth records, 2 MiB per file and 128 MiB
total selected state, with 180-second per-phase deadlines and eight concurrent
I/O workers. Private-tree checks have a 20,000-entry cap. These are finite
recovery limits, not permission to prune a session or increase production scale.

Recovery accepts regular single-link files, safe unique case-folded names,
non-linked directory components and strict UTF-8/base64. It refuses archives,
extraction, path traversal, device names, duplicate aliases, symlinks, hardlinks,
oversized files and source changes. Every auth record must authenticate as
`muvlk-wa-auth-v1` with the existing HKDF root, AES-256-GCM tag and filename AAD.
The copied bytes retain the existing encryption format. Registered credentials
are required, but that field does not prove WhatsApp still accepts the pairing.

The destination must not exist and must be separate from the source. It is
created privately before writing any data (owner/SYSTEM on Windows, owner-only
on Linux). Original ACLs and files are never modified. Settings, delivery ledger,
event inbox and an optional administrator-password file are copied byte-for-byte.
Malformed operational state and missing ledger/inbox are refused. Plaintext
operational files have no historical MAC; recovery checks structure and matches
their hashes across the offline copy, not provenance against an external trusted
baseline. A missing inbox requires recovery or a separately approved historical
initialization decision on an offline copy, never an automatic empty fallback.

Example commands, after approving access to the existing key and offline source:

```text
node services/whatsapp-bot/recover-state.mjs inspect --source <source-state-directory> --profile large-session-v1
node services/whatsapp-bot/recover-state.mjs restore --source <source-state-directory> --destination <new-protected-directory> --profile large-session-v1 --quiesced
```

The inspection command reads metadata only. For a mixed legacy checkout use
`--source-layout legacy-service`; only the known state paths are selected,
unrelated source files are not copied. A legacy source with broad ACLs additionally
needs `--allow-unprotected-source` for authenticated restoration. This explicitly
permits reading that source; it never permits broad destination ACLs. Supply
`WHATSAPP_STATE_SECRET` through a protected process environment, not command
arguments or a checked-in file. A service with configured state paths elsewhere
requires a reviewed normalized offline source; do not assume default paths.

The copy is authenticated and compared against a rechecked source before a
restore receipt is written. A failed copy remains uncertified; do not activate
it or overwrite it on retry. Preserve it for investigation and use a new target.
Runtime revalidates records and permissions, then uses an exclusive persistent
volume lock. A crash lock is never stolen automatically. A graceful shutdown
drains authentication writes, inbox work and deliveries before releasing the
lease. Uncertain sends remain held. Separate copied volumes cannot coordinate
through a local file lock: the operator must prove all previous bot instances
are stopped and run one replica on the selected durable mount.

## Actual local candidate

**VERIFIED, metadata only:** 12,301 regular auth files; 1,920,709 total bytes;
largest 42,489 bytes; `creds.json` exists; no unsafe names, linked files or
case-folded aliases. The candidate fits `large-session-v1`. Its directory still
inherits 11 ACL entries; no original ACL was changed. No auth content/key was
loaded, decrypted, copied or uploaded by this task.

**INCOMPLETE:** record authentication, current pairing validity, authoritative
inbox/ledger completeness, protected off-machine bot backup, durable Linux
destination and proof that the prior writer is stopped. The default local event
inbox is absent; this is a migration-history decision, not evidence of no events.
Therefore the complete real candidate is **not yet certified restorable**.

Synthetic tests use 12,302 freshly generated encrypted records and a separate
16,385-entry over-limit fixture. They verify preservation, per-file/aggregate
bounds, tampering and wrong-key rejection, file-name binding, archive/link/path
refusal, Windows ACLs, legacy source selection, missing-inbox refusal, two-process
lease exclusion and restart. Existing delivery/inbox/runtime tests cover duplicate
billing, uncertain holds, reconnection and graceful drain without real traffic.

The standalone bot Blueprints now require supplying the existing auth root;
they no longer generate a replacement root during restoration. The optional bot
remains separate from signaling-only Render Free. Deployment, real-state/key
access, pairing and sending still need their concrete approvals.
