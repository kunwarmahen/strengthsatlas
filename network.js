import { networkInterfaces } from 'node:os';

// Enumerate addresses owned by this server rather than trusting incoming Host headers.
export function networkConfig(env = process.env, interfaces) {
  if (!interfaces) {
    try { interfaces = networkInterfaces(); }
    catch { interfaces = {}; console.warn('Could not detect LAN addresses. Add your LAN URL to ALLOWED_ORIGINS if needed.'); }
  }
  const port = Number(env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be between 1 and 65535.');
  const host = env.HOST || '0.0.0.0';
  const canonical = value => {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('Configure origins as http(s)://hostname:port without paths.');
    return url.origin;
  };
  const origin = canonical(env.APP_ORIGIN || `http://localhost:${port}`);
  const addresses = [...new Set(Object.values(interfaces).flat().filter(item => item && !item.internal && item.family === 'IPv4').map(item => item.address))];
  const lanUrls = addresses.map(address => `http://${address}:${port}`);
  const allowedOrigins = [...new Set([origin, `http://localhost:${port}`, `http://127.0.0.1:${port}`, ...lanUrls, ...(env.ALLOWED_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean).map(canonical)])];
  return { host, port, origin, lanUrls, allowedOrigins, allowedHosts: new Set(allowedOrigins.map(value => new URL(value).host)) };
}
