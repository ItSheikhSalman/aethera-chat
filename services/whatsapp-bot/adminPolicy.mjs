// The canonical bot is private payment administration only. There is no
// compatibility switch that enables developer login/OTP commands.
export function isAdmin(number, configured) {
  if (typeof configured !== 'string' || !/^[1-9][0-9]{7,14}(,[1-9][0-9]{7,14})*$/.test(configured)) return false;
  return typeof number === 'string' && configured.split(',').includes(number);
}

export function isAdminEvent(event, configured) {
  return isAdmin(event?.from, configured) && typeof event?.text === 'string' && event.text.trim().toLowerCase() === 'done'
    && /^[a-zA-Z0-9_.:-]{1,200}$/.test(event.replyTo || '') && /^[a-zA-Z0-9_.:-]{1,200}$/.test(event.id || '');
}

export const isAdminNotification = (item, configured) => item?.type === 'payment_review' && isAdmin(item.to, configured);
