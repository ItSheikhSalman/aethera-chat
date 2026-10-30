import { privacyLog } from '../../privacyLog.js';
// ============================================================
// SecureVault Chat — Encrypted File & Voice Transfer Engine (Phase 1.5B)
// 100% End-to-End Encrypted via AES-256-GCM + 96-bit IV
// ============================================================

import { encryptData, decryptData } from './encryption.js';
import { FILE_LIMITS, sanitizeFilename } from '../../securityConstants.js';

/**
 * Creates 96-bit Nonce from 64-bit prefix and 32-bit chunk index.
 */
function createFileNonce(prefix64, chunkIndex) {
  const iv = new Uint8Array(12);
  iv.set(prefix64, 0);
  new DataView(iv.buffer).setUint32(8, chunkIndex, false);
  return iv;
}

/**
 * Creates Canonical AAD for file chunks.
 */
function createFileAAD(protocol, sessionId, fileId, senderId, recipientId, chunkIndex, totalChunks, cryptoVersion) {
  const encoder = new TextEncoder();
  const sId = encoder.encode(sessionId);
  const fId = encoder.encode(fileId);
  const sndId = encoder.encode(senderId);
  const rcvId = encoder.encode(recipientId);
  
  // Length-prefix each variable-length field (4-byte big-endian) so distinct
  // (sessionId, fileId, senderId, recipientId) tuples can never concatenate to
  // the same AAD bytes — a proper canonical, unambiguous serialization.
  const aad = new Uint8Array(4 + (4 + sId.length) + (4 + fId.length) + (4 + sndId.length) + (4 + rcvId.length) + 4 + 4 + 4);
  const view = new DataView(aad.buffer);

  let offset = 0;
  view.setUint32(offset, protocol, false); offset += 4;

  view.setUint32(offset, sId.length, false); offset += 4;
  aad.set(sId, offset); offset += sId.length;
  view.setUint32(offset, fId.length, false); offset += 4;
  aad.set(fId, offset); offset += fId.length;
  view.setUint32(offset, sndId.length, false); offset += 4;
  aad.set(sndId, offset); offset += sndId.length;
  view.setUint32(offset, rcvId.length, false); offset += 4;
  aad.set(rcvId, offset); offset += rcvId.length;

  view.setUint32(offset, chunkIndex, false); offset += 4;
  view.setUint32(offset, totalChunks, false); offset += 4;
  view.setUint32(offset, cryptoVersion, false);

  return aad;
}

export async function encryptChunk(chunkData, dek, fileId, prefix64, index, sessionInfo) {
  const nonce = new Uint8Array(12);
  nonce.set(prefix64, 0); // first 8 bytes
  new DataView(nonce.buffer).setUint32(8, index, false); // last 4 bytes as Big-Endian counter
  
  const aad = createFileAAD(sessionInfo.protocol, sessionInfo.sessionId, fileId, sessionInfo.senderId, sessionInfo.recipientId, index, sessionInfo.totalChunks, sessionInfo.cryptoVersion);

  return await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce, additionalData: aad },
    dek,
    chunkData
  );
}

export async function decryptChunk(encryptedData, dek, fileId, prefix64, index, sessionInfo) {
  const nonce = new Uint8Array(12);
  nonce.set(prefix64, 0);
  new DataView(nonce.buffer).setUint32(8, index, false);
  
  const aad = createFileAAD(sessionInfo.protocol, sessionInfo.sessionId, fileId, sessionInfo.senderId, sessionInfo.recipientId, index, sessionInfo.totalChunks, sessionInfo.cryptoVersion);

  return await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: nonce, additionalData: aad },
    dek,
    encryptedData
  );
}

const CHUNK_SIZE = 8000;

function uint8ToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const len = bytes.length;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToUint8(b64) {
  const binary = atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
}

/**
 * Send an E2EE encrypted file or voice note to ALL connected peers with buffer pacing.
 * Modified for Phase 1.5B: Encrypts chunks individually per recipient to bind RecipientID in AAD.
 */
