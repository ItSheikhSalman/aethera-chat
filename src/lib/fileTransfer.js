// ============================================================
// SecureVault Chat — File Transfer Engine
// Chunked file transfer over WebRTC DataChannel
// ============================================================

const CHUNK_SIZE = 64 * 1024; // 64KB chunks

/**
 * Split a file into chunks for transfer
 */
export async function chunkFile(file) {
  const arrayBuffer = await file.arrayBuffer();
  const totalChunks = Math.ceil(arrayBuffer.byteLength / CHUNK_SIZE);
  const chunks = [];

  for (let i = 0; i < totalChunks; i++) {
    const start = i * CHUNK_SIZE;
    const end = Math.min(start + CHUNK_SIZE, arrayBuffer.byteLength);
    chunks.push({
      index: i,
      total: totalChunks,
      data: arrayBuffer.slice(start, end),
    });
  }

  return {
    fileId: `file_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
    fileName: file.name,
    fileSize: file.size,
    fileType: file.type,
    totalChunks,
    chunks,
  };
}

/**
 * Reassemble chunks into a Blob
 */
export function assembleChunks(chunksMap, fileType) {
  const sortedChunks = Object.keys(chunksMap)
    .sort((a, b) => parseInt(a) - parseInt(b))
    .map(key => chunksMap[key]);

  return new Blob(sortedChunks, { type: fileType });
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
  URL.revokeObjectURL(url);
}

/**
 * Send a file over a PeerJS data connection with progress tracking
 * @param {DataConnection} connection - PeerJS data connection
 * @param {File} file - File to send
 * @param {Function} onProgress - Progress callback (0-100)
 * @param {string} messageId - Message ID for tracking
 */
export async function sendFile(connection, file, onProgress, messageId) {
  const chunked = await chunkFile(file);

  // Send file metadata first
  connection.send({
    type: 'file-start',
    messageId,
    fileId: chunked.fileId,
    fileName: chunked.fileName,
    fileSize: chunked.fileSize,
    fileType: chunked.fileType,
    totalChunks: chunked.totalChunks,
  });

  // Send chunks with small delays to avoid buffer overflow
  for (let i = 0; i < chunked.chunks.length; i++) {
    const chunk = chunked.chunks[i];

    connection.send({
      type: 'file-chunk',
      fileId: chunked.fileId,
      index: chunk.index,
      total: chunk.total,
      data: chunk.data,
    });

    const progress = Math.round(((i + 1) / chunked.totalChunks) * 100);
    if (onProgress) onProgress(progress);

    // Small delay every 4 chunks to prevent buffer overflow
    if (i % 4 === 3) {
      await new Promise(resolve => setTimeout(resolve, 10));
    }
  }

  // Send completion signal
  connection.send({
    type: 'file-end',
    fileId: chunked.fileId,
    messageId,
  });
}

/**
 * File receiver handler - tracks incoming chunks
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
      const pending = this.pendingFiles.get(data.fileId);
      if (!pending) return null;

      pending.receivedChunks[data.index] = data.data;
      pending.receivedCount++;

      const progress = Math.round((pending.receivedCount / pending.totalChunks) * 100);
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
        messageId: data.messageId,
        fileName: pending.fileName,
        fileSize: pending.fileSize,
        fileType: pending.fileType,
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
