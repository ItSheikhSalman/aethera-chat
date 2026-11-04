import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';

const group = process.argv[2] || 'unit';
const groups = {
  unit: [
    ['bot', ['--test', 'services/whatsapp-bot/test.mjs', 'services/whatsapp-bot/control.test.mjs', 'services/whatsapp-bot/runtimeConfig.test.mjs', 'services/whatsapp-bot/reliability.test.mjs', 'services/whatsapp-bot/runtime.test.mjs']],
    ['combined', ['--test', 'services/signaling-server/combined.test.mjs', 'services/signaling-server/startup.test.mjs', 'services/signaling-server/botWorker.test.mjs']],
    ['docs', ['scripts/test-developer-docs.mjs']],
  ],
  billing: [['billing', ['scripts/test-wa-purchase-flow.mjs']], ['authentication', ['scripts/test-wa-auth-flow.mjs']]],
  build: [['production-build', ['node_modules/next/dist/bin/next', 'build'], { NEXT_DIST_DIR: 'artifacts/monorepo-production-build' }]],
  browser: [['developer', ['scripts/test-developer-browser.mjs'], { NEXT_DIST_DIR: 'artifacts/monorepo-production-build' }], ['docs-browser', ['scripts/test-developer-docs-browser.mjs'], { NEXT_DIST_DIR: 'artifacts/monorepo-production-build' }]],
};
if (!groups[group]) throw new Error('Unknown monorepo test group');
await fs.mkdir('artifacts', { recursive: true });
const folder = await fs.mkdtemp(path.resolve('artifacts/monorepo-' + group + '-'));
const results = [];
for (const [name, args, environment = {}] of groups[group]) {
  const started = new Date().toISOString(), output = [];
  console.log('RUN ' + name);
  const child = spawn(process.execPath, args, { env: { ...process.env, ...environment }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', chunk => output.push(chunk)); child.stderr.on('data', chunk => output.push(chunk));
  const exitCode = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve); });
  const log = path.join(folder, name + '.log'); await fs.writeFile(log, Buffer.concat(output));
  results.push({ name, command: 'node ' + args.join(' '), environment, started, finished: new Date().toISOString(), exitCode, log });
  await fs.writeFile(path.join(folder, 'result.json'), JSON.stringify({ group, passed: results.every(item => item.exitCode === 0), results }, null, 2));
  console.log((exitCode === 0 ? 'PASS ' : 'FAIL ') + name + ': ' + log);
  if (exitCode !== 0) { console.log(Buffer.concat(output).toString().slice(-4000)); process.exitCode = 1; break; }
}
