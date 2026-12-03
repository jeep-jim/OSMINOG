'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const W=require('./mouse-tv-wire.cjs'),vectors=require('./tv-link/protocol-vectors.json');
test('Node directional encryption agrees byte-for-byte with independently generated JVM vectors',()=>{
 const client=W.channel(vectors,vectors.clientNonce,vectors.serverNonce);
 assert.deepEqual(client.seal(vectors.c2s.plaintext),vectors.c2s.envelope);
 assert.deepEqual(client.open(vectors.s2c.envelope),vectors.s2c.plaintext);
 const server=W.channel(vectors,vectors.clientNonce,vectors.serverNonce,'server');
 assert.deepEqual(server.open(vectors.c2s.envelope),vectors.c2s.plaintext);
 assert.deepEqual(server.seal(vectors.s2c.plaintext),vectors.s2c.envelope);
});
test('authenticated frames reject replay, tampering, direction swaps and noncanonical encoding',()=>{
 const make=()=>W.channel(vectors,vectors.clientNonce,vectors.serverNonce);
 const replay=make();replay.open(vectors.s2c.envelope);assert.throws(()=>replay.open(vectors.s2c.envelope));
 assert.throws(()=>make().open(vectors.c2s.envelope));
 const bytes=Buffer.from(vectors.s2c.envelope.data,'base64url');bytes[0]^=1;
 assert.throws(()=>make().open({...vectors.s2c.envelope,data:bytes.toString('base64url')}));
 assert.throws(()=>make().open({...vectors.s2c.envelope,data:vectors.s2c.envelope.data+'='}));
 assert.throws(()=>make().open({...vectors.s2c.envelope,extra:true}));
});
test('strict wire JSON rejects duplicate names, trailing input, malformed UTF-8 and unsafe numeric values',()=>{
 for(const input of ['{"v":1,"v":1}','{"data":{"a":1,"a":2}}','{} {}','[1,]','{"a":1,}','{"a":9007199254740992}','{"a":1e999}','['.repeat(18)+'0'+']'.repeat(18)])assert.throws(()=>W.json(Buffer.from(input)),input);
 assert.throws(()=>W.json(Buffer.from([0x7b,0x22,0x61,0x22,0x3a,0x22,0xc0,0xaf,0x22,0x7d])));
 assert.deepEqual(W.json(Buffer.from('{"name":"Телевизор","v":1}')),{name:'Телевизор',v:1});
 for(const token of ['-1','-0','1.5','1e0','1E2','0.0','"\\ud800"','"\\udc00"','"\\ud800a"'])assert.throws(()=>W.json(Buffer.from(token)),token);
 assert.equal(W.json(Buffer.from('"\\ud83d\\udcfa"')),'📺');
});
test('pairing links accept only private IPv4 and an exact canonical TV credential schema',()=>{
 const pair={host:'192.168.1.4',port:45678,pairId:vectors.pairId,key:vectors.key},uri=W.pairingURI(pair);
 assert.deepEqual(W.endpoint(uri),pair);
 for(const bad of [uri+'&v=1',uri+'&token=x',uri+'#secret',uri.replace('mouse-tv:','mouse-port:'),uri.replace('192.168.1.4','8.8.8.8'),uri.replace('192.168.1.4','127.0.0.1'),uri.replace('192.168.1.4','192.168.001.4'),uri.replace('45678','0'),uri.replace(vectors.key,vectors.key+'=')])assert.throws(()=>W.endpoint(bad));
 assert.equal(W.endpoint(uri.replace('192.168.1.4','127.0.0.1'),{allowLoopback:true}).host,'127.0.0.1');
 for(const value of ['javascript:alert(1)','file:///etc/passwd','https://user:secret@example.com/','https://example.com/\n'])assert.throws(()=>W.url(value));
 assert.equal(W.url('https://example.com/film?id=1'),'https://example.com/film?id=1');
});
