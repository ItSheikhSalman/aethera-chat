import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { parseMarkdown } from '../src/lib/docs/markdown.mjs';
import { endpoints, openApi } from '../src/lib/docs/api-reference.mjs';
import { WEBSITE_ORIGIN, SIGNALING_HTTP_ORIGIN, SIGNALING_WEBSOCKET_URL, resolveSignalingUrl } from '../src/lib/publicOrigins.js';

const localUrl = /(?:https?|wss?):\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?=[:/\s]|$)/i;
let checks = 0;
const check = (condition, message) => { assert.ok(condition, message); checks++; };
function productionLocalUrls(markdown) {
  const headings = [];
  return parseMarkdown(markdown).filter(block => {
    if (block.type === 'heading') {
      headings.length = block.level;
      headings[block.level - 1] = block.text;
    }
    return !headings.some(heading => /local development/i.test(heading)) && localUrl.test(JSON.stringify(block));
  });
}

check(productionLocalUrls('## Production\n\n```js\nfetch("http://127.0.0.1:3000/api/v1/rooms")\n```').length === 1, 'Reject production loopback');
check(productionLocalUrls('## Local Development\n\n### Example\n\nhttp://localhost:3000').length === 0, 'Allow labeled local subtree');
check(productionLocalUrls('## Local Development\n\nhttp://localhost:3000\n\n## Production\n\nws://localhost:8080/v1').length === 1, 'Local heading does not exempt later production sections');
check(productionLocalUrls('## Production\n\nhttp://[::1]:3000').length === 1, 'Reject IPv6 loopback');
const docs = JSON.parse(await fs.readFile('src/lib/docs/generated.json', 'utf8'));
for (const [slug, page] of Object.entries(docs)) {
  check(productionLocalUrls(page.markdown).length === 0, slug + ': production documentation has no hardcoded local URLs');
}
for (const file of ['docs/API.md', 'docs/DEVELOPER_QUICKSTART.md', 'docs/GHARWORK_MUVLK_INTEGRATION_GUIDE.md', 'docs/DEVELOPER_DEPLOYMENT_GUIDE.md', 'packages/sdk/README.md']) {
  check(productionLocalUrls(await fs.readFile(file, 'utf8')).length === 0, file + ': production examples');
}
check(WEBSITE_ORIGIN === 'https://muvlk.vercel.app', 'Website identity');
check(SIGNALING_HTTP_ORIGIN === 'https://muvlk.onrender.com', 'Signaling HTTP identity');
check(SIGNALING_WEBSOCKET_URL === 'wss://muvlk.onrender.com/v1', 'Signaling WebSocket identity');
for (const origin of [WEBSITE_ORIGIN, 'https://preview.example', 'https://customer.example']) {
  check(resolveSignalingUrl('', new URL(origin), 'production') === SIGNALING_WEBSOCKET_URL, 'Public fallback: ' + origin);
}
for (const host of ['localhost', '127.0.0.1', '[::1]']) {
  check(resolveSignalingUrl('', new URL('http://' + host + ':3000'), 'development') === 'ws://' + host + ':8080/v1', 'Local signaling: ' + host);
}
check(resolveSignalingUrl('', new URL('https://localhost:3000'), 'development') === 'wss://localhost:8080/v1', 'Secure local signaling');
check(resolveSignalingUrl('wss://configured.example/v1', new URL(WEBSITE_ORIGIN), 'production') === 'wss://configured.example/v1', 'Explicit configuration preserved');
check(resolveSignalingUrl('', null, 'production') === SIGNALING_WEBSOCKET_URL, 'Production server fallback');
check(resolveSignalingUrl('', null, 'test') === 'ws://localhost:8080/v1', 'Isolated headless fallback');
assert.deepEqual(openApi().servers.map(server => server.url), [WEBSITE_ORIGIN, SIGNALING_HTTP_ORIGIN]); checks++;
assert.deepEqual(JSON.parse(await fs.readFile('public/docs/openapi.json', 'utf8')), openApi()); checks++;

// Execute copied examples against a fetch spy: no test ever contacts production.
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const examples = parseMarkdown(docs.api.markdown).filter(block => block.type === 'code' && block.language === 'javascript');
for (const [index, block] of examples.entries()) {
  const operation = endpoints[index];
  let requests = 0;
  const fetch = async url => { requests++; check(new URL(url).origin === WEBSITE_ORIGIN, operation.id + ': canonical default'); return { ok: true, json: async () => ({ success: true, data: {} }) }; };
  const execute = new AsyncFunction('process', 'fetch', block.text);
  await assert.rejects(execute({ env: {} }, fetch), /credentials/); checks++;
  const env = { MUVLK_APPLICATION_SECRET: 'synthetic-not-a-real-secret', MUVLK_APP_ID: 'synthetic-app', MUVLK_SESSION_ID: 'A'.repeat(43), MUVLK_PARTICIPANT_ID: 'demo', MUVLK_DEVICE_ID: 'demo' };
  if (operation.method !== 'GET') {
    await assert.rejects(execute({ env }, fetch), /authorize/); checks++;
    check(requests === 0, operation.id + ': no mutation without explicit opt-in');
  } else {
    await execute({ env }, fetch);
    check(requests === 1, operation.id + ': authenticated read-only default');
  }
}
const roomExamples = parseMarkdown(docs.rooms.markdown).filter(block => block.type === 'code');
let roomRequests = 0;
const createRoom = await new AsyncFunction('process', 'fetch', roomExamples[0].text.replace('export ', '') + '\nreturn createRoom;')({ env: {} }, async url => {
  roomRequests++; check(new URL(url).origin === WEBSITE_ORIGIN, 'Room backend canonical origin');
  return { ok: true, json: async () => ({ roomUrl: '/room/synthetic' }) };
});
check(roomRequests === 0, 'Copying room creation function performs no live action');
await createRoom('Synthetic authorized room');
check(roomRequests === 1, 'Explicit room creation invocation works');
check(roomExamples[1].text.includes("fetch('/api/v1/rooms?roomId='"), 'Browser lookup is same-origin');
for (const file of ['src/lib/bot/engine.js', 'src/lib/server/manualBilling.js']) {
  const source = await fs.readFile(file, 'utf8');
  check(source.includes("botSetting('MUVLK_PUBLIC_URL', 'publicUrl', WEBSITE_ORIGIN)"), file + ': configured public-link fallback');
}
console.log(`PASS: ${checks} production URL, documentation, OpenAPI, configuration and safe example checks (${Object.keys(docs).length} rendered guides).`);
