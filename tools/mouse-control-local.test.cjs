'use strict';
// Synthetic credentials stay in this test process. Nothing is written to disk.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const {keyProof}=require('../desktop/mouse-account-control.cjs');
const {PasswordHasher,PARAMETERS}=require('../services/mouse-identity/passwords.cjs');
const html=fs.readFileSync(path.join(__dirname,'mouse-control-local.html'),'utf8').replaceAll('\r\n','\n');
const content=tag=>html.split('<'+tag+'>')[1].split('</'+tag+'>')[0];
const script=content('script');
function isolated(){
 const env={crypto:crypto.webcrypto,TextEncoder,btoa,setTimeout};
 vm.runInNewContext(script.split('// Local interface')[0]+'globalThis.testOnly={scrypt,issue};})();',env);
 return env.testOnly;
}
test('self-contained file, local top-level only and hash-pinned content with networking disabled',()=>{
 new vm.Script(script);
 for(const tag of ['script','style']){
  const hash=crypto.createHash('sha256').update(content(tag)).digest('base64');
  assert.ok(html.includes(tag+"-src 'sha256-"+hash+"'"));
  assert.equal(html.split('<'+tag+'>').length,2);
 }
 for(const directive of ['default-src','connect-src','base-uri','form-action','object-src','frame-src','worker-src']){
  assert.ok(html.includes(directive+" 'none'"));
 }
 assert.doesNotMatch(html,/unsafe-inline|unsafe-eval|<iframe|<img |<link |<form |\bsrc=|https?:\/\//i);
 assert.doesNotMatch(script,/\b(?:fetch|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|indexedDB|document\.cookie|console|navigator\.clipboard)\b/);
 for(const [protocol,host,framed] of [['https:','example.test',false],['file:','remote',false],['file:','',true]]){
  const elements=new Map(),document={getElementById:id=>{if(!elements.has(id))elements.set(id,{disabled:true});return elements.get(id);}};
  const self={},window={top:framed?{}:self,self};
  vm.runInNewContext(script,{window,location:{protocol,host},document});
  assert.equal(elements.get('generate').disabled,true);
  assert.match(elements.get('status').textContent,/с диска/);
 }
});
test('browser scrypt matches the Node RFC 7914 implementation for the exact server parameters',async()=>{
 const {scrypt}=isolated();
 for(const password of ['synthetic-password','синтетический пароль']){
  const salt=crypto.randomBytes(16);
  const reference=crypto.scryptSync(password,salt,32,{N:32768,r:8,p:3,maxmem:40*1024*1024});
  const actual=await scrypt(password,salt);
  assert.ok(crypto.timingSafeEqual(actual,reference));
  reference.fill(0);actual.fill(0);salt.fill(0);
 }
});
test('the generated verifier matches the CLI, production password check and desktop Ed25519 proof',async()=>{
 const {issue}=isolated();
 const a=await issue(),b=await issue();
 for(const field of ['key','password'])assert.ok(a[field]!==b[field]);
 for(const field of ['passwordSalt','passwordHash','publicKey'])assert.ok(a.verifier[field]!==b.verifier[field]);
 const {password,key,verifier}=a;
 assert.ok(/^[A-Za-z0-9_-]{32}$/.test(password)&&Buffer.from(password,'base64url').length===24);
 assert.ok(/^[A-Za-z0-9_-]{43}$/.test(key)&&Buffer.from(key,'base64url').length===32);
 assert.deepEqual(Object.keys(verifier).sort(),['passwordHash','passwordSalt','publicKey','v']);
 assert.equal(verifier.v,1);
 for(const [field,len] of [['passwordSalt',16],['passwordHash',32],['publicKey',44]]){
  const decoded=Buffer.from(verifier[field],'base64');
  assert.ok(decoded.length===len&&decoded.toString('base64')===verifier[field]);
 }
 for(const value of [password,key])assert.ok(!JSON.stringify(verifier).includes(value));
 const stored={password_salt:Buffer.from(verifier.passwordSalt,'base64'),password_hash:Buffer.from(verifier.passwordHash,'base64')};
 const expected=crypto.scryptSync(password,stored.password_salt,32,PARAMETERS);
 assert.ok(crypto.timingSafeEqual(stored.password_hash,expected));
 expected.fill(0);
 const hasher=new PasswordHasher();
 try{
  assert.ok(await hasher.verify(password,stored));
  assert.ok(!await hasher.verify(b.password,stored));
 }finally{hasher.close();stored.password_hash.fill(0);stored.password_salt.fill(0);}
 const pub=crypto.createPublicKey({key:Buffer.from(verifier.publicKey,'base64'),format:'der',type:'spki'});
 const challenge=crypto.randomBytes(32).toString('base64url');
 const verify=seed=>crypto.verify(null,Buffer.from('MouseControl/v1:'+challenge),pub,Buffer.from(keyProof(seed,challenge),'base64'));
 assert.equal(pub.asymmetricKeyType,'ed25519');
 assert.ok(verify(key)&&!verify(b.key));
});
