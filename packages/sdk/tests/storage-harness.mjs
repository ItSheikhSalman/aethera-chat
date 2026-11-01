export async function participant(context, example, role, mode, { restore = false } = {}) {
  const page = await context.newPage(); await page.goto(example.origin);
  await page.evaluate(async ({ role, mode, restore }) => {
    const sdk = await import('/sdk.js');
    const api = async (url, body, signal, headers = {}) => {
      const response = await fetch(url, { method: body === undefined ? 'GET' : 'POST', signal, headers: { 'Content-Type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
      const data = await response.json(); if (!response.ok) throw Object.assign(new Error(data.error), { status: response.status }); return data;
    };
    const user = await api('/api/login', { user: role });
    const scope = { version: 1, appId: user.appId, accountId: user.accountId, participantId: user.participantId, deviceId: 'phone', origin: location.origin };
    const vault = await sdk.DeviceVault[restore ? 'unlock' : 'create'](scope, 'test-only safe vault unlock phrase');
    const h = { sdk, api, user, vault, identity: vault.identity, scope, events: [], messages: [], calls: 0, block: false };
    h.authorize = async (scope, enrollment, signal) => {
      const c = await api('/api/history/challenge', { scope, enrollment }, signal); h.challenge = c;
      const proof = Uint8Array.from(atob(c.proof.replaceAll('-', '+').replaceAll('_', '/')), ch => ch.charCodeAt(0));
      const signature = await h.identity.signProof(proof); h.signed = { scope, enrollment, challenge: c.challenge, signature };
      h.access = await api('/api/history/authorize', h.signed, signal); return h.access;
    };
    const remote = new sdk.HttpEncryptedStorageAdapter('/api/history');
    h.realAdapter = remote;
    const adapter = { version: 2, save: async (...args) => { h.calls++; if (h.block) throw new sdk.SdkError('storage_http_503', 'Test outage'); const result = await remote.save(...args); if (h.interrupt) throw new sdk.SdkError('storage_network', 'Test response interrupted'); return result; }, list: (...args) => remote.list(...args), delete: (...args) => remote.delete(...args), close: () => remote.close() };
    h.client = new sdk.MuvlkClient({ enabled: true, appId: user.appId, signalingUrl: user.signalingUrl, identity: vault.identity, iceServers: [],
      authorize: (enrollment, signal) => api('/api/authorize', enrollment, signal), fetchSession: (_id, signal) => api('/api/session', undefined, signal),
      storage: { mode, vault, conversationId: user.conversationId, authorize: h.authorize, ...(mode === 'local' ? {} : { adapter }) } });
    h.client.on('persistence', e => h.events.push(e)); h.client.on('message', e => h.messages.push(e)); window.h = h;
  }, { role, mode, restore }); return page;
}
