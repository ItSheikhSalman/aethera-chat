# MUVLK COMPARISON-READY FEATURE MATRIX

This document structures MUVLK's features for direct comparison against other communication platforms.

| Comparison Dimension | MUVLK Current State | Evidence | Qualifier | Can Compare? | External Competitor Fact Needed |
|----------------------|---------------------|----------|-----------|--------------|---------------------------------|
| **Messaging Transport** | End-to-End Encrypted | `messageEncryption.js` | direct WebRTC when connectivity permits; TURN-relayed WebRTC when required/selected | YES | Document competitor E2EE default state. |
| **Audio Transport** | WebRTC Insertable Streams E2EE | `mediaEncryption.js` | direct WebRTC when connectivity permits; TURN-relayed WebRTC when required/selected | YES | Document competitor audio transport architecture and E2EE properties. |
| **Video Transport** | WebRTC Insertable Streams E2EE | `mediaEncryption.js` | direct WebRTC when connectivity permits; TURN-relayed WebRTC when required/selected | YES | Document competitor video transport architecture and E2EE properties. |
| **Files Limit/Storage** | P2P Chunked, No hard limit | `nativeWebRTC.js` | Browser memory limits apply | YES | Document competitor file-transfer limits, transport, storage and encryption. |
| **Screen Sharing** | E2E Encrypted WebRTC | `ChatRoom.js` | direct WebRTC when connectivity permits; TURN-relayed WebRTC when required/selected | YES | Document competitor screen sharing transport. |
| **Room Persistence** | Ephemeral, Secret-Auth | `roomAuth.js` | None | YES | Document competitor room persistence models. |
| **Account Requirement** | No account required | `ChatRoom.js` | None | YES | Document competitor account requirements. |
| **Identity Binding** | Local Cryptographic | `identity.js` | None | YES | Document competitor identity binding (phone/email). |
| **Post-Quantum Status**| ML-KEM-1024 Hybrid (V3 Default) | `postQuantum.js` | None | YES | Document competitor post-quantum status. |
| **Key Ratcheting** | Triple Ratchet (Braid SCKA)| `tripleRatchet.js`| None | YES | Document competitor ratcheting/key-evolution design from primary sources. |
| **Metadata Visibility**| Content-Blind Signaling| `signaling-server` | None | YES | Document competitor metadata visibility. |
| **Storage Architecture**| Local IndexedDB Vault | `secureVault.js` | None | YES | Document competitor storage architecture. |
| **Network Topology** | Direct P2P WebRTC / TURN | `nativeWebRTC.js` | direct WebRTC when connectivity permits; TURN-relayed WebRTC when required/selected | YES | Document competitor centralized vs P2P topology. |
| **IP Privacy** | RELAY_ONLY mode ICE | `transportTypes.js`| Requires TURN infra | YES | Document competitor IP masking defaults. |
| **Relay Infrastructure**| coturn Integration | `iceConfig.js` | Requires external infra| YES | Document competitor relay architecture. |
| **SDK / Developer API**| EXPERIMENTAL | `manualSignaling.js` | Not for production | NO | Document competitor SDK offerings. |
| **Compliance Status** | Internal Audit Only | - | Pending External Audit | NO | Document competitor compliance certs. |
| **Open Source** | Source Available | Repository | License Unverified | YES | Document competitor open-source status. |
| **Web Support** | Chromium/Firefox verified | Tests | Safari needs device | YES | Document competitor web support. |
| **Native Apps** | No | - | PWA unverified | YES | Document competitor native availability. |
| **Recovery Model** | Shamir (Blocked) | `recovery.js` | Dependency removed | NO | Document competitor recovery models. |
| **Backup Model** | Local File Export | `ChatRoom.js` | None | YES | Document competitor backup models. |
| **Defense in Depth** | Extreme100 Wrapper | `test_extreme100_v2.mjs`| Defense in depth | YES | Document competitor defense in depth layers. |
| **Deployment Model** | Vercel (Front) + Node | `vercel.json` | None | YES | Document competitor deployment models. |
