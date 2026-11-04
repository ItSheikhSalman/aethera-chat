// Deliberate offline preparation/import or storage-only verification; never pairs.
import { prepareRemoteImport } from './remoteImport.mjs';
import { botDatabaseOptions, postgresBackend } from './remoteStore.mjs';
import { acquireRemoteBotState } from './remoteState.mjs';
let backend, state;
try {
  const [command, ...args] = process.argv.slice(2);
  if (command === 'prepare' || command === 'import') {
    if (args.length !== 2 || args[0] !== '--source' || !process.env.WHATSAPP_STATE_SECRET) throw new Error();
    const prepared = await prepareRemoteImport(args[1],process.env.WHATSAPP_STATE_SECRET);
    if (command === 'import') {
      if (process.env.MUVLK_BOT_REMOTE_IMPORT_APPROVED !== '1') throw new Error();
      const {default:pg} = await import('pg');
      backend = postgresBackend(new pg.Pool(botDatabaseOptions(process.env,{importer:true})));
      await backend.seed(prepared.records);
    }
    console.log(JSON.stringify({operation:command,records:prepared.records.length,encryptedBytes:prepared.totalBytes,whatsappConnected:false}));
  } else if (command === 'verify' && args.length === 0 && process.env.MUVLK_BOT_REMOTE_VERIFY_APPROVED === '1') {
    state = await acquireRemoteBotState(process.env);
    if (!await state.probe()) throw new Error();
    await state.release(); state = null;
    console.log(JSON.stringify({verified:true,whatsappConnected:false}));
  } else throw new Error();
} catch {
  console.error('Private bot state operation refused. Review approved source, credentials, permissions and lease; no private values logged.');
  process.exitCode = 1;
} finally { await state?.abandon().catch(()=>{}); await backend?.close().catch(()=>{}); }
