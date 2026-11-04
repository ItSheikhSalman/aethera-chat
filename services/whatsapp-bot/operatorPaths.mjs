import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const repository=path.resolve(fileURLToPath(new URL('../../',import.meta.url)));
const normalized=value=>path.resolve(value).toLowerCase();
export function disjointPaths(left,right) {
  const a=normalized(left),b=normalized(right);
  return a!==b && !a.startsWith(b+path.sep) && !b.startsWith(a+path.sep);
}

// Reject source checkouts and their ancestors before creating sensitive files.
// The protected-files helpers independently reject symlink/junction components.
export async function privateOperatorPath(value) {
  if(typeof value!=='string' || !path.isAbsolute(value) || !disjointPaths(value,repository)) throw new Error('Private path outside source required.');
  let cursor=path.resolve(value);
  for(;;) {
    try {await fs.lstat(path.join(cursor,'.git'));throw new Error('Private path cannot be inside a Git checkout.');}
    catch(error) {if(!['ENOENT','ENOTDIR'].includes(error.code))throw error;}
    const parent=path.dirname(cursor);if(parent===cursor)break;cursor=parent;
  }
  return path.resolve(value);
}
