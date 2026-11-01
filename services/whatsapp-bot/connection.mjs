import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestWaWebVersion, DEFAULT_CONNECTION_CONFIG, Browsers } from '@whiskeysockets/baileys';
import QRCode from 'qrcode';

export function createWhatsAppConnection({
  authDir, logger, onConnected = async () => {}, onMessages = async () => {},
  loadAuth = useMultiFileAuthState, fetchVersion = fetchLatestWaWebVersion,
  makeSocket = makeWASocket, renderQR = value => QRCode.toDataURL(value, { width: 280, margin: 2 }),
  archiveAuth = async () => {
    try { await fs.rename(authDir, authDir + '.backup-' + randomUUID()); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  },
  versionTimeoutMs = 5000, connectionTimeoutMs = 35000, retryMs = 5000, maxRetries = 5,
  schedule = setTimeout, cancel = clearTimeout,
} = {}) {
  let sock = null, state = 'disconnected', qrImage = null, phone = '', lastError = '';
  let wanted = false, generation = 0, retryTimer, watchdog, needsNewSession = false;
  let credentialWrites = Promise.resolve();
  let authDrain = async () => {};
  let failures = 0, authentication = 'unknown', recoveryAllowed = true;

  function stopClient() {
    generation++;
    cancel(retryTimer); cancel(watchdog);
    retryTimer = null;
    const client = sock; sock = null;
    state = 'disconnected'; qrImage = null; phone = '';
    client?.end(new Error('WhatsApp connection stopped'));
  }

  function retry() {
    cancel(retryTimer);
    retryTimer = null;
    if (wanted && failures < maxRetries) {
      const delay = Math.min(retryMs * 2 ** failures++, 300000);
      retryTimer = schedule(() => { retryTimer = null; void start(); }, delay);
    }
  }

  function failed(error, attempt) {
    if (attempt !== generation) return;
    lastError = error.message || 'WhatsApp connection failed. Try connecting again.';
    stopClient(); retry();
  }

  // Fetch WhatsApp's current web revision with a deadline; GitHub lookups can hang
  // and the installed Baileys revision may be too old for a new pairing.
  async function currentVersion() {
    const controller = new AbortController();
    let timer;
    try {
      const result = await Promise.race([
        fetchVersion({ signal: controller.signal }),
        new Promise(resolve => { timer = setTimeout(() => { controller.abort(); resolve(null); }, versionTimeoutMs); }),
      ]);
      return result?.version || DEFAULT_CONNECTION_CONFIG.version;
    } catch { return DEFAULT_CONNECTION_CONFIG.version; }
    finally { clearTimeout(timer); }
  }

  async function start() {
    if (!wanted || ['connecting', 'pairing', 'connected'].includes(state)) return;
    cancel(retryTimer);
    retryTimer = null;
    state = 'connecting'; qrImage = null; phone = '';
    const attempt = ++generation;
    watchdog = schedule(() => failed(new Error('WhatsApp did not return a QR or reconnect in time. Check internet access to web.whatsapp.com, then retry or generate a fresh QR.'), attempt), connectionTimeoutMs);
    try {
      await credentialWrites;
      if (attempt !== generation) return;
      if (needsNewSession) {
        await archiveAuth();
        if (attempt !== generation) return;
        needsNewSession = false;
      }
      await authDrain();
      const { state: auth, saveCreds, drain = async () => {} } = await loadAuth(authDir);
      if (attempt !== generation) { await drain(); return; }
      authDrain = drain;
      const version = await currentVersion();
      if (attempt !== generation || !wanted) return;
      const client = makeSocket({ version, auth, logger, browser: Browsers.macOS('Chrome'), connectTimeoutMs: 20000, generateHighQualityLinkPreview: false });
      sock = client;
      let qrRevision = 0;
      client.ev.on('creds.update', () => {
        if (client !== sock) return;
        credentialWrites = credentialWrites.then(saveCreds).catch(error => failed(error, attempt));
      });
      client.ev.on('connection.update', update => {
        if (client !== sock) return;
        const revision = (update.qr || update.isNewLogin || ['open', 'close'].includes(update.connection)) ? ++qrRevision : qrRevision;
        if (update.connection === 'close') {
          const code = update.lastDisconnect?.error?.output?.statusCode;
          if (code === DisconnectReason.restartRequired) {
            lastError = ''; stopClient(); retry(); return;
          }
          if ([DisconnectReason.loggedOut, DisconnectReason.badSession, DisconnectReason.multideviceMismatch].includes(code)) {
            authentication = 'expired'; recoveryAllowed = false;
            needsNewSession = true; wanted = false;
            lastError = 'The saved WhatsApp session is no longer valid. Click Connect WhatsApp to generate a fresh QR.';
          } else if ([DisconnectReason.connectionReplaced, DisconnectReason.forbidden].includes(code)) {
            authentication = 'blocked'; recoveryAllowed = false;
            wanted = false;
            lastError = 'WhatsApp refused this connection or another client replaced it. Check your linked devices, then connect again.';
          } else {
            lastError = 'WhatsApp connection failed' + (code ? ' (' + code + ')' : '') + '. Check internet access to web.whatsapp.com. Retrying shortly; you can also generate a fresh QR.';
          }
          stopClient(); retry(); return;
        }
        if (update.connection === 'open') {
          cancel(watchdog); state = 'connecting'; qrImage = null; lastError = '';
          Promise.resolve().then(() => onConnected(client)).then(number => {
            if (client === sock) {
              phone = number || ''; state = 'connected'; failures = 0;
              authentication = 'authenticated'; recoveryAllowed = true;
            }
          }).catch(error => { if (client === sock) disconnect(error.message); });
          return;
        }
        if (update.isNewLogin) {
          qrImage = null; state = 'connecting';
          cancel(watchdog);
          watchdog = schedule(() => failed(new Error('WhatsApp pairing did not finish. Try connecting again.'), attempt), connectionTimeoutMs);
        }
        if (update.qr) {
          authentication = 'pairing-required';
          Promise.resolve().then(() => renderQR(update.qr)).then(image => {
            if (client !== sock || revision !== qrRevision || state === 'connected') return;
            cancel(watchdog); qrImage = image; state = 'pairing'; lastError = '';
          }).catch(error => failed(error, attempt));
        }
      });
      client.ev.on('messages.upsert', event => {
        if (client === sock && state === 'connected') Promise.resolve().then(() => onMessages(client, event)).catch(() => { lastError = 'Message processing failed.'; });
      });
    } catch (error) { failed(error, attempt); }
  }

  function connect() {
    failures = 0; recoveryAllowed = true;
    wanted = true;
    if (state === 'disconnected') { lastError = ''; void start(); }
  }

  function disconnect(error = '') {
    wanted = false; stopClient(); retryTimer = null; lastError = error;
  }

  function relink() {
    disconnect(); needsNewSession = true; connect();
  }

  return {
    connect, disconnect, relink,
    status: () => ({ state, connected: state === 'connected', phone, qrImage, lastError,
      authentication, retryPending: Boolean(retryTimer), recoverable: wanted && recoveryAllowed && failures >= maxRetries }),
    drain: async () => { await credentialWrites; await authDrain(); },
    setError: message => { lastError = message; },
    sendContent: async (number, content) => {
      if (state !== 'connected' || !sock) throw new Error('WhatsApp is not connected. Pair it from the administrator panel.');
      return sock.sendMessage(number + '@s.whatsapp.net', content);
    },
    send: async (number, text) => {
      if (state !== 'connected' || !sock) throw new Error('WhatsApp is not connected. Pair it from the administrator panel.');
      return sock.sendMessage(number + '@s.whatsapp.net', { text });
    },
  };
}
