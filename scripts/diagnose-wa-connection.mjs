import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { makeWASocket, fetchLatestWaWebVersion } from '@whiskeysockets/baileys';
import pino from 'pino';
import { createWhatsAppConnection } from '../services/whatsapp-bot/connection.mjs';
import { useEncryptedAuthState } from '../services/whatsapp-bot/authState.mjs';

// Exercise the shipped connection and real WhatsApp transport. Fresh credentials
// stay in memory; this never opens an existing account or dispatches messages.
const records = new Map(), secret = crypto.randomBytes(32);
const storage = { names: () => [...records.keys()], read: async name => records.get(name) ?? null,
  write: async (name, value) => { records.set(name, value); }, remove: async name => { records.delete(name); } };
const evidence = { testedAt: new Date().toISOString(), actualWhatsAppTransport: true, existingAccountOpened: false,
  credentialsWrittenToDisk: false, qrReceived: false, renderedPNG: false, events: [] };
function networkCode(error, depth = 0) {
  if (!error || depth > 4) return null;
  const allowed = ['EACCES', 'EPERM', 'ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT'];
  if (allowed.includes(error.code)) return error.code;
  const match = String(error.message || '').match(/\b(EACCES|EPERM|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT)\b/);
  return match?.[1] || networkCode(error.cause, depth + 1) ||
    (Array.isArray(error.errors) ? error.errors.map(item => networkCode(item, depth + 1)).find(Boolean) : null) || null;
}
const connection = createWhatsAppConnection({
  authDir: 'diagnostic-memory-only', logger: pino({ level: 'silent' }), maxRetries: 0,
  loadAuth: () => useEncryptedAuthState('diagnostic-memory-only', () => Buffer.from(secret), { storage }),
  archiveAuth: async () => { throw new Error('Diagnostic must not archive an account.'); },
  onConnected: async () => { throw new Error('Diagnostic ends before account login.'); },
  fetchVersion: async options => {
    const latest = await fetchLatestWaWebVersion(options);
    evidence.version = { value: latest.version, latest: latest.isLatest === true, errorCode: networkCode(latest.error) };
    return latest;
  },
  makeSocket: options => {
    const socket = makeWASocket(options);
    socket.ev.on('connection.update', update => {
      const error = update.lastDisconnect?.error;
      evidence.qrReceived ||= Boolean(update.qr);
      const event = { state: update.connection || (update.qr ? 'qr-received' : 'update'), hasQR: Boolean(update.qr),
        statusCode: error?.output?.statusCode ?? null, networkCode: networkCode(error) };
      evidence.events.push(event);
      console.log(JSON.stringify(event));
    });
    return socket;
  },
});
try {
  connection.connect();
  const deadline = Date.now() + 40000;
  while (Date.now() < deadline) {
    const status = connection.status();
    if (status.qrImage) {
      const png = Buffer.from(status.qrImage.split(',')[1] || '', 'base64');
      evidence.renderedPNG = png.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
      break;
    }
    if (status.state === 'disconnected' && status.lastError) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  evidence.passed = evidence.qrReceived && evidence.renderedPNG;
  evidence.failureCode = evidence.passed ? null : evidence.events.findLast(event => event.networkCode)?.networkCode ||
    (evidence.events.some(event => event.state === 'close') ? 'SOCKET_CLOSED_WITHOUT_QR' : 'QR_TIMEOUT');
} catch (error) {
  evidence.passed = false; evidence.failureCode = networkCode(error) || 'DIAGNOSTIC_FAILED';
} finally {
  connection.disconnect(); await connection.drain(); secret.fill(0); records.clear();
}
await fs.mkdir('artifacts', { recursive: true });
await fs.writeFile('artifacts/wa-connection-diagnostic.json', JSON.stringify(evidence, null, 2) + '\n');
console.log(JSON.stringify({ passed: evidence.passed, realQR: evidence.qrReceived, renderedPNG: evidence.renderedPNG,
  failureCode: evidence.failureCode, evidence: 'artifacts/wa-connection-diagnostic.json' }));
process.exitCode = evidence.passed ? 0 : 1;
