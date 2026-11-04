import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {createPrivateDirectory,assertPrivateTree,readBoundedFile,parseJSON} from './protectedFiles.mjs';
import {createWhatsAppConnection} from './connection.mjs';
import {useEncryptedAuthState} from './authState.mjs';
import {isAdmin} from './adminPolicy.mjs';

export function pairingConfig(env) {
  if (env.RENDER || env.VERCEL || env.NODE_ENV==='production' || env.MUVLK_BOT_DATABASE_URL) throw new Error('Local pairing context required.');
  for(const name of ['MUVLK_BOT_STATE_DIR','MUVLK_BOT_SETTINGS_FILE','WHATSAPP_AUTH_DIR','WHATSAPP_PASSWORD_FILE','MUVLK_BOT_DELIVERY_FILE','MUVLK_BOT_INBOX_FILE']) if(env[name]) throw new Error('Legacy runtime overrides are not permitted for fresh pairing.');
  if (!/^[1-9][0-9]{7,14}$/.test(env.WHATSAPP_BOT_NUMBER||'') || !isAdmin((env.WHATSAPP_ADMIN_NUMBERS||'').split(',')[0],env.WHATSAPP_ADMIN_NUMBERS)) throw new Error('Pinned account and admin allowlist required.');
  if (typeof env.WHATSAPP_STATE_SECRET!=='string' || env.WHATSAPP_STATE_SECRET.length<32) throw new Error('Explicit fresh-session root required.');
  return {botNumber:env.WHATSAPP_BOT_NUMBER,adminNumbers:env.WHATSAPP_ADMIN_NUMBERS,secret:env.WHATSAPP_STATE_SECRET};
}

export async function prepareFreshPairing(directory,env) {
  const config=pairingConfig(env);
  const root=await createPrivateDirectory(directory);
  await createPrivateDirectory(path.join(root,'auth_session'));
  for(const [name,value] of Object.entries({'settings.json':{autoConnect:false,botNumber:config.botNumber,adminNumbers:config.adminNumbers},'event-inbox.json':{},'notification-delivery.json':{}})) {
    await fs.writeFile(path.join(root,name),JSON.stringify(value)+'\n',{flag:'wx',mode:0o600});
  }
  await assertPrivateTree(root);
  return {prepared:true,authRegistered:false,whatsappConnected:false};
}

// A local operator session only: no HTTP listener, website bridge, inbox handler,
// outbox polling, send method, or automatic relink/archive of an existing session.
export async function createPairingOnlySession(directory,env,{factory=createWhatsAppConnection,showQR}={}) {
  const config=pairingConfig(env);
  if(env.MUVLK_BOT_PAIRING_APPROVED!=='1' || typeof showQR!=='function') throw new Error('Explicit live pairing approval required.');
  await assertPrivateTree(directory);
  const expected=['auth_session','event-inbox.json','notification-delivery.json','settings.json'];
  if(JSON.stringify((await fs.readdir(directory)).sort())!==JSON.stringify(expected)) throw new Error('Only a fresh state directory is permitted.');
  const settings=parseJSON(await readBoundedFile(path.join(directory,'settings.json')));
  if(settings.autoConnect!==false || settings.botNumber!==config.botNumber || settings.adminNumbers!==config.adminNumbers) throw new Error('Fresh local settings mismatch.');
  // An existing auth tree is never reused or reset by this fresh-pairing command.
  if((await fs.readdir(path.join(directory,'auth_session'))).length) throw new Error('Existing auth must be preserved and reviewed separately.');
  for(const name of ['event-inbox.json','notification-delivery.json']) {
    const value=parseJSON(await readBoundedFile(path.join(directory,name)));
    if(!value || Array.isArray(value) || typeof value!=='object' || Object.keys(value).length) throw new Error('Existing history must be preserved.');
  }
  const lock=await fs.open(path.join(directory,'.bot-instance.lock'),'wx',0o600);
  let connection,closed=false;
  const getKey=()=>Buffer.from(crypto.hkdfSync('sha256',Buffer.from(config.secret),Buffer.from('muvlk-server-v1'),Buffer.from('whatsapp-auth'),32));
  try {
    const {default:pino}=await import('pino');
    connection=factory({authDir:path.join(directory,'auth_session'),logger:pino({level:'silent'}),
      loadAuth:directory=>useEncryptedAuthState(directory,getKey),
      onConnected:async client=>{
        const number=client.user?.id?.split('@')[0]?.split(':')[0];
        if(number!==config.botNumber)throw new Error('Paired account mismatch.');
        return number;
      },
      onMessages:async()=>{},
      renderQR:showQR,
      archiveAuth:async()=>{throw new Error('Fresh pairing cannot archive or replace state.');},
    });
    return {connect:()=>connection.connect(),status:()=>({connected:connection.status().connected}),
      async stop(){
        if(closed)return;closed=true;connection.disconnect();
        try {await connection.drain();await lock.close();await fs.unlink(path.join(directory,'.bot-instance.lock'));}
        catch(error){await lock.close().catch(()=>{});throw error;}
      }};
  }catch(error){await lock.close();await fs.unlink(path.join(directory,'.bot-instance.lock'));throw error;}
}
