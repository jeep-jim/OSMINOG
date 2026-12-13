'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {randomUUID,randomBytes}=require('node:crypto');
const {setup,device,PASSWORD}=require('../services/mouse-identity/test/helpers.cjs');
const {createIdentityServer}=require('../services/mouse-identity/http.cjs');
const {MouseAccountClient,nativeJSON}=require('./mouse-account-client.cjs');
const {ControlClient}=require('./mouse-account-control.cjs');
const {issue}=require('../tools/mouse-control-issue.cjs');
async function init(t){
 const f=setup(t),dev=device(),{password,key,verifier}=issue();
 fs.writeFileSync(path.join(f.directory,'control-owner.json'),JSON.stringify(verifier),{mode:0o600});
 f.reopen();
 const server=createIdentityServer({service:f.service,allowInsecureLoopback:true});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const transmitted=[],storage=path.join(f.directory,'profile');
 const client=new MouseAccountClient({
  directory:storage,origin:'http://127.0.0.1:'+server.address().port,allowLoopback:true,
  getIdentity:async()=>({...dev,sign:hash=>({signature:dev.sign(hash)})}),serverPublicKey:f.service.serverPublicKey,
  transport:args=>{if(JSON.stringify(args).includes(key))throw Error('PRIVATE KEY TRANSMITTED');transmitted.push(args.pathname);return nativeJSON(args);},
  protect:async()=>randomBytes(40),unprotect:async()=>{throw Error('unexpected restore');}
 });
 await client.ready;
 let reload=0;
 const ctrl=new ControlClient(client,{published:()=>reload++});
 t.after(async()=>{ctrl.close();client.dispose();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
 return {f,client,ctrl,storage,credentials:{id:1,password,key},transmitted,reload:()=>reload};
}
test('guest → Control never creates a profile, key never leaves the device and exit requires a new signature',async t=>{
 const {client,ctrl,credentials,storage,transmitted}=await init(t);
 const before=fs.readdirSync(storage);
 await assert.rejects(client.operation('login',{accountId:1,password:credentials.password}));
 await assert.rejects(client.operation('register',{name:'Test',password:PASSWORD,ownerActivationCode:'old-code'}));
 await assert.rejects(ctrl.run('control-login',{...credentials,key:''}));
 assert.equal(transmitted.length,0);
 await assert.rejects(ctrl.run('control-login',{...credentials,key:issue().key}));
 await assert.rejects(ctrl.run('control-login',{...credentials,password:issue().password}));
 const dash=await ctrl.run('control-login',credentials);
 assert.equal(dash.accountId,1);assert.equal(dash.accessToken,undefined);
 assert.equal(client.state().phase,'guest');
 assert.deepEqual(fs.readdirSync(storage),before);
 await ctrl.run('control-logout');
 await assert.rejects(ctrl.run('control-dashboard'));
 await assert.rejects(ctrl.run('control-login',{id:1,password:credentials.password}));
});
test('Control over a live ordinary session, grants, limited inbox and publication are separate from the personal profile',async t=>{
 const {f,client,ctrl,credentials,storage,reload}=await init(t);
 const local=await client.operation('register',{name:'Example User',password:PASSWORD});
 const id=local.state.accountId;assert.equal(id,2);
 const baseline=fs.readFileSync(path.join(storage,'session.json'));
 await ctrl.run('control-login',credentials);
 const body={id,action:'cheese',value:99,request:randomUUID(),revision:0};
 await ctrl.run('control-operate',body);
 await ctrl.run('control-operate',body);
 await ctrl.run('control-operate',{...body,request:randomUUID(),action:'message',revision:1,value:'Test note'});
 await ctrl.run('control-operate',{...body,request:randomUUID(),action:'plan',revision:2,value:'pro'});
 const user=await ctrl.run('control-user',{id});
 assert.equal(user.cheese,99);assert.equal(user.plan,'pro');
 assert.equal(JSON.stringify(user).includes('Test note'),false);
 const snapshot=await ctrl.run('control-overview');assert.equal(snapshot.days.length,30);
 assert.ok(!JSON.stringify(snapshot).includes('Example User'));
 const pub=await ctrl.run('control-tiles',{country:'*'});assert.equal(pub.revision,0);
 const tiles=[{label:'Partner',url:'https://example.org/?ref=test',id:'fixture',partner:true,campaign:'Test'}];
 await ctrl.run('control-edit',{country:'*',action:'draft',tiles,revision:0});
 assert.equal(reload(),0);assert.equal(f.service.recommendations.public('RU').tiles.length,0);
 await ctrl.run('control-edit',{country:'*',action:'publish',tiles,revision:1});
 assert.equal(reload(),1);
 assert.equal((await ctrl.run('control-tiles',{country:'RU'})).inherited,true);
 await ctrl.run('control-edit',{country:'RU',action:'publish',tiles:[],revision:0});
 assert.equal(f.service.recommendations.public('RU').tiles.length,0);
 assert.equal(f.service.recommendations.public('US').tiles.length,1);
 await ctrl.run('control-logout');
 assert.equal(client.snapshot().accountId,id);
 const benefits=await client.operation('benefits');assert.equal(benefits.notices[0].text,'Test note');assert.equal(benefits.cheese,99);
 assert.ok(fs.readFileSync(path.join(storage,'session.json')).equals(baseline));
});
test('late control response after UI dismissal is discarded, with immediate best-effort revocation',async()=>{
 let release,revoked=false;const wait=new Promise(resolve=>{release=resolve;});
 let sent;const inFlight=new Promise(resolve=>{sent=resolve;});
 const account={configured:()=>true,canUse:()=>true,challenge:async()=>({challengeId:randomBytes(32).toString('base64url')}),
  raw:async(_,endpoint)=>{if(endpoint==='/control/logout'){revoked=true;return;}sent();await wait;return {dashboard:{accountId:1,expiresAt:90001,serverTime:1},accessToken:randomBytes(32).toString('base64url')};}};
 const control=new ControlClient(account);
 const {password,key}=issue();
 const attempt=control.login({id:1,password,key});await inFlight;control.close();release();
 await assert.rejects(attempt);assert.equal(revoked,true);await assert.rejects(control.run('control-dashboard'));
});
