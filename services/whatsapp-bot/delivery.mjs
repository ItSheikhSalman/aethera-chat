import fs from 'node:fs/promises';
import path from 'node:path';
import { privateEndpoint } from './security.mjs';

export function createNotificationDelivery({ config, connected, send, ledgerFile, fetcher = fetch }) {
  let running = false, ledger;
  async function loadLedger() {
    if (ledger) return;
    try { ledger = JSON.parse(await fs.readFile(ledgerFile, 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; ledger = {}; }
  }
  async function saveLedger() {
    await fs.mkdir(path.dirname(ledgerFile), { recursive: true });
    await fs.writeFile(ledgerFile + '.tmp', JSON.stringify(ledger), { mode: 0o600 });
    await fs.rename(ledgerFile + '.tmp', ledgerFile);
  }
  async function acknowledge(settings, id, messageId) {
    const response = await fetcher(privateEndpoint(settings.apiUrl) + '/api/wa/outbox', { method: 'POST', headers: { Authorization: 'Bearer ' + settings.bridgeSecret, 'Content-Type': 'application/json' }, body: JSON.stringify({ id, messageId }), signal: AbortSignal.timeout(10000), redirect: 'error' });
    if (!response.ok) throw new Error('WhatsApp delivery acknowledgement failed (' + response.status + ').');
  }
  async function acknowledgeReply(phone, messageId) {
    await loadLedger();
    const entry = Object.entries(ledger).find(([, item]) => item.type === 'payment_review' && item.to === phone && item.messageId === messageId);
    if (entry) await acknowledge(config(), entry[0], messageId);
  }
  async function pump() {
    if (running || !connected()) return;
    running = true;
    try {
      await loadLedger();
      const settings = config();
      const base = privateEndpoint(settings.apiUrl);
      const headers = { Authorization: 'Bearer ' + settings.bridgeSecret };
      const response = await fetcher(base + '/api/wa/outbox', { headers, signal: AbortSignal.timeout(10000), redirect: 'error' });
      if (!response.ok) throw new Error('Website notifications are unavailable (' + response.status + ').');
      const { notifications } = await response.json();
      let failure;
      for (const item of notifications) {
        if (!connected()) break;
        try {
          let messageId = ledger[item.id]?.messageId;
          if (!messageId) {
            const delivered = await send(item.to, { text: item.text });
            messageId = delivered?.key?.id;
            if (!messageId) throw new Error('WhatsApp did not confirm the notification message.');
            ledger[item.id] = { messageId, to: item.to, type: item.type, at: Date.now() };
            await saveLedger();
          }
          await acknowledge(settings, item.id, messageId);
          delete ledger[item.id]; await saveLedger();
        } catch (error) { failure ||= error; }
      }
      if (failure) throw failure;
    } finally { running = false; }
  }
  return { pump, acknowledgeReply };
}
