import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile } from 'node:fs/promises';
import http from 'node:http';
import { chromium, expect } from '@playwright/test';

const scratch = await mkdtemp('.local/developer-origins-');
const secret = () => randomBytes(32).toString('base64url');
Object.assign(process.env, { NODE_ENV: 'test', MUVLK_STATE_BACKEND: 'file', MUVLK_DATA_DIR: scratch,
  MUVLK_STORAGE_SECRET: secret(), SESSION_SECRET: secret(), MUVLK_INTEGRATION_ENABLED: '1',
  MUVLK_INTEGRATION_REGISTRY_SECRET: secret() });
const portal = await import('../src/lib/server/portal.mjs');
const servers = [];
let signaling, browser;

async function listen(handler) {
  const server = http.createServer(handler);
  servers.push(server);
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  return 'http://127.0.0.1:' + server.address().port;
}
async function control(site, path, body) {
  const response = await fetch(controlOrigin + '/api/v1/integration' + path, {
    method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(5000),
    headers: { Authorization: 'Bearer ' + site.key.apiKey, 'X-Muvlk-Application': site.key.appId, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await response.json();
  return { status: response.status, data: result.data };
}
async function peer(site, participantId) {
  const page = await browser.newPage();
  const sessionPath = '/sessions/' + site.session.sessionId;
  await page.exposeFunction('enrollDevice', async enrollment => {
    assert.equal(enrollment.origin, site.origin);
    assert.equal(enrollment.participantId, participantId);
    const result = await control(site, sessionPath + '/participants', enrollment);
    assert.ok(result.status >= 200 && result.status < 300);
    return { grant: result.data, session: (await control(site, sessionPath)).data };
  });
  await page.exposeFunction('readSession', async () => (await control(site, sessionPath)).data);
  await page.goto(site.origin);
  await page.evaluate(async ({ appId, participantId, signalingUrl }) => {
    const sdk = await import('/sdk.js');
    const identity = await sdk.DeviceIdentity.generate(participantId, 'browser', location.origin);
    window.inbox = [];
    window.client = new sdk.MuvlkClient({ enabled: true, appId, identity, signalingUrl, iceServers: [],
      pins: new sdk.IdentityPins(), authorize: enrollment => window.enrollDevice(enrollment),
      fetchSession: () => window.readSession() });
    window.client.on('message', message => window.inbox.push(message.text));
    await window.client.connect();
  }, { appId: site.key.appId, participantId, signalingUrl: controlOrigin.replace('http:', 'ws:') + '/v1' });
  return page;
}
async function exchange(site, message) {
  const [sender, receiver] = site.pages;
  await expect.poll(() => sender.evaluate(() => window.client.connectedPeerIds.length), { timeout: 20000 }).toBe(1);
  await sender.evaluate(text => window.client.sendText(window.client.connectedPeerIds[0], text).completion, message);
  await expect.poll(() => receiver.evaluate(() => window.inbox.at(-1))).toBe(message);
}
let controlOrigin;
try {
  const registry = await listen(async (req, res) => {
    if (req.url !== '/api/integration-registry') { res.writeHead(404).end(); return; }
    const snapshot = await portal.integrationRegistryResponse(new Request('http://127.0.0.1/api/integration-registry', { headers: req.headers }));
    res.writeHead(snapshot.status, Object.fromEntries(snapshot.headers)).end(await snapshot.text());
  });
  const sdk = await readFile('packages/sdk/dist/browser.js');
  const adminPassword = secret();
  process.env.MUVLK_ADMIN_PASSWORD_HASH = await portal.hashPassword(adminPassword);
  const admin = await portal.login({ password: adminPassword }, 'fixture-admin', true);
  const { plans } = await portal.getAdminDashboard(admin.token);
  const sites = [];
  for (const name of ['first', 'second']) {
    const owner = await portal.signup({ name, email: name + '@fixture.test', password: secret() }, name);
    await portal.updateUser(admin.token, owner.data.user.id, { planId: plans[0].id });
    const origin = await listen((req, res) => {
      if (req.url === '/sdk.js') res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(sdk);
      else res.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><title>Synthetic developer website</title>');
    });
    const key = await portal.issuePortalKey(owner.token, { name, origins: [origin] });
    sites.push({ origin, owner, key });
  }
  const [first, second] = sites;
  for (const [owner, other] of [[first, second], [second, first]]) {
    await assert.rejects(portal.configureKeyApplication(owner.owner.token, other.key.key.id, { origins: [owner.origin] }), { status: 404 });
  }
  signaling = spawn(process.execPath, ['services/signaling-server/server.js'], { stdio: ['ignore', 'pipe', 'ignore'],
    env: { NODE_ENV: 'development', PORT: '0', SIGNALING_HOST: '127.0.0.1', MUVLK_INTEGRATION_ENABLED: '1',
      ALLOWED_ORIGINS: 'https://room.example', MUVLK_INTEGRATION_REGISTRY_SECRET: process.env.MUVLK_INTEGRATION_REGISTRY_SECRET,
      MUVLK_INTEGRATION_REGISTRY_URL: registry + '/api/integration-registry' } });
  let startup = '';
  signaling.stdout.on('data', bytes => {
    if (controlOrigin) return;
    startup = (startup + bytes).slice(-2048);
    const port = /Listening on 127\.0\.0\.1:(\d+)/.exec(startup)?.[1];
    if (port) controlOrigin = 'http://127.0.0.1:' + port;
  });
  await expect.poll(() => controlOrigin, { timeout: 15000, intervals: [100] }).toBeTruthy();
  browser = await chromium.launch({ channel: 'chrome' });
  for (const site of sites) {
    await expect.poll(async () => {
      const result = await control(site, '/sessions', { maxParticipants: 2 });
      if (result.data?.sessionId) site.session = result.data;
      return Boolean(site.session);
    }, { timeout: 25000 }).toBe(true);
    site.pages = [await peer(site, 'guest-a'), await peer(site, 'guest-b')];
    await exchange(site, 'hello from ' + site.origin);
  }
  await portal.configureKeyApplication(first.owner.token, first.key.key.id, { origins: ['https://replacement.example'] });
  await expect.poll(() => first.pages[0].evaluate(() => window.client.connectedPeerIds.length), { timeout: 30000 }).toBe(0);
  const enrollment = await first.pages[0].evaluate(async () => {
    const sdk = await import('/sdk.js');
    const device = await sdk.DeviceIdentity.generate('fresh', 'browser', location.origin);
    return device.enrollment;
  });
  const fresh = await control(first, '/sessions', { maxParticipants: 2 });
  const denied = await control(first, '/sessions/' + fresh.data.sessionId + '/participants', enrollment);
  assert.equal(denied.status, 403);
  await exchange(second, 'still connected');
  await portal.revokePortalKey(second.owner.token, second.key.key.id);
  await expect.poll(async () => (await control(second, '/sessions/' + second.session.sessionId)).status, { timeout: 30000 }).toBe(401);
  console.log('Both developer sites exchanged encrypted chat. Foreign edits, removed origin and revoked key were denied.');
} finally {
  await browser?.close();
  if (signaling && signaling.exitCode === null) {
    const exited = new Promise(resolve => signaling.once('exit', resolve));
    signaling.kill(); await exited;
  }
  for (const server of servers) {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
}
