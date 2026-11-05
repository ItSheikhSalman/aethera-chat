import crypto from 'node:crypto';
import { REMOTE_NAMESPACE } from './remoteCodec.mjs';

export function snapshotDigest(records) {
  return crypto.createHash('sha256').update(JSON.stringify(records.map(({id,revision,envelope})=>({id,revision:Number(revision),envelope})).sort((a,b)=>a.id.localeCompare(b.id)))).digest('hex');
}
export function recoveryBinding(env, config, records) {
  return { project: env.MUVLK_BOT_SUPABASE_PROJECT_REF, namespace: REMOTE_NAMESPACE,
    identity: crypto.createHash('sha256').update(JSON.stringify(config)).digest('hex'), snapshot: snapshotDigest(records),
    key: crypto.createHmac('sha256', env.WHATSAPP_STATE_SECRET).update('muvlk-owner-recovery-v1').digest('hex') };
}
// The signing key lives with the independent backup custodian, never in the
// website, runtime, browser or pairing workflow. A settings checkbox is no proof.
export function verifyRecoveryReceipt(env, config, records, now = Date.now()) {
  try {
    if (typeof env.MUVLK_BOT_RECOVERY_RECEIPT !== 'string' || env.MUVLK_BOT_RECOVERY_RECEIPT.length > 8192) return false;
    const packet = JSON.parse(env.MUVLK_BOT_RECOVERY_RECEIPT), proof = packet.proof;
    const key = crypto.createPublicKey(env.MUVLK_BOT_RECOVERY_PUBLIC_KEY);
    if (key.asymmetricKeyType !== 'ed25519' || !crypto.verify(null, Buffer.from(JSON.stringify(proof)), key, Buffer.from(packet.signature, 'base64url'))) return false;
    const expected = recoveryBinding(env, config, records);
    return proof?.version === 1 && Object.entries(expected).every(([k,v])=>proof[k]===v) && proof.offMachineReadBack === true && proof.isolatedRestore === true &&
      Number.isSafeInteger(proof.verifiedAt) && proof.verifiedAt <= now && proof.verifiedAt > now - 86400000 && proof.expiresAt > now && proof.expiresAt <= proof.verifiedAt + 86400000;
  } catch { return false; }
}
