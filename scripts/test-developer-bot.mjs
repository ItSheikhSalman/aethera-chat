import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

await fs.mkdir('artifacts', { recursive: true });
const directory = await fs.mkdtemp(path.resolve('artifacts/developer-bot-'));
for (const key of ['VERCEL','RENDER']) delete process.env[key];
Object.assign(process.env, {
  NODE_ENV:'test', MUVLK_STATE_BACKEND:'file', MUVLK_DATA_DIR:path.join(directory,'data'),
  MUVLK_BOT_SETTINGS_FILE:path.join(directory,'absent-settings.json'),
  WHATSAPP_BOT_NUMBER:'12025550100', WHATSAPP_ADMIN_NUMBERS:'12025550101,12025550109',
  WHATSAPP_BRIDGE_SECRET:crypto.randomBytes(32).toString('hex'), SESSION_SECRET:crypto.randomBytes(32).toString('hex'),
  MUVLK_STORAGE_SECRET:crypto.randomBytes(32).toString('hex'), MUVLK_PUBLIC_URL:'https://muvlk.example.test',
  MANUAL_PAYMENT_METHODS:JSON.stringify([{id:'test_bank',name:'Synthetic bank',instructions:'Synthetic instructions only.'}]),
});
const { processBotEvent } = await import('../src/lib/server/botEvents.js');
const { parseBotCommand } = await import('../services/whatsapp-bot/commands.mjs');
const { verifyWhatsAppOTP, accountEmail } = await import('../src/lib/server/whatsappAuth.js');
const { customerOrders, findManualOrder } = await import('../src/lib/server/manualBilling.js');
const { getSubscription } = await import('../src/lib/server/billing.js');
const { pendingWhatsAppNotifications, markWhatsAppNotificationDelivered } = await import('../src/lib/server/whatsappOutbox.js');
const { readStore, updateStore } = await import('../src/lib/server/sharedStore.js');
const { issueKey, verifyKey, revokeKey } = await import('../src/lib/server/apiKeys.js');
const phone='12025550102', other='12025550103', admin='12025550101';
const event = (from,text,extra={}) => processBotEvent({from,text,id:crypto.randomUUID(),name:'Synthetic customer',...extra});

test('Exact command parsing rejects recipient arguments, ambiguous approvals and invalid transaction/reply context',()=>{
  for(const text of ['otp 12025550199','login now','buy community','pay MV0123456789ABCDEF bad reference','done','reject','approve MV0123456789ABCDEF']) assert.equal(parseBotCommand(text),null);
  assert.equal(parseBotCommand('reject   ','REVIEW'),null);
  assert.equal(parseBotCommand('done','invalid reply'),null);
  assert.equal(parseBotCommand(' OTP ').kind,'login');
  assert.equal(parseBotCommand('reject Bank reference missing','REVIEW').approve,false);
});

test('OTP is sender-bound, single-use, throttled and absent from durable event responses and replays',async()=>{
  const input={from:'12025550104',text:'otp',id:'once',name:'Synthetic login'};
  const results=await Promise.all([processBotEvent(input),processBotEvent(input)]);
  assert.equal(results.filter(result=>result.replies.length).length,1);
  const code=results.find(result=>result.replies.length).replies[0].match(/\*(\d{8})\*/)[1];
  assert(!JSON.stringify(await readStore('bot_events',{})).includes(code));
  assert(!JSON.stringify(await readStore('otp',{})).includes(code));
  await assert.rejects(verifyWhatsAppOTP({code,phone:other,rateKey:'wrong'}),/Invalid number/);
  assert.equal((await verifyWhatsAppOTP({code,phone:input.from,rateKey:'valid'})).email,accountEmail(input.from));
  await assert.rejects(verifyWhatsAppOTP({code,phone:input.from,rateKey:'replay'}),/Invalid number/);
  assert.deepEqual((await processBotEvent(input)).replies,[]);
  assert(!/\*\d{8}\*/.test((await event(input.from,'login')).replies.join('')));
  const legacyKey=crypto.createHash('sha256').update(input.from+':legacy').digest('hex');
  await updateStore('bot_events',{},state=>{state.events[legacyKey]={expiresAt:Date.now()+600000,result:results.find(result=>result.replies.length)};});
  assert.deepEqual((await processBotEvent({...input,id:'legacy'})).replies,[]);
  assert(!JSON.stringify(await readStore('bot_events',{})).includes(code));
});

