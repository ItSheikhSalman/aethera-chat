import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// Compare both releases using synthetic state only. No production mount is probed.
const root = process.cwd();
fs.mkdirSync('artifacts', { recursive: true });
const folder = fs.mkdtempSync(path.resolve('artifacts/billing-store-compatibility-'));
// Keep the reviewed baseline stable after main receives this release.
const main = 'ccd0cb7678ac12d9a44fa7f6c0890a042e6d7e64';
const previous = execFileSync('git', ['show', main + ':src/lib/server/store.js'], { encoding: 'utf8' });
const current = fs.readFileSync('src/lib/server/store.js', 'utf8');
const dependency = pathToFileURL(path.join(root, 'src/lib/server/serverKeys.js')).href;
for (const [name, source] of [['previous', previous], ['current', current]]) {
  const envelopeDependency = pathToFileURL(path.join(root, 'src/lib/server/storeEnvelope.js')).href;
  assert.ok(source.includes(name === 'previous' ? "from './serverKeys.js'" : "from './storeEnvelope.js'"));
  fs.writeFileSync(path.join(folder, name + '.mjs'), source.replace("from './serverKeys.js'", 'from ' + JSON.stringify(dependency)).replace("from './storeEnvelope.js'", 'from ' + JSON.stringify(envelopeDependency)));
}
fs.writeFileSync(path.join(folder, 'worker.mjs'), `
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as previous from './previous.mjs';
import * as current from './current.mjs';
const data = process.env.MUVLK_DATA_DIR;
const fixture = { orders: { synthetic: { amount: 19, status: 'SUBMITTED' } } };
if (process.argv[2] === 'write') {
  previous.writeStore('compatibility', fixture);
  assert.deepEqual(current.readStore('compatibility'), fixture);
  fixture.orders.synthetic.status = 'PAID';
  current.writeStore('compatibility', fixture);
  assert.deepEqual(previous.readStore('compatibility'), fixture);
  assert.deepEqual(previous.readStore('missing', {}), current.readStore('missing', {}));
  fs.writeFileSync(path.join(data, 'empty.json'), '');
  assert.deepEqual(previous.readStore('empty', {}), {});
  assert.throws(() => current.readStore('empty', {}), /unavailable/);
  fs.writeFileSync(path.join(data, 'damaged.json'), '{');
  assert.throws(() => current.readStore('damaged', {}), /unavailable/);
  assert.equal(fs.readFileSync(path.join(data, 'damaged.json'), 'utf8'), '{');
  const before = fs.readFileSync(path.join(data, 'compatibility.json'));
  const originalFsync = fs.fsyncSync;
  try {
    fs.fsyncSync = () => { throw new Error('Synthetic disk flush failure'); };
    assert.throws(() => current.writeStore('compatibility', { invalid: true }), /flush failure/);
  } finally { fs.fsyncSync = originalFsync; }
  assert.deepEqual(fs.readFileSync(path.join(data, 'compatibility.json')), before);
  assert.equal(fs.readdirSync(data).filter(name => name.endsWith('.tmp')).length, 0);
} else if (process.argv[2] === 'restart') {
  fixture.orders.synthetic.status = 'PAID';
  assert.deepEqual(previous.readStore('compatibility'), fixture);
  assert.deepEqual(current.readStore('compatibility'), fixture);
} else if (process.argv[2] === 'wrong-key') {
  assert.throws(() => previous.readStore('compatibility'), /unavailable/);
  assert.throws(() => current.readStore('compatibility'), /unavailable/);
} else throw new Error('Unknown fixture mode');
`);
const secret = randomBytes(32).toString('hex');
const results = [];
for (const mode of ['write', 'restart', 'wrong-key']) {
  const result = spawnSync(process.execPath, [path.join(folder, 'worker.mjs'), mode], {
    env: { ...process.env, NODE_ENV: 'test', MUVLK_DATA_DIR: path.join(folder, 'data'), MUVLK_BOT_SETTINGS_FILE: path.join(folder, 'unused-settings.json'), MUVLK_STORAGE_SECRET: mode === 'wrong-key' ? randomBytes(32).toString('hex') : secret },
    windowsHide: true, encoding: 'utf8', timeout: 30000,
  });
  fs.writeFileSync(path.join(folder, mode + '.log'), (result.stdout || '') + (result.stderr || ''));
  assert.ifError(result.error);
  assert.equal(result.status, 0, mode + ': see isolated test log');
  results.push({ mode, exitCode: result.status });
}
fs.writeFileSync(path.join(folder, 'result.json'), JSON.stringify({ passed: true, main, platform: process.platform, folder, results, productionFilesystemVerified: false }, null, 2));
console.log('PASS: old/new encrypted format, restart, missing/empty/corrupt state, wrong key and pre-rename flush failure. ' + folder);
console.log('Local compatibility only; production mount durability and Linux directory fsync remain unverified.');
