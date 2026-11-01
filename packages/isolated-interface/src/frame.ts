import { MuvlkClient, DeviceIdentity, DeviceVault } from '@muvlk/sdk';
import type { UnlockedDeviceVault, Authorization, SessionSnapshot, HistoryAuthorizationV1, Enrollment, ClientOptions } from '@muvlk/sdk';
import { PROTOCOL, OPAQUE, exact, origin, opaque, bounded } from './protocol.js';
import type { IsolatedStatus } from './protocol.js';

interface Config { version: 1; binding: string; sessionId: string; parentOrigin: string; launchUntil: number }
interface Session {
  access: string; expiresAt: number; publicOrigin: string; appId: string; accountId: string;
  participantId: string; deviceId: string; conversationId: string; sessionId: string;
  parentOrigin: string; mode: 'ephemeral' | 'local'; label: string; signalingUrl: string;
  iceServers: RTCIceServer[]; iceTransportPolicy: RTCIceTransportPolicy;
}
const element = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const statusLabel = element('status'), errorLabel = element('error'), messages = element('messages');
const password = element<HTMLInputElement>('vault-password'), text = element<HTMLTextAreaElement>('text');
const connectButton = element<HTMLButtonElement>('connect'), refreshButton = element<HTMLButtonElement>('refresh');
const recipient = element<HTMLSelectElement>('recipient');
let config: Config, session: Session | undefined, client: MuvlkClient | undefined;
let identity: DeviceIdentity | undefined, vault: UnlockedDeviceVault | undefined;
let closed = false, binding = false, bound = false, busy = false, sequence = 0, sent = 0, httpSequence = 0;
let lastPing = performance.now(), windowStart = performance.now(), requests = 0;
let work: Promise<unknown> = Promise.resolve();
const challenge = opaque(), controller = new AbortController();
let current: IsolatedStatus = 'ready';
let expiry: ReturnType<typeof setTimeout> | undefined;
const heartbeat = setInterval(() => { if (bound && performance.now() - lastPing > 25000) stop('closed'); }, 1000);
function state(status: IsolatedStatus): void {
  current = status; statusLabel.textContent = status;
  if (config && binding) window.parent.postMessage({ protocol: PROTOCOL, type: 'state', binding: config.binding,
    sessionId: config.sessionId, challenge, sequence: ++sent, status }, config.parentOrigin);
}
function stop(reason: IsolatedStatus): void {
  if (closed) return; closed = true; clearInterval(heartbeat); clearTimeout(expiry);
  window.removeEventListener('message', receive); controller.abort();
  client?.destroy(); vault?.lock(); identity?.destroy(); client = undefined; vault = undefined; identity = undefined;
  if (session) session.access = ''; session = undefined;
  messages.replaceChildren(); text.value = ''; password.value = ''; recipient.replaceChildren();
  element('consent').hidden = true; element('compose').hidden = true;
  element<HTMLButtonElement>('lock').disabled = true; errorLabel.textContent = '';
  state(reason);
}
window.addEventListener('pagehide', () => stop('closed'), { once: true });
function api<T>(action: string, payload: unknown, redeem = false): Promise<T> {
  const operation = work.then(async () => {
    if (closed || (!redeem && (!session || session.expiresAt <= Date.now()))) throw new Error('isolation_closed');
    const response = await fetch('/api/frame', { method: 'POST', credentials: 'same-origin', redirect: 'error', cache: 'no-store',
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
      headers: { 'Content-Type': 'application/json', ...(!redeem ? { 'X-Muvlk-Frame': session!.access } : {}) },
      body: JSON.stringify({ binding: config.binding, sequence: redeem ? 0 : ++httpSequence, action, payload }) });
    if (!response.ok) throw new Error('isolation_denied');
    const reader = response.body?.getReader(); if (!reader) throw new Error('isolation_response');
    const parts: Uint8Array[] = []; let length = 0;
    try { for (;;) { const part = await reader.read(); if (part.done) break; length += part.value.length; if (length > 131072) throw new Error('isolation_response'); parts.push(part.value); } }
    finally { await reader.cancel().catch(() => {}); }
    const bytes = new Uint8Array(length); let offset = 0; for (const part of parts) { bytes.set(part, offset); offset += part.length; }
    if (closed) throw new Error('isolation_closed');
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as T;
  });
  work = operation.catch(() => {}); return operation;
}
async function receive(event: MessageEvent): Promise<void> {
  if (closed || !config || event.origin !== config.parentOrigin || event.source !== window.parent || event.ports.length) return;
  const now = performance.now(); if (now - windowStart > 10000) { requests = 0; windowStart = now; }
  if (++requests > 32) { stop('blocked'); return; }
  const value = event.data;
  if (!bounded(value) || value?.protocol !== PROTOCOL || value?.binding !== config.binding ||
      value?.sessionId !== config.sessionId || value?.challenge !== challenge) { stop('blocked'); return; }
  try {
    if (value.type === 'bind') {
      if (binding || !exact(value, ['protocol', 'type', 'binding', 'sessionId', 'challenge', 'sequence', 'token']) ||
          value.sequence !== 0 || !OPAQUE.test(value.token as string) || Date.now() >= config.launchUntil) throw new Error('isolation_bind');
      binding = true;
      const result = await api<Session>('redeem', { token: value.token, challenge, sessionId: config.sessionId }, true);
      if (closed) return;
      if (result.publicOrigin !== location.origin || result.parentOrigin !== config.parentOrigin || result.sessionId !== config.sessionId ||
          !OPAQUE.test(result.access) || !['ephemeral', 'local'].includes(result.mode) || result.expiresAt <= Date.now()) throw new Error('isolation_binding');
      session = result; bound = true; lastPing = performance.now();
      clearTimeout(expiry); expiry = setTimeout(() => stop('expired'), Math.min(result.expiresAt - Date.now(), 300000));
      element('context').textContent = result.label;
      element('origin').textContent = 'Muvlk origin: ' + location.origin + ' | Integrating site: ' + config.parentOrigin;
      element('consent').hidden = false; element('vault-controls').hidden = result.mode !== 'local';
      element<HTMLButtonElement>('lock').disabled = false; connectButton.disabled = result.mode === 'local'; state('ready'); return;
    }
    if (!bound || !exact(value, ['protocol', 'type', 'binding', 'sessionId', 'challenge', 'sequence', 'action']) || value.type !== 'command' ||
        value.sequence !== sequence + 1 || !['ping', 'status', 'disconnect', 'close'].includes(value.action as string)) throw new Error('isolation_command');
    sequence++; lastPing = performance.now();
    await api('command', { action: value.action });
    if (closed) return;
    if (value.action === 'close') stop('closed');
    else if (value.action === 'disconnect') { client?.disconnect(); state('disconnected'); }
    else state(current);
  } catch { stop('blocked'); }
}
function append(label: string, content: string): void {
  if (closed) return;
  const row = document.createElement('li'); row.textContent = label + ': ' + content;
  if (messages.children.length >= 500) messages.firstElementChild?.remove(); messages.append(row);
}
function peers(): void {
  if (!client) return;
  const selected = recipient.value; recipient.replaceChildren();
  for (const peer of client.connectedPeerIds) {
    const device = client.participants.find(d => d.peerId === peer); if (!device) continue;
    const option = document.createElement('option'); option.value = peer; option.textContent = device.participantId + ' / ' + device.deviceId; recipient.append(option);
  }
  if ([...recipient.options].some(option => option.value === selected)) recipient.value = selected;
}
function makeClient(): MuvlkClient {
  if (!identity || !session) throw new Error('isolation_device');
  const options: ClientOptions = { enabled: true, appId: session.appId, signalingUrl: session.signalingUrl, identity,
    iceServers: session.iceServers, iceTransportPolicy: session.iceTransportPolicy,
    authorize: async (enrollment: Enrollment) => {
      const response = await api<{ proof: string; expiresAt: number }>('challenge', { enrollment });
      if (closed || !identity || response.expiresAt <= Date.now()) throw new Error('isolation_device');
      const bytes = Uint8Array.from(atob(response.proof.replaceAll('-', '+').replaceAll('_', '/')), ch => ch.charCodeAt(0));
      const signature = await identity.signProof(bytes); return api<Authorization>('authorize', { signature });
    }, fetchSession: () => api<SessionSnapshot>('snapshot', {}) };
  if (session.mode === 'local') {
    if (!vault) throw new Error('isolation_vault');
    options.storage = { mode: 'local', vault, conversationId: session.conversationId,
      authorize: () => api<HistoryAuthorizationV1>('history', {}) };
  }
  const result = new MuvlkClient(options);
  result.on('status', status => {
    if (closed) return;
    if (['expired', 'revoked', 'destroyed'].includes(status)) { stop(status === 'destroyed' ? 'closed' : status as IsolatedStatus); return; }
    if (status !== 'idle' && status !== 'destroyed') state(status); peers();
  });
  result.on('participant', () => peers());
  result.on('message', message => append(message.sender.participantId, message.text));
  result.on('error', () => { if (!closed) errorLabel.textContent = 'Communication failed. Review authorization and reconnect inside this interface.'; });
  result.on('persistence', receipt => { if (!closed && receipt.status === 'failed') errorLabel.textContent = 'Encrypted local save failed. This message may not survive a reload.'; });
  return result;
}
function click(id: string, action: () => Promise<void>): void {
  element(id).addEventListener('click', event => {
    if (!event.isTrusted || closed || !bound || busy) return;
    busy = true; errorLabel.textContent = '';
    void action().catch(() => { if (!closed) errorLabel.textContent = 'Operation failed. No replacement device or weaker security mode was selected.'; }).finally(() => { busy = false; });
  });
}
for (const action of ['create', 'unlock'] as const) click(action, async () => {
  if (!session || session.mode !== 'local' || vault) return;
  const secret = password.value; password.value = '';
  const opened = await DeviceVault[action]({ version: 1, appId: session.appId, accountId: session.accountId,
    participantId: session.participantId, deviceId: session.deviceId, origin: location.origin }, secret);
  if (closed) { opened.lock(); return; }
  vault = opened; identity = opened.identity; connectButton.disabled = false;
  element<HTMLButtonElement>('create').disabled = true; element<HTMLButtonElement>('unlock').disabled = true;
  statusLabel.textContent = 'Device unlocked. Confirm connection to this session.';
});
click('connect', async () => {
  if (!session) return;
  if (!identity) {
    const generated = await DeviceIdentity.generate(session.participantId, session.deviceId, location.origin);
    if (closed) { generated.destroy(); return; } identity = generated;
  }
  client ??= makeClient(); await client.connect(); if (closed) return;
  element('compose').hidden = false; element('history').hidden = session.mode !== 'local'; refreshButton.disabled = false;
});
click('refresh', async () => { await client?.refresh(); });
click('send', async () => {
  if (!client || !text.value || !recipient.value) return;
  const content = text.value; const receipt = client.sendText(recipient.value, content); text.value = ''; append('You', content);
  void receipt.completion.then(result => { if (!closed && result.status === 'failed') errorLabel.textContent = 'Delivery was not acknowledged. The recipient may still have received it.'; });
});
click('history', async () => {
  const page = await client?.history?.load(); if (closed || !page) return;
  messages.replaceChildren(); for (const message of page.messages) append(message.sender.participantId, message.text);
  if (page.failures.length) errorLabel.textContent = 'Some retained messages could not be decrypted.';
});
click('lock', async () => { try { await api('command', { action: 'close' }); } finally { stop('closed'); } });

