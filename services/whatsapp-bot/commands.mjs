// Exact commands shared by the WhatsApp transport and website billing engine.
// Account identity always comes from the verified sender, never an argument.
export function parseBotCommand(value, replyTo) {
  if (typeof value !== 'string' || value.length > 1000) return null;
  const text = value.trim();
  if (/^(login|otp)$/i.test(text)) return { kind: 'login' };
  if (/^(help|menu)$/i.test(text)) return { kind: 'help' };
  if (/^(plans|pricing)$/i.test(text)) return { kind: 'plans' };
  if (/^methods$/i.test(text)) return { kind: 'methods' };
  if (/^orders$/i.test(text)) return { kind: 'orders' };
  if (/^(account|status)$/i.test(text)) return { kind: 'account' };
  if (/^(key|keys)$/i.test(text)) return { kind: 'keys' };
  let match;
  if ((match = /^buy\s+([a-z0-9_-]{1,30})\s+(month|year)(?:\s+([a-z0-9_-]{1,30}))?$/i.exec(text))) {
    return { kind: 'buy', planId: match[1].toLowerCase(), interval: match[2].toLowerCase(), methodId: match[3]?.toLowerCase() };
  }
  if ((match = /^order\s+(MV[A-F0-9]{16})$/i.exec(text))) return { kind: 'order', orderId: match[1].toUpperCase() };
  if ((match = /^pay\s+(MV[A-F0-9]{16})\s+([a-z0-9][a-z0-9_./:-]{0,99})$/i.exec(text))) {
    return { kind: 'pay', orderId: match[1].toUpperCase(), transactionId: match[2].toUpperCase() };
  }
  if (typeof replyTo !== 'string' || !/^[a-zA-Z0-9_.:-]{1,200}$/.test(replyTo)) return null;
  if (/^done$/i.test(text)) return { kind: 'review', approve: true };
  if ((match = /^reject[ \t]+([^\r\n]{1,500})$/i.exec(text)) && match[1].trim()) return { kind: 'review', approve: false, reason: match[1].trim() };
  return null;
}
