import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
function fixture() {
 const root=mkdtempSync(path.join(tmpdir(),'atlas-github-qa-'));mkdirSync(path.join(root,'scripts'));
 copyFileSync(new URL('../scripts/github-preflight.js',import.meta.url),path.join(root,'scripts/github-preflight.js'));
 copyFileSync(new URL('../push-github.sh',import.meta.url),path.join(root,'push-github.sh'));
 copyFileSync(new URL('../.gitignore',import.meta.url),path.join(root,'.gitignore'));
 writeFileSync(path.join(root,'package.json'),'{"type":"module"}');
 const run=(command,args)=>spawnSync(command,args,{cwd:root,encoding:'utf8',env:{...process.env,GIT_CONFIG_GLOBAL:'/dev/null',GIT_CONFIG_NOSYSTEM:'1',ADMIN_TOKEN:'',GOOGLE_CLIENT_SECRET:''}});
 const git=(...args)=>{const result=run('git',args);assert.equal(result.status,0,result.stderr);return result.stdout;};
 git('init','-b','main');git('config','user.name','Synthetic QA');git('config','user.email','qa@example.test');
 return {root,run,git,check:(...args)=>run(process.execPath,['scripts/github-preflight.js',...args])};
}
test('unborn repository passes with private env copies ignored and only blank template eligible',()=>{
 const {root,git,check}=fixture();
 writeFileSync(path.join(root,'.env'),'ADMIN_TOKEN=fixture-private-admin-secret-1234567890\n');
 writeFileSync(path.join(root,'.env copy.example'),'GOOGLE_CLIENT_SECRET=fixture-private-google-secret\n');
 mkdirSync(path.join(root,'.aws'));writeFileSync(path.join(root,'.aws','credentials'),'synthetic private configuration');
 writeFileSync(path.join(root,'.env.example'),'ADMIN_TOKEN=\nGOOGLE_CLIENT_SECRET=\n');
 assert.equal(check().status,0);
 git('add','--all');assert.equal(check('--staged').status,0);
 const files=git('ls-files');assert.ok(!files.includes('.env copy.example'));assert.ok(!files.split('\n').includes('.env'));assert.ok(files.includes('.env.example'));assert.ok(!files.includes('.aws/credentials'));
});
test('current credentials and private tracked/history paths are blocked without printing secrets',()=>{
 const {root,git,check}=fixture();const secret='fixture-private-admin-secret-1234567890';
 writeFileSync(path.join(root,'.env'),'ADMIN_TOKEN='+secret+'\n');writeFileSync(path.join(root,'leak.txt'),'value='+secret);
 const leaked=check();assert.equal(leaked.status,1);assert.ok(leaked.stderr.includes('leak.txt'));assert.ok(!leaked.stderr.includes(secret));
 writeFileSync(path.join(root,'leak.txt'),'safe');git('add','-f','.env');assert.equal(check().status,1);
 git('commit','-m','Synthetic secret history fixture');git('rm','--cached','.env');git('commit','-m','Remove fixture from current tree');
 const historical=check();assert.equal(historical.status,1);assert.ok(historical.stderr.includes('history'));assert.ok(!historical.stderr.includes(secret));
});
test('non-placeholder secrets in env template are blocked',()=>{
 const {root,check}=fixture();writeFileSync(path.join(root,'.env.example'),'ADMIN_TOKEN=fixture-template-secret-1234567890\n');assert.equal(check().status,1);
});
test('push helper commits source and ignores private files using an isolated local push substitute',()=>{
 const {root,run,git}=fixture();
 writeFileSync(path.join(root,'README.md'),'Synthetic source');writeFileSync(path.join(root,'.env'),'ADMIN_TOKEN=synthetic-private-token-1234567890\n');
 const remote=path.join(root,'remote.git');const initialized=run('git',['init','--bare',remote]);assert.equal(initialized.status,0);
 // Keep fixture remote storage outside the tracked project.
 writeFileSync(path.join(root,'.gitignore'),readFileSync(path.join(root,'.gitignore'),'utf8')+'\nremote.git/\nbin/\n');
 const bin=path.join(root,'bin');mkdirSync(bin);
 const realGit=spawnSync('which',['git'],{encoding:'utf8'}).stdout.trim();
 const quote=value=>"'"+value.replaceAll("'","'\\''")+"'";
 writeFileSync(path.join(bin,'git'),`#!/usr/bin/env bash\nif [[ "$1" == push ]]; then exec ${quote(realGit)} push ${quote(remote)} main; fi\nexec ${quote(realGit)} "$@"\n`,{mode:0o755});
 const result=spawnSync('bash',['push-github.sh','--repo','https://github.com/synthetic-qa/fixture.git','--message','Synthetic publication test'],{cwd:root,encoding:'utf8',env:{...process.env,PATH:bin+path.delimiter+process.env.PATH,GIT_CONFIG_GLOBAL:'/dev/null',GIT_CONFIG_NOSYSTEM:'1',ADMIN_TOKEN:'',GOOGLE_CLIENT_SECRET:''}});
 assert.equal(result.status,0,result.stderr);assert.equal(git('log','-1','--format=%s').trim(),'Synthetic publication test');assert.ok(!git('ls-files').split('\n').includes('.env'));
 assert.ok(result.stdout.includes('GitHub push completed.'));
});
