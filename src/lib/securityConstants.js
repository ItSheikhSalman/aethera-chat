// ============================================================
// MUVLK Security Constants — Centralized Bounds
//
// All security-relevant limits in a single auditable location.
// Do NOT scatter magic numbers through the codebase.
// ============================================================

// ---- File Transfer Bounds ----
export const FILE_LIMITS = {
  MAX_FILE_SIZE: 100 * 1024 * 1024,        // 100 MB absolute maximum
  MAX_CHUNK_SIZE: 16384,                     // 16 KB per chunk
  MAX_ACTIVE_TRANSFERS: 5,                   // concurrent inbound transfers
  MAX_BUFFERED_BYTES: 200 * 1024 * 1024,    // 200 MB total buffered
  MAX_FILENAME_LENGTH: 255,                  // characters
  MAX_MIME_LENGTH: 127,                      // characters
  MAX_CHUNK_COUNT: 50000,                    // reject absurd chunk counts
  MAX_FILE_ID_LENGTH: 128,                   // characters
};

// ---- Room Bounds ----
export const ROOM_LIMITS = {
  MAX_DISPLAY_NAME_LENGTH: 64,
  MAX_ROOM_ID_LENGTH: 10,
  MAX_PEERS: 10,
  MIN_INVITE_SECRET_LENGTH: 32,              // hex chars (16 bytes entropy)
  DEFAULT_ROOM_TTL_MINUTES: 240,             // 4 hours
  ROOM_TTL_OPTIONS: [30, 60, 240, 0],       // 0 = until host closes
};

// ---- Rate Limiting (Client-Side Auth Layer) ----
export const CLIENT_RATE_LIMITS = {
  MAX_FAILED_AUTH_PER_WINDOW: 5,
  AUTH_WINDOW_MS: 60000,                     // 1 minute
  AUTH_BACKOFF_MS: 5000,                     // 5 second backoff after limit
};

// ---- Message Bounds ----
export const MESSAGE_LIMITS = {
  MAX_MESSAGE_LENGTH: 10000,                 // characters
  MAX_REACTION_EMOJI_LENGTH: 8,              // characters
  MAX_SYSTEM_MESSAGE_LENGTH: 500,
};

/**
 * Sanitize a received filename to prevent path traversal, control characters,
 * and excessively long names.
 * @param {string} name - untrusted filename from peer
 * @returns {string} safe filename
 */
export function sanitizeFilename(name) {
  if (typeof name !== 'string' || name.length === 0) return 'unnamed_file';

  // Strip path separators and traversal
  let safe = name
    .replace(/[/\\]/g, '_')
    .replace(/\.\./g, '_')
    .replace(/[\x00-\x1f\x7f]/g, '') // control characters
    .replace(/<|>|"|'|`|\||\?|\*/g, '_') // shell/HTML-dangerous chars
    .trim();

  // Enforce length
  if (safe.length > FILE_LIMITS.MAX_FILENAME_LENGTH) {
    const ext = safe.lastIndexOf('.');
    if (ext > 0 && safe.length - ext <= 10) {
      safe = safe.slice(0, FILE_LIMITS.MAX_FILENAME_LENGTH - (safe.length - ext)) + safe.slice(ext);
    } else {
      safe = safe.slice(0, FILE_LIMITS.MAX_FILENAME_LENGTH);
    }
  }

  return safe || 'unnamed_file';
}

/**
 * Validate file transfer metadata before allocating resources.
 * @returns {{ valid: boolean, reason?: string }}
 */
export function validateFileMetadata({ fileName, fileSize, fileType, totalChunks, fileId }) {
  if (typeof fileId !== 'string' || fileId.length > FILE_LIMITS.MAX_FILE_ID_LENGTH) {
    return { valid: false, reason: 'Invalid file ID' };
  }
  if (typeof fileName !== 'string' || fileName.length > FILE_LIMITS.MAX_FILENAME_LENGTH) {
    return { valid: false, reason: 'Filename too long' };
  }
  if (typeof fileType === 'string' && fileType.length > FILE_LIMITS.MAX_MIME_LENGTH) {
    return { valid: false, reason: 'MIME type too long' };
  }
  if (!Number.isInteger(fileSize) || fileSize < 0 || fileSize > FILE_LIMITS.MAX_FILE_SIZE) {
    return { valid: false, reason: `File size ${fileSize} exceeds maximum ${FILE_LIMITS.MAX_FILE_SIZE}` };
  }
  if (!Number.isInteger(totalChunks) || totalChunks < 1 || totalChunks > FILE_LIMITS.MAX_CHUNK_COUNT) {
    return { valid: false, reason: `Chunk count ${totalChunks} out of bounds` };
  }
  return { valid: true };
}
