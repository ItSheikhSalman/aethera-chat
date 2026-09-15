// ============================================================
// SecureVault Chat — Utility Functions
// ============================================================

/**
 * Generate a random room code (6 chars, uppercase alphanumeric)
 */
export function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Avoid confusing chars: 0/O, 1/I
  let code = '';
  try {
    const cryptoObj = typeof window !== 'undefined' ? (window.crypto || window.msCrypto) : null;
    if (cryptoObj && cryptoObj.getRandomValues) {
      const array = cryptoObj.getRandomValues(new Uint8Array(6));
      for (let i = 0; i < 6; i++) {
        code += chars[array[i] % chars.length];
      }
      return code;
    }
  } catch (e) {
    console.warn('[Utils] Web Crypto not available, falling back to Math.random:', e);
  }

  // Fallback
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

/**
 * Format timestamp for message display
 */
export function formatTime(date) {
  return new Date(date).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Format date for separator
 */
export function formatDate(date) {
  const d = new Date(date);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' });
}

/**
 * Format file size in human readable format
 */
export function formatFileSize(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

/**
 * Format call duration
 */
/**
 * Format call duration
 */
export function formatDuration(seconds) {
  if (!seconds || isNaN(seconds) || !isFinite(seconds) || seconds < 0) return '00:00';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Generate a deterministic color for a username
 */
export function getUserColor(username) {
  const colors = [
    '#6c5ce7', '#a29bfe', '#00cec9', '#55efc4',
    '#fdcb6e', '#e17055', '#74b9ff', '#ff7675',
    '#fd79a8', '#00b894', '#0984e3', '#e84393',
  ];
  let hash = 0;
  for (let i = 0; i < username.length; i++) {
    hash = username.charCodeAt(i) + ((hash << 5) - hash);
  }
  return colors[Math.abs(hash) % colors.length];
}

/**
 * Get initials from username
 */
export function getInitials(username) {
  return username
    .split(' ')
    .map(n => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

/**
 * Generate a unique message ID using CSPRNG
 */
export function generateMessageId() {
  const bytes = new Uint8Array(5);
  try {
    crypto.getRandomValues(bytes);
  } catch (e) {
    // Fallback if somehow crypto is not globally available
    return `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
  const randomHex = Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
  return `msg_${Date.now()}_${randomHex}`;
}

/**
 * Detect file type from MIME and fileName extension
 */
export function getFileCategory(mimeType, fileName = '') {
  const ext = fileName ? fileName.split('.').pop()?.toLowerCase() : '';

  // 1. Explicit MIME checks
  if (mimeType?.startsWith('image/')) return 'image';
  if (mimeType?.startsWith('audio/')) return 'audio';
  if (mimeType?.startsWith('video/')) return 'video';

  // 2. Voice notes are always audio
  if (fileName.toLowerCase().startsWith('voice-note-')) return 'audio';

  // 3. File extension checks
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'ico'].includes(ext)) return 'image';
  if (['mp3', 'wav', 'm4a', 'aac', 'flac', 'opus', 'weba'].includes(ext)) return 'audio';
  if (['mp4', 'mov', 'mkv', 'avi', 'wmv', 'flv'].includes(ext)) return 'video';

  // 4. Ambiguous container extensions (webm, ogg)
  if (ext === 'webm' || ext === 'ogg') {
    return mimeType?.includes('video') ? 'video' : 'audio';
  }

  return 'document';
}

/**
 * Get file icon emoji based on type
 */
export function getFileIcon(mimeType) {
  const category = getFileCategory(mimeType);
  const icons = {
    image: '🖼️',
    video: '🎬',
    audio: '🎵',
    document: '📄',
  };
  return icons[category] || '📄';
}

/**
 * Debounce function
 */
export function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}

/**
 * Safely parse JSON
 */
export function safeJsonParse(str) {
  try {
    return JSON.parse(str);
  } catch {
    return null;
  }
}
