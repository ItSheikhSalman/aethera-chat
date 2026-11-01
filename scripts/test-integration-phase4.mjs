import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const group = process.argv[2] || 'core';
const suites = {
  core: [
    ['phase1', 'services/signaling-server/integration.test.mjs', ['--test']],
    ['v3', 'src/lib/crypto/production/test_security_v3.mjs'],
    ['admission', 'src/lib/crypto/production/test_admission_and_rotation.mjs'],
    ['ratchet', 'test_peer_ratchet_flows.mjs'],
    ['privacy', 'scripts/test-privacy-hardening.mjs'],
    ['hardening', 'scripts/test-security-hardening.mjs'],
    ['file-security', 'src/lib/crypto/production/test_file_security.mjs'],
    ['media-fail-closed', 'src/lib/crypto/production/test_media_sender_fail_closed.mjs'],
  ],
  browser: [
    ['phase2', 'packages/sdk/tests/browser.mjs', [], 'packages/sdk'],
    ['phase3', 'packages/sdk/tests/run-storage-browser.mjs', [], 'packages/sdk'],
    ['phase4-media', 'packages/sdk/tests/media-attachments-browser.mjs', [], 'packages/sdk'],
    ['phase4-recovery', 'packages/sdk/tests/recovery-browser.mjs', [], 'packages/sdk'],
    ['phase4-sync', 'packages/sdk/tests/storage-hardening-browser.mjs', [], 'packages/sdk'],
  ],
  regression: [
    ['transport', 'src/lib/transport/tests/run_all_transport_tests.mjs'],
    ['next-api', 'scripts/test-integration-http.mjs'],
    ['standard-room', 'scripts/test-room-privacy-browser.mjs', [], '.', { TEST_ROOM_CALLS: '1' }],
  ],
  isolation: [
    ['isolation-build', 'packages/isolated-interface/scripts/build.mjs', [], 'packages/isolated-interface'],
    ['isolation-server', 'packages/isolated-interface/tests/server.test.mjs', ['--test']],
    ['isolation-browser', 'packages/isolated-interface/tests/browser.mjs'],
  ],
  build: [['production-build', 'node_modules/next/dist/bin/next', [], '.', { NEXT_DIST_DIR: 'artifacts/phase4-production-build' }, ['build']]],
};
if (!suites[group]) throw new Error('Unknown test group');
const folder = await fs.mkdtemp(path.join(root, 'artifacts', `phase4-${group}-`));
const results = [];
for (const [name, script, args = [], cwd = '.', env = {}, tail = []] of suites[group]) {
  const started = new Date().toISOString(), log = path.join(folder, name + '.log');
  const chunks = [];
  console.log(`RUN ${name}`);
  const child = spawn(process.execPath, [...args, path.join(root, script), ...tail], {
    cwd: path.join(root, cwd), env: { ...process.env, ...env }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { chunks.push(data); process.stdout.write(data); });
  const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve); });
  await fs.writeFile(log, Buffer.concat(chunks));
  results.push({ name, started, finished: new Date().toISOString(), exitCode: code, log: path.relative(root, log), scriptSha256: createHash('sha256').update(await fs.readFile(path.join(root, script))).digest('hex') });
  await fs.writeFile(path.join(folder, 'result.json'), JSON.stringify({ group, passed: results.every(r => r.exitCode === 0), results }, null, 2));
  if (code !== 0) { process.exitCode = code || 1; break; }
}
console.log(`Evidence: ${folder}`);
