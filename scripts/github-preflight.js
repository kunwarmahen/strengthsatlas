// Guard project publication; diagnostics include paths, never secret values.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
const staged = process.argv.includes('--staged');
const git = args => {
  const result = spawnSync('git', args, { maxBuffer: 32 * 1024 * 1024 });
  if (result.status !== 0 || !Buffer.isBuffer(result.stdout)) throw new Error('Unable to inspect repository safely. Check Git status and repository access.');
  return result.stdout;
};
const forbidden = name => {
  const parts = name.replaceAll('\\', '/').split('/');
  return parts.some(part => ['.git', 'node_modules', 'data', '.run', '.aws', '.ssh', '.codex', '.agents'].includes(part)) ||
    parts.some(part => part.startsWith('.env') && part !== '.env.example') ||
    parts.some(part => /^profiles.*\.json(?:.*)$/i.test(part));
};
try {
  const tracked = git(['ls-files', '-z']).toString().split('\0').filter(Boolean);
  const unsafeTracked = tracked.filter(forbidden);
  if (unsafeTracked.length) throw new Error('Private/runtime files are tracked. Untrack them before publishing:\n' + unsafeTracked.join('\n'));
  const history = git(['log', '--all', '--format=', '--name-only', '-z']).toString().split('\0').map(name => name.replace(/^\n+/, '')).filter(Boolean);
  const unsafeHistory = [...new Set(history.filter(forbidden))];
  if (unsafeHistory.length) throw new Error('Private/runtime paths exist in local Git history. Removing them from the latest commit is not enough; review and clean the history before publishing:\n' + unsafeHistory.join('\n'));
  let local = {};
  try { local = parseEnv(readFileSync('.env', 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const values = ['ADMIN_TOKEN', 'GOOGLE_CLIENT_SECRET'].flatMap(key => [local[key], process.env[key]]).filter(value => value && value.length >= 12 && !value.startsWith('your-'));
  const files = staged ? tracked : git(['ls-files', '--cached', '--others', '--exclude-standard', '-z']).toString().split('\0').filter(Boolean);
  const findings = [];
  for (const name of files) {
    if (forbidden(name)) { findings.push(name + ': private/runtime path'); continue; }
    let buffer;
    try { buffer = staged ? git(['show', ':' + name]) : readFileSync(name); }
    catch (error) { if (!staged && error.code === 'ENOENT') continue; throw error; }
    const content = buffer.toString('utf8');
    if (values.some(value => content.includes(value)) || /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(content) || /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|GOCSPX-[A-Za-z0-9_-]{20,})/.test(content)) findings.push(name + ': potential credential');
    if (name.split('/').at(-1) === '.env.example') {
      const example = parseEnv(content);
      if (['ADMIN_TOKEN','GOOGLE_CLIENT_SECRET'].some(key => example[key] && !example[key].startsWith('your-'))) findings.push(name + ': template contains a non-placeholder secret');
    }
  }
  if (findings.length) throw new Error('Publication blocked. Review these files locally; secret values are not printed:\n' + [...new Set(findings)].join('\n'));
  console.log(`Preflight passed (${staged ? 'staged' : 'working'} files). This is a targeted guard, not a complete secret audit.`);
} catch (error) {
  // Do not print Git buffers or configuration, which can contain private data.
  console.error(error instanceof Error && !('stderr' in error) ? error.message : 'Unable to inspect repository safely. Check Git status and repository access.');
  process.exitCode = 1;
}
