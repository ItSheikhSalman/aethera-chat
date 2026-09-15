// ============================================================
// AUTOMATED HEADLESS CHROMIUM TEST RUNNER VIA CDP
// Runs browser_test.html in real Chromium, streams console logs,
// waits for window.__TEST_REPORT__, and asserts 100% pass rate.
// ============================================================

import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import http from 'node:http';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const CDP_PORT = 9225;
const TEST_PORT = 8092;
const TEMP_USER_DATA = path.join(os.tmpdir(), `muvlk_chrome_test_${Date.now()}`);

async function sleep(ms) {
  return new Promise((res) => setTimeout(res, ms));
}

function ensureTestServer() {
  return new Promise((resolve) => {
    const check = http.get(`http://127.0.0.1:${TEST_PORT}/browser_test.html`, (res) => {
      res.resume();
      resolve(null); // Already running
    });
    check.on('error', () => {
      // Start server
      const DIR = path.resolve('src/lib/crypto/production');
      const MIME = {
        '.html': 'text/html',
        '.js': 'application/javascript',
        '.mjs': 'application/javascript',
        '.css': 'text/css',
      };
      const srv = http.createServer((req, res) => {
        const safePath = req.url.split('?')[0];
        const filePath = path.join(DIR, safePath === '/' ? 'browser_test.html' : safePath);
        if (!fs.existsSync(filePath)) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const ext = path.extname(filePath);
        res.writeHead(200, {
          'Content-Type': MIME[ext] || 'application/octet-stream',
          'Access-Control-Allow-Origin': '*',
        });
        fs.createReadStream(filePath).pipe(res);
      });
      srv.listen(TEST_PORT, () => {
        console.log(`Auto-started test server on http://localhost:${TEST_PORT}`);
        resolve(srv);
      });
    });
  });
}

async function main() {
  const localServer = await ensureTestServer();
  console.log('Launching Headless Chrome on CDP port', CDP_PORT, '...');

  const chromeProc = spawn(CHROME_PATH, [
    `--remote-debugging-port=${CDP_PORT}`,
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    `--user-data-dir=${TEMP_USER_DATA}`,
    'about:blank',
  ], { stdio: 'ignore' });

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
    process.exit(1);
  }

  console.log('Connected to Chrome:', versionData['Browser']);

  // Create new target pointing to test page
  const targetRes = await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?http://localhost:8092/browser_test.html`, {
    method: 'PUT',
  });
  const target = await targetRes.json();
  const wsUrl = target.webSocketDebuggerUrl;

  console.log('Attaching WebSocket to test page:', target.id);
  const ws = new WebSocket(wsUrl);

  let msgId = 0;
  const pendingRequests = new Map();

  function sendCommand(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++msgId;
      pendingRequests.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  await new Promise((resolve) => ws.onopen = resolve);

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
      console.log('  [Chrome Console]', text);
    }
  };

  await sendCommand('Runtime.enable');
  await sendCommand('Page.enable');

  console.log('Awaiting browser test completion (polling window.__TEST_REPORT__)...');
  let finalReport = null;

  for (let poll = 0; poll < 60; poll++) {
    await sleep(1000);
    const evalRes = await sendCommand('Runtime.evaluate', {
      expression: 'window.__TEST_REPORT__ ? JSON.stringify(window.__TEST_REPORT__) : null',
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

  ws.close();
  chromeProc.kill();
  if (localServer) {
    try { localServer.close(); } catch (_) {}
  }

  try {
    fs.rmSync(TEMP_USER_DATA, { recursive: true, force: true });
  } catch (_) {}

  if (!finalReport) {
    console.error('Browser test timed out after 60s without reporting status');
    process.exit(1);
  }

  console.log('\n============================================================');
  console.log('CHROMIUM BROWSER CONFORMANCE RESULTS:');
  console.log(`STATUS: ${finalReport.status}`);
  console.log(`TOTAL ASSERTIONS: ${finalReport.total}`);
  console.log(`PASSED: ${finalReport.passed}`);
  console.log(`FAILED: ${finalReport.failed}`);
  console.log('============================================================\n');

  if (finalReport.failed > 0 || finalReport.status !== 'PASSED') {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Runner error:', err);
  process.exit(1);
});
