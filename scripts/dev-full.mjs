// ==============================================================================
// MUVLK — local full-stack dev launcher (dependency-free)
//
// Runs BOTH processes a working WebRTC connection needs, together:
//   1. The self-hosted signaling server  (ws://localhost:8080/v1)
//   2. The Next.js dev server            (http://localhost:3000)
//
// Why this exists: `npm run dev` starts ONLY Next.js. Without the signaling
// server the browser has nowhere to rendezvous, so peers never find each other
// and the room sits on "Waiting for connection..." forever. Running both is the
// difference between a failing and a working local connection.
//
// No .env is required for a local same-machine test: the frontend defaults to
// ws://localhost:8080/v1 (src/lib/peer.js) and the signaling server allows the
// http://localhost:3000 origin by default (services/signaling-server/server.js).
// DIRECT mode connects over host candidates, so no STUN/TURN is needed locally.
//
// Usage:  npm run dev:full     (Ctrl+C stops both)
// ==============================================================================

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';

const RESET = '\x1b[0m';
const procs = [];
let shuttingDown = false;

function run(name, command, args, color, useShell) {
  const child = spawn(command, args, {
    cwd: root,
    shell: useShell,
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const tag = `${color}[${name}]${RESET}`;

  const pipe = (stream, out) => {
    let buffer = '';
    stream.on('data', (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop(); // keep the partial last line
      for (const line of lines) out.write(`${tag} ${line}\n`);
    });
    stream.on('end', () => {
      if (buffer.length) out.write(`${tag} ${buffer}\n`);
    });
  };

  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);

  child.on('error', (err) => {
    process.stderr.write(`${tag} failed to start: ${err.message}\n`);
    shutdown(1);
  });
  child.on('exit', (code, signal) => {
    process.stdout.write(`${tag} exited (${signal ? `signal ${signal}` : `code ${code}`})\n`);
    // If one half dies, tear the other down so we don't leave a half-broken stack.
    shutdown(code === null ? 0 : code);
  });

  procs.push(child);
  return child;
}

function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const p of procs) {
    try { p.kill('SIGTERM'); } catch { /* already gone */ }
  }
  // Give children a moment to exit cleanly, then force-exit this launcher.
  setTimeout(() => process.exit(code), 500).unref();
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

console.log('Starting MUVLK local stack: signaling (:8080) + Next.js (:3000). Ctrl+C to stop.\n');

const withBot = process.argv.includes('--with-bot') || process.env.WITH_BOT === '1';

// 1) Signaling server — plain node (no shell; handles a node path with spaces).
run('signaling', process.execPath, ['services/signaling-server/server.js'], '\x1b[36m', false);

// 2) Next.js dev — via npm. On Windows the npm shim needs a shell to resolve.
run('next', isWin ? 'npm.cmd' : 'npm', ['run', 'dev:next'], '\x1b[35m', isWin);

// 3) Optional WhatsApp Bot service — runs if --with-bot flag is provided
if (withBot) {
  run('wa-bot', process.execPath, ['services/whatsapp-bot/server.mjs'], '\x1b[32m', false);
}

