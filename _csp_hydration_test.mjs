// ============================================================
// TRANSIENT — Static-route CSP + hydration verifier (MZ-P2-005 closure)
//
// Boots the PRODUCTION server (`next start`) and drives REAL headless Chromium
// via the DevTools Protocol against each route. For every route it verifies:
//   (Node-side, authoritative header/HTML inspection)
//     - HTTP status is as expected;
//     - the Content-Security-Policy response header's script-src is nonce-based
//       and contains NEITHER 'unsafe-inline' NOR 'unsafe-eval';
//     - the per-request nonce from the header actually appears as nonce="..." on
//       the served <script> tags.
//   (Chromium runtime, proves the page actually works)
//     - ZERO script-src CSP violations (style-src violations are reported but are
//       NOT script failures and do not fail the gate);
//     - hydration occurred: Next's nonce'd inline bootstrap executed
//       (self.__next_f populated) and the client runtime mounted.
//
// Exits non-zero if any route fails a script/nonce/hydration assertion.
// ============================================================

import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import http from 'node:http';

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];
const CHROME_PATH = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
const CDP_PORT = 9226;
const APP_PORT = 3210;
const BASE = `http://127.0.0.1:${APP_PORT}`;
const TEMP_USER_DATA = path.join(os.tmpdir(), `muvlk_csp_test_${Date.now()}`);

const ROUTES = [
  { path: '/', expect: 200, hydrate: true },
  { path: '/chat', expect: 200, hydrate: true },
  { path: '/console', expect: 200, hydrate: true },
  { path: '/docs', expect: 200, hydrate: true },
  { path: '/status', expect: 200, hydrate: true },
  { path: '/chat/testroom', expect: 200, hydrate: true },
  { path: '/__definitely_not_a_real_route__', expect: 404, hydrate: false }, // exercises /_not-found
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function httpGet(urlPath) {
  return new Promise((resolve, reject) => {
    const req = http.get(BASE + urlPath, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', reject);
    req.setTimeout(15000, () => { req.destroy(new Error('timeout')); });
  });
}

function parseScriptSrc(csp) {
  if (!csp) return null;
  const seg = csp.split(';').map((s) => s.trim()).find((s) => s.startsWith('script-src'));
  return seg || null;
}

async function waitForServer() {
  for (let i = 0; i < 80; i++) {
    try {
      await httpGet('/');
      return true;
    } catch { await sleep(500); }
  }
  return false;
}

// ---- Minimal CDP-over-WebSocket client ----
function makeCdp(ws) {
  let msgId = 0;
  const pending = new Map();
  const eventWaiters = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
      return;
    }
    if (msg.method) {
      for (let i = eventWaiters.length - 1; i >= 0; i--) {
        if (eventWaiters[i].method === msg.method) {
          eventWaiters[i].resolve(msg.params);
          eventWaiters.splice(i, 1);
        }
      }
    }
  };
  return {
    send(method, params = {}) {
      return new Promise((resolve, reject) => {
        const id = ++msgId;
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
      });
    },
    waitEvent(method, timeoutMs) {
      return new Promise((resolve) => {
        const w = { method, resolve };
        eventWaiters.push(w);
        setTimeout(() => {
          const idx = eventWaiters.indexOf(w);
          if (idx >= 0) { eventWaiters.splice(idx, 1); resolve(null); }
        }, timeoutMs);
      });
    },
  };
}

const COLLECTOR = `(function(){
  window.__CSP__ = [];
  document.addEventListener('securitypolicyviolation', function(e){
    window.__CSP__.push({
      directive: (e.effectiveDirective || e.violatedDirective || ''),
      blockedURI: String(e.blockedURI||'').slice(0,140),
      sourceFile: String(e.sourceFile||'').slice(0,140),
      line: e.lineNumber||0
    });
  });
})();`;

const PROBE = `JSON.stringify({
  csp: window.__CSP__ || [],
  nextf: (self.__next_f && self.__next_f.length) ? self.__next_f.length : 0,
  announcer: !!document.querySelector('next-route-announcer'),
  totalScripts: document.scripts.length,
  noncedScripts: Array.prototype.filter.call(document.scripts, function(s){return s.nonce || s.getAttribute('nonce');}).length,
  externalChunks: Array.prototype.filter.call(document.scripts, function(s){return String(s.src||'').indexOf('/_next/static/chunks/')>=0;}).length,
  bodyLen: document.body ? document.body.innerText.trim().length : 0
})`;

