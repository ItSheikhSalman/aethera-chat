import crypto from 'node:crypto';
import { updateStore, withStoreTransaction, stateBackend } from './sharedStore.js';
import { createOwnerAuth, equal, audit, ownerState, rate } from './ownerAuth.mjs';
import { OwnerError, actionPayload } from '../owner/protocol.mjs';
import { privateJSON } from './privateRequest.js';
import { ownerWebEnabled, ownerControlEnabled, ownerSecureContext } from './ownerPolicy.mjs';
import { adminNumbers } from './whatsappAuth.js';
import { botSetting } from './botSettings.js';
import { WEBSITE_ORIGIN } from '../publicOrigins.js';
import { pendingReviews, reviewPayment } from './manualBilling.js';
import { channelKey, packetFrom, packetHeaders, signPacket, verifyPacket, sanitizedStatus, bridgeProof } from '../../../services/whatsapp-bot/ownerChannel.mjs';

const EMPTY = { sessions: {} };
const headers = { 'Cache-Control': 'no-store, max-age=0', Pragma: 'no-cache', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow, noarchive' };
const production = ownerSecureContext;
const cookieName = () => production() ? '__Host-muvlk_owner' : 'muvlk_owner_local';
const preauthName = () => production() ? '__Host-muvlk_owner_csrf' : 'muvlk_owner_csrf_local';
const auth = () => createOwnerAuth({ mutate: callback => updateStore('bot_sessions', EMPTY, callback) });
function cookie(request, name) { return request.headers.get('cookie')?.split(';').map(v => v.trim()).find(v => v.startsWith(name + '='))?.slice(name.length + 1) || ''; }
function response(body, status = 200, setCookie) { return Response.json(body, { status, headers: { ...headers, ...(setCookie ? { 'Set-Cookie': setCookie } : {}), ...(status === 429 && body.retryAfterSeconds ? { 'Retry-After': String(body.retryAfterSeconds) } : {}) } }); }
function setCookie(name, value, age) { return `${name}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${production() ? '; Secure' : ''}`; }
function enabled(request) {
  if (!ownerWebEnabled()) throw new OwnerError('SETUP_NOT_ENABLED', 503);
  const origin = new URL(process.env.MUVLK_OWNER_ORIGIN || WEBSITE_ORIGIN);
  if (origin.href !== origin.origin + '/' || (origin.protocol !== 'https:' && !(!production() && ['127.0.0.1', 'localhost'].includes(origin.hostname)))) throw new OwnerError();
  const requested = new URL(request.url);
  // Next's development middleware canonicalizes 127.0.0.1 to localhost.
  const localAlias = !production() && origin.protocol === 'http:' && requested.protocol === 'http:' && requested.port === origin.port &&
    ['127.0.0.1','localhost'].includes(requested.hostname) && ['127.0.0.1','localhost'].includes(origin.hostname);
  if (requested.origin !== origin.origin && !localAlias) throw new OwnerError('ORIGIN_REJECTED', 403);
  if ((process.env.VERCEL || process.env.RENDER || production()) && stateBackend() !== 'postgres') throw new OwnerError();
  return origin.origin;
}
function sameOrigin(request, origin) {
  if (request.headers.get('origin') !== origin || ![null, 'same-origin'].includes(request.headers.get('sec-fetch-site'))) throw new OwnerError('CSRF_REJECTED', 403);
}
function configMatchesWebsite(config) {
  return Boolean(config && equal(adminNumbers().join(','), config.adminNumber) && equal(botSetting('WHATSAPP_BOT_NUMBER', 'botNumber'), config.botNumber));
}
function publicStatus(state, record) {
  const live = ownerControlEnabled() && state.worker && Date.now() - state.worker.at < 45000;
  const status = live ? sanitizedStatus(state.worker.status) : sanitizedStatus({ error: 'CONTROL_UNAVAILABLE' });
  if (!record.pairingUntil || record.pairingUntil <= Date.now() || record.pairingId !== state.worker?.pairingId) delete status.qr;
  if (!live) { status.canPair = false; status.canRecover = false; }
  return { status, workerOnline: Boolean(live), controlsEnabled: ownerControlEnabled(), config: state.config ? { hostname: state.config.hostname, botConfigured: true, adminConfigured: true, accountsDistinct: state.config.botNumber !== state.config.adminNumber } : null,
    pairingExpiresAt: record.pairingUntil && record.pairingId === state.worker?.pairingId ? record.pairingUntil : null,
    command: state.command ? { action: state.command.action, state: state.command.state, expiresAt: state.command.expiresAt } : null,
    audit: state.audit.slice(-20).reverse() };
}
async function worker(request) {
  if (!ownerControlEnabled()) throw new OwnerError('CONTROL_NOT_ENABLED', 503);
  if (request.method !== 'POST' || request.headers.has('origin') || request.headers.has('cookie')) throw new OwnerError('OWNER_REQUIRED', 401);
  const key = channelKey(process.env);
  const body = JSON.stringify(await privateJSON(request, 60000));
  let input, packet;
  try { packet = packetFrom(request.headers, body); input = verifyPacket(key, 'worker', packet); }
  catch { throw new OwnerError('OWNER_REQUIRED', 401); }
  const result = await updateStore('bot_sessions', EMPTY, document => {
    const state = ownerState(document), now = Date.now();
    for (const [nonce, expiry] of Object.entries(state.nonces)) if (expiry <= now) delete state.nonces[nonce];
    if (state.nonces[packet.nonce] || Object.keys(state.nonces).length >= 100) throw new OwnerError('REPLAY_REJECTED', 409);
    state.nonces[packet.nonce] = now + 60000;
    rate(state, 'worker', 60, 60000, now);
    const status = sanitizedStatus(input.status);
    const bridge = bridgeProof(botSetting('WHATSAPP_BRIDGE_SECRET', 'bridgeSecret'), packet.nonce);
    status.bridge = bridge && equal(bridge, input.bridgeProof) && configMatchesWebsite(state.config) ? 'verified' : 'mismatch';
    if (status.bridge !== 'verified') { status.canPair = false; status.canRecover = false; }
    state.worker = { at: now, status, pairingId: /^[a-f0-9-]{36}$/.test(input.pairingId || '') ? input.pairingId : null };
    const command = state.command;
    if (command && command.state === 'delivered' && input.completed === command.id) {
      command.state = input.ok === true ? 'completed' : 'blocked';
      audit(state, command.action, command.state, now);
    }
    if (command?.state === 'queued' && command.expiresAt <= now) command.state = 'expired';
    let dispatch = null;
    if (command?.state === 'queued') {
      // Persist delivery BEFORE returning it. A lost response is deliberately
      // ambiguous and is never automatically replayed against WhatsApp.
      command.state = 'delivered'; dispatch = { id: command.id, action: command.action, expiresAt: command.expiresAt, config: state.config, receipt: state.recoveryReceipt || null };
    }
    return { command: dispatch, bridgeVerified: status.bridge === 'verified' };
  });
  const reply = signPacket(key, 'website', result, packet.nonce);
  return new Response(reply.body, { headers: { ...headers, ...packetHeaders(reply) } });
}
export async function ownerRequest(request, operation) {
  try {
    const origin = enabled(request);
    if (operation === 'worker') return await worker(request);
    const manager = auth(), token = cookie(request, cookieName());
    if (request.method === 'GET') {
      if (operation === 'session') {
        const info = await manager.info(token);
        if (info.authenticated) return response(info);
        const csrf = crypto.randomBytes(32).toString('base64url');
        return response({ ...info, csrf }, 200, setCookie(preauthName(), csrf, 600));
      }
      if (operation === 'status') return response(await manager.authorized(token, undefined, (state, record) => publicStatus(state, record)));
      if (operation === 'billing') return response(await withStoreTransaction(['billing', 'bot_sessions'], () => manager.authorized(token, undefined, async state => {
        if (!configMatchesWebsite(state.config)) throw new OwnerError('BRIDGE_CONFIGURATION_MISMATCH', 409);
        return { orders: (await pendingReviews(state.config.adminNumber)).map(order => ({ orderId: order.orderId, customerName: order.customerName, planId: order.planId, amount: order.amount, currency: order.currency, methodName: order.methodName, transactionId: order.transactionId })) };
      })));
      throw new OwnerError('NOT_FOUND', 404);
    }
    if (request.method !== 'POST') throw new OwnerError('METHOD_NOT_ALLOWED', 405);
    sameOrigin(request, origin);
    const csrf = request.headers.get('x-muvlk-owner-csrf');
    if (['bootstrap', 'login'].includes(operation)) {
      if (!/^[A-Za-z0-9_-]{43}$/.test(csrf || '') || !equal(cookie(request, preauthName()), csrf)) throw new OwnerError('CSRF_REJECTED', 403);
      const input = await privateJSON(request, 2048), result = await manager[operation](input);
      return response({ authenticated: true, csrf: result.csrf, expiresAt: result.expiresAt, loginMethod: result.loginMethod }, 200, setCookie(cookieName(), result.token, 1800));
    }
    if (operation === 'logout') return response(await manager.logout(token, csrf), 200, setCookie(cookieName(), '', 0));
    if (operation === 'wake') {
      if (!ownerControlEnabled()) throw new OwnerError('CONTROL_NOT_ENABLED', 503);
      await manager.authorized(token, csrf, state => { rate(state, 'wake', 1, 60000, Date.now()); audit(state, 'wake', 'requested', Date.now()); });
      // One fixed public health request can wake the existing Free service.
      // It carries no private headers and exposes no management functionality.
      let available = false;
      try { available = (await fetch('https://muvlk.onrender.com/healthz', { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10000) })).ok; } catch { /* Cold starts can exceed this request's deadline. */ }
      return response({ requested: true, available }, 202);
    }
    if (operation === 'reauthenticate') return response(await manager.reauthenticate(token, csrf, await privateJSON(request, 12000)));
    if (operation !== 'action') throw new OwnerError('NOT_FOUND', 404);
    const input = await privateJSON(request, 12000), payload = actionPayload(input.action, input.payload);
    const result = await withStoreTransaction(['billing', 'bot_sessions'], () => manager.authorized(token, csrf, async (state, record) => {
      if (!['configure', 'connect', 'cancel', 'disconnect'].includes(input.action)) manager.consume(record, input.ticket, input.action, payload);
      if (input.action === 'billing') {
        if (!configMatchesWebsite(state.config)) throw new OwnerError('BRIDGE_CONFIGURATION_MISMATCH', 409);
        await reviewPayment({ admin: state.config.adminNumber, ...payload });
      } else if (['configure', 'recovery-proof'].includes(input.action)) {
        // Configuration is a protected proposal. It never changes provider
        // environment variables, secrets or a previously imported bot identity.
        if (state.command && ['queued', 'delivered'].includes(state.command.state)) throw new OwnerError('COMMAND_UNRESOLVED', 409);
        if (input.action === 'configure') { state.config = payload; state.recoveryReceipt = null; }
        else state.recoveryReceipt = payload.receipt;
        state.worker = null;
      } else {
        if (!ownerControlEnabled()) throw new OwnerError('CONTROL_NOT_ENABLED', 503);
        const status = publicStatus(state, record);
        if (!state.config || !status.workerOnline) throw new OwnerError('WORKER_UNAVAILABLE', 409);
        if (state.command && ['queued', 'delivered'].includes(state.command.state)) throw new OwnerError('COMMAND_UNRESOLVED', 409);
        if (input.action === 'pair' && !status.status.canPair) throw new OwnerError('PAIRING_PREREQUISITES_REQUIRED', 409);
        if (input.action === 'recover' && !status.status.canRecover) throw new OwnerError('RECOVERY_REQUIRED', 409);
        const id = crypto.randomUUID(), expiresAt = Date.now() + 90000;
        state.command = { id, action: input.action, state: 'queued', expiresAt };
        if (['pair', 'connect'].includes(input.action)) { record.pairingId = id; record.pairingUntil = expiresAt; }
        if (['cancel', 'disconnect'].includes(input.action)) { for (const session of Object.values(state.sessions)) { delete session.pairingId; delete session.pairingUntil; } }
      }
      audit(state, input.action, 'authorized', Date.now()); return { ok: true };
    }));
    return response(result);
  } catch (error) {
    const known = error instanceof OwnerError;
    return response({ error: known ? error.code : 'UNAVAILABLE', ...(known && error.code === 'RATE_LIMITED' && error.retryAfterSeconds ? { retryAfterSeconds: error.retryAfterSeconds } : {}) }, known ? error.status : 503);
  }
}
