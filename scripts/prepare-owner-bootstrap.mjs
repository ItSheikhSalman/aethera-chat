import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createPrivateDirectory, assertPrivateTree } from '../services/whatsapp-bot/protectedFiles.mjs';

try {
  if(process.env.RENDER||process.env.VERCEL||process.argv.length!==3)throw new Error();
  const directory=await createPrivateDirectory(process.argv[2]),token=crypto.randomBytes(32).toString('base64url');
  const configuration={MUVLK_OWNER_BOOTSTRAP_SHA256:crypto.createHash('sha256').update(token).digest('hex'),MUVLK_OWNER_BOOTSTRAP_EXPIRES_AT:String(Date.now()+15*60000)};
  for(const [name,contents]of Object.entries({'owner-activation-token.txt':token+'\n','website-bootstrap.json':JSON.stringify(configuration,null,2)+'\n'})) {
    const handle=await fs.open(path.join(directory,name),'wx',0o600);
    try{await handle.writeFile(contents);await handle.sync();}finally{await handle.close();}
  }
  await assertPrivateTree(directory);
  console.log(JSON.stringify({prepared:true,expiresInMinutes:15,privateValuesLogged:false}));
}catch{console.error(JSON.stringify({prepared:false,category:'OWNER_BOOTSTRAP_PREPARATION_REFUSED',privateValuesLogged:false}));process.exitCode=1;}
