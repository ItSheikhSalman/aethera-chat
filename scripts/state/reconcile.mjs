import { openStore } from '../../src/lib/server/storeEnvelope.js';

// Report counts only; identifiers, addresses, messages and key hashes stay private.
export function reconcileRecords(records) {
  const stores = Object.fromEntries(records.map(row => [row.name, openStore(row.name, row.envelope)]));
  const { billing, api_keys: keys, revoked_sessions: revoked } = stores;
  const fail = () => { throw new Error('State reconciliation failed; resolve duplicate or inconsistent historical records on an approved offline copy.'); };
  const unique = (values, key) => {
    const seen = new Set();
    for (const value of values) {
      const id = key(value);
      if (typeof id !== 'string' || !id || seen.has(id)) fail();
      seen.add(id);
    }
    return seen;
  };
  const orders = unique(billing.orders, order => order?.orderId);
  const activeRefs = billing.orders.filter(order => order.transactionId && ['SUBMITTED', 'PAID'].includes(order.status));
  unique(activeRefs, order => String(order.transactionId).trim().toUpperCase());
  for (const [email, sub] of Object.entries(billing.subscriptions)) {
    if (!sub || typeof sub !== 'object') fail();
    if (sub.orderId) {
      const order = billing.orders.find(item => item.orderId === sub.orderId);
      if (!order || order.status !== 'PAID' || (order.email && order.email !== email) || (order.planId && sub.planId !== order.planId)) fail();
    }
  }
  unique(keys.keys, key => key?.id); unique(keys.keys, key => key?.hash);
  for (const item of billing.audit || []) if (item.orderId && !orders.has(item.orderId)) fail();
  const outbox = billing.whatsappNotifications || [];
  unique(outbox, item => item?.id);
  for (const item of outbox) if ((item.orderId && !orders.has(item.orderId)) || (item.deliveredAt && !item.messageId)) fail();
  for (const expiry of Object.values(revoked.tokens)) if (!Number.isSafeInteger(expiry) || expiry <= 0) fail();
  return {
    stores: records.length, orders: orders.size, activePaymentReferences: activeRefs.length,
    subscriptions: Object.keys(billing.subscriptions).length, apiKeys: keys.keys.length,
    revokedSessions: Object.keys(revoked.tokens).length, auditRecords: (billing.audit || []).length,
    outboxPending: outbox.filter(item => !item.deliveredAt).length,
    outboxAcknowledged: outbox.filter(item => item.deliveredAt).length,
    rooms: stores.rooms.rooms.length, otpVerifiers: Object.keys(stores.otp.codes).length,
    botEvents: Object.keys(stores.bot_events.events).length,
  };
}
