export function validSdkBrowserOrigin(value) {
  if (typeof value !== 'string' || value.length > 255) return false;
  try {
    const url = new URL(value);
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    return url.origin === value && !url.username && !url.password && !url.hostname.includes('*') &&
      (url.protocol === 'https:' || (loopback && url.protocol === 'http:'));
  } catch { return false; }
}