async function initialize(): Promise<void> {
  if (window.parent === window || window.parent !== window.top || !window.isSecureContext) throw new Error('isolation_framing');
  const binding = location.pathname.slice('/frame/'.length);
  if (location.pathname !== '/frame/' + binding || !OPAQUE.test(binding) || location.search || location.hash) throw new Error('isolation_path');
  const response = await fetch('/config/' + binding, { credentials: 'omit', redirect: 'error', cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]) });
  if (!response.ok) throw new Error('isolation_config');
  const value: unknown = await response.json();
  if (closed) return;
  if (!exact(value, ['version', 'binding', 'sessionId', 'parentOrigin', 'launchUntil']) || value.version !== 1 || value.binding !== binding ||
      typeof value.parentOrigin !== 'string' || origin(value.parentOrigin) === location.origin || !OPAQUE.test(value.sessionId as string) ||
      !Number.isSafeInteger(value.launchUntil) || (value.launchUntil as number) <= Date.now()) throw new Error('isolation_config');
  config = value as unknown as Config;
  window.addEventListener('message', receive);
  expiry = setTimeout(() => stop('expired'), Math.min(config.launchUntil - Date.now(), 30000));
  window.parent.postMessage({ protocol: PROTOCOL, type: 'ready', binding, challenge }, config.parentOrigin);
}
void initialize().catch(() => stop('blocked'));
