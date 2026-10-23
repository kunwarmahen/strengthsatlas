import { adminProfileSummary, adminProfileDetail } from './public/admin-data.js';
import { normalizePairedState } from './public/paired-scoring.js';
import { randomBytes, createHash, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import path from 'node:path';
import { validAnswers } from './public/scoring.js';
const scrypt = promisify(scryptCallback);
const token = () => randomBytes(32).toString('base64url');
const hash = value => createHash('sha256').update(value).digest('hex');
const empty = () => ({ version: 1, answers: {}, page: 0, completed: false, finishedAt: null, note: '' });
export function createAuth({ origin, allowedOrigins = [origin], dataDirectory, googleClientId, googleClientSecret, googleRedirectUri = origin + "/auth/google/callback", adminToken = '' }) {
  const adminConfigured = typeof adminToken === 'string' && adminToken.length >= 32;
  const adminSessions = new Map();
  const trustedOrigins = new Set(allowedOrigins);
  const canonicalUrl = new URL(origin);
  const callbackUrl = new URL(googleRedirectUri);
  if (callbackUrl.origin !== canonicalUrl.origin || callbackUrl.username || callbackUrl.password || callbackUrl.search || callbackUrl.hash || !callbackUrl.pathname.startsWith('/auth/') || callbackUrl.pathname === '/auth/google') {
    throw new Error('GOOGLE_REDIRECT_URI must use APP_ORIGIN and a callback path under /auth/ (other than /auth/google), without credentials, query, or fragment.');
  }
  const googleOriginSupported = canonicalUrl.protocol === 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(canonicalUrl.hostname);
  const sessions = new Map(), pending = new Map(), attempts = new Map();
  mkdirSync(dataDirectory, { recursive: true, mode: 0o700 });
  const filename = path.join(dataDirectory, 'profiles.json');
  let database;
  try { database = JSON.parse(readFileSync(filename, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; database = { users: [] }; }
  if (!Array.isArray(database.users)) throw new Error('Invalid profile database');
  const persist = () => {
    writeFileSync(filename + '.tmp', JSON.stringify(database), { mode: 0o600 });
    renameSync(filename + '.tmp', filename);
  };
  const googleEnabled = Boolean(googleClientId && googleClientSecret);
  const cookie = (name, value, age, req) => {
    const secure = req?.headers.origin ? req.headers.origin.startsWith('https://') : canonicalUrl.protocol === 'https:';
    return `${name}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${age}${secure ? '; Secure' : ''}`;
  };
  const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(p => p.trim().split('=')));
  const publicUser = user => ({ id: user.id, name: user.name, email: user.email, provider: user.provider });
  const getUser = req => {
    const session = sessions.get(hash(cookies(req).atlas_session || ''));
    return session?.expires > Date.now() ? database.users.find(u => u.id === session.userId) : null;
  };
  const login = (req, res, user) => {
    sessions.delete(hash(cookies(req).atlas_session || ''));
    const value = token(); sessions.set(hash(value), { userId: user.id, expires: Date.now() + 7 * 86400000 });
    res.setHeader('Set-Cookie', cookie('atlas_session', value, 7 * 86400, req));
  };
  const json = (res, status, data) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); };
  const redirect = (res, url) => { res.writeHead(302, { Location: url, 'Cache-Control': 'no-store' }); res.end(); };
  const body = async req => {
    if (!req.headers['content-type']?.startsWith('application/json')) throw Object.assign(new Error('JSON required'), { status: 415 });
    let data = ''; for await (const chunk of req) { data += chunk; if (Buffer.byteLength(data) > 32768) throw Object.assign(new Error('Request too large'), { status: 413 }); }
    try { return JSON.parse(data); } catch { throw Object.assign(new Error('Invalid JSON'), { status: 400 }); }
  };
  const rateLimit = (req, scope = 'user', limit = 30) => {
    const id = scope + ':' + req.socket.remoteAddress;
    const entry = attempts.get(id) || { count: 0, until: Date.now() + 600000 };
    if (entry.until < Date.now()) { entry.count = 0; entry.until = Date.now() + 600000; }
    entry.count++; attempts.set(id, entry);
    return entry.count > limit;
  };
  const cleanup = setInterval(() => {
    for (const [k,v] of adminSessions) if (v.expires < Date.now()) adminSessions.delete(k);
    for (const [k,v] of sessions) if (v.expires < Date.now()) sessions.delete(k);
    for (const [k,v] of pending) if (v.expires < Date.now()) pending.delete(k);
    for (const [k,v] of attempts) if (v.until < Date.now()) attempts.delete(k);
  }, 60000); cleanup.unref();
  return async (req, res, url) => {
    if (!url.pathname.startsWith('/api/') && !url.pathname.startsWith('/auth/')) return false;
    try {
      // Origins are explicitly configured or derived from server-owned network addresses.
      if (!['GET', 'HEAD'].includes(req.method) && !trustedOrigins.has(req.headers.origin)) { json(res, 403, { error: 'Origin check failed. Open the app at ' + origin }); return true; }
      const user = getUser(req);
      const googleHere = googleEnabled && googleOriginSupported && req.headers.host === canonicalUrl.host;
      if (url.pathname === '/api/admin' || url.pathname.startsWith('/api/admin/')) {
        const adminSession = adminSessions.get(hash(cookies(req).atlas_admin || ''));
        const authenticated = adminConfigured && Boolean(adminSession?.expires > Date.now());
        if (url.pathname === '/api/admin/session' && req.method === 'GET') {
          json(res, 200, { authenticated, configured: adminConfigured }); return true;
        }
        if (url.pathname === '/api/admin/login' && req.method === 'POST') {
          if (!adminConfigured) { json(res, 503, { error: 'Set ADMIN_TOKEN to a secret of at least 32 characters in the server .env and restart.' }); return true; }
          if (rateLimit(req, 'admin', 10)) { json(res, 429, { error: 'Too many token attempts. Try again in ten minutes.' }); return true; }
          const input = await body(req);
          if (typeof input?.token !== 'string' || input.token.length > 512 || !timingSafeEqual(Buffer.from(hash(input.token), 'hex'), Buffer.from(hash(adminToken), 'hex'))) {
            json(res, 401, { error: 'Invalid admin token.' }); return true;
          }
          const value = token();
          adminSessions.delete(hash(cookies(req).atlas_admin || ''));
          adminSessions.set(hash(value), { expires: Date.now() + 3600000 });
          attempts.delete('admin:' + req.socket.remoteAddress);
          res.setHeader('Set-Cookie', cookie('atlas_admin', value, 3600, req));
          json(res, 200, { ok: true }); return true;
        }
        if (url.pathname === '/api/admin/logout' && req.method === 'POST') {
          adminSessions.delete(hash(cookies(req).atlas_admin || ''));
          res.setHeader('Set-Cookie', cookie('atlas_admin', '', 0, req));
          json(res, 200, { ok: true }); return true;
        }
        if (!authenticated) { json(res, 401, { error: 'Enter the server admin token to access administration.' }); return true; }
        if (req.method !== 'GET') { json(res, 405, { error: 'Administration is read-only.' }); return true; }
        if (url.pathname === '/api/admin/profiles') {
          const search = (url.searchParams.get('search') || '').trim().toLowerCase().slice(0, 200);
          const users = database.users.filter(u => `${u.name} ${u.email} ${u.provider}`.toLowerCase().includes(search)).sort((a,b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
          const pageCount = Math.max(1, Math.ceil(users.length / 25));
          const requested = Number(url.searchParams.get('page') || 1);
          const page = Number.isInteger(requested) ? Math.max(1, Math.min(pageCount, requested)) : 1;
          json(res, 200, { page, pageCount, total: users.length, totalAccounts: database.users.length, profiles: users.slice((page - 1) * 25, page * 25).map(u => ({ user: publicUser(u), progress: adminProfileSummary(u) })) });
        } else if (url.pathname.startsWith('/api/admin/profiles/')) {
          const selected = database.users.find(u => u.id === url.pathname.slice('/api/admin/profiles/'.length));
          if (!selected) json(res, 404, { error: 'Profile not found.' });
          else json(res, 200, adminProfileDetail(selected, publicUser(selected)));
        } else json(res, 404, { error: 'Admin endpoint not found.' });
        return true;
      }
      if (url.pathname === '/api/session' && req.method === 'GET') { json(res, 200, { user: user ? publicUser(user) : null, googleEnabled: googleHere, googleLanLimited: googleEnabled && !googleHere }); }
      else if (url.pathname === '/api/register' && req.method === 'POST') {
        if (rateLimit(req)) { json(res, 429, { error: 'Too many attempts. Try again in ten minutes.' }); return true; }
        const input = await body(req), email = String(input.email || '').trim().toLowerCase(), name = String(input.name || '').trim(), password = input.password;
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !name || name.length > 80 || typeof password !== 'string' || password.length < 12 || password.length > 128) { json(res, 400, { error: 'Enter a name, valid email, and password of 12–128 characters.' }); return true; }
        const salt = token(), passwordHash = (await scrypt(password, salt, 64)).toString('hex');
        if (database.users.some(u => u.provider === 'local' && u.email === email)) { json(res, 409, { error: 'An account already exists for this email. Sign in instead.' }); return true; }
        const created = { id: token(), provider: 'local', email, name, salt, passwordHash, profile: empty() };
        database.users.push(created); persist(); login(req, res, created); json(res, 201, { user: publicUser(created) });
      } else if (url.pathname === '/api/login' && req.method === 'POST') {
        if (rateLimit(req)) { json(res, 429, { error: 'Too many attempts. Try again in ten minutes.' }); return true; }
        const input = await body(req);
        if (typeof input.password !== 'string' || input.password.length > 128) { json(res, 400, { error: 'Invalid email or password.' }); return true; }
        const found = database.users.find(u => u.provider === 'local' && u.email === String(input.email || '').trim().toLowerCase());
        const derived = await scrypt(input.password, found?.salt || 'nonexistent-account-salt', 64);
        if (!found || !timingSafeEqual(derived, Buffer.from(found.passwordHash, 'hex'))) { json(res, 401, { error: 'Invalid email or password.' }); return true; }
        login(req, res, found); json(res, 200, { user: publicUser(found) });
      } else if (url.pathname === '/api/logout' && req.method === 'POST') {
        sessions.delete(hash(cookies(req).atlas_session || '')); adminSessions.delete(hash(cookies(req).atlas_admin || '')); res.setHeader('Set-Cookie', [cookie('atlas_session', '', 0, req), cookie('atlas_admin', '', 0, req)]); json(res, 200, { ok: true });
      } else if (url.pathname === '/api/paired-profile' && ['GET', 'PUT'].includes(req.method)) {
        if (!user) { json(res, 401, { error: 'Please sign in again. Your paired profile has not been changed.' }); return true; }
        if (req.method === 'GET') json(res, 200, normalizePairedState(user.pairedProfile));
        else {
          const input = await body(req);
          if (input?.ownerId !== user.id) { json(res, 409, { error: 'The signed-in person changed in another tab. Reload before editing.' }); return true; }
          if (input.version !== 1 || typeof input.note !== 'string' || input.note.length > 5000) { json(res, 400, { error: 'Invalid paired profile or note longer than 5,000 characters.' }); return true; }
          user.pairedProfile = normalizePairedState(input);
          persist(); json(res, 200, { ok: true });
        }
      } else if (url.pathname === '/api/profile' && ['GET', 'PUT'].includes(req.method)) {
        if (!user) { json(res, 401, { error: 'Please sign in again. Your profile has not been changed.' }); return true; }
        if (req.method === 'GET') json(res, 200, user.profile);
        else {
          const input = await body(req), answers = validAnswers(input.answers);
          if(input.ownerId !== user.id) { json(res, 409, { error: 'The signed-in person changed in another tab. Reload before editing.' }); return true; }
          if (typeof input.note !== 'string' || input.note.length > 5000) { json(res, 400, { error: 'Notes must be 5,000 characters or fewer.' }); return true; }
          user.profile = { version: 1, answers, page: Number.isInteger(input.page) ? Math.max(0, Math.min(16, input.page)) : 0, completed: input.completed === true && Object.keys(answers).length === 102, finishedAt: typeof input.finishedAt === 'string' && !Number.isNaN(Date.parse(input.finishedAt)) ? input.finishedAt : null, note: input.note };
          persist(); json(res, 200, { ok: true });
        }
      } else if (url.pathname === '/auth/google' && req.method === 'GET') {
        if (!googleEnabled) { redirect(res, '/?auth=unconfigured#account'); return true; }
        if (!googleHere) { redirect(res, '/?auth=lan-google#account'); return true; }
        if (rateLimit(req)) { json(res, 429, { error: 'Too many attempts. Try again later.' }); return true; }
        const { OAuth2Client } = await import('google-auth-library');
        const client = new OAuth2Client(googleClientId, googleClientSecret, googleRedirectUri);
        const state = token(), nonce = token(), { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync();
        pending.set(hash(state), { nonce, codeVerifier, expires: Date.now() + 600000 });
        res.setHeader('Set-Cookie', cookie('atlas_oauth', state, 600));
        redirect(res, client.generateAuthUrl({ scope: ['openid','email','profile'], state, nonce, code_challenge: codeChallenge, code_challenge_method: 'S256', prompt: 'select_account' }));
      } else if (url.pathname === callbackUrl.pathname && req.method === 'GET') {
        const state = url.searchParams.get('state'), entry = pending.get(hash(state || ''));
        if (!googleEnabled || !state || cookies(req).atlas_oauth !== state || !entry || entry.expires < Date.now()) { redirect(res, '/?auth=failed#account'); return true; }
        pending.delete(hash(state));
        res.setHeader('Set-Cookie', cookie('atlas_oauth', '', 0));
        if (url.searchParams.has('error') || !url.searchParams.get('code')) { redirect(res, '/?auth=cancelled#account'); return true; }
        try {
          const { OAuth2Client } = await import('google-auth-library');
          const client = new OAuth2Client(googleClientId, googleClientSecret, googleRedirectUri);
          const { tokens } = await client.getToken({ code: url.searchParams.get('code'), codeVerifier: entry.codeVerifier });
          const ticket = await client.verifyIdToken({ idToken: tokens.id_token, audience: googleClientId });
          const identity = ticket.getPayload();
          if (!identity?.sub || !identity.email_verified || identity.nonce !== entry.nonce) throw new Error('Invalid Google identity');
          // Identify Google accounts by immutable subject, never auto-link by email.
          let found = database.users.find(u => u.provider === 'google' && u.subject === identity.sub);
          if (!found) { found = { id: token(), provider: 'google', subject: identity.sub, email: identity.email, name: identity.name || identity.email, profile: empty() }; database.users.push(found); }
          else { found.email = identity.email; found.name = identity.name || identity.email; }
          persist(); login(req, res, found); redirect(res, '/#account');
        } catch { redirect(res, '/?auth=failed#account'); }
      } else json(res, 404, { error: 'Endpoint not found.' });
    } catch (error) { json(res, error.status || 500, { error: error.status ? error.message : 'Unable to save or load the profile. Please try again.' }); }
    return true;
  };
}
