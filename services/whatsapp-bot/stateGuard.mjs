import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { writeDurableJSON } from './durableFiles.mjs';

const receiptName = '.restore-verified.json';
async function regular(file, max = 2 * 1024 * 1024) {
  const stat = await fs.lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > max) throw new Error('Invalid protected bot state file.');
  if (process.platform !== 'win32' && (stat.mode & 0o077)) throw new Error('Bot state files require private permissions.');
  return fs.readFile(file);
}
async function stateManifest(directory, secret) {
  const root = await fs.realpath(directory), auth = path.join(root, 'auth_session');
  const authStat = await fs.lstat(auth);
  if (!authStat.isDirectory() || authStat.isSymbolicLink()) throw new Error('Invalid authentication directory.');
  const entries = await fs.readdir(auth);
  if (!entries.includes('creds.json') || entries.length > 10000) throw new Error('An existing paired authentication backup is required.');
  const names = ['settings.json', 'notification-delivery.json', ...entries.filter(name => /^[a-zA-Z0-9_@.+=-]+\.json$/.test(name)).map(name => 'auth_session/' + name)];
  if (entries.some(name => !/^[a-zA-Z0-9_@.+=-]+\.json$/.test(name))) throw new Error('Reconcile unexpected authentication files before migration.');
  try { await fs.access(path.join(root, 'event-inbox.json')); names.push('event-inbox.json'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const key = Buffer.from(crypto.hkdfSync('sha256', Buffer.from(secret), Buffer.from('muvlk-server-v1'), Buffer.from('whatsapp-auth'), 32));
  const hashes = {}; let size = 0;
  try {
    for (const name of names) {
      const bytes = await regular(path.join(root, name)); size += bytes.length;
      if (size > 128 * 1024 * 1024) throw new Error('Bot state backup exceeds its bound.');
      hashes[name] = crypto.createHash('sha256').update(bytes).digest('hex');
      const record = JSON.parse(bytes);
      if (name.startsWith('auth_session/')) {
        if (record.format !== 'muvlk-wa-auth-v1') throw new Error('Authenticate and encrypt the existing session before migration.');
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(record.nonce, 'base64'));
        decipher.setAAD(Buffer.from('muvlk-wa-auth-v1:' + path.basename(name)));
        decipher.setAuthTag(Buffer.from(record.tag, 'base64'));
        let plaintext;
        try {
          plaintext = Buffer.concat([decipher.update(Buffer.from(record.ciphertext, 'base64')), decipher.final()]);
          const value = JSON.parse(plaintext.toString('utf8'));
          if (name === 'auth_session/creds.json' && value.registered !== true) throw new Error('Pairing must be completed before enabling combined hosting.');
        } finally { plaintext?.fill(0); }
      } else if (!record || typeof record !== 'object' || Array.isArray(record)) throw new Error('Invalid settings or delivery ledger.');
    }
  } finally { key.fill(0); }
  return hashes;
}

// Run only against an operator-restored copy. It never generates, pairs or migrates credentials.
export async function verifyRestoredState(source, restored, secret) {
  if (typeof secret !== 'string' || secret.length < 32) throw new Error('Provide the existing state secret through the environment.');
  const sourceRoot = await fs.realpath(source), restoredRoot = await fs.realpath(restored);
  if (sourceRoot === restoredRoot || sourceRoot.startsWith(restoredRoot + path.sep) || restoredRoot.startsWith(sourceRoot + path.sep)) throw new Error('A separate restored copy is required.');
  const original = await stateManifest(sourceRoot, secret), copy = await stateManifest(restoredRoot, secret);
  if (JSON.stringify(Object.entries(original).sort()) !== JSON.stringify(Object.entries(copy).sort())) throw new Error('Restored bot state differs from its source backup.');
  const volumeId = crypto.randomUUID();
  await writeDurableJSON(path.join(restoredRoot, '.volume-id.json'), { id: volumeId });
  await writeDurableJSON(path.join(restoredRoot, receiptName), { version: 1, verifiedAt: Date.now(), volumeId, root: restoredRoot, filesVerified: Object.keys(copy).length });
  return { filesVerified: Object.keys(copy).length, verified: true };
}

export async function acquireBotState(env = process.env) {
  const testOnly = env.NODE_ENV === 'test' && !env.RENDER;
  if (!env.MUVLK_BOT_STATE_DIR || !path.isAbsolute(env.MUVLK_BOT_STATE_DIR)) throw new Error('Combined bot requires an absolute protected state directory.');
  if (!testOnly && env.MUVLK_BOT_STORAGE_POLICY !== 'persistent-volume') throw new Error('A verified persistent volume is required; ephemeral hosting is rejected.');
  if (!testOnly && env.MUVLK_BILLING_DURABILITY_CONFIRMED !== '1') throw new Error('Confirm durable single-writer website billing storage before enabling the bot.');
  for (const name of ['WHATSAPP_STATE_SECRET', 'WHATSAPP_CONTROL_PASSWORD', 'WHATSAPP_BRIDGE_SECRET', 'WHATSAPP_HEALTH_TOKEN']) {
    if (typeof env[name] !== 'string' || env[name].length < 32) throw new Error('A stable server-managed ' + name + ' is required.');
  }
  const api = new URL(env.MUVLK_API_URL);
  if (api.protocol !== 'https:' || api.username || api.password || api.search || api.hash || api.pathname !== '/') throw new Error('Combined bot requires a private HTTPS website origin.');
  const root = await fs.realpath(env.MUVLK_BOT_STATE_DIR), rootStat = await fs.stat(root);
  if (process.platform !== 'win32' && (rootStat.mode & 0o077)) throw new Error('Bot state directory requires private permissions.');
  if (!testOnly) {
    if (process.platform !== 'linux') throw new Error('Combined production storage validation currently requires Linux.');
    const filesystem = await fs.statfs(root);
    if ([0x01021994, 0x794c7630, 0x858458f6].includes(Number(filesystem.type)) || rootStat.dev === (await fs.stat('/')).dev) throw new Error('State must reside on a separate persistent mount, not the ephemeral root filesystem.');
  }
  const receipt = JSON.parse(await regular(path.join(root, receiptName)));
  if (receipt.version !== 1 || receipt.root !== root || !Number.isFinite(receipt.verifiedAt) || receipt.verifiedAt > Date.now() || Date.now() - receipt.verifiedAt > 30 * 86400000) throw new Error('A recent successful backup restoration check is required.');
  const volume = JSON.parse(await regular(path.join(root, '.volume-id.json')));
  if (volume.id !== receipt.volumeId) throw new Error('Bot state volume identity mismatch.');
  await stateManifest(root, env.WHATSAPP_STATE_SECRET);
  const settings = JSON.parse(await regular(path.join(root, 'settings.json')));
  if (settings.autoConnect !== true) throw new Error('Approve automatic reconnection in the migrated bot settings first.');
  const lockFile = path.join(root, '.bot-instance.lock');
  const lease = crypto.randomUUID();
  let lock;
  try { lock = await fs.open(lockFile, 'wx', 0o600); }
  catch (error) { if (error.code === 'EEXIST') throw new Error('Bot state is already locked. Stop the old instance and reconcile any stale lock before restarting.'); throw error; }
  await lock.writeFile(JSON.stringify({ lease, pid: process.pid, host: os.hostname(), createdAt: Date.now() })); await lock.sync(); await lock.close();
  const overrides = { MUVLK_BOT_SETTINGS_FILE: path.join(root, 'settings.json'), WHATSAPP_AUTH_DIR: path.join(root, 'auth_session'),
    WHATSAPP_PASSWORD_FILE: path.join(root, 'admin-password.txt'), MUVLK_BOT_DELIVERY_FILE: path.join(root, 'notification-delivery.json'), MUVLK_BOT_INBOX_FILE: path.join(root, 'event-inbox.json') };
  for (const [name, value] of Object.entries(overrides)) {
    if (env[name] && path.resolve(env[name]) !== value) { await fs.unlink(lockFile); throw new Error('Bot state paths must all use the protected volume.'); }
  }
  let released = false;
  return { overrides,
    async probe() {
      try {
        const current = JSON.parse(await regular(lockFile));
        const marker = JSON.parse(await regular(path.join(root, '.volume-id.json')));
        if (released || current.lease !== lease || marker.id !== volume.id || (await fs.stat(root)).dev !== rootStat.dev) return false;
        await writeDurableJSON(path.join(root, '.storage-probe.json'), { lease, at: Date.now() });
        return true;
      } catch { return false; }
    },
    async release() {
      if (released) return; released = true;
      const current = JSON.parse(await regular(lockFile));
      if (current.lease !== lease) throw new Error('Bot state lease changed unexpectedly.');
      await fs.unlink(lockFile);
    },
  };
}
