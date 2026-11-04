import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {stateManifest,validAuthName,RECOVERY_LIMITS} from './stateRecovery.mjs';
import {assertPrivateTree,createPrivateDirectory,readBoundedFile,parseJSON} from './protectedFiles.mjs';

const format='muvlk-bot-backup-v1',maxArchiveBytes=256*1024*1024;
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const keyFor=secret=>{
  if(typeof secret!=='string'||secret.length<32)throw new Error('Independent backup key required.');
  return Buffer.from(crypto.hkdfSync('sha256',Buffer.from(secret),Buffer.from(format),Buffer.from('whole-state-archive'),32));
};
const base64=value=>{
  if(typeof value!=='string')throw new Error('Invalid archive.');
  const bytes=Buffer.from(value,'base64');if(bytes.toString('base64')!==value)throw new Error('Invalid archive.');return bytes;
};

export async function createEncryptedBotBackup(source,destination,pairingRoot,backupKey) {
  if(pairingRoot===backupKey)throw new Error('Backup key must be independent.');
  const relative=path.relative(path.resolve(source),path.resolve(destination));
  if(!relative.startsWith('..'+path.sep)&&!path.isAbsolute(relative))throw new Error('Backup must be outside the source tree.');
  await assertPrivateTree(path.dirname(destination));
  const before=await stateManifest(source,pairingRoot,{profile:'large-session-v1'});
  const files=[];
  for(const file of before.files){
    const bytes=await readBoundedFile(path.join(source,file.relative));
    if(hash(bytes)!==before.hashes[file.relative])throw new Error('Source changed.');
    files.push({name:file.relative,data:bytes.toString('base64')});
  }
  const after=await stateManifest(source,pairingRoot,{profile:'large-session-v1'});
  if(after.digest!==before.digest)throw new Error('Source changed.');
  const key=keyFor(backupKey),nonce=crypto.randomBytes(12);
  const plain=Buffer.from(JSON.stringify({format,digest:before.digest,files}));
  try {
    const cipher=crypto.createCipheriv('aes-256-gcm',key,nonce);cipher.setAAD(Buffer.from(format));
    const ciphertext=Buffer.concat([cipher.update(plain),cipher.final()]);
    const archive=Buffer.from(JSON.stringify({format,nonce:nonce.toString('base64'),tag:cipher.getAuthTag().toString('base64'),ciphertext:ciphertext.toString('base64')}));
    if(archive.length>maxArchiveBytes)throw new Error('Archive exceeds bound.');
    const handle=await fs.open(destination,'wx',0o600);
    try{await handle.writeFile(archive);await handle.sync();}finally{await handle.close();}
    if(hash(await readBoundedFile(destination,maxArchiveBytes))!==hash(archive))throw new Error('Backup read-back mismatch.');
    return {encrypted:true,files:files.length,bytes:archive.length,sha256:hash(archive),sourceDigest:before.digest,restoreVerified:false};
  }finally{key.fill(0);plain.fill(0);}
}

export async function restoreEncryptedBotBackup(archiveFile,destination,pairingRoot,backupKey) {
  if(pairingRoot===backupKey)throw new Error('Backup key must be independent.');
  await assertPrivateTree(path.dirname(archiveFile));
  const archive=parseJSON(await readBoundedFile(archiveFile,maxArchiveBytes));
  const key=keyFor(backupKey);let plain;
  try{
    if(archive.format!==format)throw new Error('Invalid archive.');
    const nonce=base64(archive.nonce),tag=base64(archive.tag);
    if(nonce.length!==12||tag.length!==16)throw new Error('Invalid archive.');
    const decipher=crypto.createDecipheriv('aes-256-gcm',key,nonce);decipher.setAAD(Buffer.from(format));decipher.setAuthTag(tag);
    plain=Buffer.concat([decipher.update(base64(archive.ciphertext)),decipher.final()]);
    const payload=parseJSON(plain),seen=new Set();let total=0;
    if(payload.format!==format||!Array.isArray(payload.files)||payload.files.length>16388||!/^[a-f0-9]{64}$/.test(payload.digest))throw new Error('Invalid archive.');
    const files=payload.files.map(file=>{
      const allowed=typeof file.name==='string' && (['settings.json','event-inbox.json','notification-delivery.json','admin-password.txt'].includes(file.name)
        || (file.name.startsWith('auth_session/')&&validAuthName(file.name.slice(13))));
      if(!allowed||seen.has(file.name.toLowerCase()))throw new Error('Unsafe archive path.');seen.add(file.name.toLowerCase());
      const bytes=base64(file.data);total+=bytes.length;
      if(bytes.length>RECOVERY_LIMITS.fileBytes||total>RECOVERY_LIMITS.totalBytes)throw new Error('Archive exceeds bounds.');
      return {name:file.name,bytes};
    });
    for(const name of ['settings.json','event-inbox.json','notification-delivery.json','auth_session/creds.json'])if(!seen.has(name))throw new Error('Incomplete archive.');
    await createPrivateDirectory(destination);
    await createPrivateDirectory(path.join(destination,'auth_session'));
    // Failed restores remain private and uncertified; never overwrite a tree.
    for(const file of files){const handle=await fs.open(path.join(destination,file.name),'wx',0o600);try{await handle.writeFile(file.bytes);await handle.sync();}finally{await handle.close();file.bytes.fill(0);}}
    const restored=await stateManifest(destination,pairingRoot,{profile:'large-session-v1'});
    if(restored.digest!==payload.digest)throw new Error('Restoration digest mismatch.');
    return {restored:true,authenticated:true,files:restored.files.length,sourceDigest:restored.digest,whatsappConnected:false};
  }finally{key.fill(0);plain?.fill(0);}
}
