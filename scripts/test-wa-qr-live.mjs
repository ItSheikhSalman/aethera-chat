import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import QRCode from 'qrcode';

const base = process.env.WHATSAPP_TEST_URL || 'http://127.0.0.1:3001';
const passwordFile = process.env.WHATSAPP_PASSWORD_FILE || 'services/whatsapp-bot/admin-password.txt';
const password = process.env.WHATSAPP_CONTROL_PASSWORD || (await fs.readFile(passwordFile, 'utf8')).trim();
const login = await fetch(base + '/api/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }), signal: AbortSignal.timeout(5000),
});
assert.equal(login.status, 200, 'Administrator login must succeed');
const cookie = login.headers.get('set-cookie').split(';')[0];
const request = (route, options = {}) => fetch(base + route, { ...options, headers: { Cookie: cookie, ...options.headers }, signal: AbortSignal.timeout(5000) });
let snapshot = await (await request('/api/control')).json();
let liveConnected = snapshot.connected;
if (snapshot.state === 'disconnected') assert.equal((await request('/api/connect', { method: 'POST' })).status, 200);
const deadline = Date.now() + 35000;
while (!snapshot.qrImage && !snapshot.connected && Date.now() < deadline) {
  await new Promise(resolve => setTimeout(resolve, 500));
  snapshot = await (await request('/api/control')).json();
}
liveConnected = snapshot.connected;
const liveState = snapshot.state;
if (liveConnected) {
  assert.ok(snapshot.phone, 'Connected bot must report its detected phone');
  if (!snapshot.settings.botNumber) {
    const saved = await request('/api/config', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...snapshot.settings, botNumber: snapshot.phone }) });
    assert.equal(saved.status, 200);
  }
}
const liveSnapshot = snapshot;
if (liveConnected) snapshot = { ...snapshot, state: 'pairing', connected: false, qrImage: await QRCode.toDataURL('panel-rendering-test', { width: 280, margin: 2 }) };
assert.equal(snapshot.state, 'pairing', snapshot.lastError || 'WhatsApp did not generate a QR');
assert.match(snapshot.qrImage, /^data:image\/png;base64,/);
const png = Buffer.from(snapshot.qrImage.split(',')[1], 'base64');
assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
assert.equal(png.readUInt32BE(16), 280); assert.equal(png.readUInt32BE(20), 280);

const htmlResponse = await request('/');
assert.match(htmlResponse.headers.get('content-security-policy'), /img-src 'self' data:/);
const html = await htmlResponse.text();
const script = await (await request('/control.js')).text();
const css = await (await request('/control.css')).text();
assert.match(html, /id="relink"/); assert.match(css, /\.button-row\{[^}]*flex-wrap:wrap/);

// Run the shipped panel script against a small DOM fixture to check that the
// authenticated QR response is displayed and cleared when it expires.
class Element {
  constructor() { this.children = []; this.dataset = {}; this.handlers = {}; this.hidden = true; }
  addEventListener(name, handler) { this.handlers[name] = handler; }
  append(child) { this.children.push(child); }
  replaceChildren() { this.children = []; }
  removeAttribute(name) { delete this[name]; }
}
const elements = Object.fromEntries([...html.matchAll(/\bid="([^"]+)"/g)].map(match => [match[1], new Element()]));
let poll;
vm.runInNewContext(script, {
  document: { getElementById: id => elements[id], createElement: () => new Element() },
  fetch: async () => ({ ok: true, json: async () => snapshot }),
  setInterval: handler => { poll = handler; },
});
await new Promise(resolve => setImmediate(resolve));
assert.equal(elements['qr-wrap'].hidden, false); assert.equal(elements.qr.src, snapshot.qrImage);
assert.equal(elements.status.textContent, 'pairing'); assert.equal(elements.connect.disabled, true);
assert.equal(elements['connection-error'].hidden, true); assert.equal(typeof elements.relink.handlers.click, 'function');
if (liveConnected) {
  snapshot = liveSnapshot; await poll();
  assert.equal(elements.status.textContent, 'connected'); assert.equal(elements['qr-wrap'].hidden, true);
  assert.equal(elements['bot-number'].value, liveSnapshot.phone);
}
snapshot = { ...snapshot, state: 'disconnected', qrImage: null, lastError: 'Connection failed' };
await poll();
assert.equal(elements['qr-wrap'].hidden, true); assert.equal(elements.qr.src, undefined);
assert.equal(elements.connect.disabled, false); assert.equal(elements['connection-error'].hidden, false);
await fs.mkdir('artifacts', { recursive: true });
if (!liveConnected) await fs.writeFile('artifacts/wa-pairing-qr.png', png);
await fs.writeFile('artifacts/wa-qr-verification.json', JSON.stringify({ passed: true, verifiedAt: new Date().toISOString(), liveState, liveQR: !liveConnected, adminRendering: true, expiredQrCleared: true }, null, 2));
console.log('PASS: live WhatsApp ' + (liveConnected ? 'connection' : 'QR generation') + ', authenticated admin display, QR rendering, error display and expired QR clearing.');
