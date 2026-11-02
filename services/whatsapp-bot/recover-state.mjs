import { inspectBotMetadata, restoreBotState, verifyRestoredState } from './stateRecovery.mjs';

const [command, ...args] = process.argv.slice(2);
const option = name => { const index = args.indexOf('--' + name); return index < 0 ? undefined : args[index + 1]; };
try {
  const options = { profile: option('profile') || 'standard', sourceLayout: option('source-layout') || 'state-only', quiesced: args.includes('--quiesced'), allowUnprotectedSource: args.includes('--allow-unprotected-source') };
  let result;
  if (command === 'inspect') {
    const metadata = await inspectBotMetadata(option('source'),options);
    result = { metadataOnly:true, cryptographicIntegrity:'NOT_CHECKED', profile:metadata.profile, authFiles:metadata.authFiles, totalBytes:metadata.totalBytes, inboxPresent:metadata.inboxPresent };
  } else if (command === 'restore') result = await restoreBotState(option('source'),option('destination'),process.env.WHATSAPP_STATE_SECRET,options);
  else if (command === 'verify-copies' && options.quiesced) result = await verifyRestoredState(option('source'),option('destination'),process.env.WHATSAPP_STATE_SECRET,options);
  else throw new Error('Invalid operation');
  console.log(JSON.stringify(result));
} catch {
  console.error('Bot recovery refused. Check offline source, bounded profile, paths, permissions, existing key and empty destination. No state or credentials are logged.');
  process.exitCode = 1;
}
