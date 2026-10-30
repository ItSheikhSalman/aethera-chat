export function runtimeConfig(env = process.env) {
  const rawPort = String(env.PORT || env.WHATSAPP_PORT || '3001');
  const port = Number(rawPort);
  if (!/^\d+$/.test(rawPort) || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Set PORT or WHATSAPP_PORT to a valid TCP port.');
  const configuredOrigin = env.WHATSAPP_CONTROL_ORIGIN || env.RENDER_EXTERNAL_URL;
  let publicOrigin = null;
  if (configuredOrigin) {
    const url = new URL(configuredOrigin);
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.username || url.password || url.search || url.hash || !['', '/'].includes(url.pathname) || (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback))) throw new Error('Set WHATSAPP_CONTROL_ORIGIN to an HTTPS origin without a path.');
    publicOrigin = url.origin;
  }
  return { port, host: env.WHATSAPP_HOST || (env.PORT || env.RENDER ? '0.0.0.0' : '127.0.0.1'), publicOrigin };
}
