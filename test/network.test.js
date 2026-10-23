import test from 'node:test';
import assert from 'node:assert/strict';
import { networkConfig } from '../network.js';
const interfaces = { lo: [{ address:'127.0.0.1',family:'IPv4',internal:true }], wlan0:[{address:'192.168.1.50',family:'IPv4',internal:false},{address:'fe80::1',family:'IPv6',internal:false}] };
test('LAN access defaults to all IPv4 interfaces and trusts only server addresses',()=>{
 const config=networkConfig({PORT:'3174'},interfaces);
 assert.equal(config.host,'0.0.0.0');assert.deepEqual(config.lanUrls,['http://192.168.1.50:3174']);
 for(const address of ['http://localhost:3174','http://127.0.0.1:3174','http://192.168.1.50:3174']) assert.ok(config.allowedOrigins.includes(address));
 assert.ok(config.allowedHosts.has('192.168.1.50:3174'));assert.ok(!config.allowedHosts.has('attacker.example:3174'));assert.ok(!config.allowedOrigins.includes('http://192.168.1.51:3174'));
});
test('explicit origins support LAN hostnames and canonical HTTPS without trusting arbitrary hosts',()=>{
 const config=networkConfig({PORT:'3174',HOST:'127.0.0.1',APP_ORIGIN:'https://strengths.example.test',ALLOWED_ORIGINS:'http://strengths.local:3174, https://strengths.example.test/'},interfaces);
 assert.equal(config.host,'127.0.0.1');assert.equal(config.origin,'https://strengths.example.test');assert.ok(config.allowedOrigins.includes('http://strengths.local:3174'));assert.ok(config.allowedHosts.has('strengths.example.test'));
 assert.throws(()=>networkConfig({PORT:'invalid'},interfaces));assert.throws(()=>networkConfig({ALLOWED_ORIGINS:'https://example.test/path'},interfaces));
});
