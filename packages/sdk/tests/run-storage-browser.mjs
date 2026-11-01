import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
for (const file of ['vault-browser.mjs', 'storage-browser.mjs', 'security-storage-browser.mjs', 'hybrid-browser.mjs', 'example-browser.mjs']) {
  const child = spawn(process.execPath, [path.join(root, 'tests', file)], { cwd: root, stdio: 'inherit', windowsHide: true });
  const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve); });
  if (code !== 0) process.exit(code || 1);
}
