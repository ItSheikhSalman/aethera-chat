import crypto from 'node:crypto';

export const REMOTE_LIMITS = Object.freeze({ records: 16400, recordBytes: 3 * 1024 * 1024, totalBytes: 16 * 1024 * 1024 });
export const REMOTE_NAMESPACE = 'muvlk-private-admin-v1';
export class BotStorageUnavailable extends Error {
  constructor() { super('Private bot storage unavailable; operator reconciliation may be required.'); }
}
export function validDocument(name) {
  return ['settings.json','event-inbox.json','notification-delivery.json'].includes(name) ||
    /^auth_session\/[a-zA-Z0-9_@+=-][a-zA-Z0-9_@.+=-]{0,234}\.json$/.test(name);
}
export function remoteCodec(secret, namespace = REMOTE_NAMESPACE) {
  if (typeof secret !== 'string' || secret.length < 32 || namespace !== REMOTE_NAMESPACE) throw new BotStorageUnavailable();
  const key = Buffer.from(crypto.hkdfSync('sha256', Buffer.from(secret), Buffer.from('muvlk-server-v1'), Buffer.from('whatsapp-remote-state-v1:' + namespace), 32));
  const indexKey = Buffer.from(crypto.hkdfSync('sha256', key, Buffer.alloc(0), Buffer.from('record-index'), 32));
  let closed = false;
  const id = name => {
    if (closed || !validDocument(name)) throw new BotStorageUnavailable();
    return crypto.createHmac('sha256', indexKey).update(name).digest('hex');
  };
  const aad = (recordId, revision) => {
    if (closed || !/^[a-f0-9]{64}$/.test(recordId) || !Number.isSafeInteger(revision) || revision < 1) throw new BotStorageUnavailable();
    return Buffer.from(JSON.stringify(['muvlk-wa-remote-v1',namespace,recordId,revision]));
  };
  return {
    id,
    seal(name, value, revision) {
      const recordId = id(name), nonce = crypto.randomBytes(12);
      const plaintext = Buffer.from(JSON.stringify({name,value}));
      try {
        if (plaintext.length > 2 * 1024 * 1024) throw new BotStorageUnavailable();
        const cipher = crypto.createCipheriv('aes-256-gcm',key,nonce); cipher.setAAD(aad(recordId,revision));
        const encrypted = Buffer.concat([cipher.update(plaintext),cipher.final()]);
        const envelope = Buffer.concat([Buffer.from([1]),nonce,cipher.getAuthTag(),encrypted]).toString('base64');
        if (envelope.length > REMOTE_LIMITS.recordBytes) throw new BotStorageUnavailable();
        return {id:recordId,revision,envelope};
      } finally { plaintext.fill(0); }
    },
    open(record) {
      let plaintext;
      try {
        if (typeof record.envelope !== 'string' || record.envelope.length > REMOTE_LIMITS.recordBytes) throw new Error();
        const bytes = Buffer.from(record.envelope,'base64');
        if (bytes.toString('base64') !== record.envelope || bytes.length < 30 || bytes[0] !== 1) throw new Error();
        const decipher = crypto.createDecipheriv('aes-256-gcm',key,bytes.subarray(1,13));
        decipher.setAAD(aad(record.id,Number(record.revision))); decipher.setAuthTag(bytes.subarray(13,29));
        plaintext = Buffer.concat([decipher.update(bytes.subarray(29)),decipher.final()]);
        if (plaintext.length > 2 * 1024 * 1024) throw new Error();
        const result = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(plaintext));
        if (!result || id(result.name) !== record.id || !Object.hasOwn(result,'value')) throw new Error();
        return result;
      } catch { throw new BotStorageUnavailable(); }
      finally { plaintext?.fill(0); }
    },
    close() { closed = true; key.fill(0); indexKey.fill(0); },
  };
}
