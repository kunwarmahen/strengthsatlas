import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createAuth } from './auth.js';
import { networkConfig } from './network.js';
const root = path.resolve(fileURLToPath(new URL('./public/', import.meta.url)));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const { host, port, origin, lanUrls, allowedOrigins, allowedHosts } = networkConfig();
const dataDirectory = path.resolve(process.env.DATA_DIR || 'data');
if (dataDirectory === root || dataDirectory.startsWith(root + path.sep)) throw new Error('DATA_DIR must be outside the public directory.');
const auth = createAuth({ origin, allowedOrigins, dataDirectory, googleClientId: process.env.GOOGLE_CLIENT_ID, googleClientSecret: process.env.GOOGLE_CLIENT_SECRET, googleRedirectUri: process.env.GOOGLE_REDIRECT_URI, adminToken: process.env.ADMIN_TOKEN });
const server = http.createServer(async (req, res) => {
  try {
    if (!allowedHosts.has(req.headers.host)) { res.writeHead(403).end('Host not allowed. Use a printed server URL or configure ALLOWED_ORIGINS.'); return; }
    const url = new URL(req.url, origin);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (await auth(req, res, url)) return;
    const pathname = decodeURIComponent(url.pathname);
    const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!file.startsWith(root + path.sep)) { res.writeHead(403).end('Forbidden'); return; }
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': `${types[path.extname(file)] || 'application/octet-stream'}; charset=utf-8`, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache' });
    res.end(body);
  } catch { res.writeHead(404).end('Not found'); }
});
server.on('error', error => {
  if (error.code === 'EADDRINUSE') console.error('This port is already in use. Try another port: PORT=3001 npm start');
  else console.error(`Could not start local server: ${error.message}`);
  process.exitCode = 1;
});
server.listen(port, host, () => {
  console.log(`Strengths Atlas: ${origin}`);
  console.log(`Listening on ${host}:${port}`);
  if (host === '0.0.0.0' || host === '::') for (const url of lanUrls) console.log(`LAN: ${url}`);
});
