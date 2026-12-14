'use strict';
// Portable checks of the native fixture's private continuity verifier. The
// credentials and signed responses come from a real, disposable IdentityService;
// these checks do not claim native safeStorage decryption or a physical Mac run.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {randomBytes,sign}=require('node:crypto');
const {setup,register,login,challenge,device}=require('../services/mouse-identity/test/helpers.cjs');
const proof=require('../desktop/mouse-account-proof.cjs');
const {issuedResponse,ordinaryLedger,personalSnapshot,personalContinuity}=require('./mouse692-control-native.cjs');

async function owned(t){
 const f=setup(t),registered=await register(f),profile=path.join(f.directory,'profile');
 const account=path.join(profile,'mouse-account'),identity=path.join(profile,'mouse-flash/identity');
 fs.mkdirSync(account,{recursive:true});fs.mkdirSync(identity,{recursive:true});
 const files={session:path.join(account,'session.json'),selection:path.join(account,'active-profile.json'),
  signing:path.join(identity,'mouse-flash-identity.json'),encryption:path.join(identity,'mouse-flash-encryption.json')};
 const write=(file,value)=>fs.writeFileSync(file,JSON.stringify(value));
 write(files.signing,{v:1,publicKey:registered.dev.identity.publicKey,privateKeyCiphertext:randomBytes(48).toString('base64')});
 write(files.encryption,{v:1,publicKey:registered.dev.encryptionKey,privateKeyCiphertext:randomBytes(48).toString('base64')});
 write(files.selection,{v:5,accountId:2,selectedStorage:'base',bindings:[{accountId:2,storage:'base'}],guestIsolated:true,guestGeneration:null});
 const requests=[],observations={issued:new Map(),error:false};
 const witness=(route,value)=>{const row={method:'POST',path:'/v1/accounts/'+route,status:200,at:f.clock.value};requests.push(row);issuedResponse(f.service,row,value,observations);};
 const persist=value=>write(files.session,{v:1,account:value.account,certificate:value.certificate,storage:'os',recoveryPending:false,ciphertext:randomBytes(96).toString('base64')});
 witness('register',registered);persist(registered);
 const snapshot=()=>personalSnapshot(profile,f.service,requests,observations);
 const baseline=snapshot();assert.equal(baseline.ready,true);
 const verify=()=>personalContinuity(baseline,baseline,snapshot());
 const refresh=()=>{f.clock.value+=1000;const c=challenge(f.service,registered.dev,'refresh',{id:2,context:f.context()});
  const value=f.service.refresh({challengeId:c.challengeId,signature:c.signature,refreshToken:registered.refreshToken},f.context());witness('refresh',value);return value;};
 return{...f,profile,files,registered,requests,observations,write,witness,persist,snapshot,baseline,verify,refresh};
}

test('same-family refresh permits new protected session bytes only after its issued record persists',async t=>{
 const f=await owned(t),first=f.verify();assert.equal(first.sessionBytesChanged,false);
 const refreshed=f.refresh();
 assert.equal(f.snapshot().ready,false); // Actual server commit precedes the client atomic write.
 assert.throws(f.verify,/Ordinary profile continuity: persisted response is pending/);
 f.persist(refreshed);const result=f.verify();
 assert.equal(result.personalIdentityPreserved,true);assert.equal(result.sameSessionFamily,true);
 assert.equal(result.refreshDelta,1);assert.equal(result.successfulRefreshDelta,1);assert.equal(result.sessionBytesChanged,true);
 assert.equal(JSON.stringify(result).includes(refreshed.accessToken),false);
 assert.equal(JSON.stringify(result).includes(refreshed.refreshToken),false);
});

test('another successful login to the same account cannot masquerade as a token refresh',async t=>{
 const f=await owned(t);f.clock.value+=1000;
 const replacement=await login(f,f.registered.dev,2);
 // Even if an adversary omitted the forbidden login route, the server family differs.
 const row={method:'POST',path:'/v1/accounts/refresh',status:200,at:f.clock.value};
 issuedResponse(f.service,row,replacement,f.observations);f.persist(replacement);
 assert.throws(f.verify,/Ordinary profile continuity: changed family/);
 f.requests.push({method:'POST',path:'/v1/accounts/login',status:200,at:f.clock.value});
 assert.throws(()=>ordinaryLedger(f.requests),/forbidden account transition/);
});