export async function sendFileToPeers(connections, myPeerId, file, onProgress, messageId, sharedKeys, sessionStates) {
  const dataUrl = await fileToDataUrl(file);
  const totalChunks = Math.ceil(dataUrl.length / CHUNK_SIZE) || 1;
  const fileIdBytes = new Uint8Array(4);
  crypto.getRandomValues(fileIdBytes);
  const fileIdStr = Array.from(fileIdBytes).map(b => b.toString(16).padStart(2, '0')).join('');
  const fileId = `file_${Date.now()}_${fileIdStr}`;

  // FAIL CLOSED: only send to peers we have a file key-encryption key for. The
  // previous code sent files with `encrypted: false` to keyless peers, i.e. as
  // unauthenticated plaintext — a silent E2EE downgrade. A peer with no session
  // key is skipped, not downgraded.
  const targetConnections = [];
  const skippedPeers = [];
  for (const [, conn] of connections) {
    if (!conn || !conn.open) continue;
    const keys = sharedKeys instanceof Map ? sharedKeys.get(conn.peer) : sharedKeys?.[conn.peer];
    const sharedKey = keys ? keys.fileKek : null;
    if (!sharedKey) {
      skippedPeers.push(conn.peer);
      continue;
    }
    targetConnections.push(conn);
  }
  if (skippedPeers.length > 0) {
    privacyLog.warn('[FileTransfer] Skipping file send to peers without a session key (fail closed):', skippedPeers);
  }
  if (targetConnections.length === 0) return;

  const metadata = JSON.stringify({
    fileName: file.name,
    fileSize: file.size,
    fileType: file.type || 'application/octet-stream'
  });
  const metadataBytes = new TextEncoder().encode(metadata);
  const recipientCiphers = new Map();

  // Send file-start metadata to each peer individually, wrapping the DEK with their sharedKey
  const sendableConnections = [];
  for (const conn of targetConnections) {
    const keys = sharedKeys instanceof Map ? sharedKeys.get(conn.peer) : sharedKeys?.[conn.peer];
    const sharedKey = keys ? keys.fileKek : null;
    let wrappedDekBase64 = null, metadataPayload, dek;
    const rawDek = crypto.getRandomValues(new Uint8Array(32));
    const prefix64 = crypto.getRandomValues(new Uint8Array(8));
    try {
      // Distinct recipients have distinct AAD. Reusing a GCM key/nonce across
      // those encryptions breaks authentication, even for identical plaintext.
      dek = await crypto.subtle.importKey('raw', rawDek, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
      metadataPayload = uint8ToBase64(await encryptData(metadataBytes, dek));
      const wrappedDek = await encryptData(rawDek, sharedKey);
      wrappedDekBase64 = uint8ToBase64(wrappedDek);
    } catch (e) {
      // Cannot wrap the DEK for this peer — fail closed, do not send plaintext.
      privacyLog.warn('[FileTransfer] DEK wrap failed; skipping peer (fail closed):', conn.peer, e);
      continue;
    } finally { rawDek.fill(0); }
    const startMsg = {
      type: 'file-start',
      messageId,
      fileId,
      prefix64: uint8ToBase64(prefix64),
      totalChunks,
      encryptedMetadata: metadataPayload,
      wrappedDek: wrappedDekBase64,
      encrypted: true,
    };
    try {
      conn.send(startMsg); sendableConnections.push(conn);
      recipientCiphers.set(conn, { dek, prefix64 });
    } catch (e) {}
  }
  if (sendableConnections.length === 0) return;

  // Send chunks with per-file AES-256-GCM encryption (DEK) and pacing
  for (let i = 0; i < totalChunks; i++) {
    const chunkData = dataUrl.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
    const chunkBytes = new TextEncoder().encode(chunkData);

    for (const conn of sendableConnections) {
      if (!conn.open) continue;

      const state = sessionStates.get(conn.peer) || {};
      const sessionInfo = {
        protocol: 2,
        sessionId: state.sessionId || [myPeerId, conn.peer].sort().join('_'),
        senderId: myPeerId,
        recipientId: conn.peer,
        totalChunks,
        cryptoVersion: 2
      };

      let chunkPayload;
      try {
        const { dek, prefix64 } = recipientCiphers.get(conn);
        const encryptedBytes = await encryptChunk(chunkBytes, dek, fileId, prefix64, i, sessionInfo);
        chunkPayload = uint8ToBase64(encryptedBytes);
      } catch (e) {
        // FAIL CLOSED: never fall back to emitting the plaintext chunk on the wire.
        privacyLog.error('[FileTransfer] Chunk encryption failed; dropping chunk (fail closed):', e);
        continue;
      }

      // Prevent WebRTC SCTP buffer overflows
      try {
        const dc = conn._dc || conn.dataChannel;
        if (dc && dc.bufferedAmount > 48 * 1024) {
          await new Promise(r => setTimeout(r, 25));
        }
      } catch (e) {}

      const chunkMsg = {
        type: 'file-chunk',
        fileId,
        messageId,
        index: i,
        total: totalChunks,
        data: chunkPayload,
        encrypted: true,
      };
      try { conn.send(chunkMsg); } catch (e) { privacyLog.error("conn.send error:", e); }
    }

    const progress = Math.round(((i + 1) / totalChunks) * 100);
    privacyLog.log(`[FileTransfer Debug] i=${i}, total=${totalChunks}, progress=${progress}%`);
    if (onProgress) onProgress(progress);

    if (i % 2 === 1) {
      await new Promise(resolve => setTimeout(resolve, 15));
    }
  }

  privacyLog.log(`[FileTransfer Debug] loop finished!`);
  await new Promise(resolve => setTimeout(resolve, 60));

  const endMsg = { type: 'file-end', fileId, messageId };
  for (const conn of targetConnections) {
    if (conn.open) {
      try { conn.send(endMsg); } catch (e) {}
    }
  }
}

// ============================================================================
// RECEIVER LOGIC
// ============================================================================

export class FileReceiver {
  constructor(sessionId) {
    this.sessionId = sessionId;
    
    this.files = new Map(); // fileId -> { chunks, metadata, total, dek, prefix64 }
    this.onProgress = null;
    this.onComplete = null;
    this.onError = null;
  }

  async handleData(data, sharedKey, senderPeerId, myPeerId) {
    if (data.type === 'file-start') {
      // P0 file security bounds (§34) — sourced from the single central
      // constants module so limits cannot drift between call sites.
      const MAX_CONCURRENT = FILE_LIMITS.MAX_ACTIVE_TRANSFERS;
      const MAX_CHUNKS = FILE_LIMITS.MAX_CHUNK_COUNT;
      const MAX_FILE_ID_LEN = FILE_LIMITS.MAX_FILE_ID_LENGTH;

      if (this.files.size >= MAX_CONCURRENT) {
        if (this.onError) this.onError(data.fileId, 'Too many concurrent transfers');
        return;
      }
      if (typeof data.fileId !== 'string' || data.fileId.length > MAX_FILE_ID_LEN) {
        if (this.onError) this.onError(data.fileId, 'Invalid file ID');
        return;
      }
      if (!Number.isInteger(data.totalChunks) || data.totalChunks < 1 || data.totalChunks > MAX_CHUNKS) {
        if (this.onError) this.onError(data.fileId, `Chunk count ${data.totalChunks} out of bounds`);
        return;
      }
      if (this.files.has(data.fileId)) {
        // Duplicate file-start for same fileId: reject to prevent state confusion
        if (this.onError) this.onError(data.fileId, 'Duplicate transfer ID');
        return;
      }

      // FAIL CLOSED: reject any file that is not end-to-end encrypted, or that we
      // have no session key to decrypt. Accepting `encrypted: false` (or a keyless
      // transfer) would take file bytes with no confidentiality and no integrity
      // check — a silent downgrade of the app's E2EE guarantee.
      if (!data.encrypted || !sharedKey || !data.wrappedDek) {
        if (this.onError) this.onError(data.fileId, 'Rejected unencrypted file transfer (fail closed)');
        return;
      }

      let dek = null;
      try {
        const rawDek = await decryptData(base64ToUint8(data.wrappedDek), sharedKey);
        dek = await crypto.subtle.importKey('raw', rawDek, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
      } catch (e) {
        if (this.onError) this.onError(data.fileId, 'DEK unwrap failed');
        return;
      }

      let metadata = {};
      try {
        const metaBytes = await decryptData(base64ToUint8(data.encryptedMetadata), dek);
        metadata = JSON.parse(new TextDecoder().decode(metaBytes));
      } catch (e) {
        if (this.onError) this.onError(data.fileId, 'Metadata decryption failed');
        return;
      }

      // Sanitize filename from metadata (§35 — a received filename is
      // untrusted data). Shared helper so every call site strips the same set.
      if (metadata.fileName) {
        metadata.fileName = sanitizeFilename(metadata.fileName);
      }

      // Reject an implausible declared size BEFORE allocating (§33). Checked as
      // a strict integer: `fileSize && fileSize > MAX` would let a negative or
      // non-numeric declared size through unvalidated.
      if (metadata.fileSize !== undefined && metadata.fileSize !== null) {
        if (!Number.isInteger(metadata.fileSize) || metadata.fileSize < 0 ||
            metadata.fileSize > FILE_LIMITS.MAX_FILE_SIZE) {
          if (this.onError) this.onError(data.fileId, 'Declared file size out of bounds');
          return;
        }
      }

      this.files.set(data.fileId, {
        chunks: new Array(data.totalChunks),
        received: 0,
        total: data.totalChunks,
        metadata,
        dek,
        prefix64: base64ToUint8(data.prefix64),
        messageId: data.messageId
      });
    }
    else if (data.type === 'file-chunk') {
      const fileData = this.files.get(data.fileId);
      if (!fileData) return;

      // P0: bounds-check chunk index
      if (!Number.isInteger(data.index) || data.index < 0 || data.index >= fileData.total) {
        if (this.onError) this.onError(data.fileId, `Chunk index ${data.index} out of range [0, ${fileData.total})`);
        return;
      }
      // Reject duplicate chunk (already received for this index)
      if (fileData.chunks[data.index] !== undefined) return;

      // FAIL CLOSED: a chunk for an encrypted transfer MUST be encrypted and
      // authenticated. Never store `data.data` verbatim as plaintext.
      if (!data.encrypted || !fileData.dek) {
        if (this.onError) this.onError(data.fileId, 'Rejected unencrypted file chunk (fail closed)');
        this.files.delete(data.fileId);
        return;
      }

      let chunkData;
      try {
        const sessionInfo = {
          protocol: 2,
          sessionId: this.sessionId || [myPeerId, senderPeerId].sort().join('_'),
          senderId: senderPeerId,
          recipientId: myPeerId,
          totalChunks: fileData.total,
          cryptoVersion: 2
        };
        const decryptedBytes = await decryptChunk(base64ToUint8(data.data), fileData.dek, data.fileId, fileData.prefix64, data.index, sessionInfo);
        chunkData = new TextDecoder().decode(decryptedBytes);
      } catch (e) {
        if (this.onError) this.onError(data.fileId, 'Chunk authentication failed');
        return;
      }

      fileData.chunks[data.index] = chunkData;
      fileData.received++;

      const progress = Math.round((fileData.received / fileData.total) * 100);
      if (this.onProgress) {
        this.onProgress(data.fileId, progress);
      }
      return { type: 'file-progress', fileId: data.fileId, progress };
    }
    else if (data.type === 'file-end') {
      const fileData = this.files.get(data.fileId);
      if (!fileData) return;
      
      // Verify all chunks received
      if (fileData.received !== fileData.total) {
        if (this.onError) this.onError(data.fileId, 'Missing chunks');
        return;
      }
      
      const dataUrl = fileData.chunks.join('');
      if (this.onComplete) {
        this.onComplete(data.fileId, dataUrl, fileData.metadata, fileData.messageId);
      }
      
      this.files.delete(data.fileId);
      return {
        type: 'file-complete',
        fileId: data.fileId,
        messageId: fileData.messageId,
        url: dataUrl,
        fileName: fileData.metadata?.fileName,
        fileSize: fileData.metadata?.fileSize,
        fileType: fileData.metadata?.fileType
      };
    }
  }
}
