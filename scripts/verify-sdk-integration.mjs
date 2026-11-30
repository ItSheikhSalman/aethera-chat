import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
for (const directory of ['.local', 'artifacts']) await fs.mkdir(path.join(root, directory), { recursive: true });
const fixture = await fs.mkdtemp(path.join(root, '.local/sdk-verification-'));
const env = Object.fromEntries(['PATH', 'Path', 'SystemRoot', 'WINDIR', 'COMSPEC', 'PATHEXT',
  'npm_config_cache', 'npm_execpath', 'HOME', 'TMPDIR'].filter(key => process.env[key]).map(key => [key, process.env[key]]));
const distDir = '.next-sdk-verification';
Object.assign(env, { TEMP: fixture, TMP: fixture, NODE_ENV: 'test', NEXT_TELEMETRY_DISABLED: '1',
  NEXT_DIST_DIR: distDir, PORTAL_TEST_DIST_DIR: distDir });
const steps = [
  ['SDK and encrypted storage packages', ['scripts/package-sdk.mjs']],
  ['Fresh package installation and types', ['scripts/test-sdk-packages.mjs']],
  ['Application authority and registry', ['--test', 'services/signaling-server/integration.test.mjs', 'services/signaling-server/integrationRegistry.test.mjs']],
  ['Console authentication, ownership and revocation', ['--test', 'scripts/test-portal.mjs']],
  ['SDK unit regressions', ['--test', 'tests/*.test.mjs'], path.join(root, 'packages/sdk')],
  ['Encrypted storage boundaries', ['--test', 'packages/storage-server/tests/*.test.mjs']],
  ['Production website build', ['node_modules/next/dist/bin/next', 'build']],
  ['Two-device encrypted SDK messaging', ['tests/browser.mjs'], path.join(root, 'packages/sdk')],
  ['Two developer websites and live registry changes', ['scripts/test-developer-origins.mjs']],
  ['Encrypted history and recovery', ['packages/sdk/tests/run-storage-browser.mjs']],
  ['Console accessibility and responsive onboarding', ['scripts/test-portal-browser.mjs']],
];
const reportPath = path.join(root, 'artifacts/sdk-integration-verification.json');
const report = { startedAt: new Date().toISOString(), passed: false, prerequisites: false, steps: [] };
await fs.writeFile(reportPath, JSON.stringify(report, null, 2) + '\n');
try {
  for (const file of ['node_modules/next/dist/bin/next', 'packages/sdk/node_modules/esbuild/lib/main.js',
    'packages/sdk/node_modules/typescript/bin/tsc']) {
    try { await fs.access(path.join(root, file)); }
    catch { throw new Error('Install the existing root and SDK dependencies first: npm ci && npm --prefix packages/sdk ci.'); }
  }
  report.prerequisites = true;
  for (const [name, args, cwd = root] of steps) {
    console.log('\nChecking ' + name + '...');
    const started = Date.now();
    const status = await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, args, { cwd, detached: process.platform !== 'win32', env: { ...env, NODE_ENV: name === 'Production website build' ? 'production' : 'test' },
        windowsHide: true, stdio: 'inherit' });
      const timer = setTimeout(() => {
        if (child.pid && child.exitCode === null) {
          if (process.platform === 'win32') spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore', timeout: 10000 });
          else { try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill(); } }
        }
        reject(new Error('Validation deadline exceeded: ' + name));
      }, 600000);
      child.once('error', error => { clearTimeout(timer); reject(error); });
      child.once('exit', code => { clearTimeout(timer); resolve(code); });
    });
    report.steps.push({ name, passed: status === 0, elapsedMs: Date.now() - started });
    if (status !== 0) throw new Error('Validation stopped at ' + name + '. Remaining checks were not run.');
  }
  report.passed = true;
  console.log('\nAll local integration checks passed. Provider deployment and live TURN/database acceptance are separate.');
} finally {
  report.finishedAt = new Date().toISOString();
  await fs.writeFile(reportPath, JSON.stringify(report, null, 2) + '\n');
}
