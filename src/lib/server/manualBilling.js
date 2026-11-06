import crypto from 'node:crypto';
import { readStore, updateStore } from './sharedStore.js';
import { getPlan, getPlanPrice } from '../payments/plans.js';
import { normalizePhone, normalizeWhatsAppName, accountEmail, adminNumbers, whatsappConfiguration } from './whatsappAuth.js';
import { readBotSettings, botSetting } from './botSettings.js';
import { appendWhatsAppNotification } from './whatsappOutbox.js';
import { WEBSITE_ORIGIN } from '../publicOrigins.js';

const STORE = 'billing';
const EMPTY = { orders: [], subscriptions: {}, audit: [] };
export async function paymentConfiguration() {
  let methods = [];
  try {
    const parsed = process.env.MANUAL_PAYMENT_METHODS ? JSON.parse(process.env.MANUAL_PAYMENT_METHODS) : readBotSettings().paymentMethods || [];
    if (Array.isArray(parsed)) methods = parsed.filter(m => /^[a-z0-9_-]{1,30}$/.test(m.id) && typeof m.name === 'string' && typeof m.instructions === 'string' && m.instructions.trim()).map(m => ({ id: m.id, name: m.name.slice(0, 60), instructions: m.instructions.slice(0, 2000) }));
  } catch { /* Missing configuration is shown as unavailable. */ }
  const bot = await whatsappConfiguration();
  return { configured: bot.configured && bot.admins.length > 0 && methods.length > 0, methods };
}
export async function customerOrders(phone) {
  return (await readStore(STORE, EMPTY)).orders.filter(o => o.phone === normalizePhone(phone)).slice(0, 30);
}
export async function findManualOrder(id) {
  return (await readStore(STORE, EMPTY)).orders.find(o => o.orderId === id && o.provider === 'whatsapp') || null;
}
export function publicManualOrder(order) {
  const { proof, reviewedBy, ...publicOrder } = order;
  return publicOrder;
}
export async function createManualOrder({ phone, name, planId, interval = 'month', methodId }) {
  phone = normalizePhone(phone);
  const config = await paymentConfiguration(), plan = getPlan(planId), admins = await adminNumbers();
  if (!phone) throw new Error('Sign in with WhatsApp first.');
  if (!config.configured) throw new Error('Payments are not configured yet. Please contact the operator.');
  if (!plan || plan.hidden || !['month', 'year'].includes(interval)) throw new Error('Choose an available plan and billing period.');
  const method = config.methods.find(m => m.id === methodId);
  if (!method) throw new Error('Choose a payment method.');
  return updateStore(STORE, EMPTY, data => {
    const pending = data.orders.find(o => o.phone === phone && o.planId === plan.id && o.interval === interval && o.methodId === methodId && ['PENDING', 'SUBMITTED'].includes(o.status) && Date.parse(o.expiresAt) > Date.now());
    if (pending) { if (!pending.customerName && name) pending.customerName = normalizeWhatsAppName(name); return pending; }
    if (data.orders.filter(o => o.phone === phone && ['PENDING', 'SUBMITTED'].includes(o.status) && Date.parse(o.expiresAt) > Date.now()).length >= 5) throw new Error('You already have five open orders. Complete an existing order first.');
    const record = { orderId: 'MV' + crypto.randomBytes(8).toString('hex').toUpperCase(), phone, customerName: normalizeWhatsAppName(name), email: accountEmail(phone), planId: plan.id, interval, amount: getPlanPrice(plan, interval), currency: 'USD', methodId, methodName: method.name, paymentInstructions: method.instructions, provider: 'whatsapp', status: 'PENDING', createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 7 * 86400000).toISOString() };
    data.orders.unshift(record);
    for (const admin of admins) appendWhatsAppNotification(data, {
      id: record.orderId + ':request:' + admin, type: 'payment_review', to: admin, orderId: record.orderId,
      text: 'New plan request.\nCustomer name: ' + (record.customerName || 'Not provided') + '\nCustomer number: +' + phone
        + '\nOrder: ' + record.orderId + '\nPlan: ' + plan.name + ' / ' + (interval === 'year' ? 'Yearly' : 'Monthly')
        + '\nAmount: $' + record.amount + ' USD\nPayment method: ' + record.methodName
        + '\n\nNo payment reference has been submitted yet. Confirm receipt of this payment independently before approving.'
        + '\nReply to this message with done to confirm payment and activate the plan, or reject <reason>.',
    });
    return record;
  });
}
export async function submitPaymentProof({ phone, orderId, transactionId, name }) {
  phone = normalizePhone(phone);
  transactionId = String(transactionId || '').trim().toUpperCase();
  const admins = await adminNumbers();
  if (!admins.length) throw new Error('Payment review is not configured. Please contact the operator.');
  if (!/^[A-Z0-9][A-Z0-9_./:-]{0,99}$/.test(transactionId)) throw new Error('Enter a payment transaction ID (up to 100 letters, numbers or reference separators).');
  return updateStore(STORE, EMPTY, data => {
    const order = data.orders.find(o => o.orderId === orderId && o.phone === phone && o.provider === 'whatsapp');
    if (!order) throw new Error('Order not found for your WhatsApp account.');
    if (order.status === 'SUBMITTED' && order.transactionId === transactionId) return order;
    if (order.status !== 'PENDING' || Date.parse(order.expiresAt) <= Date.now()) throw new Error('This order cannot accept a payment ID. Check its status or create a new order.');
    if (data.orders.some(o => o.transactionId === transactionId && ['SUBMITTED', 'PAID'].includes(o.status))) throw new Error('That transaction ID has already been submitted.');
    Object.assign(order, { status: 'SUBMITTED', transactionId, customerName: order.customerName || normalizeWhatsAppName(name), submittedAt: new Date().toISOString() });
    const plan = getPlan(order.planId), period = order.interval === 'year' ? 'Yearly' : 'Monthly';
    const details = '\nOrder: ' + order.orderId + '\nPlan: ' + plan.name + ' / ' + period + '\nAmount: $' + order.amount + ' USD\nPayment method: ' + order.methodName + '\nTransaction ID: ' + order.transactionId;
    for (const admin of admins) appendWhatsAppNotification(data, { id: order.orderId + ':review:' + admin, type: 'payment_review', to: admin, orderId, text: 'Plan purchase - approval required.\nCustomer name: ' + (order.customerName || 'Not provided') + '\nCustomer number: +' + phone + details + '\n\nCheck the transaction in your receiving account. Reply to this message with done to approve and activate this plan, or reject <reason> to reject it.' });
    return order;
  });
}
export async function reviewPayment({ admin, orderId, approve, reason }) {
  admin = normalizePhone(admin);
  if (!(await adminNumbers()).includes(admin)) throw new Error('Only a configured payment administrator can review payments.');
  if (!approve && !String(reason || '').trim()) throw new Error('Include a reason when rejecting a payment.');
  return updateStore(STORE, EMPTY, data => {
    const order = data.orders.find(o => o.orderId === orderId && o.provider === 'whatsapp');
    if (!order) throw new Error('Order not found.');
    if (order.status === (approve ? 'PAID' : 'REJECTED')) return order;
    if (!['PENDING', 'SUBMITTED'].includes(order.status)) throw new Error('An open payment request is required before review.');
    if (order.status === 'PENDING' && !(Date.parse(order.expiresAt) > Date.now())) throw new Error('This plan request has expired.');
    const now = new Date().toISOString();
    Object.assign(order, { status: approve ? 'PAID' : 'REJECTED', reviewedAt: now, reviewedBy: admin, reviewReason: String(reason || '').slice(0, 500) });
    if (approve) {
      const plan = getPlan(order.planId);
      if (!plan || plan.hidden) throw new Error('This plan is no longer available.');
      const current = data.subscriptions[order.email];
      const start = current?.planId === order.planId && current.status === 'active' ? Math.max(Date.now(), Date.parse(current.expiresAt) || 0) : Date.now();
      order.paidAt = now;
      data.subscriptions[order.email] = { planId: plan.id, status: 'active', startedAt: now, expiresAt: new Date(start + (order.interval === 'year' ? 365 : 30) * 86400000).toISOString(), apiKeyQuota: plan.apiKeyQuota, orderId: order.orderId };
    }
    (data.audit ||= []).push({ action: approve ? 'PAYMENT_APPROVED' : 'PAYMENT_REJECTED', orderId, actor: admin, at: now, reason: order.reviewReason });
    const url = botSetting('MUVLK_PUBLIC_URL', 'publicUrl', WEBSITE_ORIGIN).replace(/\/$/, '');
    if (approve) appendWhatsAppNotification(data, { id: order.orderId + ':reviewed:customer', type: 'plan_activation', to: order.phone, orderId, text: 'Plan activated successfully.\nYour ' + getPlan(order.planId).name + ' ' + (order.interval === 'year' ? 'yearly' : 'monthly') + ' plan is now active.\nOpen your workspace: ' + url + '/console' });
    else appendWhatsAppNotification(data, { id: order.orderId + ':reviewed:customer', type: 'plan_rejected', to: order.phone, orderId, text: 'Payment request rejected.\nOrder: ' + order.orderId + '\nReason: ' + order.reviewReason + '\nReview your order: ' + url + '/checkout/' + order.orderId });
    return order;
  });
}
export async function pendingReviews(admin) {
  if (!(await adminNumbers()).includes(normalizePhone(admin))) throw new Error('Administrator access required.');
  return (await readStore(STORE, EMPTY)).orders.filter(o => o.provider === 'whatsapp' && (o.status === 'SUBMITTED' || (o.status === 'PENDING' && Date.parse(o.expiresAt) > Date.now()))).slice(0, 30);
}
