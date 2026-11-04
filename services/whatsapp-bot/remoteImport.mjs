import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { stateManifest } from './stateRecovery.mjs';
import { readBoundedFile } from './protectedFiles.mjs';
import { remoteCodec, REMOTE_LIMITS, BotStorageUnavailable } from './remoteCodec.mjs';

// Offline source only. No archive extraction, implicit initialization or key changes.
export async function prepareRemoteImport(source, secret) {
  const codec = remoteCodec(secret);
  try {
    const original = await stateManifest(source,secret,{profile:'large-session-v1'});
    const records = []; let totalBytes = 0;
    for (const file of original.files) {
      if (file.relative === 'admin-password.txt') continue;
      const bytes = await readBoundedFile(path.join(original.root,file.relative));
      if (crypto.createHash('sha256').update(bytes).digest('hex') !== original.hashes[file.relative]) throw new Error();
      let value = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
      if (file.relative === 'settings.json') {
        if (value.autoConnect !== true || !/^[1-9][0-9]{7,14}$/.test(value.botNumber || '') || !/^[1-9][0-9]{7,14}(,[1-9][0-9]{7,14})*$/.test(value.adminNumbers || '')) throw new Error();
        // Production secrets remain environment-managed, never embedded in remote settings.
        value = {autoConnect:true,botNumber:value.botNumber,adminNumbers:value.adminNumbers};
      }
      const record = codec.seal(file.relative,value,1);
      totalBytes += record.envelope.length;
      if (totalBytes > REMOTE_LIMITS.totalBytes || records.length >= REMOTE_LIMITS.records) throw new Error();
      records.push(record);
    }
    const after = await stateManifest(source,secret,{profile:'large-session-v1'});
    if (after.digest !== original.digest) throw new Error();
    return {records,totalBytes};
  } catch { throw new BotStorageUnavailable(); }
  finally { codec.close(); }
}
