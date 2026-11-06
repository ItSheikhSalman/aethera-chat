const DEFAULT_INTERVAL_MS = 180000;

function selfPingConfig(env) {
  const base = env.SELF_PING_URL || env.RENDER_EXTERNAL_URL;
  if (env.SELF_PING_ENABLED === '0' || !base) return null;
  const url = new URL(base);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
      !['/', '/healthz', '/healthz/'].includes(url.pathname)) {
    throw new Error('Expected an HTTPS service origin or /healthz URL.');
  }
  url.pathname = '/healthz';
  const interval = Number(env.SELF_PING_INTERVAL_MS || DEFAULT_INTERVAL_MS);
  return { url: url.href, intervalMs: Number.isInteger(interval) && interval >= 60000 && interval <= 600000 ? interval : DEFAULT_INTERVAL_MS };
}

function startSelfPing({ env = process.env, fetchImpl = globalThis.fetch, logger = console } = {}) {
  let config;
  try { config = selfPingConfig(env); }
  catch {
    logger.warn('[KeepAlive] Disabled: invalid SELF_PING_URL or RENDER_EXTERNAL_URL. Use an HTTPS origin or /healthz URL.');
    return () => {};
  }
  if (!config || typeof fetchImpl !== 'function') return () => {};
  let stopped = false, active, deadline;
  async function ping() {
    if (stopped || active) return;
    const controller = new AbortController();
    active = controller;
    deadline = setTimeout(() => controller.abort(), 30000);
    deadline.unref?.();
    try {
      const response = await fetchImpl(config.url, {
        signal: controller.signal, redirect: 'error', cache: 'no-store',
        headers: { 'user-agent': 'muvlk-self-ping', 'cache-control': 'no-cache' },
      });
      await response.body?.cancel();
      if (!stopped) {
        if (response.ok) logger.log('[KeepAlive] Health ping OK.');
        else logger.warn(`[KeepAlive] Health ping HTTP ${response.status}; retrying next interval.`);
      }
    } catch {
      if (!stopped) logger.warn('[KeepAlive] Health ping failed or timed out; retrying next interval.');
    } finally {
      clearTimeout(deadline);
      active = null;
    }
  }
  logger.log(`[KeepAlive] Public /healthz ping enabled every ${config.intervalMs / 1000}s.`);
  const timer = setInterval(() => { void ping(); }, config.intervalMs);
  timer.unref?.();
  // Start only after the listener is ready. A sleeping process needs an external request.
  void ping();
  return () => {
    stopped = true;
    clearInterval(timer);
    clearTimeout(deadline);
    active?.abort();
  };
}

module.exports = { selfPingConfig, startSelfPing };
