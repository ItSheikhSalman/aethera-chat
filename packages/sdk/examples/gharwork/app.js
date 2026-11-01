import { MuvlkClient, DeviceIdentity, IdentityPins, DeviceVault, HttpEncryptedStorageAdapter } from '/sdk.js';
const element = id => document.getElementById(id);
let login, client, identity, vault, historyAccess, historyCursor;
const rows = new Map();
const pins = new IdentityPins();
const api = async (url, body, signal) => {
  const response = await fetch(url, { method: body === undefined ? 'GET' : 'POST', signal, credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const result = await response.json(); if (!response.ok) throw new Error(result.error || 'Request failed'); return result;
};
function display(message) {
  rows.set(message.id, message);
  if (rows.size > 500) rows.delete(rows.keys().next().value);
  element('messages').replaceChildren();
  for (const message of [...rows.values()].sort((a, b) => a.createdAt - b.createdAt)) {
    const row = document.createElement('li'); row.textContent = `${message.sender.participantId}: ${message.text}`; element('messages').append(row);
  }
}
function clearMessages() { rows.clear(); element('messages').replaceChildren(); historyCursor = undefined; }
function bind(value) {
  value.on('status', status => { element('status').textContent = status; element('peers').textContent = `${value.connectedPeerIds.length} connected device(s)`; });
  value.on('participant', () => { element('peers').textContent = `${value.connectedPeerIds.length} connected device(s)`; });
  value.on('message', display);
  value.on('delivery', delivery => { element('delivery').textContent = `${delivery.id}: ${delivery.status}`; });
  value.on('error', error => { element('error').textContent = error.code; });
  value.on('persistence', receipt => { element('persistence').textContent = `Storage: ${receipt.status}${receipt.localSaved ? ' (encrypted local copy available)' : ''}${receipt.reason ? ': ' + receipt.reason : ''}`; });
}
const mode = () => element('mode').value;
const scope = () => ({ version: 1, appId: login.appId, accountId: login.accountId, participantId: login.participantId, deviceId: 'phone', origin: location.origin });
const password = () => { const secret = element('unlock-secret').value; if (secret.length < 12) throw new Error('Enter a strong unlock passphrase of at least 12 characters'); return secret; };
const authorizeHistory = async (scope, enrollment, signal) => {
  const challenge = await api('/api/history/challenge', { scope, enrollment }, signal);
  const proof = Uint8Array.from(atob(challenge.proof.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
  const signature = await identity.signProof(proof);
  historyAccess = await api('/api/history/authorize', { scope, enrollment, challenge: challenge.challenge, signature }, signal); return historyAccess;
};
async function setup() {
  if (!login) login = await api('/api/me');
  if (mode() !== 'ephemeral' && !vault) throw new Error('Create or unlock your saved device first');
  if (!identity) identity = mode() === 'ephemeral' ? await DeviceIdentity.generate(login.participantId, 'phone', location.origin) : vault.identity;
  if (!client) {
    client = new MuvlkClient({ enabled: true, appId: login.appId, signalingUrl: login.signalingUrl, identity, pins: vault?.pins || pins,
      authorize: (enrollment, signal) => api('/api/authorize', enrollment, signal),
      fetchSession: (_sessionId, signal) => api('/api/session', undefined, signal), iceServers: [],
      ...(mode() === 'ephemeral' ? {} : { storage: { mode: mode(), vault, conversationId: login.conversationId, authorize: authorizeHistory,
        ...(mode() === 'local' ? {} : { adapter: new HttpEncryptedStorageAdapter('/api/history') }) } }) }); bind(client);
  }
  return client;
}
const action = (name, fn) => element(name).addEventListener('click', async () => { element('error').textContent = ''; try { await fn(); } catch (error) { element('error').textContent = error.code || error.message; } });
async function lock() { await client?.logout(); vault?.lock(); identity?.destroy(); client = undefined; identity = undefined; vault = undefined; historyAccess = undefined; clearMessages(); }
action('login', async () => { await lock();
  login = await api('/api/login', { user: element('user').value }); element('error').textContent = `Logged in as ${login.participantId}`; });
action('accept', () => api('/api/accept', {}));
action('connect', async () => (await setup()).connect());
action('refresh', async () => (await setup()).refresh());
action('disconnect', () => client?.disconnect());
action('revoke', () => api('/api/revoke-customer', {}));
action('end', () => api('/api/end', {}));
action('create-vault', async () => { if (!login) login = await api('/api/me'); vault = await DeviceVault.create(scope(), password()); identity = vault.identity; element('unlock-secret').value = ''; element('error').textContent = 'Saved device created and unlocked'; });
action('unlock-vault', async () => { if (!login) login = await api('/api/me'); vault = await DeviceVault.unlock(scope(), password()); identity = vault.identity; element('unlock-secret').value = ''; element('error').textContent = 'Saved device restored and unlocked'; });
action('logout', async () => { await lock(); await api('/api/logout', {}); login = undefined; pins.clear(); });
action('reenroll', async () => { if (!login) login = await api('/api/me'); const secret = mode() === 'ephemeral' ? undefined : password(); await lock();
  await api('/api/reenroll', { deviceId: 'phone' }); pins.allowReenrollment(login.appId, login.participantId, 'phone');
  if (secret) { vault = await DeviceVault.reset(scope(), secret, 'backend-revoked-device-and-approved-reenrollment'); identity = vault.identity; element('unlock-secret').value = ''; }
});
action('approve-key', async () => { if (!login) login = await api('/api/me'); (vault?.pins || pins).allowReenrollment(login.appId, login.participantId === 'ali' ? 'ahmed' : 'ali', 'phone'); await vault?.savePins(); await (await setup()).reconnect(); });
async function history(older = false) {
  const value = await setup(); if (!value.history) throw new Error('Ephemeral mode has no history');
  const page = await value.history.load({ limit: 20, ...(older && historyCursor ? { cursor: historyCursor } : {}) });
  if (!older) clearMessages(); page.messages.forEach(display); historyCursor = page.cursor;
  if (page.failures.length) element('error').textContent = `${page.failures.length} undecryptable record(s): ${page.failures[0].reason}`;
}
action('history', () => history()); action('older', () => history(true));
action('sync', async () => { const result = await (await setup()).history.sync(); element('persistence').textContent = `Sync: ${result.uploaded} uploaded, ${result.downloaded} cached, ${result.failed} failed, ${result.pending} pending`; });
action('delete-local', async () => { await (await setup()).history.deleteLocal(); clearMessages(); });
action('delete-external', async () => { await (await setup()).history.deleteExternal(); clearMessages(); });
element('compose').addEventListener('submit', async event => { event.preventDefault(); try {
  const text = element('text').value;
  if (element('offline').checked) {
    if (!client?.history || !historyAccess) throw new Error('Connect once to obtain authorized device metadata');
    const session = historyAccess.sessions.find(s => s.sessionId === historyAccess.activeSessionId), peer = session?.devices.find(d => d.participantId !== login.participantId);
    if (!peer) throw new Error('The other device must be enrolled first');
    await client.history.saveOfflineText(session.sessionId, peer.peerId, text, { cachedAuthorization: !navigator.onLine });
  } else {
    const peer = client?.connectedPeerIds[0]; if (!peer) throw new Error('Wait for a connected recipient');
    const receipt = client.sendText(peer, text); display({ id: receipt.id, sender: identity.enrollment, text, createdAt: Date.now() });
  }
  element('text').value = '';
} catch (error) { element('error').textContent = error.code || error.message; } });
function controls() {
  const persistent = mode() !== 'ephemeral';
  for (const id of ['unlock-secret', 'create-vault', 'unlock-vault', 'history', 'older', 'delete-local', 'delete-external', 'offline']) element(id).disabled = !persistent;
  element('delete-local').disabled = !['local', 'hybrid'].includes(mode()); element('delete-external').disabled = !['external', 'hybrid'].includes(mode()); element('sync').disabled = mode() !== 'hybrid';
  if (!persistent) element('offline').checked = false;
}
element('mode').addEventListener('change', async () => { await lock(); controls(); }); controls();
window.addEventListener('pagehide', () => { client?.destroy(); vault?.lock(); identity?.destroy(); });
