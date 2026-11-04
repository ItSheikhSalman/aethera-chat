import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { writeDurableJSON } from './durableFiles.mjs';
import { stateManifest } from './stateRecovery.mjs';
import { readBoundedFile, plainDirectory } from './protectedFiles.mjs';
export { verifyRestoredState } from './stateRecovery.mjs';

const receiptName = '.restore-verified.json';
async function regular(file, maxBytes) {
  const stat = await fs.lstat(file);
  if (process.platform !== 'win32' && ((stat.mode & 0o077) || stat.uid !== process.getuid())) throw new Error('Private owner-only bot state is required.');
  return readBoundedFile(file, maxBytes);
}

export async function acquireBotState(env = process.env, { background = false, onFailure } = {}) {
  if (env.MUVLK_BOT_STORAGE_POLICY === 'supabase-postgres-v1') {
    if (!background) throw new Error('Remote state is restricted to the private background worker.');
    const { acquireRemoteBotState } = await import('./remoteState.mjs');
    return acquireRemoteBotState(env,{onFailure});
  }
  const testOnly = env.NODE_ENV === 'test' && !env.RENDER;
  if (!env.MUVLK_BOT_STATE_DIR || !path.isAbsolute(env.MUVLK_BOT_STATE_DIR)) throw new Error('Combined bot requires an absolute protected state directory.');
  if (!testOnly && env.MUVLK_BOT_STORAGE_POLICY !== 'persistent-volume') throw new Error('A verified persistent volume is required; ephemeral hosting is rejected.');
  if (!testOnly && env.MUVLK_BILLING_DURABILITY_CONFIRMED !== '1') throw new Error('Confirm durable single-writer website billing storage before enabling the bot.');
  for (const name of ['WHATSAPP_STATE_SECRET', 'WHATSAPP_BRIDGE_SECRET', ...(!background ? ['WHATSAPP_CONTROL_PASSWORD', 'WHATSAPP_HEALTH_TOKEN'] : [])]) {
    if (typeof env[name] !== 'string' || env[name].length < 32) throw new Error('A stable server-managed ' + name + ' is required.');
  }
  const api = new URL(env.MUVLK_API_URL);
  if (api.protocol !== 'https:' || api.username || api.password || api.search || api.hash || api.pathname !== '/') throw new Error('Combined bot requires a private HTTPS website origin.');
  const root = await plainDirectory(env.MUVLK_BOT_STATE_DIR), rootStat = await fs.stat(root);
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
  await stateManifest(root, env.WHATSAPP_STATE_SECRET, { profile: receipt.profile || 'standard' });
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
