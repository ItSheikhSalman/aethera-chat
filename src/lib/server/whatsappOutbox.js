import crypto from 'node:crypto';
import { readStore, updateStore } from './sharedStore.js';
import { normalizePhone, adminNumbers } from './whatsappAuth.js';

const EMPTY = { orders: [], subscriptions: {}, audit: [] };
export function appendWhatsAppNotification(data, notification) {
  const to = normalizePhone(notification.to);
  if (!to || typeof notification.text !== 'string' || !notification.text.trim()) throw new Error('A notification needs a recipient and message.');
  const queue = data.whatsappNotifications ||= [];
  const id = notification.id || crypto.randomUUID();
  const existing = queue.find(item => item.id === id);
  if (existing) return existing;
  const record = { ...notification, id, to, createdAt: new Date().toISOString(), deliveredAt: null };
  queue.push(record);
  return record;
}
export async function queueWhatsAppNotification(notification) {
  return updateStore('billing', EMPTY, data => appendWhatsAppNotification(data, notification));
}
export async function claimWhatsAppNotifications({ adminOnly = false } = {}) {
  const admins = adminOnly ? await adminNumbers() : [];
  return updateStore('billing', EMPTY, data => {
    const now = Date.now();
    const claimed = (data.whatsappNotifications || []).filter(item => !item.deliveredAt && !item.id.endsWith(':submitted:customer')
      && (!adminOnly || (item.type === 'payment_review' && admins.includes(item.to)))
      && (!item.leaseUntil || item.leaseUntil <= now)).slice(0, 20);
    for (const item of claimed) { item.leaseUntil = now + 300000; item.deliveryAttempts = (item.deliveryAttempts || 0) + 1; item.lastAttemptAt = new Date(now).toISOString(); }
    return claimed;
  });
}
export async function pendingWhatsAppNotifications() {
  // Suppress customer payment-detail messages queued by the previous flow.
  return ((await readStore('billing', EMPTY)).whatsappNotifications || []).filter(item => !item.deliveredAt && !item.id.endsWith(':submitted:customer')).slice(0, 20);
}
export async function findWhatsAppNotification(id) {
  return ((await readStore('billing', EMPTY)).whatsappNotifications || []).find(item => item.id === id) || null;
}
export async function findPaymentReviewMessage(admin, messageId) {
  return ((await readStore('billing', EMPTY)).whatsappNotifications || []).find(item => item.type === 'payment_review' && item.to === normalizePhone(admin) && item.messageId === messageId && item.deliveredAt) || null;
}
export async function markWhatsAppNotificationDelivered({ id, messageId }) {
  if (!/^[a-zA-Z0-9_.:-]{1,200}$/.test(messageId || '')) throw new Error('A valid WhatsApp message ID is required.');
  return updateStore('billing', EMPTY, data => {
    const item = (data.whatsappNotifications || []).find(record => record.id === id);
    if (!item) throw new Error('Notification not found.');
    if (item.deliveredAt) {
      if (item.messageId !== messageId) throw new Error('Notification was already delivered.');
      return item;
    }
    Object.assign(item, { messageId, deliveredAt: new Date().toISOString() });
    return item;
  });
}
