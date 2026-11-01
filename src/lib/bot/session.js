import { readStore, updateStore } from '../server/sharedStore.js';

/**
 * Per-conversation state, keyed by "<providerId>:<from>". Kept tiny and
 * transport-agnostic so any bot provider shares the same engine.
 */
const STORE = 'bot_sessions';
const FALLBACK = { sessions: {} };

const keyFor = (providerId, from) => `${providerId}:${from}`;

export async function getSession(providerId, from) {
  const data = (await readStore(STORE, FALLBACK));
  return data.sessions[keyFor(providerId, from)] || { state: 'START', data: {} };
}

export async function setSession(providerId, from, session) {
  return updateStore(STORE, FALLBACK, (data) => {
    data.sessions[keyFor(providerId, from)] = {
      ...session,
      updatedAt: new Date().toISOString(),
    };
    return data.sessions[keyFor(providerId, from)];
  });
}
