import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createAuth } from '../auth.js';
const origin = 'http://localhost:3174';
function harness(options = {}) {
 const directory = options.directory || mkdtempSync(path.join(tmpdir(), 'atlas-auth-test-'));
 const auth = createAuth({origin, dataDirectory: directory, ...options});
 async function request(url, { method = 'GET', data, cookie = '', source = origin, host = new URL(origin).host } = {}) {
   const req = { method, headers: { cookie, origin: source, 'content-type': 'application/json', host }, socket: { remoteAddress: 'test' }, async *[Symbol.asyncIterator]() { if(data !== undefined) yield Buffer.from(JSON.stringify(data)); } };
   const result = { headers: {} };
   const res = { setHeader(k,v){result.headers[k.toLowerCase()]=v;}, writeHead(status,headers={}){result.status=status;for(const [k,v] of Object.entries(headers)) result.headers[k.toLowerCase()]=v;}, end(text=''){try{result.data=JSON.parse(text);}catch{result.text=text;}} };
   await auth(req,res,new URL(url,origin));return result;
 }
 return { request, directory };
}
const register = (request,email='one@example.test') => request('/api/register',{method:'POST',data:{name:'Person One',email,password:'test-only-password-123'}});
const sessionCookie = result => result.headers['set-cookie'].split(';')[0];
test('accounts have isolated profiles, server-controlled ownership, hashed passwords and durable state',async()=>{
 const {request,directory}=harness();
 const alice=await register(request), bob=await register(request,'two@example.test');
 assert.equal(alice.status,201);assert.equal(bob.status,201);
 const cookieA=sessionCookie(alice),cookieB=sessionCookie(bob);
 const profile={ownerId:alice.data.user.id,answers:{'0-0':5},page:1,completed:false,note:'Only Alice should see this.'};
 assert.equal((await request('/api/profile',{method:'PUT',cookie:cookieA,data:profile})).status,200);
 assert.equal((await request('/api/profile',{cookie:cookieA})).data.note,profile.note);
 assert.deepEqual((await request('/api/profile',{cookie:cookieB})).data.answers,{});
 assert.equal((await request('/api/profile',{method:'PUT',cookie:cookieB,data:profile})).status,409);
 assert.equal((await request('/api/profile')).status,401);
 assert.equal((await request('/api/profile',{method:'PUT',cookie:cookieA,data:profile,source:'https://attacker.example'})).status,403);
 assert.equal((await request('/api/profile',{method:'PUT',cookie:cookieA,data:{...profile,note:'x'.repeat(5001)}})).status,400);
 const disk=readFileSync(path.join(directory,'profiles.json'),'utf8');assert.ok(!disk.includes('test-only-password-123'));assert.ok(disk.includes('passwordHash'));
 const restarted=harness({directory});
 const login=await restarted.request('/api/login',{method:'POST',data:{email:'ONE@example.test',password:'test-only-password-123'}});
 assert.equal(login.status,200);
 assert.equal((await restarted.request('/api/profile',{cookie:sessionCookie(login)})).data.note,profile.note);
 await request('/api/logout',{method:'POST',cookie:cookieA,data:{}});
 assert.equal((await request('/api/profile',{cookie:cookieA})).status,401);
});
test('invalid credentials, duplicate registrations and weak passwords are rejected',async()=>{
 const {request}=harness();await register(request);
 assert.equal((await register(request)).status,409);
 assert.equal((await request('/api/register',{method:'POST',data:{name:'New',email:'new@example.test',password:'short'}})).status,400);
 for(const email of ['one@example.test','missing@example.test']){
  const response=await request('/api/login',{method:'POST',data:{email,password:'wrong-password'}});assert.equal(response.status,401);assert.equal(response.data.error,'Invalid email or password.');
 }
});
test('Google setup state, authorization redirect and invalid callbacks',async()=>{
 const disabled=harness();assert.equal((await disabled.request('/api/session')).data.googleEnabled,false);
 assert.equal((await disabled.request('/auth/google')).headers.location,'/?auth=unconfigured#account');
 const enabled=harness({googleClientId:'test-client',googleClientSecret:'test-secret'});
 const response=await enabled.request('/auth/google');assert.equal(response.status,302);
 const url=new URL(response.headers.location);assert.equal(url.origin,'https://accounts.google.com');assert.equal(url.searchParams.get('redirect_uri'),origin+'/auth/google/callback');assert.equal(url.searchParams.get('code_challenge_method'),'S256');assert.ok(url.searchParams.get('nonce'));assert.equal(url.searchParams.get('scope'),'openid email profile');
 const rejected=await enabled.request('/auth/google/callback?state=forged&code=forged');assert.equal(rejected.headers.location,'/?auth=failed#account');
 const cancel=await enabled.request('/auth/google/callback?error=access_denied&state='+url.searchParams.get('state'),{cookie:sessionCookie(response)});assert.equal(cancel.headers.location,'/?auth=cancelled#account');
 const replay=await enabled.request('/auth/google/callback?error=access_denied&state='+url.searchParams.get('state'),{cookie:sessionCookie(response)});assert.equal(replay.headers.location,'/?auth=failed#account');
});
test('LAN origins can register and save while unrelated origins are rejected',async()=>{
 const lan='http://192.168.1.50:3174';
 const {request}=harness({allowedOrigins:[origin,lan]});
 const registered=await request('/api/register',{method:'POST',source:lan,data:{name:'LAN Person',email:'lan@example.test',password:'test-only-password-123'}});
 assert.equal(registered.status,201);
 const cookie=sessionCookie(registered), data={ownerId:registered.data.user.id,answers:{'0-0':4},page:0,completed:false,note:'LAN note'};
 assert.equal((await request('/api/profile',{method:'PUT',source:lan,cookie,data})).status,200);
 assert.equal((await request('/api/profile',{cookie})).data.note,'LAN note');
 assert.equal((await request('/api/profile',{method:'PUT',source:'http://attacker.example',cookie,data})).status,403);
});

