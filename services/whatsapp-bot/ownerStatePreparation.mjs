import crypto from 'node:crypto';
import { actionPayload } from '../../src/lib/owner/protocol.mjs';
import { useEncryptedAuthState } from './authState.mjs';
import { remoteCodec, REMOTE_LIMITS } from './remoteCodec.mjs';
import { recoveryBinding, snapshotDigest } from './ownerRecovery.mjs';

export function preparationConfig(env) {
  if (env.RENDER || env.VERCEL || env.MUVLK_BOT_SUPABASE_PROJECT_REF !== 'eurbslkwzxlluwgmwtjs' || typeof env.WHATSAPP_STATE_SECRET !== 'string' || env.WHATSAPP_STATE_SECRET.length < 32) throw new Error('Offline preparation context required.');
  return actionPayload('configure', { botNumber: env.WHATSAPP_BOT_NUMBER, adminNumber: env.WHATSAPP_ADMIN_NUMBERS, hostname: env.MUVLK_BOT_SUPAVISOR_HOST });
}
export async function freshOwnerRecords(env) {
  const config = preparationConfig(env), authRecords = new Map();
  const getKey = () => Buffer.from(crypto.hkdfSync('sha256', Buffer.from(env.WHATSAPP_STATE_SECRET), Buffer.from('muvlk-server-v1'), Buffer.from('whatsapp-auth'), 32));
  const storage = { names: () => [...authRecords.keys()], read: async name => authRecords.get(name) || null, write: async (name, value) => { authRecords.set(name, value); }, remove: async name => { authRecords.delete(name); } };
  const auth = await useEncryptedAuthState('remote-auth-not-a-directory', getKey, { storage });
  try { if (auth.state.creds.registered) throw new Error(); await auth.saveCreds(); } finally { await auth.drain(); }
  const codec = remoteCodec(env.WHATSAPP_STATE_SECRET);
  try {
    // Real, unregistered Baileys credentials; no synthetic registered identity,
    // socket, history replacement, schema change or database connection.
    const docs = { 'settings.json': { autoConnect: false, setupProfile: 'owner-web-fresh-v1', botNumber: config.botNumber, adminNumbers: config.adminNumber }, 'event-inbox.json': {}, 'notification-delivery.json': {}, 'auth_session/creds.json': authRecords.get('creds.json') };
    return Object.entries(docs).map(([name, value]) => codec.seal(name, value, 1)).sort((a,b)=>a.id.localeCompare(b.id));
  } finally { codec.close(); }
}
export function checkSnapshot(records, env, config) {
  if (!Array.isArray(records) || records.length < 4 || records.length > REMOTE_LIMITS.records) throw new Error('Invalid snapshot.');
  const codec = remoteCodec(env.WHATSAPP_STATE_SECRET), names = new Set(); let bytes = 0;
  try {
    for (const record of records) {
      if ((bytes += record.envelope?.length || 0) > REMOTE_LIMITS.totalBytes) throw new Error();
      const { name, value } = codec.open(record);
      if (names.has(name)) throw new Error(); names.add(name);
      if (name === 'settings.json' && (typeof value?.autoConnect !== 'boolean' || value.botNumber !== config.botNumber || value.adminNumbers !== config.adminNumber)) throw new Error();
    }
    for (const name of ['settings.json','event-inbox.json','notification-delivery.json','auth_session/creds.json']) if (!names.has(name)) throw new Error();
    return recoveryBinding(env, config, records);
  } finally { codec.close(); }
}
function backupKey(env) {
  if (typeof env.MUVLK_BOT_BACKUP_KEY !== 'string' || env.MUVLK_BOT_BACKUP_KEY.length < 32 || [env.WHATSAPP_STATE_SECRET,env.WHATSAPP_BRIDGE_SECRET,env.MUVLK_OWNER_CONTROL_SECRET].includes(env.MUVLK_BOT_BACKUP_KEY)) throw new Error('Independent backup key required.');
  return Buffer.from(crypto.hkdfSync('sha256', Buffer.from(env.MUVLK_BOT_BACKUP_KEY), Buffer.from('muvlk-server-v1'), Buffer.from('owner-remote-backup-v1'), 32));
}
export function sealRecoveryArchive(records, env, config) {
  const binding = checkSnapshot(records, env, config), key = backupKey(env), nonce = crypto.randomBytes(12);
  const plaintext = Buffer.from(JSON.stringify({ version: 1, binding, records }));
  try {
    const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce); cipher.setAAD(Buffer.from('muvlk-owner-remote-backup-v1'));
    return Buffer.concat([Buffer.from('MOWB1'), nonce, cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
  } finally { key.fill(0); plaintext.fill(0); }
}
export function openRecoveryArchive(bytes, env, config) {
  const key = backupKey(env); let plaintext;
  try {
    if (!Buffer.isBuffer(bytes) || bytes.length < 34 || bytes.length > 24 * 1024 * 1024 || bytes.subarray(0,5).toString() !== 'MOWB1') throw new Error();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, bytes.subarray(5,17));
    decipher.setAAD(Buffer.from('muvlk-owner-remote-backup-v1')); decipher.setAuthTag(bytes.subarray(-16));
    plaintext = Buffer.concat([decipher.update(bytes.subarray(17,-16)),decipher.final()]);
    const result = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(plaintext));
    const binding = checkSnapshot(result.records, env, config);
    if (result.version !== 1 || JSON.stringify(result.binding) !== JSON.stringify(binding)) throw new Error();
    return result.records;
  } catch { throw new Error('Backup authentication failed.'); }
  finally { key.fill(0); plaintext?.fill(0); }
}
export async function independentRecoveryProof(records, env, { upload, download, isolatedRestore, now = Date.now } = {}) {
  const config = preparationConfig(env), bytes = sealRecoveryArchive(records, env, config);
  const key = crypto.createPrivateKey(env.MUVLK_BOT_RECOVERY_SIGNING_KEY);
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('Recovery custodian key required.');
  if (!upload || !download || !isolatedRestore) throw new Error('Independent recovery adapters required.');
  await upload(bytes);
  const recovered = await download();
  if (!Buffer.isBuffer(recovered) || !bytes.equals(recovered)) throw new Error('Off-machine read-back mismatch.');
  const restored = openRecoveryArchive(recovered, env, config);
  const evidence = await isolatedRestore(restored);
  if (evidence?.isolatedPostgres !== true || evidence.snapshot !== snapshotDigest(records)) throw new Error('Isolated PostgreSQL restore not verified.');
  const verifiedAt = now(), proof = { version: 1, ...recoveryBinding(env, config, records), offMachineReadBack: true, isolatedRestore: true, verifiedAt, expiresAt: verifiedAt + 86400000 };
  return { bytes, receipt: { proof, signature: crypto.sign(null, Buffer.from(JSON.stringify(proof)), key).toString('base64url') } };
}
