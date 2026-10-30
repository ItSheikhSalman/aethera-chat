import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';

const listeners = new Set();
const container = { replaceChildren(node) { this.child = node; node.parentNode = this; }, removeChild(node) { assert.equal(this.child, node); this.child = null; } };
const context = vm.createContext({
  URL, Uint8Array, crypto: webcrypto,
  location: new URL('https://customer.example.test/app'),
  document: {
    currentScript: { src: 'https://service.example.test/sdk.js' },
    querySelector: () => container,
    createElement: () => ({ style: {}, contentWindow: { postMessage() {} } }),
  },
  addEventListener: (name, handler) => listeners.add(handler),
  removeEventListener: (name, handler) => listeners.delete(handler),
});
vm.runInContext(await fs.readFile('public/sdk.js', 'utf8'), context);
const sdk = context.Muvlk;
assert.throws(() => sdk.buildRoomUrl({}), /API-created/);
assert.throws(() => sdk.buildRoomUrl({ room: 'ABC123', host: true }), /private hostUrl/);
assert.throws(() => sdk.buildRoomUrl({ url: 'javascript:alert(1)' }), /valid HTTP/);
assert.equal(new URL(sdk.buildRoomUrl({ room: 'ABC123' })).origin, 'https://service.example.test');
const host = new URL(sdk.buildRoomUrl({ hostUrl: 'https://service.example.test/chat/ABC123#host=private-capability', host: true }));
assert.equal(host.hash, '#host=private-capability');
const archive = new URL(sdk.buildRoomUrl({ url: 'https://service.example.test/chat/ABC123?persistKey=archive-key&persistWebhook=https%3A%2F%2Farchive.example.test' }));
assert.equal(archive.searchParams.get('persistKey'), 'archive-key');
assert.equal(archive.searchParams.get('parentOrigin'), 'https://customer.example.test');
let events = 0;
const instance = sdk.createRoom({ container, room: 'ABC123', onReady: () => events++ });
const handler = [...listeners][0];
const data = { source: 'muvlk', event: 'ready' };
handler({ origin: 'https://service.example.test', source: {}, data });
handler({ origin: 'https://attacker.example.test', source: instance.iframe.contentWindow, data });
assert.equal(events, 0, 'Sibling iframe and untrusted origin cannot inject events');
handler({ origin: 'https://service.example.test', source: instance.iframe.contentWindow, data });
assert.equal(events, 1);
instance.destroy();
assert.equal(listeners.size, 0);
assert.equal(container.child, null);
console.log('PASS: SDK room provisioning requirement, private host capability, self-hosted origin, archive preservation and iframe-source validation.');
