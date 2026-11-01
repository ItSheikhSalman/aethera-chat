import { verifyRestoredState } from '../services/whatsapp-bot/stateGuard.mjs';
const [source, restored] = process.argv.slice(2);
if (!source || !restored) throw new Error('Usage: node scripts/verify-bot-restore.mjs SOURCE_BACKUP RESTORED_VOLUME_DIRECTORY');
try { console.log(JSON.stringify(await verifyRestoredState(source, restored, process.env.WHATSAPP_STATE_SECRET))); }
catch { console.error('Bot restore verification failed. Check private permissions, matching encrypted backups, completed pairing and the existing state secret.'); process.exitCode = 1; }
