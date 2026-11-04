import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createBotMonitor } from './monitor.mjs';
import { createEventInbox } from './inbox.mjs';
import { createNotificationDelivery } from './delivery.mjs';
import { useEncryptedAuthState } from './authState.mjs';
import { verifyRestoredState, acquireBotState } from './stateGuard.mjs';
import { writeDurableJSON } from './durableFiles.mjs';
import { createPrivateDirectory } from './protectedFiles.mjs';

const flush = async () => { for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve)); };
function clock() {
  let at = 1000000, id = 0; const jobs = new Map();
  return { now: () => at, schedule(fn, ms) { const key = ++id; jobs.set(key, { fn, at: at + ms }); return key; }, cancel: key => jobs.delete(key),
    async tick(ms) { at += ms; for (const [key, job] of [...jobs]) if (job.at <= at) { jobs.delete(key); job.fn(); } await flush(); }, jobs };
}
test('Five-minute monitor uses one timer, sanitizes state, backs off and stops', async () => {
  const time = clock(); let recovery = 0, probes = 0;
  const state = { state: 'disconnected', recoverable: true, connected: false, phone: 'PRIVATE', qrImage: 'PRIVATE' };
  const monitor = createBotMonitor({ ...time, inspect: () => state, probeStorage: async () => { probes++; return true; },
    worker: () => ({}), recover: async () => { recovery++; }, maxRecoveryAttempts: 3 });
  monitor.start(); monitor.start(); await flush(); assert.equal(recovery, 1); assert.equal(time.jobs.size, 1);
  await time.tick(299999); assert.equal(probes, 1);
  await time.tick(1); assert.equal(recovery, 2);
  await time.tick(300000); assert.equal(recovery, 2);
  await time.tick(300000); assert.equal(recovery, 3);
  await time.tick(3600000); assert.equal(recovery, 3);
  assert(monitor.health().diagnostics.includes('recovery-budget-exhausted'));
  assert(!JSON.stringify(monitor.health()).includes('PRIVATE'));
  monitor.stop(); await time.tick(3600000); assert.equal(time.jobs.size, 0); assert.equal(recovery, 3);
});
test('Expired authentication, storage loss and stalled processing never trigger recovery', async () => {
  const time = clock(); let storage = true;
  const state = { state: 'disconnected', connected: false, authentication: 'expired', recoverable: true };
  const monitor = createBotMonitor({ ...time, inspect: () => state, probeStorage: async () => storage, worker: () => ({}), recover: () => assert.fail('Unsafe recovery') });
  monitor.start(); await flush(); assert(monitor.health().diagnostics.includes('authentication-expired'));
  state.connected = true; state.authentication = 'authenticated'; monitor.connected(); monitor.eventStarted();
  await time.tick(300000); assert(monitor.health().diagnostics.includes('event-processing-stalled'));
  monitor.eventFinished(true); await monitor.check(); assert.equal(monitor.health().status, 'ready');
  assert.equal(monitor.health().lastAuthorizedEventAt, time.now()); storage = false;
  await monitor.check(); assert.equal(monitor.health().billingReady, false); monitor.stop();
});
test('Stopping an in-flight monitor probe prevents reconnect and timer resurrection', async () => {
  const time = clock(); let release;
  const monitor = createBotMonitor({ ...time, inspect: () => ({ state: 'disconnected', recoverable: true }),
    worker: () => ({}), probeStorage: () => new Promise(resolve => { release = resolve; }), recover: () => assert.fail('Late recovery') });
  monitor.start(); monitor.stop(); release(true); await flush(); assert.equal(time.jobs.size, 0);
  assert.equal(monitor.health().status, 'stopped');
});
test('Durable inbox deduplicates concurrent events and survives restart without storing content', async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'muvlk-inbox-'));
  const file = path.join(folder, 'inbox.json'); const inbox = createEventInbox(file); let count = 0;
  await Promise.all([inbox.processEvent('private-sender:event1', async () => { count++; }), inbox.processEvent('private-sender:event1', async () => { count++; })]);
  await createEventInbox(file).processEvent('private-sender:event1', async () => { count++; }); assert.equal(count, 1);
  assert(!(await fs.readFile(file, 'utf8')).includes('private-sender'));
  await assert.rejects(inbox.processEvent('event2', async () => { throw new Error('ambiguous'); }));
  await createEventInbox(file).processEvent('event2', async () => assert.fail('Ambiguous event replayed'));
  assert.equal(inbox.status().uncertain, 1);
});
test('Delivery intent survives uncertain sends; acknowledged duplicates do not resend', async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'muvlk-uncertain-'));
  let sends = 0, fail = true;
  const options = { ledgerFile: path.join(folder, 'ledger.json'), config: () => ({ apiUrl: 'https://example.test', adminNumbers: '12025550199', bridgeSecret: 'test' }), connected: () => true,
    send: async () => { sends++; if (fail) throw new Error('Uncertain delivery'); return { key: { id: 'MSG1' } }; },
    fetcher: async (url, opts) => opts?.method === 'POST' ? { ok: true } : { ok: true, json: async () => ({ notifications: [{ id: 'notice1', to: '12025550199', type: 'payment_review', text: 'Mock' }] }) } };
  await assert.rejects(createNotificationDelivery(options).pump()); fail = false;
  await assert.rejects(createNotificationDelivery(options).pump(), /reconciliation/); assert.equal(sends, 1);
  options.ledgerFile = path.join(folder, 'success.json');
  await createNotificationDelivery(options).pump(); await createNotificationDelivery(options).pump(); assert.equal(sends, 2);
});
test('Corrupt delivery ledgers fail closed on every attempt', async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'muvlk-corrupt-')), file = path.join(folder, 'ledger.json');
  await fs.writeFile(file, '{"notice":null}');
  const delivery = createNotificationDelivery({ ledgerFile: file, config: () => ({}), connected: () => true, send: () => assert.fail('Must not send') });
  await assert.rejects(delivery.pump(), /Invalid/); await assert.rejects(delivery.pump(), /Invalid/);
});
test('Graceful drain waits for active delivery before releasing state', async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'muvlk-drain-')); let release, drained = false;
  const delivery = createNotificationDelivery({ ledgerFile: path.join(folder, 'ledger.json'), config: () => ({ apiUrl: 'https://example.test', adminNumbers: '12025550199' }), connected: () => true,
    send: () => new Promise(resolve => { release = () => resolve({ key: { id: 'MSG' } }); }),
    fetcher: async (url, options) => options?.method === 'POST' ? { ok: true } : { ok: true, json: async () => ({ notifications: [{ id: 'notice', to: '12025550199', type: 'payment_review', text: 'Mock' }] }) } });
  const pumping = delivery.pump(); while (!release) await flush();
  const draining = delivery.drain().then(() => { drained = true; }); await flush(); assert.equal(drained, false);
  release(); await pumping; await draining; assert.equal(drained, true);
});
test('Encrypted restoration verifies matching copies, rejects wrong keys and locks out duplicate instances', async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'muvlk-restore-'));
  const source = path.join(folder, 'source'), restored = path.join(folder, 'restored');
  await createPrivateDirectory(source); await createPrivateDirectory(restored);
  const secret = crypto.randomBytes(32).toString('hex');
  const key = () => Buffer.from(crypto.hkdfSync('sha256', Buffer.from(secret), Buffer.from('muvlk-server-v1'), Buffer.from('whatsapp-auth'), 32));
  const auth = await useEncryptedAuthState(path.join(source, 'auth_session'), key);
  auth.state.creds.registered = true; await auth.saveCreds(); await auth.drain();
  await writeDurableJSON(path.join(source, 'settings.json'), { autoConnect: true });
  await writeDurableJSON(path.join(source, 'notification-delivery.json'), {});
  await writeDurableJSON(path.join(source, 'event-inbox.json'), {});
  await fs.cp(source, restored, { recursive: true });
  await assert.rejects(verifyRestoredState(source, source, secret), /[Ss]eparate/);
  await assert.rejects(verifyRestoredState(source, restored, 'x'.repeat(64)));
  assert.equal((await verifyRestoredState(source, restored, secret)).filesVerified, 4);
  const env = { NODE_ENV: 'test', MUVLK_BOT_STATE_DIR: restored, MUVLK_API_URL: 'https://example.test', WHATSAPP_STATE_SECRET: secret,
    WHATSAPP_CONTROL_PASSWORD: secret, WHATSAPP_BRIDGE_SECRET: secret, WHATSAPP_HEALTH_TOKEN: secret };
  const lease = await acquireBotState(env); assert.equal(await lease.probe(), true);
  await assert.rejects(acquireBotState(env), /locked/); await lease.release();
  const restart = await acquireBotState(env); assert.equal(await restart.probe(), true); await restart.release();
  const backgroundEnv = { ...env, WHATSAPP_CONTROL_PASSWORD: undefined, WHATSAPP_HEALTH_TOKEN: undefined };
  await assert.rejects(acquireBotState(backgroundEnv), /WHATSAPP_CONTROL_PASSWORD/);
  const background = await acquireBotState(backgroundEnv, { background: true });
  assert.equal(await background.probe(), true);
  await assert.rejects(acquireBotState(backgroundEnv, { background: true }), /locked/);
  await background.release();
  await assert.rejects(acquireBotState({ ...backgroundEnv, WHATSAPP_BRIDGE_SECRET: '' }, { background: true }), /WHATSAPP_BRIDGE_SECRET/);
  await assert.rejects(acquireBotState({ ...env, NODE_ENV: 'production', RENDER: 'true' }), /persistent volume/);
});