test('Bot and website share orders, paid-only keys and sender-scoped account status; only quoted admin review activates',async()=>{
  assert.match((await event(phone,'menu')).replies[0],/buy <plan>/);
  const plans=(await event(phone,'plans')).replies[0];assert.match(plans,/\$19\/month/);assert(!plans.includes('community'));
  assert.match((await event(phone,'methods')).replies[0],/test_bank/);
  assert.match((await event(phone,'keys')).replies[0],/\/console/);
  assert.match((await event(phone,'account')).replies[0],/No active/);
  await assert.rejects(issueKey({name:'Before payment',email:accountEmail(phone)}),/paid plan/);
  const input={id:'purchase-once'};
  const purchase=await event(phone,'buy developer month',input);
  const id=purchase.replies[0].match(/MV[A-F0-9]{16}/)[0];
  assert.deepEqual(await event(phone,'buy developer month',input),purchase);
  assert.equal((await customerOrders(phone)).length,1);
  assert.equal((await findManualOrder(id)).amount,19);
  assert.match((await event(phone,'order '+id)).replies[0],/PENDING/);
  assert.match((await event(other,'order '+id)).replies[0],/not found/);
  assert(!(await event(other,'orders')).replies.join('').includes(id));
  await event(other,'pay '+id+' SYNTHETIC-A');assert.equal((await findManualOrder(id)).status,'PENDING');
  await event(phone,'pay '+id+' SYNTHETIC-A');
  await event(phone,'pay '+id+' SYNTHETIC-A');
  assert.equal((await findManualOrder(id)).status,'SUBMITTED');
  const notices=(await pendingWhatsAppNotifications()).filter(item=>item.orderId===id);assert.equal(notices.length,4);
  assert(notices.every(item=>item.type==='payment_review'));
  const notice=notices.find(item=>item.to===admin);
  await markWhatsAppNotificationDelivered({id:notice.id,messageId:'SYNTHETIC_REVIEW'});
  for(const [from,text,replyTo] of [[phone,'done','SYNTHETIC_REVIEW'],[admin,'done',undefined],[admin,'done','FABRICATED'],['12025550109','done','SYNTHETIC_REVIEW']]) {
    assert.deepEqual((await event(from,text,{replyTo})).replies,[]);
    assert.equal(await getSubscription(accountEmail(phone)),null);
  }
  await event(admin,'done',{replyTo:'SYNTHETIC_REVIEW'});
  const expiresAt=(await getSubscription(accountEmail(phone))).expiresAt;
  await event(admin,'done',{replyTo:'SYNTHETIC_REVIEW'});
  assert.equal((await getSubscription(accountEmail(phone))).expiresAt,expiresAt);
  assert.match((await event(phone,'status')).replies[0],/Developer - active/);
  const {raw,record}=await issueKey({name:'Synthetic key',email:accountEmail(phone)});assert(await verifyKey(raw));
  await revokeKey(record.id,accountEmail(phone));assert.equal(await verifyKey(raw),null);
  assert.equal((await pendingWhatsAppNotifications()).filter(item=>item.type==='plan_activation'&&item.orderId===id).length,1);
});

