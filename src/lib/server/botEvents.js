import crypto from 'node:crypto';
import { updateStore, withStoreTransaction } from './sharedStore.js';
import { handleMessage } from '../bot/engine.js';
import { parseBotCommand } from '../../../services/whatsapp-bot/commands.mjs';

const EMPTY = { events: {}, limits: {} };
const noReplies = () => ({ ok: true, replies: [], notifications: [], forwardProofTo: [] });
export async function processBotEvent(body) {
  const command = parseBotCommand(body.text, body.replyTo);
  if (!command) return noReplies();
  return withStoreTransaction(['billing', 'bot_events', 'bot_sessions', 'otp'], async () => {
    return updateStore('bot_events', EMPTY, async state => {
      const now = Date.now();
      for (const [key, entry] of Object.entries(state.events)) {
        if (entry.expiresAt <= now) delete state.events[key];
        // Older versions cached OTP replies. Keep their dedup marker, not the code.
        else if (entry.result?.replies?.some(reply => /^Your login code:/.test(reply))) entry.result = noReplies();
      }
      for (const [key, entry] of Object.entries(state.limits)) if (entry.expiresAt <= now) delete state.limits[key];
      const key = crypto.createHash('sha256').update(body.from + ':' + body.id).digest('hex');
      if (state.events[key]) return state.events[key].result;
      const bucket = state.limits[body.from] ||= { count: 0, expiresAt: now + 60000 };
      if (++bucket.count > 30 || Object.keys(state.events).length >= 10000) return { limited: true };
      let result;
      try { result = { ok: true, ...await handleMessage(body) }; }
      catch (error) {
        if (error.name === 'StateUnavailable') throw error;
        result = { ok: true, replies: ['Your request could not be completed. Wait one minute and try again.'], notifications: [], forwardProofTo: [] };
      }
      // Durable deduplication and command state commit together, before replying.
      state.events[key] = { result: command.kind === 'login' ? noReplies() : result, expiresAt: now + 7 * 86400000 };
      return result;
    });
  });
}
