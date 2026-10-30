import fs from 'node:fs/promises';
import path from 'node:path';
import { makeWASocket, useMultiFileAuthState, Browsers, fetchLatestWaWebVersion } from '@whiskeysockets/baileys';
import pino from 'pino';

await fs.mkdir('artifacts', { recursive: true });
const authDir = await fs.mkdtemp(path.resolve('artifacts/wa-diagnostic-'));
const { state: auth } = await useMultiFileAuthState(authDir);
const latest = await fetchLatestWaWebVersion({ signal: AbortSignal.timeout(5000) });
console.log('WhatsApp version:', latest.version, 'latest:', latest.isLatest, 'error:', latest.error?.message);
const sock = makeWASocket({ auth, version: latest.version, browser: Browsers.macOS('Chrome'), logger: pino({ level: 'silent' }), connectTimeoutMs: 15000 });
await new Promise(resolve => {
  const timer = setTimeout(() => { console.log('No QR received within 20 seconds.'); resolve(); }, 20000);
  sock.ev.on('connection.update', update => {
    const error = update.lastDisconnect?.error;
    console.log('Connection:', { state: update.connection, hasQR: Boolean(update.qr), code: error?.output?.statusCode, error: error?.message, cause: error?.cause?.code });
    if (update.qr || update.connection === 'close') { clearTimeout(timer); resolve(); }
  });
});
sock.end(new Error('Diagnostic completed'));