test('certificate, account, protected key files, and selected profile are bound without leaking values',async t=>{
 const f=await owned(t),original=JSON.parse(fs.readFileSync(f.files.session)),other=device('Other owned fixture');
 const mutations=[
  value=>{value.account.id=3;},value=>{value.account.name='Replaced profile';},value=>{value.storage='keychain';},
  value=>{value.recoveryPending=true;},value=>{value.v=2;},value=>{value.extra='not allowed';},
  value=>{value.certificate.signature=Buffer.alloc(64,5).toString('base64');},
  value=>{value.certificate.claims.registryId=randomBytes(32).toString('base64url');},
  value=>{value.certificate.claims.issuerKeyId='f'.repeat(64);},
  value=>{value.certificate.claims.accountId=3;},
  value=>{value.certificate.claims.deviceId=other.identity.deviceId;value.certificate.claims.publicKey=other.identity.publicKey;},
  value=>{value.certificate.claims.encryptionKey=other.encryptionKey;},
  value=>{value.certificate.claims.issuedAt=f.clock.value-2000;value.certificate.claims.expiresAt=f.clock.value-1000;},
 ];
 for(const mutate of mutations){const value=structuredClone(original);mutate(value);
  if(value.certificate.signature===original.certificate.signature)value.certificate.signature=sign(null,proof.certificateSigningBytes(value.certificate.claims),f.config.issuerPrivateKey).toString('base64');
  f.write(f.files.session,value);assert.throws(f.verify,/Ordinary profile continuity:/);
 }
 f.write(f.files.session,original);
 for(const file of [f.files.signing,f.files.encryption,f.files.selection]){
  const bytes=fs.readFileSync(file),value=JSON.parse(bytes);
  if(file===f.files.selection)value.extra=true;else value.privateKeyCiphertext=randomBytes(48).toString('base64');
  f.write(file,value);assert.throws(f.verify,/Ordinary profile continuity: changed protectedFiles/);fs.writeFileSync(file,bytes);
 }
 const value=structuredClone(original);value.ciphertext=randomBytes(96).toString('base64');f.write(f.files.session,value);
 assert.throws(f.verify,/Ordinary profile continuity: unexplained persisted bytes/);
});

test('revoked, replaced, or extra server sessions and devices are rejected',async t=>{
 const f=await owned(t),row=f.service.get('SELECT * FROM sessions WHERE account_id=2');
 for(const [field,value] of [['id',randomBytes(32).toString('base64url')],['refresh_hash','f'.repeat(64)],['created_at',row.created_at+1],['refresh_expires',row.refresh_expires-1],['revoked_at',f.clock.value]]){
  f.service.run('UPDATE sessions SET '+field+'=? WHERE account_id=2',value);assert.throws(f.verify,/Ordinary profile continuity:/);
  f.service.run('UPDATE sessions SET '+field+'=? WHERE account_id=2',row[field]);
 }
 const columns=Object.keys(row),extra={...row,id:randomBytes(32).toString('base64url'),access_hash:'d'.repeat(64),refresh_hash:'e'.repeat(64)};
 f.service.run('INSERT INTO sessions('+columns.join(',')+') VALUES('+columns.map(()=>'?').join(',')+')',...columns.map(key=>extra[key]));
 assert.throws(f.verify,/single ordinary session and device/);f.service.run('DELETE FROM sessions WHERE id=?',extra.id);
 const dev=f.service.get('SELECT * FROM devices WHERE account_id=2'),keys=Object.keys(dev),newDevice={...dev,device_id:'a'.repeat(32)};
 f.service.run('INSERT INTO devices('+keys.join(',')+') VALUES('+keys.map(()=>'?').join(',')+')',...keys.map(key=>newDevice[key]));
 assert.throws(f.verify,/single ordinary session and device/);
});

test('recovery or sign-out markers and ordinary destructive routes are never allowed',async t=>{
 const f=await owned(t);
 for(const name of ['registration.json','signed-out.json','session-rejected.json']){
  const file=path.join(f.profile,'mouse-account',name);f.write(file,{v:1});assert.throws(f.verify,/account intent marker/);fs.unlinkSync(file);
 }
 for(const route of ['/login','/recover','/logout','/claim-owner','/password','/recovery-code','/devices/'+f.registered.dev.identity.deviceId]){
  f.requests.push({method:route.startsWith('/devices/')?'DELETE':'POST',path:'/v1/accounts'+route,status:200,at:f.clock.value});
  assert.throws(f.verify,/forbidden account transition/);f.requests.pop();
 }
 f.requests.push({...f.requests[0]});assert.throws(f.verify,/registration count/);
});
