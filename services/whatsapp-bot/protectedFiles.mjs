import fs from 'node:fs/promises';
import constants from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
async function windowsPermissions(directory, action) {
  await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', fileURLToPath(new URL('./protectedFiles.ps1', import.meta.url)), '-Action', action, '-Directory', directory], { windowsHide: true, timeout: 180000, maxBuffer: 4096 });
}

export async function plainDirectory(directory) {
  const absolute = path.resolve(directory);
  let cursor = path.parse(absolute).root;
  for (const part of absolute.slice(cursor.length).split(path.sep).filter(Boolean)) {
    cursor = path.join(cursor, part);
    const stat = await fs.lstat(cursor);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('A directory without linked path components is required.');
  }
  return absolute;
}

// Only a newly created empty directory may have its permissions changed.
export async function createPrivateDirectory(directory) {
  const absolute = path.resolve(directory);
  await plainDirectory(path.dirname(absolute));
  await fs.mkdir(absolute, { mode: 0o700 });
  if (process.platform === 'win32') await windowsPermissions(absolute, 'protect-new');
  return absolute;
}

export async function assertPrivateTree(directory) {
  const root = await plainDirectory(directory);
  if (process.platform === 'win32') return windowsPermissions(root, 'check');
  let count = 0;
  async function visit(file) {
    if (++count > 20000) throw new Error('Protected tree exceeds its bound.');
    const stat = await fs.lstat(file);
    if (stat.isSymbolicLink() || (stat.mode & 0o077) || (typeof process.getuid === 'function' && stat.uid !== process.getuid())) throw new Error('Private owner-only state is required.');
    if (stat.isDirectory()) {
      for await (const entry of await fs.opendir(file)) await visit(path.join(file, entry.name));
    } else if (!stat.isFile() || stat.nlink !== 1) throw new Error('Regular unlinked state files are required.');
  }
  await visit(root);
}

export async function readBoundedFile(file, maxBytes = 2 * 1024 * 1024) {
  const before = await fs.lstat(file);
  if (!before.isFile() || before.isSymbolicLink() || before.nlink !== 1 || before.size > maxBytes) throw new Error('Invalid or oversized state file.');
  const handle = await fs.open(file, constants.constants.O_RDONLY | (constants.constants.O_NOFOLLOW || 0));
  try {
    const opened = await handle.stat();
    if (opened.ino !== before.ino || opened.dev !== before.dev || opened.size !== before.size) throw new Error('State file changed during inspection.');
    const bytes = Buffer.alloc(before.size + 1);
    let length = 0;
    for (;;) {
      const { bytesRead } = await handle.read(bytes, length, bytes.length - length, null);
      if (!bytesRead) break;
      length += bytesRead;
      if (length > before.size) throw new Error('State file grew during inspection.');
    }
    const after = await handle.stat(), current = await fs.lstat(file);
    if (length !== before.size || after.size !== before.size || after.mtimeMs !== before.mtimeMs || after.ctimeMs !== before.ctimeMs || current.ino !== before.ino || current.dev !== before.dev || current.isSymbolicLink()) throw new Error('State file changed during inspection.');
    return bytes.subarray(0, length);
  } finally { await handle.close(); }
}

export function parseJSON(bytes) {
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}
