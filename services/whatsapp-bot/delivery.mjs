import fs from 'node:fs/promises';
import { privateEndpoint } from './security.mjs';
import { writeDurableJSON } from './durableFiles.mjs';
import { isAdmin, isServiceNotification } from './adminPolicy.mjs';

export function createNotificationDelivery({ config, connected, send, ledgerFile, fetcher = fetch, storage }) {
  let running = false, ledger, startedAt = null, lastSuccessAt = null, lastError = false, pending = 0;
  let writes = Promise.resolve(), inFlight = Promise.resolve();
  async function loadLedger() {
    if (ledger) return;
    try {
      if (!storage && (await fs.stat(ledgerFile)).size > 2 * 1024 * 1024) throw new Error('Delivery ledger exceeds its bound.');
      const parsed = storage ? await storage.read() : JSON.parse(await fs.readFile(ledgerFile, 'utf8'));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || Object.keys(parsed).length > 5000 ||
        Object.entries(parsed).some(([id, item]) => !/^[a-zA-Z0-9_.:-]{1,200}$/.test(id) || !item || typeof item !== 'object' ||
          (item.messageId ? !/^[a-zA-Z0-9_.:-]{1,200}$/.test(item.messageId) : !['sending', 'uncertain'].includes(item.state)))) throw new Error('Invalid delivery ledger.');
      ledger = Object.assign(Object.create(null), parsed);
    }
    catch (error) { if (error.code !== 'ENOENT') throw error; ledger = Object.create(null); }
  }
  async function saveLedger() {
    const snapshot = structuredClone(ledger);
    writes = writes.catch(() => {}).then(() => storage ? storage.write(snapshot) : writeDurableJSON(ledgerFile, snapshot));
    await writes;
  }
  async function acknowledge(settings, id, messageId) {
    const response = await fetcher(privateEndpoint(settings.apiUrl) + '/api/wa/outbox', { method: 'POST', headers: { Authorization: 'Bearer ' + settings.bridgeSecret, 'Content-Type': 'application/json' }, body: JSON.stringify({ id, messageId }), signal: AbortSignal.timeout(10000), redirect: 'error' });
    await response.body?.cancel();
    if (!response.ok) throw new Error('WhatsApp delivery acknowledgement failed (' + response.status + ').');
  }
  async function acknowledgeReply(phone, messageId) {
    if (!isAdmin(phone, config().adminNumbers)) return;
    await loadLedger();
    const entry = Object.entries(ledger).find(([, item]) => item.type === 'payment_review' && item.to === phone && item.messageId === messageId);
    if (entry) await acknowledge(config(), entry[0], messageId);
  }
  async function runPump() {
    if (running || !connected()) return;
    running = true; startedAt = Date.now();
    try {
      await loadLedger();
      const settings = config();
      const base = privateEndpoint(settings.apiUrl);
      const headers = { Authorization: 'Bearer ' + settings.bridgeSecret, 'X-Muvlk-Bot-Scope': 'developer-service' };
      const response = await fetcher(base + '/api/wa/outbox', { headers, signal: AbortSignal.timeout(10000), redirect: 'error' });
      if (!response.ok) throw new Error('Website notifications are unavailable (' + response.status + ').');
      // The backend serves at most twenty bounded notification records.
      let payload;
      if (response.body?.getReader) {
        const reader = response.body.getReader(), chunks = []; let size = 0;
        try { for (;;) { const { value, done } = await reader.read(); if (done) break; size += value.length; if (size > 262144) throw new Error('Outbox response exceeds its bound.'); chunks.push(Buffer.from(value)); } }
        finally { await reader.cancel(); }
        payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } else payload = await response.json();
      const { notifications } = payload;
      if (!Array.isArray(notifications) || notifications.length > 20 || JSON.stringify(payload).length > 262144) throw new Error('Invalid outbox response.');
      pending = notifications.length;
      let failure;
      for (const item of notifications) {
        if (!connected()) break;
        if (!item || !/^[a-zA-Z0-9_.:-]{1,200}$/.test(item.id) || !/^[1-9][0-9]{7,14}$/.test(item.to) || typeof item.text !== 'string' || item.text.length > 4000) throw new Error('Invalid notification.');
        if (!isServiceNotification(item, settings.adminNumbers)) {
          // OTPs are direct sender-bound replies, never replayed from the outbox.
          failure ||= new Error('Unsupported or unauthorized outbox item requires reconciliation.');
          continue;
        }
        try {
          let messageId = ledger[item.id]?.messageId;
          if (ledger[item.id] && (ledger[item.id].to !== item.to || ledger[item.id].type !== item.type)) throw new Error('A notification requires delivery reconciliation.');
          if (!messageId) {
            if (ledger[item.id]) throw new Error('A notification requires delivery reconciliation.');
            if (Object.keys(ledger).length >= 5000) throw new Error('Delivery ledger is full.');
            // Commit intent before sending. A crash or timeout leaves uncertain delivery, never an automatic resend.
            ledger[item.id] = { state: 'sending', attempts: 1, to: item.to, type: item.type, at: Date.now() };
            await saveLedger();
            const delivered = await send(item.to, { text: item.text });
            messageId = delivered?.key?.id;
            if (!messageId) throw new Error('WhatsApp did not confirm the notification message.');
            ledger[item.id] = { state: 'sent', attempts: 1, messageId, to: item.to, type: item.type, at: Date.now() };
            await saveLedger();
          }
          await acknowledge(settings, item.id, messageId);
          // Retain a bounded tombstone so duplicate backend events cannot resend after restart.
          ledger[item.id].state = 'acknowledged'; await saveLedger();
        } catch (error) {
          if (ledger[item.id] && !ledger[item.id].messageId) { ledger[item.id].state = 'uncertain'; await saveLedger(); }
          failure ||= error;
        }
      }
      if (failure) throw failure;
      lastSuccessAt = Date.now(); lastError = false;
    } catch (error) { lastError = true; throw error; }
    finally { running = false; startedAt = null; }
  }
  function pump() { if (running) return inFlight; inFlight = runPump(); return inFlight; }
  return { pump, acknowledgeReply, drain: async () => { await inFlight.catch(() => {}); await writes; }, status: () => ({ running, startedAt, lastSuccessAt, lastError, pending, uncertain: Object.values(ledger || {}).filter(item => !item.messageId).length }) };
}
