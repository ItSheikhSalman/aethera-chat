// ==============================================================================
// MUVLK SDK — postMessage ORIGIN VERIFICATION REGRESSION SUITE
// Finding MZ-P2-006 (P2):
//   The embed SDK's window 'message' handler checked event.data.source but
//   NOT event.origin. Any page/frame could post
//   {source:'muvlk-embed', type:'call.ended', ...} to the embedder and fire
//   the onEvent / onPeerJoin / onCallEnd callbacks → spoofed embed events.
//
// This suite loads public/sdk.js in a minimal DOM shim, mounts a room, and
// verifies that messages from a foreign origin are IGNORED while messages from
// the iframe's own origin are dispatched.
// ==============================================================================

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));

let total = 0;
let passed = 0;
const failures = [];
function assert(cond, name) {
  total++;
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failures.push(name); console.log(`  [FAIL] ${name}`); }
}

console.log('=== MZ-P2-006 SDK postMessage Origin Regression Suite ===\n');

// ---- Minimal DOM shim -------------------------------------------------------
const TRUSTED_ORIGIN = 'https://muvlk.vercel.app';
const messageListeners = [];
let createdIframe = null;

function makeElement(tag) {
  return {
    tagName: tag,
    style: {},
    children: [],
    _attrs: {},
    set src(v) { this._src = v; },
    get src() { return this._src; },
    setAttribute(k, v) { this._attrs[k] = v; },
    appendChild(c) { this.children.push(c); },
    set innerHTML(v) { this._html = v; this.children = []; },
    get innerHTML() { return this._html; },
    get parentNode() { return this._parent || null; },
    removeChild(c) { this.children = this.children.filter((x) => x !== c); },
  };
}

globalThis.window = {
  location: { origin: TRUSTED_ORIGIN, hostname: 'muvlk.vercel.app', protocol: 'https:' },
  addEventListener(type, fn) { if (type === 'message') messageListeners.push(fn); },
  removeEventListener(type, fn) {
    if (type === 'message') {
      const i = messageListeners.indexOf(fn);
      if (i >= 0) messageListeners.splice(i, 1);
    }
  },
  customElements: { get() { return undefined; }, define() {} },
};
globalThis.document = {
  createElement: (tag) => {
    const el = makeElement(tag);
    if (tag === 'iframe') createdIframe = el;
    return el;
  },
  querySelector: () => makeElement('div'),
};
// The SDK defines a custom element extending HTMLElement; provide a stub.
globalThis.HTMLElement = class HTMLElement {};

// ---- Load the SDK -----------------------------------------------------------
const sdkSource = readFileSync(join(__dirname, '..', '..', '..', '..', 'public', 'sdk.js'), 'utf8');

// Static assertion: the source must reference event.origin (the fix).
console.log('Test (a): SDK source verifies event.origin');
assert(/event\.origin/.test(sdkSource), 'sdk.js references event.origin');

// Execute the IIFE in this shimmed global scope.
// eslint-disable-next-line no-eval
(0, eval)(sdkSource);

// The SDK assigns window.Muvlk (our shim's window object).
const MuvlkApi = globalThis.window.Muvlk;
assert(typeof MuvlkApi === 'object' && MuvlkApi !== null, 'Muvlk global is defined after load');

// ---- Mount a room and capture callbacks ------------------------------------
console.log('\nTest (b): foreign-origin messages are ignored');
const events = [];
const container = makeElement('div');
MuvlkApi.createRoom({
  container,
  room: 'TEST01',
  baseUrl: TRUSTED_ORIGIN,
  onEvent: (d) => events.push(d),
  onCallEnd: (d) => events.push({ callEnd: true, ...d }),
  onPeerJoin: (d) => events.push({ peerJoin: true, ...d }),
});

assert(messageListeners.length >= 1, 'SDK registered a message listener');
const iframeOrigin = new URL(createdIframe.src).origin;
assert(iframeOrigin === TRUSTED_ORIGIN, 'iframe mounted on trusted origin');

function fire(origin, data) {
  for (const fn of messageListeners) fn({ origin, data });
}

// Spoofed foreign origin — must be ignored.
fire('https://evil.example.com', { source: 'muvlk-embed', type: 'call.ended' });
fire('https://muvlk.vercel.app.evil.com', { source: 'muvlk-embed', type: 'peer.joined' });
assert(events.length === 0, 'foreign-origin muvlk-embed messages produced NO callbacks');

console.log('\nTest (c): trusted-origin messages ARE dispatched');
fire(TRUSTED_ORIGIN, { source: 'muvlk-embed', type: 'call.ended' });
fire(TRUSTED_ORIGIN, { source: 'muvlk-embed', type: 'peer.joined' });
assert(events.length >= 2, 'trusted-origin messages fired callbacks');
assert(events.some((e) => e.callEnd), 'onCallEnd fired for trusted call.ended');
assert(events.some((e) => e.peerJoin), 'onPeerJoin fired for trusted peer.joined');

console.log(`\n============================================================`);
console.log(`SDK POSTMESSAGE ORIGIN SUITE: ${passed}/${total} assertions passed`);
if (failures.length > 0) {
  console.log(`FAILURES:\n  - ${failures.join('\n  - ')}`);
  console.log(`============================================================`);
  process.exit(1);
}
console.log(`Status: MZ-P2-006 remediation verified — origin-checked embed messages.`);
console.log(`============================================================`);
