import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { BufferJSON, initAuthCreds, proto } from '@whiskeysockets/baileys';
import { botAuthKey } from './security.mjs';
import { writeDurableJSON } from './durableFiles.mjs';

export async function useEncryptedAuthState(directory, getKey = botAuthKey) {
  const folder = path.resolve(directory), locks = new Map();
  let closed = false, draining = false;
  const authKey = getKey(), recordKey = () => { if (closed) throw new Error('Authentication state is closed.'); return Buffer.from(authKey); };
  await fs.mkdir(folder, { recursive: true, mode: 0o700 });
  function filePath(file) {
    const clean = file.replace(/\//g, '__').replace(/:/g, '-');
    if (!/^[a-zA-Z0-9_@.+=-]+\.json$/.test(clean) || clean.startsWith('.')) throw new Error('Invalid authentication record.');
    return path.join(folder, clean);
  }
  async function locked(file, action) {
    if (closed || draining) throw new Error('Authentication state is closed.');
    const target = filePath(file), previous = locks.get(target) || Promise.resolve();
    const next = previous.catch(() => {}).then(() => action(target));
    locks.set(target, next);
    try { return await next; } finally { if (locks.get(target) === next) locks.delete(target); }
  }
  async function write(target, data) {
    const key = recordKey(), nonce = crypto.randomBytes(12);
    try {
      const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
      cipher.setAAD(Buffer.from('muvlk-wa-auth-v1:' + path.basename(target)));
      const ciphertext = Buffer.concat([cipher.update(JSON.stringify(data, BufferJSON.replacer), 'utf8'), cipher.final()]);
      await writeDurableJSON(target, { format: 'muvlk-wa-auth-v1', nonce: nonce.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: ciphertext.toString('base64') });
    } finally { key.fill(0); }
  }
  async function read(target) {
    let raw;
    try { raw = await fs.readFile(target, 'utf8'); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
    const record = JSON.parse(raw);
    if (record.format !== 'muvlk-wa-auth-v1') {
      const data = JSON.parse(raw, BufferJSON.reviver);
      await write(target, data);
      return data;
    }
    const key = recordKey(); let plaintext;
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(record.nonce, 'base64'));
      decipher.setAAD(Buffer.from('muvlk-wa-auth-v1:' + path.basename(target)));
      decipher.setAuthTag(Buffer.from(record.tag, 'base64'));
      plaintext = Buffer.concat([decipher.update(Buffer.from(record.ciphertext, 'base64')), decipher.final()]);
      return JSON.parse(plaintext.toString('utf8'), BufferJSON.reviver);
    } catch { throw new Error('Stored WhatsApp authentication could not be authenticated. Restore the correct server secret.'); }
    finally { key.fill(0); plaintext?.fill(0); }
  }
  // Migrate every existing session record before connecting the live socket.
  const files = (await fs.readdir(folder)).filter(file => file.endsWith('.json'));
  for (let index = 0; index < files.length; index += 32) {
    const results = await Promise.allSettled(files.slice(index, index + 32).map(file => locked(file, async target => {
      const record = JSON.parse(await fs.readFile(target, 'utf8'));
      // Existing encrypted keys are authenticated lazily when Baileys needs them.
      if (record.format !== 'muvlk-wa-auth-v1') await read(target);
    })));
    const failure = results.find(result => result.status === 'rejected');
    if (failure) { authKey.fill(0); throw failure.reason; }
  }
  const creds = (await locked('creds.json', read)) || initAuthCreds();
  return {
    state: {
      creds,
      keys: {
        get: async (type, ids) => {
          const result = {};
          await Promise.all(ids.map(async id => {
            const value = await locked(`${type}-${id}.json`, read);
            result[id] = type === 'app-state-sync-key' && value ? proto.Message.AppStateSyncKeyData.fromObject(value) : value;
          }));
          return result;
        },
        set: async data => {
          await Promise.all(Object.entries(data).flatMap(([type, values]) => Object.entries(values).map(([id, value]) => locked(`${type}-${id}.json`, async target => {
            if (value) await write(target, value);
            else { try { await fs.unlink(target); } catch (error) { if (error.code !== 'ENOENT') throw error; } }
          }))));
        },
      },
    },
    saveCreds: () => locked('creds.json', target => write(target, creds)),
    drain: async () => { draining = true; try { await Promise.all([...locks.values()]); } finally { closed = true; authKey.fill(0); } },
  };
}
