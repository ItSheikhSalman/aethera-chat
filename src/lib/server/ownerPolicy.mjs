// Owner sign-in authorizes controls; deployment feature flags do not hide them.
export const ownerWebEnabled = () => true;
export const ownerControlEnabled = () => true;
export const ownerSecureContext = (env = process.env) => env.NODE_ENV === 'production' || Boolean(env.VERCEL || env.RENDER);
