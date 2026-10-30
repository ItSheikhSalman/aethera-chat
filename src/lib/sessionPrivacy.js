// Conversation content is never persisted. Remove legacy plaintext caches and
// consume room credentials after the room has loaded them into memory.
export function purgeRoomStorage(roomId, { allLegacy = false } = {}) {
  if (typeof window === 'undefined') return;
  for (const storageName of ['localStorage', 'sessionStorage']) {
    try {
      const storage = window[storageName];
      for (const key of Object.keys(storage)) {
        const legacy = /^(muvlk:chat:|muvlk_reactions_|muvlk_myreactions_|muvlk_call_active_)/.test(key);
        if ((allLegacy && (legacy || /^(muvlk_api_key|muvlk_live_key|muvlk_test_key)$/.test(key))) || key.startsWith(`muvlk:room:${roomId}:`) ||
            key === `muvlk:chat:${roomId}` || key === `muvlk_reactions_${roomId}` ||
            key === `muvlk_myreactions_${roomId}` || key === `muvlk_call_active_${roomId}`) {
          storage.removeItem(key);
        }
      }
    } catch { /* Privacy must work when browser storage is disabled. */ }
  }
  try {
    if (!allLegacy || !window.indexedDB) return;
    // This database was used only by the old plaintext attachment cache.
    const request = window.indexedDB.deleteDatabase('muvlk_files_db');
    request.onerror = () => {};
  } catch { /* IndexedDB can be blocked by browser privacy settings. */ }
}
