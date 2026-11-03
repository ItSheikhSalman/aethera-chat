import { createWhatsAppOTP, normalizePhone, adminNumbers } from '../server/whatsappAuth.js';
import { getPlan } from '../payments/plans.js';
import { reviewPayment } from '../server/manualBilling.js';
import { findPaymentReviewMessage } from '../server/whatsappOutbox.js';
import { botSetting } from '../server/botSettings.js';
import { WEBSITE_ORIGIN } from '../publicOrigins.js';

export async function handleMessage({ from, text = '', replyTo, name }) {
  const phone = normalizePhone(from);
  if (!phone) throw new Error('A verified sender number is required.');
  const command = String(text).trim().toLowerCase();
  const result = { replies: [], notifications: [], forwardProofTo: [] };
  if (command === 'login' || command === 'otp') {
    const { code } = await createWhatsAppOTP({ phone, name });
    const url = botSetting('MUVLK_PUBLIC_URL', 'publicUrl', WEBSITE_ORIGIN).replace(/\/$/, '');
    result.replies.push('Your login code: *' + code + '*\n\nEnter it at ' + url + '/developer\nValid for 10 minutes.');
  } else if (command === 'done' && replyTo && adminNumbers().includes(phone)) {
    const review = (await findPaymentReviewMessage(phone, replyTo));
    if (!review) return result;
    const order = await reviewPayment({ admin: phone, orderId: review.orderId, approve: true });
    result.replies.push('Plan approved. ' + getPlan(order.planId).name + ' is active for +' + order.phone + '.\nOrder: ' + order.orderId);
  }
  return result;
}
