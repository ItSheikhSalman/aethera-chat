// ============================================================
// AUTOMATED HEADLESS CHROMIUM TEST RUNNER VIA CDP (PHASE 6)
// Launches signaling server on port 8085, HTTP server on 8095,
// and real Chromium headless instance via CDP to execute
// phase6_browser_test.html.
// ============================================================

import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import http from 'node:http';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const CDP_PORT = 9226;
const HTTP_PORT = 8095;
const SIGNALING_PORT = 8085;
const TEMP_USER_DATA = path.join(os.tmpdir(), `muvlk_chrome_p6_${Date.now()}`);
const ownedChildren = [];
process.once('exit', () => { for (const child of ownedChildren) { try { child.kill(); } catch {} } });
const runDeadline = setTimeout(() => { console.error('Browser transport runner exceeded its 120-second deadline.'); process.exit(1); }, 120000);
runDeadline.unref();

async function sleep(ms) {
  return new Promise((res) => setTimeout(res, ms));
}

// 1. Start Signaling Server
function startSignalingServer() {
  const env = {
    ...process.env,
    SIGNALING_HOST: '127.0.0.1',
    SIGNALING_PORT: String(SIGNALING_PORT),
    ALLOWED_ORIGINS: `http://localhost:${HTTP_PORT},http://127.0.0.1:${HTTP_PORT}`,
    MAX_ROOM_PEERS: '10',
    ROOM_TTL_SECONDS: '300',
    MAX_ROOMS_PER_IP: '20',
    TURN_SHARED_SECRET: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    TURN_REALM: 'muvlk.test',
  };

  const proc = spawn('node', ['services/signaling-server/server.js'], {
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  ownedChildren.push(proc);

  proc.stdout.on('data', (d) => {
    // console.log(`[Signaling-8085] ${d.toString().trim()}`);
  });
  proc.stderr.on('data', (d) => {
    console.error(`[Signaling-8085 ERR] ${d.toString().trim()}`);
  });

  return proc;
}

// 2. Start HTTP Test Server
function startHttpServer() {
  const ROOT_DIR = path.resolve('.');
  const MIME = {
    '.html': 'text/html',
    '.js': 'application/javascript',
    '.mjs': 'application/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
  };

  const server = http.createServer((req, res) => {
    const safeUrl = req.url.split('?')[0];
    const filePath = path.join(ROOT_DIR, safeUrl);

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404);
      res.end('Not found: ' + safeUrl);
      return;
    }

    const ext = path.extname(filePath);
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Access-Control-Allow-Origin': '*',
    });
    fs.createReadStream(filePath).pipe(res);
  });

  return new Promise((resolve) => {
    server.listen(HTTP_PORT, () => {
      console.log(`Test HTTP server listening on http://127.0.0.1:${HTTP_PORT}`);
      resolve(server);
    });
  });
}

