import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { build } from '../../sdk/node_modules/esbuild/lib/main.js';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sdk = path.resolve(root, '../sdk/dist/browser.js');
process.chdir(root);
// Consume the explicit, previously built SDK; do not rewrite shared SDK output.
execFileSync(process.execPath, ['../sdk/node_modules/typescript/bin/tsc', '-p', 'tsconfig.json'], { stdio: 'inherit' });
execFileSync(process.execPath, ['../sdk/node_modules/typescript/bin/tsc', '-p', 'tsconfig.server.json'], { stdio: 'inherit' });
await build({ entryPoints: ['src/parent.ts'], outfile: 'dist/parent.js', bundle: true, format: 'esm', platform: 'browser', target: 'es2022' });
await build({ entryPoints: ['src/frame.ts'], outfile: 'dist/frame.js', bundle: true, format: 'esm', platform: 'browser', target: 'es2022', external: ['@muvlk/sdk'] });
await fs.copyFile(sdk, 'dist/sdk.js');
// A static local import is compatible with a Trusted Types policy allowing none.
const frame = await fs.readFile('dist/frame.js', 'utf8');
await fs.writeFile('dist/frame.js', frame.replaceAll('"@muvlk/sdk"', '"/assets/sdk.js"'));
const artifacts = {};
for (const file of ['parent.js', 'frame.js', 'sdk.js']) {
  const bytes = await fs.readFile('dist/' + file);
  artifacts[file] = { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
}
await fs.writeFile('dist/manifest.json', JSON.stringify({ version: 1, sdkSource: '../sdk/dist/browser.js', artifacts }, null, 2));
console.log('Isolated interface declarations and browser artifacts built; SDK digest recorded.');
