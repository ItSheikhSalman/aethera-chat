export const wakeMessages = Object.freeze({
  starting: 'Starting the WhatsApp worker. Checking again automatically...',
  unreachable: 'Waking the Render service. A cold start can take a minute; checking again automatically...',
  running: 'The worker is running. Waiting for its website connection...',
  ready: 'WhatsApp worker is ready. Press Connect WhatsApp to scan the QR.',
  configuration_required: 'The server needs its existing WhatsApp bridge secret before the worker can connect. Check WHATSAPP_BRIDGE_SECRET on the website and Render.',
  authentication_failed: 'Render is awake, but the website and worker connection secrets do not match. Check their bridge secret and any existing control-secret override.',
  deployment_required: 'Render is awake, but its worker wake endpoint is missing. Deploy the latest combined service on Render as well as the website.',
  blocked: 'Render is awake, but the WhatsApp worker stopped. Check the worker startup error in Render Logs, then retry.',
  timeout: 'The WhatsApp worker has not connected after repeated checks. Check the worker startup error in Render Logs, then retry.',
  CONTROL_CONFIGURATION_REQUIRED: 'The worker needs WHATSAPP_BRIDGE_SECRET, matching the website. A separate control secret is optional.',
  WEBSITE_ORIGIN_INVALID: 'The worker website address is invalid. Use https://muvlk.vercel.app for MUVLK_API_URL or remove that override.',
  WEBSITE_AUTH_REJECTED: 'The website rejected the worker connection. Check matching bridge and optional control secrets on both deployments.',
  WEBSITE_ROUTE_UNAVAILABLE: 'The worker cannot find the website connection endpoint. Deploy the latest website code.',
  WEBSITE_REQUEST_REJECTED: 'The website rejected the worker request. Check the owner API error in the website logs.',
  CONTROL_RESPONSE_INVALID: 'The worker could not verify the website response. Check matching connection secrets on both deployments.',
  WORKER_START_FAILED: 'The WhatsApp worker could not start. Check that Render builds both service folders from the repository root.',
});

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const abort = () => { clearTimeout(timer); reject(signal.reason); };
    const timer = setTimeout(() => { signal?.removeEventListener('abort', abort); resolve(); }, ms);
    signal?.addEventListener('abort', abort, { once: true });
  });
}

export async function wakeConnection({ request, readStatus, onUpdate, signal, wait = delay, attempts = 8 }) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    signal?.throwIfAborted();
    let result;
    try { result = await request(); }
    catch (error) {
      if (error.code !== 'RATE_LIMITED') throw error;
      onUpdate('starting');
      await wait(Math.min(60000, Math.max(15000, (error.retryAfterSeconds || 15) * 1000)), signal);
      continue;
    }
    signal?.throwIfAborted();
    const status = await readStatus();
    signal?.throwIfAborted();
    if (status.workerOnline) { onUpdate('ready'); return 'ready'; }
    const state = result.workerState || (result.available ? 'starting' : 'unreachable');
    const reason = result.reason && wakeMessages[result.reason] ? result.reason : state;
    if (['configuration_required', 'authentication_failed', 'deployment_required', 'blocked', 'stopped'].includes(state) || (reason !== state && reason !== 'WORKER_EXITED')) {
      onUpdate(wakeMessages[reason] ? reason : 'blocked'); return reason;
    }
    onUpdate(wakeMessages[state] ? state : 'starting');
    if (attempt < attempts - 1) await wait(15000, signal);
  }
  onUpdate('timeout'); return 'timeout';
}
