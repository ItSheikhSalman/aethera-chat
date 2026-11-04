import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { writeDurableJSON } from './durableFiles.mjs';

// A failed/ambiguous operation is held for reconciliation, never blindly replayed.
// Only hashed event IDs and operational state are stored; no message bodies or OTPs.
export function createEventInbox(file, storage) {
  let records, tail = Promise.resolve();
  async function load() {
    if (records) return;
    let parsed;
    try {
      if (storage) parsed = await storage.read();
      else {
        if ((await fs.stat(file)).size > 2 * 1024 * 1024) throw new Error('Inbox exceeds its bound.');
        parsed = JSON.parse(await fs.readFile(file, 'utf8'));
      }
    } catch (error) { if (error.code !== 'ENOENT') throw error; parsed = {}; }
    if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object' || Object.keys(parsed).length > 10000 ||
      Object.entries(parsed).some(([id, item]) => !/^[a-f0-9]{64}$/.test(id) || !item || !['processing', 'complete', 'uncertain'].includes(item.state))) throw new Error('Invalid inbox.');
    records = parsed;
  }
  const persist = () => storage ? storage.write(records) : writeDurableJSON(file, records);
  function processEvent(id, action) {
    const result = tail.then(async () => {
      await load();
      const key = createHash('sha256').update(id).digest('hex');
      if (records[key]) return false;
      if (Object.keys(records).length >= 10000) throw new Error('Inbox capacity reached. Reconciliation required.');
      records[key] = { state: 'processing', at: Date.now() };
      await persist();
      try {
        await action(); records[key] = { state: 'complete', at: Date.now() };
        await persist(); return true;
      } catch (error) {
        records[key].state = 'uncertain'; await persist(); throw error;
      }
    });
    tail = result.catch(() => {}); return result;
  }
  return { processEvent, load, drain: () => tail,
    status: () => ({ uncertain: Object.values(records || {}).filter(item => item.state !== 'complete').length }) };
}
