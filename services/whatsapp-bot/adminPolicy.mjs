import { parseBotCommand } from './commands.mjs';

// Customer commands use verified sender identity; payment decisions stay admin-only.
const validAdmins = configured => typeof configured === 'string' && /^[1-9][0-9]{7,14}(,[1-9][0-9]{7,14})*$/.test(configured);
export function isAdmin(number, configured) {
  if (!validAdmins(configured)) return false;
  return typeof number === 'string' && configured.split(',').includes(number);
}

export function isAdminEvent(event, configured) {
  return isAdmin(event?.from, configured) && parseBotCommand(event?.text, event?.replyTo)?.kind === 'review'
    && /^[a-zA-Z0-9_.:-]{1,160}$/.test(event.id || '');
}

export const isAdminNotification = (item, configured) => item?.type === 'payment_review' && isAdmin(item.to, configured);

export function isBotEvent(event, configured) {
  if (!validAdmins(configured)
    || !/^[1-9][0-9]{7,14}$/.test(event?.from || '')
    || !/^[a-zA-Z0-9_.:-]{1,160}$/.test(event?.id || '')) return false;
  const command = parseBotCommand(event.text, event.replyTo);
  return Boolean(command && (command.kind !== 'review' || isAdminEvent(event, configured)));
}

export function isServiceNotification(item, configured) {
  return validAdmins(configured) && (isAdminNotification(item, configured) ||
    (['login_success', 'plan_activation', 'plan_rejected'].includes(item?.type)
      && /^[1-9][0-9]{7,14}$/.test(item?.to || '')));
}