async function main() {
  if (!CHROME_PATH) { console.error('No Chromium browser found at known paths.'); process.exit(1); }
  console.log('============================================================');
  console.log('MUVLK STATIC-ROUTE CSP + HYDRATION VERIFIER (real Chromium/CDP)');
  console.log('Browser:', CHROME_PATH);
  console.log('============================================================\n');

  // 1. Boot production server
  console.log(`Starting: next start -p ${APP_PORT} ...`);
  const nextProc = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(APP_PORT)], {
    cwd: process.cwd(),
    env: { ...process.env, NODE_ENV: 'production' },
    stdio: 'ignore',
  });
  nextProc.on('error', (e) => { console.error('next start failed:', e); process.exit(1); });

  const up = await waitForServer();
  if (!up) { console.error('Server did not become ready'); try { nextProc.kill(); } catch {} process.exit(1); }
  console.log('Server ready.\n');

  // 2. Launch Chromium with CDP
  const chromeProc = spawn(CHROME_PATH, [
    `--remote-debugging-port=${CDP_PORT}`,
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    `--user-data-dir=${TEMP_USER_DATA}`, 'about:blank',
  ], { stdio: 'ignore' });
  chromeProc.on('error', (e) => { console.error('Chrome spawn failed:', e); });

  let version = null;
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    try { const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`); if (r.ok) { version = await r.json(); break; } } catch {}
  }
  if (!version) { console.error('Chrome CDP not responsive'); nextProc.kill(); chromeProc.kill(); process.exit(1); }
  console.log('Connected to', version['Browser'], '\n');

  const tgtRes = await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?about:blank`, { method: 'PUT' });
  const target = await tgtRes.json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res) => (ws.onopen = res));
  const cdp = makeCdp(ws);

  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  await cdp.send('Network.enable');
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: COLLECTOR });

  const results = [];
  for (const route of ROUTES) {
    const rec = { route: route.path, expect: route.expect, checks: [], ok: true };
    const fail = (m) => { rec.checks.push('FAIL ' + m); rec.ok = false; };
    const pass = (m) => rec.checks.push('ok   ' + m);

    // ---- Node-side authoritative header/HTML inspection ----
    let httpRes;
    try { httpRes = await httpGet(route.path); }
    catch (e) { fail('HTTP request failed: ' + e.message); results.push(rec); continue; }

    rec.status = httpRes.status;
    if (httpRes.status === route.expect) pass(`HTTP ${httpRes.status}`);
    else fail(`HTTP status ${httpRes.status}, expected ${route.expect}`);

    const csp = httpRes.headers['content-security-policy'];
    const scriptSrc = parseScriptSrc(csp);
    rec.scriptSrc = scriptSrc;
    if (!scriptSrc) fail('no script-src in CSP header');
    else {
      const nonceMatch = scriptSrc.match(/'nonce-([^']+)'/);
      if (nonceMatch) pass('script-src is nonce-based');
      else fail('script-src has no nonce');
      if (/'unsafe-inline'/.test(scriptSrc)) fail("script-src contains 'unsafe-inline'");
      else pass("no 'unsafe-inline' in script-src");
      if (/'unsafe-eval'/.test(scriptSrc)) fail("script-src contains 'unsafe-eval'");
      else pass("no 'unsafe-eval' in script-src");
      if (/'strict-dynamic'/.test(scriptSrc)) pass("'strict-dynamic' present");
      // nonce present on served scripts and matches header nonce
      if (nonceMatch) {
        const headerNonce = nonceMatch[1];
        const bodyNonces = [...httpRes.body.matchAll(/<script[^>]*\snonce="([^"]+)"/g)].map((m) => m[1]);
        rec.bodyNonceCount = bodyNonces.length;
        if (bodyNonces.length === 0) fail('no nonce="" on any served <script>');
        else if (bodyNonces.every((n) => n === headerNonce)) pass(`all ${bodyNonces.length} served <script> nonce(s) match header nonce`);
        else fail('served <script> nonce mismatch vs header nonce');
      }
    }

    // ---- Chromium runtime navigation ----
    const loadP = cdp.waitEvent('Page.loadEventFired', 15000);
    await cdp.send('Page.navigate', { url: BASE + route.path });
    await loadP;
    await sleep(1800); // hydration settle
    const evalRes = await cdp.send('Runtime.evaluate', { expression: PROBE, returnByValue: true });
    let probe = {};
    try { probe = JSON.parse(evalRes.result.value); } catch {}
    rec.probe = probe;

    const scriptViol = (probe.csp || []).filter((v) => /^script-src/.test(v.directive));
    const styleViol = (probe.csp || []).filter((v) => /^style-src/.test(v.directive));
    const otherViol = (probe.csp || []).filter((v) => !/^script-src|^style-src/.test(v.directive));
    rec.scriptViol = scriptViol.length;
    rec.styleViol = styleViol.length;
    rec.otherViol = otherViol.length;

    if (scriptViol.length === 0) pass('ZERO script-src CSP violations (Chromium)');
    else fail(`${scriptViol.length} script-src CSP violation(s): ` + JSON.stringify(scriptViol.slice(0, 2)));
    if (styleViol.length) rec.checks.push(`note ${styleViol.length} style-src violation(s) (non-fatal, not a script failure)`);
    if (otherViol.length) rec.checks.push(`note ${otherViol.length} other CSP violation(s): ` + JSON.stringify(otherViol.slice(0, 2)));

    if (route.hydrate) {
      if (probe.noncedScripts > 0) pass(`${probe.noncedScripts} nonce'd <script> in DOM`);
      else fail('no nonce\'d scripts in DOM');
      if (probe.nextf > 0) pass(`hydration bootstrap executed (self.__next_f len=${probe.nextf})`);
      else fail('self.__next_f empty -> inline bootstrap blocked (NO hydration)');
      if (probe.externalChunks > 0) pass(`${probe.externalChunks} external chunk script(s) loaded`);
      rec.checks.push(`note next-route-announcer present: ${probe.announcer}`);
    } else {
      // not-found: still must not have script violations & should carry nonce'd scripts
      if (probe.noncedScripts > 0) pass(`${probe.noncedScripts} nonce'd <script> in DOM (404 page)`);
    }

    results.push(rec);
    console.log(`--- ${route.path} (HTTP ${rec.status}) ---`);
    for (const c of rec.checks) console.log('   ' + c);
    console.log('');
  }

  // teardown
  try { ws.close(); } catch {}
  try { chromeProc.kill(); } catch {}
  try { nextProc.kill(); } catch {}
  try { fs.rmSync(TEMP_USER_DATA, { recursive: true, force: true }); } catch {}

  const failedRoutes = results.filter((r) => !r.ok);
  const totalScriptViol = results.reduce((a, r) => a + (r.scriptViol || 0), 0);
  try { fs.mkdirSync(path.join(process.cwd(), 'closure_logs'), { recursive: true }); } catch {}
  fs.writeFileSync(path.join(process.cwd(), 'closure_logs', 'csp_hydration_summary.json'),
    JSON.stringify({ generatedAt: new Date().toISOString(), browser: version['Browser'], results }, null, 2));

  console.log('============================================================');
  console.log('CSP + HYDRATION SUMMARY');
  console.log('============================================================');
  for (const r of results) {
    console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.route.padEnd(34)} HTTP ${r.status}  scriptViol=${r.scriptViol}  styleViol=${r.styleViol}  __next_f=${r.probe?.nextf ?? '?'}  nonced=${r.probe?.noncedScripts ?? '?'}`);
  }
  console.log('------------------------------------------------------------');
  console.log(`Routes tested: ${results.length}`);
  console.log(`Total script-src CSP violations across all routes: ${totalScriptViol}`);
  console.log(`Routes failing gate: ${failedRoutes.length}`);
  console.log('============================================================');

  process.exit(failedRoutes.length ? 1 : 0);
}

main().catch((e) => { console.error('Runner error:', e); process.exit(1); });
