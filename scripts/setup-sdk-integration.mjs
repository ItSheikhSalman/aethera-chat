import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));
const local = path.join(root, '.env.local');
const output = path.join(root, '.local/sdk-integration');
for (const file of ['.env.local', '.local/sdk-integration/render.env', '.local/sdk-integration/console.env']) {
  const result = spawnSync('git', ['check-ignore', '--quiet', '--no-index', '--', file], { cwd: root, windowsHide: true });
  if (result.status !== 0) throw new Error('SDK credential files must be Git-ignored before setup.');
}
let content = '';
try {
  const stat = await fs.lstat(local);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 1048576) throw new Error('Private configuration must be a bounded regular file.');
  content = await fs.readFile(local, 'utf8');
} catch (error) { if (error.code !== 'ENOENT') throw error; }
const values = [...content.matchAll(/^MUVLK_INTEGRATION_REGISTRY_SECRET=(.*)$/gm)];
if (values.length > 1) throw new Error('Resolve duplicate registry secret entries in private configuration first.');
const existing = values[0]?.[1].trim().replace(/^(['"])(.*)\1$/, '$2');
const canonical = value => /^[A-Za-z0-9_-]{43}$/.test(value || '') && Buffer.from(value, 'base64url').toString('base64url') === value;
if (existing && !canonical(existing)) throw new Error('The configured registry secret is invalid; setup did not replace it.');
const secret = existing || crypto.randomBytes(32).toString('base64url');
const consoleValues = { MUVLK_INTEGRATION_ENABLED: '1', MUVLK_INTEGRATION_CONTROL_ORIGIN: 'https://muvlk.onrender.com', MUVLK_INTEGRATION_REGISTRY_SECRET: secret };
let updated = content;
for (const [key, value] of Object.entries(consoleValues)) {
  const pattern = new RegExp('^' + key + '=.*$', 'gm');
  const matches = [...updated.matchAll(pattern)];
  if (matches.length > 1) throw new Error('Resolve duplicate SDK configuration entries first.');
  updated = matches.length ? updated.replace(pattern, key + '=' + value) : updated.replace(/\s*$/, '') + '\n' + key + '=' + value + '\n';
}
const temporary = path.join(root, '.env.sdk-' + crypto.randomUUID() + '.local');
await fs.mkdir(output, { recursive: true });
try { await fs.writeFile(temporary, updated, { mode: 0o600, flag: 'wx' }); await fs.rename(temporary, local); }
finally { await fs.rm(temporary, { force: true }); }
const renderValues = { MUVLK_INTEGRATION_ENABLED: '1', MUVLK_INTEGRATION_REGISTRY_URL: 'https://muvlk.vercel.app/api/integration-registry',
  MUVLK_INTEGRATION_REGISTRY_SECRET: secret, TRUST_PROXY: '1', MAX_ROOM_PEERS: '10' };
for (const [name, configuration] of [['console.env', consoleValues], ['render.env', renderValues]]) {
  const target = path.join(output, name);
  try { const stat = await fs.lstat(target); if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Import targets must be regular private files.'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  await fs.writeFile(target, Object.entries(configuration).map(([key, value]) => key + '=' + value).join('\n') + '\n', { mode: 0o600 });
}
console.log('Prepared private console.env and render.env in .local/sdk-integration. Existing database roots were preserved.');
console.log('Import the matching settings into the selected website and signaling deployments. No provider setting was changed.');
