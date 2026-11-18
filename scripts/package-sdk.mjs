import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const sdk = path.join(root, 'packages/sdk'), storage = path.join(root, 'packages/storage-server');
const destination = path.join(root, 'public/downloads');
const stagingRoot = path.join(root, '.local');
await fs.mkdir(stagingRoot, { recursive: true });
const staging = await fs.mkdtemp(path.join(stagingRoot, 'sdk-pack-'));
const npm = process.env.npm_execpath || path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js');
const env = Object.fromEntries(['PATH', 'Path', 'SystemRoot', 'WINDIR', 'COMSPEC', 'PATHEXT', 'TEMP', 'TMP',
  'HOME', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA', 'npm_config_cache'].filter(key => process.env[key]).map(key => [key, process.env[key]]));
env.NEXT_TELEMETRY_DISABLED = '1';
function npmRun(args, capture = false) {
  const result = spawnSync(process.execPath, [npm, ...args], { cwd: root, env, windowsHide: true,
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit', encoding: 'utf8', timeout: 300000, maxBuffer: 1048576 });
  if (result.status !== 0 || result.error) throw new Error('SDK packaging failed. Check the local dependency/build step; no credentials were included.');
  return result.stdout;
}
await fs.access(npm);
try { await fs.access(path.join(sdk, 'node_modules/esbuild/lib/main.js')); }
catch {
  if (!process.argv.includes('--install')) throw new Error('Install SDK build dependencies with npm --prefix packages/sdk ci first.');
  npmRun(['--prefix', sdk, 'ci', '--ignore-scripts', '--no-audit', '--no-fund']);
}
npmRun(['--prefix', sdk, 'run', 'build']);
const { build } = await import(pathToFileURL(path.join(sdk, 'node_modules/esbuild/lib/main.js')).href);
await fs.mkdir(path.join(storage, 'dist'), { recursive: true });
const storageBuild = await build({ absWorkingDir: root, entryPoints: [path.join(storage, 'src/index.mjs')],
  outfile: path.join(storage, 'dist/index.js'), bundle: true, format: 'esm', platform: 'node', target: 'node22',
  external: ['libsodium-wrappers'], nodePaths: [path.join(sdk, 'node_modules')], legalComments: 'eof', metafile: true });
if (Object.values(storageBuild.metafile.outputs).some(output => output.imports.some(item => !item.path.startsWith('node:') && item.path !== 'libsodium-wrappers'))) throw new Error('Unexpected external storage runtime dependency.');
const declarations = (await fs.readFile(path.join(storage, 'src/index.d.ts'), 'utf8'))
  .replace("'../../sdk/dist/types/index.js'", "'@muvlk/sdk'");
await fs.writeFile(path.join(storage, 'dist/index.d.ts'), declarations);
const packages = [];
for (const directory of [sdk, storage]) {
  const metadata = JSON.parse(await fs.readFile(path.join(directory, 'package.json'), 'utf8'));
  const [packed] = JSON.parse(npmRun(['--prefix', directory, 'pack', directory, '--ignore-scripts', '--json', '--pack-destination', staging], true));
  if (!packed || path.basename(packed.filename) !== packed.filename || !/^muvlk-(sdk|storage-server)-[0-9.]+\.tgz$/.test(packed.filename) ||
      !Array.isArray(packed.files) || packed.files.some(file => !/^(dist\/[A-Za-z0-9_./-]+\.(?:js|mjs|map|ts)|docs\/[A-Za-z0-9_./-]+\.md|server\/control\.(?:mjs|d\.ts)|README\.md|package\.json)$/.test(file.path) || file.path.split('/').includes('..'))) throw new Error('Unexpected SDK package contents.');
  const required = directory === sdk ? ['dist/index.js', 'dist/browser.js', 'dist/media-worker.js', 'dist/types/index.d.ts', 'server/control.mjs', 'server/control.d.ts'] : ['dist/index.js', 'dist/index.d.ts'];
  if (required.some(file => !packed.files.some(entry => entry.path === file))) throw new Error('SDK package is missing a required entry point.');
  const bytes = await fs.readFile(path.join(staging, packed.filename));
  packages.push({ name: metadata.name, version: metadata.version, url: '/downloads/' + packed.filename,
    sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length });
}
const revision = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, env, windowsHide: true, encoding: 'utf8', timeout: 5000 });
const status = spawnSync('git', ['status', '--porcelain', '--untracked-files=normal'], { cwd: root, env, windowsHide: true, encoding: 'utf8', timeout: 5000 });
await fs.writeFile(path.join(staging, 'sdk.json'), JSON.stringify({ sourceCommit: /^[a-f0-9]{40}$/.test(revision.stdout?.trim() || '') ? revision.stdout.trim() : null,
  sourceDirty: status.status === 0 ? Boolean(status.stdout.trim()) : null, packages }, null, 2) + '\n');
const docs = spawnSync(process.execPath, [path.join(root, 'scripts/generate-developer-docs.mjs')], { cwd: root, env, windowsHide: true, stdio: 'inherit', timeout: 30000 });
if (docs.status !== 0 || docs.error) throw new Error('SDK documentation generation failed.');
await fs.mkdir(destination, { recursive: true });
for (const name of [...packages.map(item => path.basename(item.url)), 'sdk.json']) {
  await fs.copyFile(path.join(staging, name), path.join(destination, name));
  await fs.unlink(path.join(staging, name));
}
await fs.rmdir(staging);
console.log('Built SDK and encrypted database adapter downloads with SHA-256 checksums.');
