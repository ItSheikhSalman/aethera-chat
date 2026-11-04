// Operator tool; never called by the Render worker. No public pairing endpoint.
import fs from 'node:fs/promises';
import path from 'node:path';
import QRCode from 'qrcode';
import {assertPrivateTree} from './protectedFiles.mjs';
import {prepareFreshPairing,createPairingOnlySession} from './pairingOnly.mjs';
import {stateManifest} from './stateRecovery.mjs';
import {privateOperatorPath,disjointPaths} from './operatorPaths.mjs';

let session,qrFile,stopRequested=false,qrWrites=Promise.resolve();
try {
  const [command,directory,qrDirectory]=process.argv.slice(2);
  await privateOperatorPath(directory);
  if(command==='prepare' && process.argv.length===4) console.log(JSON.stringify(await prepareFreshPairing(directory,process.env)));
  else if(command==='connect' && path.isAbsolute(qrDirectory||'') && process.argv.length===5) {
    await privateOperatorPath(qrDirectory);
    await assertPrivateTree(qrDirectory);
    if(!disjointPaths(qrDirectory,directory))throw new Error();
    // Require a new, empty, protected QR directory; never overwrite a prior QR.
    if((await fs.readdir(qrDirectory)).length)throw new Error();
    let revision=0;
    session=await createPairingOnlySession(directory,process.env,{showQR:value=>qrWrites=qrWrites.then(async()=>{
      if(stopRequested)return '';
      const next=path.join(qrDirectory,'pairing-'+(++revision)+'.png');
      const image=await QRCode.toBuffer(value,{width:320,margin:2});
      await fs.writeFile(next,image,{flag:'wx',mode:0o600});
      if(qrFile)await fs.unlink(qrFile);qrFile=next;
      console.log('Private QR updated in the selected protected QR directory.');
      return '';
    })});
    for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{stopRequested=true;});
    session.connect();
    const deadline=Date.now()+300000;
    while(!stopRequested && !session.status().connected && Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,250));
    const connected=session.status().connected;
    await session.stop();session=null;
    if(!connected)throw new Error();
    await stateManifest(directory,process.env.WHATSAPP_STATE_SECRET,{profile:'large-session-v1'});
    console.log(JSON.stringify({paired:true,accountMatched:true,sessionStopped:true,applicationMessagesSent:0,imported:false}));
  }else throw new Error();
}catch{
  console.error('Private pairing refused or incomplete. Preserve the state and review the approved account, paths and root.');process.exitCode=1;
}finally{stopRequested=true;await session?.stop().catch(()=>{});await qrWrites.catch(()=>{});if(qrFile)await fs.unlink(qrFile).catch(()=>{});}
