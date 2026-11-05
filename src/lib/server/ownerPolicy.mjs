export const ownerWebEnabled = (env = process.env) => env.MUVLK_OWNER_WEB_ENABLED === '1';
export const ownerControlEnabled = (env = process.env) => ownerWebEnabled(env) && env.MUVLK_OWNER_CONTROL_ENABLED === '1';
export const ownerSecureContext = (env = process.env) => env.NODE_ENV === 'production' || Boolean(env.VERCEL || env.RENDER);
