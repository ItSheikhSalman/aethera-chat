export default defineEventHandler(() => {
  return {
    status: 'ok',
    service: 'muvlk-nitro-signaling',
    version: '1.0.0',
    deployment: process.env.VERCEL_DEPLOYMENT_ID || 'local',
    timestamp: Date.now(),
  };
});
