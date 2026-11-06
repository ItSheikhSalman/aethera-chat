import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { createNotificationDelivery } from '../services/whatsapp-bot/delivery.mjs';

await fs.mkdir('artifacts', { recursive: true });
const folder = await fs.mkdtemp(path.resolve('artifacts/payment-flow-'));
const port = process.env.TEST_PAYMENT_PORT || '3035', base = 'http://127.0.0.1:' + port;
const secret = crypto.randomBytes(32).toString('hex'), phone = '12025550199', other = '12025550198', admin = '12025550197';
const settingsFile = path.join(folder, 'settings.json');
await fs.writeFile(settingsFile, JSON.stringify({ botNumber: '12025550196', adminNumbers: admin, bridgeSecret: secret, sessionSecret: crypto.randomBytes(32).toString('hex'), publicUrl: base, paymentMethods: [{ id: 'test_bank', name: 'Test bank', instructions: 'Isolated test account. No real payment.' }] }));
const server = spawn(process.execPath, ['scripts/serve-payment-test.mjs'], {
  env: { ...process.env, NODE_ENV: 'development', TEST_PAYMENT_PORT: port, NEXT_DIST_DIR: '.next-payment-test', MUVLK_BOT_SETTINGS_FILE: settingsFile, MUVLK_DATA_DIR: path.join(folder, 'data'), WHATSAPP_BRIDGE_SECRET: secret, WHATSAPP_BOT_NUMBER: '12025550196', WHATSAPP_ADMIN_NUMBERS: admin, SESSION_SECRET: crypto.randomBytes(32).toString('hex') },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let logs = ''; server.stdout.on('data', chunk => { logs = (logs + chunk).slice(-5000); }); server.stderr.on('data', chunk => { logs = (logs + chunk).slice(-5000); });
const headers = { Authorization: 'Bearer ' + secret };
const request = (route, options = {}) => fetch(base + route, { ...options, signal: AbortSignal.timeout(30000) });
const event = async (from, text, replyTo) => {
  const response = await request('/api/wa/webhook', { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ from, text, replyTo, name: from===phone?'Ali Test':'Other Customer', id: crypto.randomUUID() }) });
  assert.equal(response.status, 200); assert.match(response.headers.get('cache-control'),/no-store/); return response.json();
};
async function login(from) {
  const issued = await event(from, 'login'), code = issued.replies.join(' ').match(/\*(\d{8})\*/)?.[1];
  assert.ok(code);
  const response = await request('/api/auth/wa/verify-otp', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify({ phone: from, code }) });
  assert.equal(response.status, 200);
  return response.headers.get('set-cookie').split(';')[0];
}
const sent = [];
const delivery = createNotificationDelivery({ config: () => ({ apiUrl: base, bridgeSecret: secret, adminNumbers: admin }), connected: () => true, ledgerFile: path.join(folder, 'delivery.json'), send: async (to, content) => { const key = { id: 'TESTMESSAGE' + (sent.length + 1) }; sent.push({ to, content, key }); return { key }; } });
async function checkout(cookie, planId = 'developer', interval = 'month') {
  const response = await request('/api/v1/billing/checkout', { method: 'POST', headers: { Cookie: cookie, Origin: base, 'Content-Type': 'application/json' }, body: JSON.stringify({ planId, interval, methodId: 'test_bank', amount: 0 }) });
  assert.equal(response.status, 201); return response.json();
}
const submit = (cookie, orderId, transactionId) => request('/api/v1/billing/submit', { method: 'POST', headers: { Cookie: cookie, Origin: base, 'Content-Type':'application/json' }, body: JSON.stringify({orderId,transactionId}) });
try {
  const deadline = Date.now() + 90000;
  while (true) {
    if (server.exitCode !== null) throw new Error('Test server failed: ' + logs);
    try { if ((await request('/api/status')).ok) break; } catch { /* Wait for Next startup. */ }
    if (Date.now() > deadline) throw new Error('Test server timed out: ' + logs);
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  assert.equal((await request('/api/wa/outbox')).status, 401);
  assert.equal((await request('/api/v1/billing/submit', { method: 'POST' })).status, 401);
  for (const text of ['hello','login please','please otp','!login','run']) assert.deepEqual((await event(phone, text)).replies, []);
  const cookie = await login(phone), otherCookie = await login(other);
  assert.equal((await request('/api/wa/webhook',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({from:admin,text:'done',replyTo:'FORGED',id:'FORGED'})})).status,401);
  const foreign = new FormData(); foreign.set('orderId','fake'); foreign.set('transactionId','fake');
  assert.equal((await request('/api/v1/billing/submit',{method:'POST',headers:{Cookie:cookie,Origin:'https://untrusted.example'},body:foreign})).status,403);
  await delivery.pump(); assert.equal(sent.length, 2, 'Each verified login gets one service notification');
  const purchase = await checkout(cookie); assert.equal(purchase.order.amount, 19); assert.equal(purchase.paymentUrl, '/checkout/' + purchase.order.orderId);
  assert.equal((await request(purchase.paymentUrl)).status, 200); assert.equal(sent.length, 2);
  await delivery.pump();assert.equal(sent.length,3);assert.equal(sent[2].to,admin);assert.match(sent[2].content.text,/New plan request/);
  assert.equal((await submit(cookie, purchase.order.orderId, '')).status, 400);
  assert.equal((await submit(otherCookie, purchase.order.orderId, 'TX-1001')).status, 404);
  const confirmed = await submit(cookie, purchase.order.orderId, 'TX-1001'); assert.equal(confirmed.status, 200);
  const submitted = (await confirmed.json()).order; assert.equal(submitted.status, 'SUBMITTED'); assert.equal(submitted.hasScreenshot, undefined); assert.equal(submitted.customerName,'Ali Test');
  assert.equal((await submit(cookie, purchase.order.orderId, 'TX-1001')).status, 200);
  const sessionBefore = await (await request('/api/auth/session', { headers: { Cookie: cookie } })).json(); assert.equal(sessionBefore.subscription, null);
  await delivery.pump(); assert.equal(sent.length, 4); assert.equal(sent[3].to,admin);
  const review = sent.find(item => item.to === admin && item.content.text?.startsWith('Plan purchase'));
  assert.ok(review); assert.match(review.content.text, /TX-1001/); assert.match(review.content.text,/Ali Test/); assert.ok(review.content.text.includes(phone)); assert.ok(!review.content.text.includes('Screenshot')); assert.match(review.content.text, /done/);
  assert.deepEqual((await event(phone, 'done', review.key.id)).replies, []);
  assert.deepEqual((await event(admin, 'done')).replies, []);
  assert.deepEqual((await event(admin, 'done', 'FAKEMESSAGE')).replies, []);
  const approval = await event(admin, 'done', review.key.id); assert.match(approval.replies[0], /Plan approved/);
  const account = await (await request('/api/auth/session', { headers: { Cookie: cookie } })).json(); assert.equal(account.plan, 'developer');
  await event(admin, 'done', review.key.id);
  assert.equal((await (await request('/api/auth/session', { headers: { Cookie: cookie } })).json()).subscription.expiresAt, account.subscription.expiresAt);
  await delivery.pump(); assert.equal(sent.length, 5); assert.equal(sent[4].to,phone); assert.match(sent[4].content.text,/Plan activated/);
  const second = await checkout(cookie, 'business', 'year');
  assert.equal((await submit(cookie, second.order.orderId, 'TX-1001')).status, 400);
  const unsupported=new FormData();unsupported.set('orderId',second.order.orderId);unsupported.set('transactionId','TX-1002');unsupported.set('screenshot',new File(['image'],'receipt.png',{type:'image/png'}));
  assert.equal((await request('/api/v1/billing/submit',{method:'POST',headers:{Cookie:cookie,Origin:base},body:unsupported})).status,415);
  assert.equal((await request('/api/v1/billing/submit',{method:'POST',headers:{Cookie:cookie,Origin:base,'Content-Type':'application/json'},body:JSON.stringify({orderId:second.order.orderId,transactionId:'TX-1002',screenshot:'invalid'})})).status,400);
  assert.equal((await submit(cookie,second.order.orderId,'TX-1002')).status,200);
  await delivery.pump(); assert.equal(sent.length,7); assert.equal(sent[5].to,admin);assert.equal(sent[6].to,admin);
  await event(admin,'done',review.key.id);
  assert.equal((await (await request('/api/auth/session',{headers:{Cookie:cookie}})).json()).plan,'developer');
  await event(admin,'done',sent[6].key.id); await delivery.pump(); assert.equal(sent.length,8); assert.equal(sent[7].to,phone);
  assert.equal((await request('/api/wa/receipt?notificationId=fake',{headers})).status,404);
  assert.ok(sent.every(item=>!item.content.image&&!item.content.document));
  assert.ok(!sent.filter(item=>item.to===phone).some(item=>item.content.text.includes('Transaction ID:')));
  const changed = await (await request('/api/auth/session', { headers: { Cookie: cookie } })).json(); assert.equal(changed.plan, 'business');
  // Exercise the opposite direction: bot checkout/payment, website ownership/status.
  const botPurchase=await event(other,'buy developer year test_bank');
  const botOrderId=botPurchase.replies[0].match(/MV[A-F0-9]{16}/)[0];
  const ownOrder=await request('/api/v1/billing/order?orderId='+botOrderId,{headers:{Cookie:otherCookie}});
  assert.equal(ownOrder.status,200);assert.equal((await ownOrder.json()).order.amount,190);
  assert.equal((await request('/api/v1/billing/order?orderId='+botOrderId,{headers:{Cookie:cookie}})).status,404);
  assert.match((await event(phone,'order '+botOrderId)).replies[0],/not found/);
  await event(other,'pay '+botOrderId+' TX-BOT-1003');await delivery.pump();
  const botReview=sent.find(item=>item.to===admin&&item.content.text.includes(botOrderId));assert.ok(botReview);
  assert.deepEqual((await event(other,'reject Invalid',botReview.key.id)).replies,[]);
  await event(admin,'reject Payment not found',botReview.key.id);
  await event(admin,'reject Payment not found',botReview.key.id);await delivery.pump();
  const rejected=await (await request('/api/v1/billing/order?orderId='+botOrderId,{headers:{Cookie:otherCookie}})).json();
  assert.equal(rejected.order.status,'REJECTED');
  assert.equal((await (await request('/api/auth/session',{headers:{Cookie:otherCookie}})).json()).subscription,null);
  assert.equal(sent.filter(item=>item.to===other&&item.content.text.startsWith('Payment request rejected.')).length,1);
  const direct=await checkout(otherCookie,'business','month');await delivery.pump();
  const directReview=sent.find(item=>item.to===admin&&item.content.text.includes(direct.order.orderId));assert.ok(directReview);
  assert.equal(direct.order.status,'PENDING');assert.equal(direct.order.transactionId,undefined);
  assert.deepEqual((await event(other,'done',directReview.key.id)).replies,[]);
  await event(admin,'done',directReview.key.id);await delivery.pump();
  assert.equal((await (await request('/api/auth/session',{headers:{Cookie:otherCookie}})).json()).plan,'business');
  assert.equal((await (await request('/api/wa/outbox', { headers: {...headers,'X-Muvlk-Bot-Scope':'admin-only'} })).json()).notifications.length, 0);
  await fs.writeFile(path.join(folder, 'result.json'), JSON.stringify({ passed: true, messages: sent.length, screenshotsRemoved: true, adminOnlyDetails: true, developerServiceNotifications: true, customerNameAndNumber: true, planSelectionNotifiesAdmin: true, manualAdminConfirmation: true, replyApproval: true, privateReceipts: true }));
  console.log('PASS: website OTP login, service notifications, checkout in both channels, order isolation, contextual admin approval/rejection and idempotency. No real WhatsApp messages or payments.');
} catch (error) {
  await fs.writeFile(path.join(folder, 'failure.txt'), error.stack + '\n' + logs); throw error;
} finally { server.kill(); }
