import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const manifest = JSON.parse(await fs.readFile(path.join(root, 'public/downloads/sdk.json'), 'utf8'));
const expected = ['@muvlk/sdk', '@muvlk/storage-server'];
assert.deepEqual(manifest.packages.map(item => item.name).sort(), expected);
const archives = [];
for (const item of manifest.packages) {
  assert.match(item.url, /^\/downloads\/muvlk-(sdk|storage-server)-[0-9.]+\.tgz$/);
  const archive = path.join(root, 'public', item.url.slice(1));
  const bytes = await fs.readFile(archive);
  assert.equal(bytes.length, item.bytes);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), item.sha256);
  archives.push(archive);
}
await fs.mkdir(path.join(root, '.local'), { recursive: true });
const fixture = await fs.mkdtemp(path.join(root, '.local/package-check-'));
const env = Object.fromEntries(['PATH', 'Path', 'SystemRoot', 'WINDIR', 'COMSPEC', 'PATHEXT', 'TEMP', 'TMP',
  'npm_config_cache'].filter(key => process.env[key]).map(key => [key, process.env[key]]));
const npm = process.env.npm_execpath || path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js');
env.HOME = fixture;
function run(args) {
  const result = spawnSync(process.execPath, args, { cwd: fixture, env, windowsHide: true,
    stdio: 'inherit', timeout: 120000 });
  if (result.error || result.status !== 0) throw new Error('Standalone package validation failed; no successful install is claimed.');
}
await fs.writeFile(path.join(fixture, 'package.json'), JSON.stringify({ name: 'muvlk-install-fixture', private: true, type: 'module' }));
// Use the dependency cache populated by SDK installation; no lifecycle scripts or network.
run([npm, 'install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund', '--package-lock=false', ...archives]);
await fs.writeFile(path.join(fixture, 'smoke.mjs'), `
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomBytes } from 'node:crypto';
import { DeviceIdentity, MuvlkClient, HttpEncryptedStorageAdapter } from '@muvlk/sdk';
import { MuvlkServer } from '@muvlk/sdk/server';
import { CursorCodec, PostgresEncryptedStorage, MongoEncryptedStorage, EncryptedStorageService } from '@muvlk/storage-server';
const modules = pathToFileURL(path.join(process.cwd(), 'node_modules') + path.sep).href;
for (const name of ['@muvlk/sdk', '@muvlk/sdk/server', '@muvlk/storage-server', 'libsodium-wrappers']) {
  assert(import.meta.resolve(name).startsWith(modules), 'Runtime dependency escaped the fresh installation: ' + name);
}
for (const value of [DeviceIdentity, MuvlkClient, HttpEncryptedStorageAdapter, PostgresEncryptedStorage, MongoEncryptedStorage, EncryptedStorageService]) assert.equal(typeof value, 'function');
const key = 'muvlk_sk_' + randomBytes(32).toString('hex');
const control = new MuvlkServer({ appId: 'install-fixture', apiKey: key, request: async (url, options) => {
  assert.equal(options.headers.Authorization, 'Bearer ' + key);
  assert.equal(options.redirect, 'error');
  return Response.json({ success: true, data: { appId: 'install-fixture', sessionId: 'A'.repeat(43), devices: [] } });
} });
assert.equal((await control.createSession()).appId, 'install-fixture');
const cursors = new CursorCodec({ currentKeyId: 'fixture', keys: { fixture: randomBytes(32).toString('base64url') } });
const scope = { version: 1, appId: 'app', accountId: 'account', conversationId: 'conversation', deviceId: 'device' };
assert.equal(cursors.decode(cursors.encode(scope, 'older', 42), scope, 'older'), 42);
console.log('Standalone SDK/backend/storage imports, credential flow and cursor round trip passed.');
`);
run(['smoke.mjs']);
await fs.writeFile(path.join(fixture, 'types.ts'), `
import { MuvlkServer, MuvlkControlError } from '@muvlk/sdk/server';
import type { ClientOptions } from '@muvlk/sdk';
import type { TrustedStorageAccess, DatabaseEncryptedStorage } from '@muvlk/storage-server';
export type Integration = { browser: ClientOptions; storage: TrustedStorageAccess; database: DatabaseEncryptedStorage };
export const server = new MuvlkServer({ appId: 'fixture', apiKey: 'muvlk_sk_' + 'a'.repeat(64) });
export const error = new MuvlkControlError('fixture', 'Fixture');
`);
run([path.join(root, 'packages/sdk/node_modules/typescript/bin/tsc'), '--noEmit', '--strict',
  '--target', 'ES2022', '--module', 'ESNext', '--moduleResolution', 'Bundler', '--lib', 'ES2022,DOM,DOM.Iterable', 'types.ts']);
console.log('Installed package checksums, runtime exports and TypeScript declarations passed.');
