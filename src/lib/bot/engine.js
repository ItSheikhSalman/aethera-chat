import { createWhatsAppOTP, normalizePhone, adminNumbers, accountEmail } from '../server/whatsappAuth.js';
import { PLANS, getPlan, getPlanPrice } from '../payments/plans.js';
import { createManualOrder, customerOrders, findManualOrder, paymentConfiguration, reviewPayment, submitPaymentProof } from '../server/manualBilling.js';
import { getSubscription } from '../server/billing.js';
import { findPaymentReviewMessage } from '../server/whatsappOutbox.js';
import { botSetting } from '../server/botSettings.js';
import { WEBSITE_ORIGIN } from '../publicOrigins.js';
import { parseBotCommand } from '../../../services/whatsapp-bot/commands.mjs';

const orderSummary = order => 'Order: ' + order.orderId + '\n' + (getPlan(order.planId)?.name || order.planId)
  + ' / ' + order.interval + ' - $' + order.amount + ' ' + order.currency + '\nStatus: ' + order.status;

export async function handleMessage({ from, text = '', replyTo, name }) {
  const phone = normalizePhone(from);
  if (!phone) throw new Error('A verified sender number is required.');
  const command = parseBotCommand(text, replyTo);
  const result = { replies: [], notifications: [], forwardProofTo: [] };
  if (!command) return result;
  const url = botSetting('MUVLK_PUBLIC_URL', 'publicUrl', WEBSITE_ORIGIN).replace(/\/$/, '');
  if (command.kind === 'login') {
    const { code } = await createWhatsAppOTP({ phone, name });
    result.replies.push('Your login code: *' + code + '*\n\nEnter it at ' + url + '/developer\nValid for 10 minutes.');
  } else if (command.kind === 'help') {
    result.replies.push('Muvlk\n\notp or login - get your website sign-in code\nplans - available plans and prices\nmethods - payment method IDs\nbuy <plan> <month|year> [method] - create an order\norders - your recent orders\norder <order ID> - your order status\npay <order ID> <transaction ID> - request payment review\naccount - your subscription\nkeys - open API key management\n\nWebsite: ' + url + '/developer');
  } else if (command.kind === 'plans') {
    result.replies.push(PLANS.filter(plan => !plan.hidden).map(plan => plan.name + ' (' + plan.id + ') - $'
      + getPlanPrice(plan, 'month') + '/month or $' + getPlanPrice(plan, 'year') + '/year; ' + plan.apiKeyQuota + ' API keys').join('\n')
      + '\n\nSend methods, then buy <plan> <month|year> <method>. Payment requires administrator review.');
  } else if (command.kind === 'methods') {
    const config = await paymentConfiguration();
    result.replies.push(config.configured ? config.methods.slice(0, 20).map(method => method.id + ' - ' + method.name).join('\n')
      + '\n\nSend buy <plan> <month|year> <method>. Full instructions appear on your order.' : 'Payments are not configured yet. Please contact the operator.');
  } else if (command.kind === 'buy') {
    const config = await paymentConfiguration();
    const methodId = command.methodId || (config.methods.length === 1 ? config.methods[0].id : null);
    if (!methodId) result.replies.push('Send methods to choose a payment method, then buy <plan> <month|year> <method>.');
    else {
      const order = await createManualOrder({ phone, name, planId: command.planId, interval: command.interval, methodId });
      result.replies.push(orderSummary(order) + '\nPayment method: ' + order.methodName + '\n' + order.paymentInstructions
        + '\n\nYour plan request is queued for the administrator. They can confirm payment and activate it by replying done.'
        + '\n\nAfter paying, send pay ' + order.orderId + ' <transaction ID>. Never send passwords or OTPs as a payment reference.'
        + '\nOr open: ' + url + '/checkout/' + order.orderId);
    }
  } else if (command.kind === 'orders') {
    const orders = await customerOrders(phone);
    result.replies.push(orders.length ? orders.slice(0, 10).map(orderSummary).join('\n\n') + '\n\nAll orders: ' + url + '/console' : 'You have no orders yet. Send plans to get started.');
  } else if (command.kind === 'order') {
    const order = await findManualOrder(command.orderId);
    result.replies.push(order?.phone === phone ? orderSummary(order) + '\nOpen: ' + url + '/checkout/' + order.orderId : 'Order not found for your WhatsApp account.');
  } else if (command.kind === 'pay') {
    const order = await submitPaymentProof({ phone, name, orderId: command.orderId, transactionId: command.transactionId });
    result.replies.push('Payment request submitted.\nOrder: ' + order.orderId + '\nAn administrator must verify the payment before activation. Send order ' + order.orderId + ' to check its status.');
  } else if (command.kind === 'account') {
    const subscription = await getSubscription(accountEmail(phone));
    result.replies.push(subscription ? (getPlan(subscription.planId)?.name || subscription.planId) + ' - ' + subscription.status
      + (subscription.expiresAt ? '\nExpires: ' + subscription.expiresAt : '') + '\nWorkspace: ' + url + '/console' : 'No active subscription. Send plans to choose a plan.');
  } else if (command.kind === 'keys') {
    result.replies.push('Create and manage API keys securely in your website workspace: ' + url + '/console\nSend otp to sign in. An active paid plan is required. API secrets are never sent in WhatsApp.');
  } else if (command.kind === 'review' && (await adminNumbers()).includes(phone)) {
    const review = (await findPaymentReviewMessage(phone, replyTo));
    if (!review) return result;
    const order = await reviewPayment({ admin: phone, orderId: review.orderId, approve: command.approve, reason: command.reason });
    result.replies.push(command.approve ? 'Plan approved. ' + getPlan(order.planId).name + ' is active for +' + order.phone + '.\nOrder: ' + order.orderId
      : 'Payment rejected.\nOrder: ' + order.orderId);
  }
  return result;
}
