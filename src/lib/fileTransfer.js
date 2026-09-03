// ============================================================
// SecureVault Chat — File Transfer Engine
// Chunked file transfer over WebRTC DataChannel (Base64 Safe)
// ============================================================

const CHUNK_SIZE = 64 * 1024; // 64KB raw chunk size

/**
 * Convert ArrayBuffer to Base64 string safely without stack overflow
 */
export function arrayBufferToBase64(buffer) {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  const len = bytes.byteLength;
  const subChunkSize = 8192;
  for (let i = 0; i < len; i += subChunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + subChunkSize, len)));
  }
  return btoa(binary);
}

/**
 * Convert Base64 string to ArrayBuffer safely
 */
export function base64ToArrayBuffer(base64) {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Split a file into Base64-safe chunks for transfer over PeerJS JSON DataChannel
 */
export async function chunkFile(file) {
  const arrayBuffer = await file.arrayBuffer();
  const totalChunks = Math.ceil(arrayBuffer.byteLength / CHUNK_SIZE) || 1;
  const chunks = [];

  for (let i = 0; i < totalChunks; i++) {
    const start = i * CHUNK_SIZE;
    const end = Math.min(start + CHUNK_SIZE, arrayBuffer.byteLength);
    const slice = arrayBuffer.slice(start, end);
    chunks.push({
      index: i,
      total: totalChunks,
      data: arrayBufferToBase64(slice),
    });
  }

  return {
    fileId: `file_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
    fileName: file.name,
    fileSize: file.size,
    fileType: file.type || 'application/octet-stream',
    totalChunks,
    chunks,
  };
}

/**
 * Reassemble chunks into a real binary Blob
 */
export function assembleChunks(chunksMap, fileType) {
  const sortedChunks = Object.keys(chunksMap)
    .sort((a, b) => parseInt(a) - parseInt(b))
    .map(key => {
      const chunk = chunksMap[key];
      if (typeof chunk === 'string') {
        return base64ToArrayBuffer(chunk);
      }
      return chunk;
    });

  return new Blob(sortedChunks, { type: fileType || 'application/octet-stream' });
}

/**
 * Create an object URL for previewing a Blob
 */
export function createPreviewUrl(blob) {
  return URL.createObjectURL(blob);
}

/**
 * Revoke an object URL when no longer needed
 */
export function revokePreviewUrl(url) {
  if (url && url.startsWith('blob:')) {
    URL.revokeObjectURL(url);
  }
}

/**
 * Send a file to ALL connected peers with progress tracking
 */
export async function sendFileToPeers(connections, peerPublicKeys, myUsername, file, onProgress, messageId) {
  const chunked = await chunkFile(file);

  const targetConnections = [];
  for (const [pid, conn] of connections) {
    if (!conn || !conn.open) continue;
    const pInfo = peerPublicKeys?.get(pid);
    if (pInfo?.username === myUsername) continue;
    targetConnections.push(conn);
  }

  if (targetConnections.length === 0) return;

  // Send file-start metadata to all peers
  const startMsg = {
    type: 'file-start',
    messageId,
    fileId: chunked.fileId,
    fileName: chunked.fileName,
    fileSize: chunked.fileSize,
    fileType: chunked.fileType,
    totalChunks: chunked.totalChunks,
  };
  for (const conn of targetConnections) {
    try { conn.send(startMsg); } catch (e) { console.error('[FileTransfer] file-start error:', e); }
  }

  // Send chunks with small pause to prevent DataChannel buffer overflows
  for (let i = 0; i < chunked.chunks.length; i++) {
    const chunk = chunked.chunks[i];
    const chunkMsg = {
      type: 'file-chunk',
      fileId: chunked.fileId,
      messageId,
      index: chunk.index,
      total: chunk.total,
      data: chunk.data,
    };

    for (const conn of targetConnections) {
      if (conn.open) {
        try { conn.send(chunkMsg); } catch (e) { console.error('[FileTransfer] file-chunk error:', e); }
      }
    }

    const progress = Math.round(((i + 1) / chunked.totalChunks) * 100);
    if (onProgress) onProgress(progress);

    if (i % 4 === 3) {
      await new Promise(resolve => setTimeout(resolve, 15));
    }
  }

  // Send file-end completion signal
  const endMsg = {
    type: 'file-end',
    fileId: chunked.fileId,
    messageId,
  };
  for (const conn of targetConnections) {
    if (conn.open) {
      try { conn.send(endMsg); } catch (e) { console.error('[FileTransfer] file-end error:', e); }
    }
  }
}

/**
 * Backward compatible single-connection send
 */
export async function sendFile(connection, file, onProgress, messageId) {
  if (!connection || !connection.open) return;
  const chunked = await chunkFile(file);

  connection.send({
    type: 'file-start',
    messageId,
    fileId: chunked.fileId,
    fileName: chunked.fileName,
    fileSize: chunked.fileSize,
    fileType: chunked.fileType,
    totalChunks: chunked.totalChunks,
  });

  for (let i = 0; i < chunked.chunks.length; i++) {
    if (!connection.open) break;
    const chunk = chunked.chunks[i];
    connection.send({
      type: 'file-chunk',
      fileId: chunked.fileId,
      messageId,
      index: chunk.index,
      total: chunk.total,
      data: chunk.data,
    });

    const progress = Math.round(((i + 1) / chunked.totalChunks) * 100);
    if (onProgress) onProgress(progress);

    if (i % 4 === 3) {
      await new Promise(resolve => setTimeout(resolve, 15));
    }
  }

  if (connection.open) {
    connection.send({
      type: 'file-end',
      fileId: chunked.fileId,
      messageId,
    });
  }
}

/**
 * File receiver handler - tracks and reassembles incoming chunks
 */
export class FileReceiver {
  constructor() {
    this.pendingFiles = new Map();
    this.onFileComplete = null;
    this.onProgress = null;
  }

  handleData(data) {
    if (data.type === 'file-start') {
      this.pendingFiles.set(data.fileId, {
        messageId: data.messageId,
        fileName: data.fileName,
        fileSize: data.fileSize,
        fileType: data.fileType,
        totalChunks: data.totalChunks,
        receivedChunks: {},
        receivedCount: 0,
      });
      return { type: 'file-start', fileId: data.fileId };
    }

    if (data.type === 'file-chunk') {
      let pending = this.pendingFiles.get(data.fileId);
      if (!pending) {
        pending = {
          messageId: data.messageId,
          fileName: 'received_file',
          fileSize: 0,
          fileType: '',
          totalChunks: data.total || 1,
          receivedChunks: {},
          receivedCount: 0,
        };
        this.pendingFiles.set(data.fileId, pending);
      }

      if (!pending.receivedChunks[data.index]) {
        pending.receivedChunks[data.index] = data.data;
        pending.receivedCount++;
      }

      const total = pending.totalChunks || data.total || 1;
      const progress = Math.min(100, Math.round((pending.receivedCount / total) * 100));
      if (this.onProgress) {
        this.onProgress(data.fileId, progress);
      }

      return { type: 'file-progress', fileId: data.fileId, progress };
    }

    if (data.type === 'file-end') {
      const pending = this.pendingFiles.get(data.fileId);
      if (!pending) return null;

      const blob = assembleChunks(pending.receivedChunks, pending.fileType);
      const url = createPreviewUrl(blob);

      this.pendingFiles.delete(data.fileId);

      const result = {
        type: 'file-complete',
        fileId: data.fileId,
        messageId: data.messageId || pending.messageId,
        fileName: pending.fileName,
        fileSize: pending.fileSize || blob.size,
        fileType: pending.fileType || blob.type,
        blob,
        url,
      };

      if (this.onFileComplete) {
        this.onFileComplete(result);
      }

      return result;
    }

    return null;
  }
}
