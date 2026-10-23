// Generates the local admin secret without printing it or reading any profiles.
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const filename = fileURLToPath(new URL('../.env', import.meta.url));
if (process.argv[2] !== 'rotate') {
  console.log('Usage: node scripts/admin-token.js rotate');
  process.exit(process.argv[2] ? 1 : 0);
}
let env = '';
try { env = readFileSync(filename, 'utf8'); } catch(error) { if(error.code !== 'ENOENT') throw error; }
const line = 'ADMIN_TOKEN=' + randomBytes(32).toString('hex');
env = /^ADMIN_TOKEN=.*$/m.test(env) ? env.replace(/^ADMIN_TOKEN=.*$/m, line) : env.replace(/\n?$/, '\n') + line + '\n';
env = env.replace(/^ADMIN_USER_IDS=.*\n?/gm, '');
writeFileSync(filename, env, {mode:0o600});chmodSync(filename,0o600);
console.log('Generated ADMIN_TOKEN in .env. Open the file locally to copy it, then restart the app. The token is not printed.');