async function main() {
  console.log('=== MUVLK Phase 6 Headless Chromium E2E Suite ===\n');

  console.log('1. Starting Signaling Server on port', SIGNALING_PORT, '...');
  const signalingProc = startSignalingServer();
  await sleep(1000);

  console.log('2. Starting HTTP Static Server on port', HTTP_PORT, '...');
  const httpServer = await startHttpServer();

  console.log('3. Launching Headless Chrome on CDP port', CDP_PORT, '...');
  const chromeProc = spawn(CHROME_PATH, [
    `--remote-debugging-port=${CDP_PORT}`,
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    `--user-data-dir=${TEMP_USER_DATA}`,
    'about:blank',
  ], { stdio: 'ignore' });
  ownedChildren.push(chromeProc);

  chromeProc.on('error', (err) => {
    console.error('Failed to spawn Chrome:', err);
    process.exit(1);
  });

  // Wait for CDP port to respond
  let versionData = null;
  for (let i = 0; i < 30; i++) {
    await sleep(500);
    try {
      const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`);
      if (res.ok) {
        versionData = await res.json();
        break;
      }
    } catch (_) {}
  }

  if (!versionData) {
    console.error('Chrome CDP did not become responsive after 15s');
    chromeProc.kill();
    signalingProc.kill();
    httpServer.close();
    process.exit(1);
  }

  console.log('4. Connected to Chrome:', versionData['Browser']);

  // Create new tab pointing to Phase 6 test page
  const testUrl = `http://localhost:${HTTP_PORT}/src/lib/transport/tests/phase6_browser_test.html`;
  const targetRes = await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?${testUrl}`, {
    method: 'PUT',
  });
  const target = await targetRes.json();
  const wsUrl = target.webSocketDebuggerUrl;

  console.log('5. Attaching WebSocket debugger to Phase 6 test tab...');
  const ws = new WebSocket(wsUrl);

  let msgId = 0;
  const pendingRequests = new Map();

  function sendCommand(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++msgId;
      const timer = setTimeout(() => { pendingRequests.delete(id); reject(new Error('CDP command timed out: ' + method)); }, 10000);
      pendingRequests.set(id, { resolve: value => { clearTimeout(timer); resolve(value); }, reject: error => { clearTimeout(timer); reject(error); } });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('CDP WebSocket open timed out')), 10000);
    ws.onopen = () => { clearTimeout(timeout); resolve(); };
    ws.onerror = () => { clearTimeout(timeout); reject(new Error('CDP WebSocket connection failed')); };
  });

  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pendingRequests.has(msg.id)) {
      const { resolve, reject } = pendingRequests.get(msg.id);
      pendingRequests.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
      return;
    }

    if (msg.method === 'Runtime.consoleAPICalled') {
      const text = msg.params.args.map((a) => a.value || JSON.stringify(a)).join(' ');
      console.log('  [Browser Console]', text);
    }
  };

  await sendCommand('Runtime.enable');
  await sendCommand('Page.enable');

  console.log('6. Awaiting Phase 6 browser test completion (polling window.__PHASE6_REPORT__)...');
  let finalReport = null;

  for (let poll = 0; poll < 60; poll++) {
    await sleep(1000);
    const evalRes = await sendCommand('Runtime.evaluate', {
      expression: 'window.__PHASE6_REPORT__ ? JSON.stringify(window.__PHASE6_REPORT__) : null',
      returnByValue: true,
    });

    if (evalRes && evalRes.result && evalRes.result.value) {
      const rep = JSON.parse(evalRes.result.value);
      if (rep.status === 'PASSED' || rep.status === 'FAILED') {
        finalReport = rep;
        break;
      }
    }
  }

  // Teardown
  ws.close();
  chromeProc.kill();
  signalingProc.kill();
  httpServer.close();

  try {
    const target = path.resolve(TEMP_USER_DATA), parent = path.resolve(os.tmpdir());
    if (path.dirname(target) !== parent || !path.basename(target).startsWith('muvlk_chrome_p6_')) throw new Error('Unexpected test profile path');
    fs.rmSync(target, { recursive: true, force: true });
  } catch (_) {}

  if (!finalReport) {
    console.error('Phase 6 browser test timed out after 60s without reporting status');
    process.exit(1);
  }

  console.log('\n============================================================');
  console.log('PHASE 6 CHROMIUM BROWSER CONFORMANCE RESULTS:');
  console.log(`STATUS: ${finalReport.status}`);
  console.log(`TOTAL ASSERTIONS: ${finalReport.total}`);
  console.log(`PASSED: ${finalReport.passed}`);
  console.log(`FAILED: ${finalReport.failed}`);
  console.log('============================================================\n');

  if (finalReport.failed > 0 || finalReport.status !== 'PASSED') {
    process.exit(1);
  }
  clearTimeout(runDeadline);
}

main().catch((err) => {
  console.error('Fatal runner error:', err);
  process.exit(1);
});
