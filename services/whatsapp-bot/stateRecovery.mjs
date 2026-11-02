import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { createPrivateDirectory, assertPrivateTree, plainDirectory, readBoundedFile, parseJSON } from './protectedFiles.mjs';
import { writeDurableJSON } from './durableFiles.mjs';

export const RECOVERY_PROFILES = Object.freeze({ standard: 10000, 'large-session-v1': 16384 });
export const RECOVERY_LIMITS = Object.freeze({ fileBytes: 2 * 1024 * 1024, totalBytes: 128 * 1024 * 1024, durationMs: 180000 });
const auxiliary = ['settings.json', 'notification-delivery.json', 'event-inbox.json', 'admin-password.txt'];
const markers = ['.restore-verified.json', '.volume-id.json', '.storage-probe.json'];
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export function validAuthName(name) {
  return typeof name === 'string' && name.length <= 240 && /^[a-zA-Z0-9_@+=-][a-zA-Z0-9_@.+=-]*\.json$/.test(name) && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name);
}
function budget(profile) {
  if (!Object.hasOwn(RECOVERY_PROFILES, profile)) throw new Error('Unknown bounded recovery profile.');
  const started = performance.now();
  return () => { if (performance.now() - started > RECOVERY_LIMITS.durationMs) throw new Error('Recovery deadline exceeded.'); };
}
async function unlocked(root) {
  for (const name of ['.bot-instance.lock', '.restore-in-progress']) {
    try { await fs.lstat(path.join(root, name)); } catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    throw new Error('State is already locked; stop the previous owner and reconcile first.');
  }
}
export async function inspectBotMetadata(directory, { profile = 'standard', allowRuntimeLock = false, sourceLayout = 'state-only' } = {}) {
  if (!['state-only','legacy-service'].includes(sourceLayout)) throw new Error('Unknown source layout.');
  const checkTime = budget(profile), root = await plainDirectory(directory);
  if (!allowRuntimeLock) await unlocked(root);
  const auth = await plainDirectory(path.join(root, 'auth_session'));
  const files = [], folded = new Set(); let totalBytes = 0, authFiles = 0;
  async function add(relative) {
    checkTime();
    const key = relative.toLowerCase();
    if (folded.has(key)) throw new Error('Duplicate or case-colliding state path.');
    folded.add(key);
    const stat = await fs.lstat(path.join(root, relative));
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > RECOVERY_LIMITS.fileBytes) throw new Error('Unsafe or oversized state file.');
    totalBytes += stat.size;
    if (totalBytes > RECOVERY_LIMITS.totalBytes) throw new Error('State exceeds the total byte budget.');
    files.push({ relative, size: stat.size });
  }
  for await (const entry of await fs.opendir(auth)) {
    checkTime();
    if (++authFiles > RECOVERY_PROFILES[profile]) throw new Error('Authentication entry budget exceeded; select a reviewed recovery profile.');
    if (!validAuthName(entry.name) || !entry.isFile() || entry.isSymbolicLink()) throw new Error('Unsafe authentication path or archive entry.');
    await add('auth_session/' + entry.name);
  }
  if (!folded.has('auth_session/creds.json') || !files.some(file => file.relative === 'auth_session/creds.json')) throw new Error('Existing credentials are required.');
  let rootEntries = 0;
  for await (const entry of await fs.opendir(root)) {
    checkTime();
    if (++rootEntries > 4096) throw new Error('State root entry budget exceeded.');
    if (entry.name === 'auth_session' || markers.includes(entry.name) || (allowRuntimeLock && entry.name === '.bot-instance.lock')) continue;
    // Explicit legacy imports select only known state paths from a mixed source checkout.
    if (sourceLayout === 'legacy-service' && !auxiliary.includes(entry.name)) continue;
    if (!auxiliary.includes(entry.name)) throw new Error('Unexpected state entry; archives are not extracted.');
    await add(entry.name);
  }
  for (const name of auxiliary.slice(0, 3)) if (!folded.has(name)) throw new Error('Required settings, delivery ledger or event inbox missing; reconcile history before recovery.');
  files.sort((a,b) => a.relative < b.relative ? -1 : a.relative > b.relative ? 1 : 0);
  return { root, profile, authFiles, totalBytes, files, inboxPresent: folded.has('event-inbox.json') };
}
function base64(value, size) {
  if (typeof value !== 'string' || !value || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) throw new Error('Invalid encrypted state encoding.');
  const bytes = Buffer.from(value,'base64');
  if (bytes.toString('base64') !== value || (size !== undefined && bytes.length !== size)) throw new Error('Invalid encrypted state encoding.');
  return bytes;
}
function authenticate(relative, bytes, key) {
  if (relative === 'admin-password.txt') { if (!bytes.length) throw new Error('Empty administrator credential.'); return; }
  const record = parseJSON(bytes);
  if (relative.startsWith('auth_session/')) {
    if (record?.format !== 'muvlk-wa-auth-v1') throw new Error('Encrypted existing authentication is required.');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, base64(record.nonce, 12));
    decipher.setAAD(Buffer.from('muvlk-wa-auth-v1:' + path.basename(relative)));
    decipher.setAuthTag(base64(record.tag, 16));
    let plaintext;
    try {
      plaintext = Buffer.concat([decipher.update(base64(record.ciphertext)), decipher.final()]);
      const value = parseJSON(plaintext);
      if (!object(value) || (relative === 'auth_session/creds.json' && value.registered !== true)) throw new Error('A registered authentication record is required.');
    } finally { plaintext?.fill(0); }
  } else {
    if (!object(record)) throw new Error('Invalid operational state.');
    if (relative === 'event-inbox.json' && (Object.keys(record).length > 10000 || Object.entries(record).some(([id, item]) => !/^[a-f0-9]{64}$/.test(id) || !object(item) || !['processing','complete','uncertain'].includes(item.state)))) throw new Error('Invalid event inbox.');
    if (relative === 'notification-delivery.json' && (Object.keys(record).length > 5000 || Object.entries(record).some(([id, item]) => !/^[a-zA-Z0-9_.:-]{1,200}$/.test(id) || !object(item) || (item.messageId ? !/^[a-zA-Z0-9_.:-]{1,200}$/.test(item.messageId) : !['sending','uncertain'].includes(item.state))))) throw new Error('Invalid delivery ledger.');
  }
}
export async function stateManifest(directory, secret, { profile = 'standard', allowUnprotectedSource = false, allowRuntimeLock = false, sourceLayout = 'state-only' } = {}) {
  if (typeof secret !== 'string' || secret.length < 32) throw new Error('An explicitly supplied existing state key is required.');
  const checkTime = budget(profile);
  const inventory = await inspectBotMetadata(directory, { profile, allowRuntimeLock, sourceLayout });
  if (!allowUnprotectedSource) await assertPrivateTree(inventory.root);
  const key = Buffer.from(crypto.hkdfSync('sha256', Buffer.from(secret), Buffer.from('muvlk-server-v1'), Buffer.from('whatsapp-auth'), 32));
  const values = new Array(inventory.files.length); let cursor=0, failure;
  try {
    const workers=await Promise.allSettled(Array.from({length:8},async()=> {
      while(cursor<inventory.files.length && !failure) {
        try {
          checkTime(); const index=cursor++, file=inventory.files[index];
          const bytes = await readBoundedFile(path.join(inventory.root,file.relative), RECOVERY_LIMITS.fileBytes);
          if (bytes.length !== file.size) throw new Error('State changed during recovery.');
          authenticate(file.relative, bytes, key);
          values[index]=[file.relative,hash(bytes)];
        }catch(error){failure=error;throw error;}
      }
    }));
    if(workers.some(worker=>worker.status==='rejected')) throw failure;
  } finally { key.fill(0); }
  checkTime();
  const hashes=Object.fromEntries(values);
  return { ...inventory, hashes, digest: hash(JSON.stringify(hashes)) };
}
function separate(source, destination) {
  const relative = path.relative(source,destination), reverse = path.relative(destination,source);
  if (!relative || (!relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)) || (!reverse.startsWith('..' + path.sep) && !path.isAbsolute(reverse))) throw new Error('Separate non-nested state directories are required.');
}
async function certify(restored, manifest) {
  await unlocked(restored);
  for (const marker of markers.slice(0,2)) {
    try { await fs.lstat(path.join(restored,marker)); } catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    throw new Error('Existing restore certification must be preserved.');
  }
  const volumeId = crypto.randomUUID();
  await writeDurableJSON(path.join(restored,'.volume-id.json'), { id:volumeId });
  await writeDurableJSON(path.join(restored,'.restore-verified.json'), { version:1, verifiedAt:Date.now(), volumeId, root:restored, filesVerified:manifest.files.length, profile:manifest.profile, sourceDigest:manifest.digest });
  return { verified:true, filesVerified:manifest.files.length, authFiles:manifest.authFiles, totalBytes:manifest.totalBytes, profile:manifest.profile, digest:manifest.digest };
}
export async function verifyRestoredState(source, restored, secret, options = {}) {
  const sourceRoot = await plainDirectory(source), restoredRoot = await plainDirectory(restored);
  separate(sourceRoot,restoredRoot);
  const original = await stateManifest(sourceRoot,secret,options);
  const copy = await stateManifest(restoredRoot,secret,{ profile:options.profile });
  if (original.digest !== copy.digest) throw new Error('Restored bot state differs from its source backup.');
  await unlocked(sourceRoot);
  return certify(restoredRoot,copy);
}
export async function restoreBotState(source, destination, secret, { quiesced = false, ...options } = {}) {
  if (!quiesced) throw new Error('Explicit offline/quiesced source confirmation is required.');
  const sourceRoot = await plainDirectory(source), target = path.resolve(destination);
  separate(sourceRoot,target);
  const original = await stateManifest(sourceRoot,secret,options);
  await createPrivateDirectory(target);
  // A failed copy is retained without a receipt and cannot activate the managed bot.
  await fs.writeFile(path.join(target,'.restore-in-progress'), '', { flag:'wx', mode:0o600 });
  await fs.mkdir(path.join(target,'auth_session'), { mode:0o700 });
  const checkTime = budget(options.profile || 'standard');
  let cursor=0, failure;
  const workers = await Promise.allSettled(Array.from({length:8},async()=> {
    while(cursor<original.files.length && !failure) {
      try {
        checkTime();
        const file=original.files[cursor++];
        const bytes = await readBoundedFile(path.join(sourceRoot,file.relative));
        if (hash(bytes) !== original.hashes[file.relative]) throw new Error('Source changed during copying.');
        const handle = await fs.open(path.join(target,file.relative),'wx',0o600);
        try { await handle.writeFile(bytes); await handle.sync(); } finally { await handle.close(); }
      } catch(error) { failure=error; throw error; }
    }
  }));
  if (workers.some(worker=>worker.status==='rejected')) throw failure;
  if(process.platform!=='win32') { const directory=await fs.open(path.join(target,'auth_session'),'r'); try { await directory.sync(); } finally { await directory.close(); } }
  const after = await stateManifest(sourceRoot,secret,options);
  if (after.digest !== original.digest) throw new Error('Source changed during recovery.');
  await unlocked(sourceRoot);
  await fs.unlink(path.join(target,'.restore-in-progress'));
  const result = await verifyRestoredState(sourceRoot,target,secret,options);
  await assertPrivateTree(target);
  return result;
}
