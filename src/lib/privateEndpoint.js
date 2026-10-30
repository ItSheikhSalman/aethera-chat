export function privateEndpoint(value) {
  const url = new URL(value);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.hash || (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback))) throw new Error('Private services require HTTPS; HTTP is allowed only on loopback.');
  return url.href.replace(/\/$/, '');
}
