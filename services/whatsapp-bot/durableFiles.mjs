import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import syncFS from 'node:fs';

export function writeDurableJSONSync(file, value) {
  syncFS.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const temporary = file + '.' + randomUUID() + '.tmp';
  let fd;
  try {
    fd = syncFS.openSync(temporary, 'wx', 0o600);
    syncFS.writeFileSync(fd, JSON.stringify(value)); syncFS.fsyncSync(fd);
    syncFS.closeSync(fd); fd = undefined;
    syncFS.renameSync(temporary, file);
    if (process.platform !== 'win32') {
      fd = syncFS.openSync(path.dirname(file), 'r'); syncFS.fsyncSync(fd);
    }
  } finally {
    if (fd !== undefined) syncFS.closeSync(fd);
    try { syncFS.unlinkSync(temporary); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
}

export async function writeDurableJSON(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const temporary = file + '.' + randomUUID() + '.tmp';
  let handle;
  try {
    handle = await fs.open(temporary, 'wx', 0o600);
    await handle.writeFile(JSON.stringify(value));
    await handle.sync();
    await handle.close(); handle = null;
    await fs.rename(temporary, file);
    if (process.platform !== 'win32') {
      const directory = await fs.open(path.dirname(file), 'r');
      try { await directory.sync(); } finally { await directory.close(); }
    }
  } finally {
    await handle?.close();
    await fs.unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error; });
  }
}
