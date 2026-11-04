import {createEncryptedBotBackup,restoreEncryptedBotBackup} from './encryptedBackup.mjs';
import {privateOperatorPath} from './operatorPaths.mjs';
try {
  const [command,source,destination]=process.argv.slice(2);
  if(process.env.RENDER||process.env.VERCEL||process.argv.length!==5||!['create','restore'].includes(command))throw new Error();
  await privateOperatorPath(source);await privateOperatorPath(destination);
  const operation=command==='create'?createEncryptedBotBackup:restoreEncryptedBotBackup;
  console.log(JSON.stringify(await operation(source,destination,process.env.WHATSAPP_STATE_SECRET,process.env.MUVLK_BOT_BACKUP_KEY)));
}catch{
  console.error('Encrypted bot backup operation refused. Check offline complete state, separate keys, private paths and empty destination.');process.exitCode=1;
}
