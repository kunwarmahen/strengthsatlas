import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, copyFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
test('admin token helper rotates a secret in env without printing it and preserves other settings',()=>{
 const root=mkdtempSync(path.join(tmpdir(),'atlas-admin-token-tool-'));mkdirSync(path.join(root,'scripts'));
 copyFileSync(new URL('../scripts/admin-token.js',import.meta.url),path.join(root,'scripts','admin-token.js'));
 writeFileSync(path.join(root,'package.json'),'{"type":"module"}');
 writeFileSync(path.join(root,'.env'),'PORT=3174\nGOOGLE_CLIENT_SECRET=fixture-secret\nADMIN_USER_IDS=obsolete-id\n');
 const run=()=>spawnSync(process.execPath,[path.join(root,'scripts','admin-token.js'),'rotate'],{encoding:'utf8'});
 const first=run();assert.equal(first.status,0);
 const env=readFileSync(path.join(root,'.env'),'utf8'),token=env.match(/^ADMIN_TOKEN=(.+)$/m)[1];
 assert.match(token,/^[a-f0-9]{64}$/);assert.ok(!first.stdout.includes(token));assert.ok(!first.stderr.includes(token));assert.ok(!env.includes('ADMIN_USER_IDS='));
 assert.ok(env.includes('GOOGLE_CLIENT_SECRET=fixture-secret'));assert.equal(statSync(path.join(root,'.env')).mode&0o777,0o600);
 assert.equal(run().status,0);const changed=readFileSync(path.join(root,'.env'),'utf8').match(/^ADMIN_TOKEN=(.+)$/m)[1];assert.notEqual(changed,token);
});
