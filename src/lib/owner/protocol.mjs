// Shared wire types contain no environment access or private key material.
export const OWNER_ACTIONS = Object.freeze(['configure', 'verify', 'connect', 'pair', 'cancel', 'disconnect', 'recover', 'recovery-proof', 'billing']);
export class OwnerError extends Error {
  constructor(code = 'UNAVAILABLE', status = 503, retryAfterSeconds) {
    super(code); this.code = code; this.status = status;
    if (Number.isInteger(retryAfterSeconds) && retryAfterSeconds > 0) this.retryAfterSeconds = retryAfterSeconds;
  }
}
export function poolerHostname(value) {
  if (typeof value !== 'string' || value.length > 253) throw new OwnerError('INVALID_SUPAVISOR_HOST', 400);
  const host = value.trim().toLowerCase();
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.pooler\.supabase\.com$/.test(host)) throw new OwnerError('INVALID_SUPAVISOR_HOST', 400);
  return host;
}
export function accountNumber(value) {
  if (typeof value !== 'string' || !/^\+?[1-9][0-9 ()-]{6,25}$/.test(value.trim())) throw new OwnerError('INVALID_ACCOUNT', 400);
  const number = value.trim().replace(/[+ ()-]/g, '');
  if (!/^[1-9][0-9]{7,14}$/.test(number)) throw new OwnerError('INVALID_ACCOUNT', 400);
  return number;
}
export function actionPayload(action, input = {}) {
  if (!OWNER_ACTIONS.includes(action) || !input || typeof input !== 'object' || Array.isArray(input)) throw new OwnerError('INVALID_ACTION', 400);
  if (action === 'configure') {
    const botNumber = accountNumber(input.botNumber), adminNumber = accountNumber(input.adminNumber);
    if (botNumber === adminNumber) throw new OwnerError('ACCOUNTS_MUST_DIFFER', 400);
    return { botNumber, adminNumber, hostname: poolerHostname(input.hostname) };
  }
  if (action === 'billing') {
    if (!/^MV[A-F0-9]{16}$/.test(input.orderId || '') || typeof input.approve !== 'boolean' || typeof input.reason !== 'string' || input.reason.length > 500 || (!input.approve && !input.reason.trim())) throw new OwnerError('INVALID_PAYMENT_REVIEW', 400);
    return { orderId: input.orderId, approve: input.approve, reason: input.reason.trim() };
  }
  if (action === 'recovery-proof') {
    if (typeof input.receipt !== 'string' || input.receipt.length > 8192) throw new OwnerError('INVALID_RECOVERY_PROOF', 400);
    let packet;
    try { packet = JSON.parse(input.receipt); } catch { throw new OwnerError('INVALID_RECOVERY_PROOF', 400); }
    if (!packet?.proof || packet.proof.version !== 1 || !/^[A-Za-z0-9_-]{86}$/.test(packet.signature || '') || Object.keys(packet).some(key=>!['proof','signature'].includes(key))) throw new OwnerError('INVALID_RECOVERY_PROOF', 400);
    return { receipt: JSON.stringify(packet) };
  }
  if (Object.keys(input).length) throw new OwnerError('INVALID_ACTION', 400);
  return {};
}
export function base32(bytes) {
  let bits = 0, value = 0, result = '';
  for (const byte of bytes) { value = (value << 8) | byte; bits += 8; while (bits >= 5) { bits -= 5; result += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[(value >>> bits) & 31]; } }
  if (bits) result += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[(value << (5 - bits)) & 31];
  return result;
}
