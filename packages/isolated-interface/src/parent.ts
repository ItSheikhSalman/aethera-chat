import { PROTOCOL, OPAQUE, STATUSES, exact, origin, bounded } from './protocol.js';
import type { Launch, IsolatedStatus, Command } from './protocol.js';
export type { Launch, IsolatedStatus } from './protocol.js';
export interface IsolatedHandle {
  readonly frame: HTMLIFrameElement;
  status(): void;
  disconnect(): void;
  close(): void;
}
export interface MountOptions { container: HTMLElement; isolatedOrigin: string; launch: Launch; onStatus?: (status: IsolatedStatus) => void }

/** Only lifecycle metadata crosses this bridge. Compose and unlock inside the frame. */
export function mountIsolated(options: MountOptions): IsolatedHandle {
  const { container, onStatus } = options, launch = { ...options.launch };
  if (!(container instanceof HTMLElement) || !container.isConnected || window.parent !== window ||
      !exact(launch, ['version', 'frameUrl', 'parentOrigin', 'binding', 'sessionId', 'token', 'expiresAt']) ||
      launch.version !== 1 || launch.parentOrigin !== location.origin || !OPAQUE.test(launch.binding) ||
      !OPAQUE.test(launch.token) || !OPAQUE.test(launch.sessionId) || !Number.isSafeInteger(launch.expiresAt) ||
      launch.expiresAt <= Date.now() || launch.expiresAt > Date.now() + 60000) throw new Error('isolation_launch');
  const url = new URL(launch.frameUrl), trusted = origin(options.isolatedOrigin);
  if (url.origin !== trusted || trusted === location.origin || url.hostname === location.hostname || url.username || url.password || url.search || url.hash || url.pathname !== '/frame/' + launch.binding) throw new Error('isolation_origin');
  const frame = document.createElement('iframe');
  frame.title = 'Muvlk private communication'; frame.referrerPolicy = 'no-referrer';
  frame.sandbox.add('allow-scripts', 'allow-same-origin');
  frame.allow = "camera 'none'; microphone 'none'; display-capture 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'";
  frame.src = url.href;
  let challenge: string | undefined, sequence = 0, received = 0, closed = false, ready = false, loads = 0;
  let last = performance.now();
  const report = (value: IsolatedStatus) => { try { onStatus?.(value); } catch {} };
  const dispose = () => {
    if (closed) return; closed = true; launch.token = '';
    clearInterval(heartbeat); clearTimeout(deadline); observer.disconnect();
    window.removeEventListener('message', message); window.removeEventListener('pagehide', dispose); frame.remove();
  };
  const send = (action: Command) => {
    if (closed || !ready || !challenge || !frame.isConnected) throw new Error('isolation_not_ready');
    frame.contentWindow?.postMessage({ protocol: PROTOCOL, type: 'command', binding: launch.binding,
      sessionId: launch.sessionId, challenge, sequence: ++sequence, action }, trusted);
  };
  const message = (event: MessageEvent) => {
    if (closed || event.source !== frame.contentWindow || event.origin !== trusted || event.ports.length) return;
    const value = event.data;
    if (!bounded(value) || value?.protocol !== PROTOCOL || value?.binding !== launch.binding) return;
    if (exact(value, ['protocol', 'type', 'binding', 'challenge']) && value.type === 'ready' && typeof value.challenge === 'string' && OPAQUE.test(value.challenge)) {
      if (challenge || Date.now() >= launch.expiresAt) { dispose(); report('blocked'); return; }
      challenge = value.challenge;
      frame.contentWindow?.postMessage({ protocol: PROTOCOL, type: 'bind', binding: launch.binding,
        sessionId: launch.sessionId, challenge, sequence: 0, token: launch.token }, trusted);
      launch.token = ''; return;
    }
    if (!exact(value, ['protocol', 'type', 'binding', 'sessionId', 'challenge', 'sequence', 'status']) || value.type !== 'state' ||
        value.sessionId !== launch.sessionId || value.challenge !== challenge || value.sequence !== received + 1 ||
        !STATUSES.includes(value.status as IsolatedStatus)) { dispose(); report('blocked'); return; }
    received++; last = performance.now(); ready = true; clearTimeout(deadline); report(value.status as IsolatedStatus);
    if (['closed', 'blocked', 'expired', 'revoked'].includes(value.status as string)) dispose();
  };
  window.addEventListener('message', message); window.addEventListener('pagehide', dispose, { once: true });
  const heartbeat = setInterval(() => {
    if (ready && performance.now() - last > 25000) { dispose(); report('closed'); }
    else if (ready) { try { send('ping'); } catch { dispose(); } }
  }, 8000);
  const deadline = setTimeout(() => { dispose(); report('blocked'); }, 15000);
  const observer = new MutationObserver(() => {
    if (!frame.isConnected || frame.src !== url.href || frame.getAttribute('sandbox') !== 'allow-scripts allow-same-origin') { dispose(); report('closed'); }
  });
  observer.observe(container, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'sandbox'] });
  frame.addEventListener('load', () => { if (++loads > 1) { dispose(); report('closed'); } });
  container.append(frame);
  return { frame, status: () => send('status'), disconnect: () => send('disconnect'), close: () => {
    if (!closed && ready) { try { send('close'); } catch {} }
    dispose(); report('closed');
  } };
}
