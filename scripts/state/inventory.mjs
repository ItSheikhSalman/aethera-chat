import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { STATE_DEFAULTS, validateState } from '../../src/lib/server/stateSchema.js';
import { readBoundedFile, plainDirectory, parseJSON } from '../../services/whatsapp-bot/protectedFiles.mjs';

const names=Object.keys(STATE_DEFAULTS).sort();
const pathVariables=['MUVLK_DATA_DIR','MUVLK_BOT_STATE_DIR','WHATSAPP_AUTH_DIR','MUVLK_BOT_SETTINGS_FILE','MUVLK_BOT_INBOX_FILE','MUVLK_BOT_DELIVERY_FILE','WHATSAPP_PASSWORD_FILE'];
export async function configuredLocations(root,env=process.env) {
  root=path.resolve(root);
  const defaults={MUVLK_DATA_DIR:'data',WHATSAPP_AUTH_DIR:'services/whatsapp-bot/auth_session',MUVLK_BOT_SETTINGS_FILE:'services/whatsapp-bot/settings.json',MUVLK_BOT_INBOX_FILE:'services/whatsapp-bot/event-inbox.json',MUVLK_BOT_DELIVERY_FILE:'services/whatsapp-bot/notification-delivery.json',WHATSAPP_PASSWORD_FILE:'services/whatsapp-bot/admin-password.txt'};
  const settings=Object.entries(defaults).map(([name,value])=>({source:'source-default',name,path:path.join(root,value)}));
  const unresolved=[];
  const databaseConfigurationSources=env.MUVLK_STATE_DATABASE_URL?['operator-environment']:[];
  for(const name of pathVariables) if(env[name]) settings.push({source:'operator-environment',name,path:path.resolve(root,env[name])});
  for(const filename of ['.env','.env.local','.env.production','.env.production.local','services/whatsapp-bot/.env','services/signaling-server/.env']) {
    let text;
    try{text=(await readBoundedFile(path.join(root,filename),1024*1024)).toString('utf8');}catch(error){if(error.code==='ENOENT')continue;throw error;}
    for(const line of text.split(/\r?\n/)) {
      const match=line.match(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
      if(match?.[1]==='MUVLK_STATE_DATABASE_URL' && match[2])databaseConfigurationSources.push(filename);
      if(!match || !pathVariables.includes(match[1]))continue;
      let value=match[2]; if((value.startsWith('"')&&value.endsWith('"'))||(value.startsWith("'")&&value.endsWith("'")))value=value.slice(1,-1);
      if(/[$#]|[a-z]+:\/\//i.test(value)){unresolved.push({source:filename,name:match[1],reason:'Requires operator resolution; value omitted'});continue;}
      if(value && !/[\r\n\0]/.test(value))settings.push({source:filename,name:match[1],path:path.resolve(root,value)});
    }
  }
  return {locations:settings,unresolved,databaseConfigurationSources,databaseConfigured:databaseConfigurationSources.length>0,databaseConnected:false,productionAuthority:'UNESTABLISHED',stagingEnvironmentRead:false,precedence:'Candidates only; actual deployed environment and working directory determine the writer'};
}
export async function inventoryRecords(directory,{authenticate=false,authorizedDecryption=false}={}) {
  if(authenticate && (!authorizedDecryption || typeof process.env.MUVLK_STORAGE_SECRET!=='string' || process.env.MUVLK_STORAGE_SECRET.length<32))throw Error('Explicit authorized decryption and a supplied storage root are required.');
  const root=await plainDirectory(directory),records=[],available=[];
  for(const name of names){
    const file=path.join(root,name+'.json');
    try{
      const bytes=await readBoundedFile(file,16*1024*1024),record=parseJSON(bytes);
      const result={name,present:true,bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex'),format:record?.format==='muvlk-store-v1'?'muvlk-store-v1':'UNRECOGNIZED',revision:null,cryptographicIntegrity:'NOT_CHECKED'};
      if(authenticate){
        const {openStore}=await import('../../src/lib/server/storeEnvelope.js');validateState(name,openStore(name,record));result.cryptographicIntegrity='VERIFIED';available.push({name,revision:'1',envelope:record});
      }
      records.push(result);
    }catch(error){if(error.code!=='ENOENT')throw error;records.push({name,present:false,cryptographicIntegrity:'NOT_CHECKED'});}
  }
  let reconciliation='INCOMPLETE';
  if(authenticate && available.length===names.length){const {reconcileRecords}=await import('./reconcile.mjs');reconciliation={status:'VERIFIED',counts:reconcileRecords(available)};}
  return {directory:root,readOnly:true,productionAuthority:'UNESTABLISHED',revisionAuthority:'File stores do not have database revision counters',decryptionPerformed:authenticate,records,missing:records.filter(record=>!record.present).map(record=>record.name),reconciliation};
}
async function main(){
  const args=process.argv.slice(2),option=name=>{const i=args.indexOf('--'+name);return i<0?undefined:args[i+1];};
  const root=option('root')||process.cwd(),configured=await configuredLocations(root);
  const locations=option('directory')?[path.resolve(option('directory'))]:[...new Set(configured.locations.filter(location=>location.name==='MUVLK_DATA_DIR').map(location=>location.path))];
  const inventories=[];
  for(const directory of locations){try{inventories.push(await inventoryRecords(directory,{authenticate:args.includes('--authenticate'),authorizedDecryption:args.includes('--authorized-decryption')}));}catch(error){if(error.code==='ENOENT')inventories.push({directory,missingDirectory:true,productionAuthority:'UNESTABLISHED'});else throw error;}}
  const result={...configured,inventories};
  if(option('output'))await fs.writeFile(option('output'),JSON.stringify(result,null,2),{flag:'wx',mode:0o600});
  console.log(JSON.stringify(result,null,2));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(()=>{console.error('Inventory refused. Check explicit paths, safe files and authorized key access. No record values are logged.');process.exitCode=1;});