test('Google localhost callbacks are not offered from another LAN device',async()=>{
 const {request}=harness({googleClientId:'test-client',googleClientSecret:'test-secret',allowedOrigins:[origin,'http://192.168.1.50:3174']});
 assert.equal((await request('/api/session')).data.googleEnabled,true);
 const session=await request('/api/session',{host:'192.168.1.50:3174'});
 assert.equal(session.data.googleEnabled,false);assert.equal(session.data.googleLanLimited,true);
 assert.equal((await request('/auth/google',{host:'192.168.1.50:3174'})).headers.location,'/?auth=lan-google#account');
});
test('HTTP LAN sessions remain usable with a canonical HTTPS OAuth origin',async()=>{
 const lan='http://192.168.1.50:3174', https='https://strengths.example.test';
 const {request}=harness({origin:https,allowedOrigins:[https,lan]});
 const local=await request('/api/register',{method:'POST',source:lan,data:{name:'LAN',email:'lan-cookie@example.test',password:'test-only-password-123'}});
 assert.equal(local.status,201);assert.ok(!local.headers['set-cookie'].includes('; Secure'));
 const secure=await request('/api/login',{method:'POST',source:https,data:{email:'lan-cookie@example.test',password:'test-only-password-123'}});
 assert.ok(secure.headers['set-cookie'].includes('; Secure'));
});
test('explicit Google redirect URI is used in authorization and callback routing',async()=>{
 const redirectUri=origin+'/auth/google/return';
 const {request}=harness({googleClientId:'test-client',googleClientSecret:'test-secret',googleRedirectUri:redirectUri});
 const start=await request('/auth/google');
 const target=new URL(start.headers.location);
 assert.equal(target.searchParams.get('redirect_uri'),redirectUri);
 const cancel=await request('/auth/google/return?error=access_denied&state='+target.searchParams.get('state'),{cookie:sessionCookie(start)});
 assert.equal(cancel.headers.location,'/?auth=cancelled#account');
});
test('Google redirect URI cannot change origin or collide with authorization route',()=>{
 for(const uri of ['https://other.example/auth/callback',origin+'/auth/google',origin+'/api/profile',origin+'/auth/callback?extra=1',origin+'/auth/callback#fragment']){
  assert.throws(()=>harness({googleRedirectUri:uri}),/GOOGLE_REDIRECT_URI/);
 }
});
test('paired profiles persist separately and neither mode overwrites the other',async()=>{
 const {request}=harness();const registered=await register(request,'paired@example.test');const cookie=sessionCookie(registered),ownerId=registered.data.user.id;
 const old={ownerId,answers:{'0-0':5},page:1,completed:false,note:'Existing note'};
 await request('/api/profile',{method:'PUT',cookie,data:old});
 assert.equal((await request('/api/paired-profile')).status,401);
 const initial=(await request('/api/paired-profile',{cookie})).data;assert.deepEqual(initial.answers,{});
 const paired={...initial,ownerId,started:true,answers:{'pair-001':5,'pair-002':0},note:'Paired note'};
 assert.equal((await request('/api/paired-profile',{method:'PUT',cookie,data:paired})).status,200);
 assert.equal((await request('/api/profile',{cookie})).data.note,'Existing note');
 await request('/api/profile',{method:'PUT',cookie,data:{...old,note:'Updated existing note'}});
 const stored=(await request('/api/paired-profile',{cookie})).data;
 assert.deepEqual(stored.answers,paired.answers);assert.equal(stored.note,'Paired note');
 assert.equal((await request('/api/paired-profile',{method:'PUT',cookie,data:{...paired,ownerId:'another-person'}})).status,409);
});
test('admin access requires the env token, not any regular account or former admin role',async()=>{
 const secret='synthetic-admin-token-for-tests-1234567890';
 const {request}=harness({adminToken:secret,adminUserIds:['ignored-old-admin']});
 const regular=await register(request,'participant@example.test'),id=regular.data.user.id,cookie=sessionCookie(regular);
 assert.equal(regular.data.user.isAdmin,undefined);
 assert.equal((await request('/api/admin/profiles')).status,401);
 assert.equal((await request('/api/admin/profiles',{cookie})).status,401);
 assert.equal((await request('/api/admin/login',{method:'POST',data:{token:'wrong-token'}})).status,401);
 assert.equal((await request('/api/admin/login',{method:'POST',source:'https://attacker.example',data:{token:secret}})).status,403);
 const unlock=await request('/api/admin/login',{method:'POST',data:{token:secret}});
 assert.equal(unlock.status,200);assert.ok(unlock.headers['set-cookie'].includes('HttpOnly'));assert.ok(unlock.headers['set-cookie'].includes('SameSite=Lax'));assert.ok(unlock.headers['set-cookie'].includes('Max-Age=3600'));assert.ok(!unlock.headers['set-cookie'].includes(secret));
 const adminCookie=sessionCookie(unlock);
 assert.equal((await request('/api/admin/session',{cookie:adminCookie})).data.authenticated,true);
 await request('/api/profile',{method:'PUT',cookie,data:{ownerId:id,answers:{'0-0':5},page:0,completed:false,note:'Participant reflection'}});
 await request('/api/paired-profile',{method:'PUT',cookie,data:{version:1,ownerId:id,answers:{'pair-001':0,'pair-002':4},started:true,note:'Paired reflection'}});
 const listing=await request('/api/admin/profiles?search=PARTICIPANT&page=999',{cookie:adminCookie});
 assert.equal(listing.status,200);assert.equal(listing.data.total,1);assert.equal(listing.data.page,1);assert.equal(listing.data.profiles[0].progress.paired.skipped,1);
 const detail=await request('/api/admin/profiles/'+id,{cookie:adminCookie});
 assert.equal(detail.data.original.note,'Participant reflection');assert.equal(detail.data.paired.note,'Paired reflection');
 for(const hidden of ['passwordHash','salt','subject','test-only-password-123',secret])assert.ok(!JSON.stringify(detail.data).includes(hidden));
 assert.equal((await request('/api/admin/profiles/missing',{cookie:adminCookie})).status,404);
 assert.equal((await request('/api/admin/profiles',{method:'POST',cookie:adminCookie,data:{}})).status,405);
 assert.equal((await request('/api/profile',{cookie:adminCookie})).status,401,'admin token does not impersonate a user');
 await request('/api/admin/logout',{method:'POST',cookie:adminCookie,data:{}});
 assert.equal((await request('/api/admin/profiles',{cookie:adminCookie})).status,401);
 assert.equal((await request('/api/profile',{cookie})).status,200,'locking admin does not sign out a regular user');
});
test('disabled admin, token attempt limits, and session expiry',async()=>{
 const disabled=harness();assert.equal((await disabled.request('/api/admin/session')).data.configured,false);
 assert.equal((await disabled.request('/api/admin/login',{method:'POST',data:{token:'anything'}})).status,503);
 const limited=harness({adminToken:'synthetic-admin-token-for-tests-1234567890'});
 for(let i=0;i<10;i++)assert.equal((await limited.request('/api/admin/login',{method:'POST',data:{token:'wrong'}})).status,401);
 assert.equal((await limited.request('/api/admin/login',{method:'POST',data:{token:'wrong'}})).status,429);
 const enabled=harness({adminToken:'synthetic-admin-token-for-tests-1234567890'});
 const unlock=await enabled.request('/api/admin/login',{method:'POST',data:{token:'synthetic-admin-token-for-tests-1234567890'}});
 const now=Date.now;
 try{Date.now=()=>now()+3600001;assert.equal((await enabled.request('/api/admin/profiles',{cookie:sessionCookie(unlock)})).status,401);}finally{Date.now=now;}
});