test('Plan selection queues one request per admin; only delivered quoted admin approval activates without a transaction field',async()=>{
  const customer='12025550108';
  const purchase=await event(customer,'buy developer month'), id=purchase.replies[0].match(/MV[A-F0-9]{16}/)[0];
  await event(customer,'buy developer month');
  const notices=(await pendingWhatsAppNotifications()).filter(item=>item.orderId===id);assert.equal(notices.length,2);
  assert(notices.every(item=>item.type==='payment_review'&&item.text.includes('Confirm receipt')));
  assert.equal((await findManualOrder(id)).status,'PENDING');assert.equal(await getSubscription(accountEmail(customer)),null);
  const notice=notices.find(item=>item.to===admin);
  assert.deepEqual((await event(admin,'done',{replyTo:'NOT_DELIVERED'})).replies,[]);
  await markWhatsAppNotificationDelivered({id:notice.id,messageId:'SELECTION_REVIEW'});
  assert.deepEqual((await event(customer,'done',{replyTo:'SELECTION_REVIEW'})).replies,[]);
  await event(admin,'done',{replyTo:'SELECTION_REVIEW'});
  const first=await getSubscription(accountEmail(customer));assert.equal(first.planId,'developer');
  await event(admin,'done',{replyTo:'SELECTION_REVIEW'});assert.equal((await getSubscription(accountEmail(customer))).expiresAt,first.expiresAt);
  assert.equal((await findManualOrder(id)).transactionId,undefined);
  const billing=await readStore('billing',{});assert.equal(billing.audit.filter(item=>item.orderId===id).length,1);
  assert.equal(billing.whatsappNotifications.filter(item=>item.orderId===id&&item.type==='plan_activation').length,1);
  const pending=await event(customer,'buy business month'), expiredId=pending.replies[0].match(/MV[A-F0-9]{16}/)[0];
  const pendingNotice=(await readStore('billing',{})).whatsappNotifications.find(item=>item.orderId===expiredId&&item.to===admin);
  await markWhatsAppNotificationDelivered({id:pendingNotice.id,messageId:'EXPIRED_REQUEST'});
  await updateStore('billing',{},data=>{data.orders.find(item=>item.orderId===expiredId).expiresAt=new Date(Date.now()-1).toISOString();});
  await event(admin,'done',{replyTo:'EXPIRED_REQUEST'});assert.equal((await findManualOrder(expiredId)).status,'PENDING');
});

test('Rejection notifies only the customer, remains idempotent and never activates or exposes another account',async()=>{
  const purchase=await event(other,'buy business year test_bank');
  const id=purchase.replies[0].match(/MV[A-F0-9]{16}/)[0];
  await event(other,'pay '+id+' SYNTHETIC-A');assert.equal((await findManualOrder(id)).status,'PENDING','Transaction IDs cannot be reused');
  await event(other,'pay '+id+' SYNTHETIC-B');
  const notice=(await pendingWhatsAppNotifications()).find(item=>item.orderId===id&&item.to===admin);
  await markWhatsAppNotificationDelivered({id:notice.id,messageId:'REJECT_REVIEW'});
  assert.deepEqual((await event(phone,'reject invalid',{replyTo:'REJECT_REVIEW'})).replies,[]);
  await event(admin,'reject Payment not found',{replyTo:'REJECT_REVIEW'});
  await event(admin,'reject Payment not found',{replyTo:'REJECT_REVIEW'});
  assert.equal((await findManualOrder(id)).status,'REJECTED');assert.equal(await getSubscription(accountEmail(other)),null);
  const notices=(await pendingWhatsAppNotifications()).filter(item=>item.type==='plan_rejected'&&item.orderId===id);
  assert.equal(notices.length,1);assert.equal(notices[0].to,other);
  const audit=(await readStore('billing',{})).audit.filter(item=>item.orderId===id);assert.equal(audit.length,1);assert.equal(audit[0].action,'PAYMENT_REJECTED');
});

test('Command rate limits and open-order limits persist without a production connection',async()=>{
  const limitedPhone='12025550106';
  for(let i=0;i<30;i++) assert.equal((await event(limitedPhone,'help')).ok,true);
  assert.equal((await event(limitedPhone,'plans')).limited,true);
  const pendingPhone='12025550107';
  process.env.MANUAL_PAYMENT_METHODS=JSON.stringify([{id:'a',name:'Synthetic A',instructions:'Test only'},{id:'b',name:'Synthetic B',instructions:'Test only'}]);
  assert.match((await event(pendingPhone,'buy developer month')).replies[0],/choose a payment method/);
  for(const command of ['buy developer month a','buy developer year a','buy business month a','buy business year a','buy developer month b']) await event(pendingPhone,command);
  assert.equal((await customerOrders(pendingPhone)).length,5);
  await event(pendingPhone,'buy business year b');assert.equal((await customerOrders(pendingPhone)).length,5);
  await event(pendingPhone,'buy community month a');assert.equal((await customerOrders(pendingPhone)).length,5);
});
