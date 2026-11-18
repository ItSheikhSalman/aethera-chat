'use strict';

const { performance } = require('node:perf_hooks');
const MAX_BYTES = 262144;
const REFRESH_MS = 15000;
const MAX_AGE_MS = 45000;

function registryConfiguration(env) {
  const endpoint = env.MUVLK_INTEGRATION_REGISTRY_URL;
  if (!endpoint) return null;
  const secret = env.MUVLK_INTEGRATION_REGISTRY_SECRET;
  const url = new URL(endpoint);
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash ||
      !(url.protocol === 'https:' || (env.NODE_ENV !== 'production' && local && url.protocol === 'http:')) ||
      !/^[A-Za-z0-9_-]{43}$/.test(secret || '') || Buffer.from(secret, 'base64url').toString('base64url') !== secret) {
    throw new Error('Configure an HTTPS integration registry and a canonical 32-byte registry secret.');
  }
  return { endpoint: url.href, secret };
}

function startRegistrySync(authority, config, staticApplications = [], {
  request = fetch, now = () => performance.now(), log = console.warn,
} = {}) {
  let lastSuccess = -Infinity, active = false, stopped = false, pending;
  const controller = new AbortController();
  const baseIds = new Set(staticApplications.map(app => app.appId));
  function expire() {
    if (active && now() - lastSuccess >= MAX_AGE_MS) {
      authority.replaceApplications(staticApplications);
      active = false;
      log('[Integration] Console registry expired; managed application access was revoked.');
    }
  }
  function refresh() {
    if (stopped) return Promise.resolve();
    if (pending) return pending;
    pending = (async () => {
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]);
        const response = await request(config.endpoint, { method: 'GET', redirect: 'error',
          cache: 'no-store', headers: { Authorization: 'Bearer ' + config.secret }, signal });
        if (!response.ok || !response.body) throw new Error();
        const reader = response.body.getReader(), chunks = [];
        let size = 0;
        try {
          for (;;) {
            const { value, done } = await reader.read(); signal.throwIfAborted();
            if (done) break;
            size += value.byteLength;
            if (size > MAX_BYTES) throw new Error();
            chunks.push(value);
          }
        } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
        const result = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
        if (result.version !== 1 || !Array.isArray(result.applications) || result.applications.length > 64 ||
            result.applications.some(app => !app || baseIds.has(app.appId))) throw new Error();
        if (stopped) return;
        authority.replaceApplications([...staticApplications, ...result.applications]);
        lastSuccess = now(); active = true;
      } catch {
        if (!stopped) { expire(); log('[Integration] Console registry unavailable; retrying without exposing credentials.'); }
      }
    })().finally(() => { pending = undefined; });
    return pending;
  }
  const timer = setInterval(() => { expire(); void refresh(); }, REFRESH_MS);
  const expiry = setInterval(expire, 1000);
  timer.unref(); expiry.unref();
  void refresh();
  return { refresh, expire, async close() {
    stopped = true; clearInterval(timer); clearInterval(expiry); controller.abort();
    await pending;
  } };
}

module.exports = { registryConfiguration, startRegistrySync, MAX_BYTES, MAX_AGE_MS };
