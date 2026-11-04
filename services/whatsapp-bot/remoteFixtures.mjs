// Synthetic-only fixtures. No files, remote connections or WhatsApp sockets.
import crypto from 'node:crypto';
import { BufferJSON, initAuthCreds } from '@whiskeysockets/baileys';
import { remoteCodec } from './remoteCodec.mjs';
export function fixture(secret = crypto.randomBytes(32).toString('hex')) {
  const key = Buffer.from(crypto.hkdfSync('sha256',Buffer.from(secret),Buffer.from('muvlk-server-v1'),Buffer.from('whatsapp-auth'),32));
  const creds = initAuthCreds(); creds.registered = true;
  const nonce = crypto.randomBytes(12), cipher = crypto.createCipheriv('aes-256-gcm',key,nonce);
  cipher.setAAD(Buffer.from('muvlk-wa-auth-v1:creds.json'));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(creds,BufferJSON.replacer)),cipher.final()]); key.fill(0);
  const docs = {
    'settings.json':{autoConnect:true,botNumber:'12025550101',adminNumbers:'12025550102'},
    'event-inbox.json':{},'notification-delivery.json':{},
    'auth_session/creds.json':{format:'muvlk-wa-auth-v1',nonce:nonce.toString('base64'),tag:cipher.getAuthTag().toString('base64'),ciphertext:ciphertext.toString('base64')},
  };
  const codec = remoteCodec(secret);
  const records = Object.entries(docs).map(([name,value])=>codec.seal(name,value,1)); codec.close();
  return {secret,docs,records,env:{NODE_ENV:'test',MUVLK_BOT_STORAGE_POLICY:'supabase-postgres-v1',MUVLK_BILLING_DURABILITY_CONFIRMED:'1',
    WHATSAPP_STATE_SECRET:secret,WHATSAPP_BRIDGE_SECRET:'synthetic-bridge-'.repeat(4),MUVLK_API_URL:'https://example.test',
    WHATSAPP_BOT_NUMBER:'12025550101',WHATSAPP_ADMIN_NUMBERS:'12025550102'}};
}
export function memoryDatabase(rows) {
  const database = {rows:new Map(rows.map(r=>[r.id,structuredClone(r)])),lease:null,failPut:null};
  const own = token=>{if (!token || database.lease!==token)throw new Error('lease denied');};
  database.backend = ()=>({
    async claim(token) {if (database.lease)throw new Error('occupied');database.lease=token;},
    async probe(token) {own(token);},
    async page(token,after) {own(token);return [...database.rows.values()].filter(r=>r.id>after).sort((a,b)=>a.id.localeCompare(b.id)).slice(0,64).map(r=>structuredClone(r));},
    async put(token,record,expected) {
      own(token);if ((database.rows.get(record.id)?.revision||0)!==expected)throw new Error('CAS');
      if (database.failPut==='before')throw new Error('synthetic unavailable');
      database.rows.set(record.id,structuredClone(record));
      if (database.failPut==='after')throw new Error('synthetic commit response lost');
    },
    async release(token) {own(token);database.lease=null;},
    async close() {},
  });
  return database;
}
