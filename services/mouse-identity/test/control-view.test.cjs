'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {setup,register,login,auth}=require('./helpers.cjs');
const {provision,payload,httpClient,enter}=require('./control-helpers.cjs');
const command=(id,revision,action,value)=>({id,revision,action,value,request:randomUUID()});
const reads=[['GET','/dashboard'],['GET','/overview'],['POST','/user',{id:2}],
  ['GET','/recommendations/global'],['GET','/recommendations/ru']];

test('only a persisted owner grant opens every read view; viewer credentials never authorize mutations',async t=>{
  const f=setup(t),credentials=await provision(f),a=await register(f),b=await register(f);
  const request=await httpClient(t,f),owner=await enter(request,credentials);
  assert.equal(owner.dashboard.role,'owner');
  for(const [method,path,body] of reads){
    await request(method,'/control-view'+path,body,undefined,401);
    await request(method,'/control-view'+path,body,a,403);
    await request(method,'/control-view'+path,body,owner,401);
  }
  const grant=command(2,0,'control-view',true);
  await request('POST','/control/operate',grant,a,401);
  const rights=await request('POST','/control/operate',grant,owner);
  assert.equal(rights.canViewControl,true);
  assert.equal((await request('POST','/control/operate',grant,owner)).revision,1);
  await request('POST','/control/operate',{...grant,id:3},owner,409);
  await request('POST','/control/operate',command(3,0,'control-view','true'),owner,400);
  assert.equal((await request('GET','/benefits',undefined,a)).canViewControl,true);
  assert.equal((await request('GET','/benefits',undefined,b)).canViewControl,false);
  const dashboard=await request('GET','/control-view/dashboard',undefined,a);
  assert.equal(dashboard.accountId,1);assert.equal(dashboard.role,'viewer');assert.equal(dashboard.viewerId,2);
  assert.equal(dashboard.expiresAt-dashboard.serverTime,300000);
  assert.equal(dashboard.accessToken,undefined);assert.equal(dashboard.refreshToken,undefined);
  assert.equal(dashboard.name,owner.dashboard.name);
  const responses=[];
  for(const [method,path,body] of reads){
    responses.push(await request(method,'/control-view'+path,body,a));
    await request(method,'/control-view'+path,body,b,403);
  }
  for(const [method,path,body] of [
    ['POST','/operate',command(2,1,'cheese',10)],['POST','/operate',command(3,0,'control-view',true)],
    ['PUT','/profile',{name:'Not allowed'}],['POST','/revoke-others',{}],['POST','/logout',{}],
    ['POST','/login',{}],['PUT','/recommendations/global',{action:'publish',revision:0,tiles:[]}],
    ['PUT','/recommendations/ru',{action:'draft',revision:0,tiles:[]}]
  ]){
    await request(method,'/control-view'+path,body,a,403);
    await request(method,'/control'+path,body,a,401);
  }
  assert.equal(f.service.operations.rights(2).cheese,0);
  assert.equal(f.service.operations.rights(3).canViewControl,false);
  assert.equal((await request('GET','/control/dashboard',undefined,owner)).name,owner.dashboard.name);
  assert.equal((await request('GET','/me',undefined,a)).account.id,2);
  const output=JSON.stringify(responses);
  for(const secret of [credentials.password,credentials.config.passwordHash,owner.accessToken,a.account.name,
    a.accessToken,a.refreshToken,a.recoveryCode,a.dev.identity.deviceId])assert.equal(output.includes(secret),false);
});

test('revocation, blocking, expired or logged-out ordinary sessions close every view on the next request',async t=>{
  const f=setup(t),credentials=await provision(f),a=await register(f),b=await register(f);
  const request=await httpClient(t,f),owner=await enter(request,credentials);
  await request('POST','/control/operate',command(2,0,'control-view',true),owner);
  await request('GET','/control-view/overview',undefined,a);
  await request('POST','/control/operate',command(2,1,'control-view',false),owner);
  for(const [method,path,body] of reads)await request(method,'/control-view'+path,body,a,403);
  assert.equal((await request('GET','/me',undefined,a)).account.id,2);
  await request('POST','/control/operate',command(2,2,'control-view',true),owner);
  await request('POST','/control/operate',command(2,3,'block',true),owner);
  for(const [method,path,body] of reads)await request(method,'/control-view'+path,body,a,401);
  await request('POST','/control/operate',command(2,4,'block',false),owner);
  await request('GET','/control-view/dashboard',undefined,a,401);
  const current=await login(f,a.dev,2);
  await request('GET','/control-view/dashboard',undefined,current);
  await request('POST','/logout',{},current);
  for(const [method,path,body] of reads)await request(method,'/control-view'+path,body,current,401);
  const renewed=await login(f,a.dev,2);
  f.clock.value=renewed.accessExpiresAt+1;
  for(const [method,path,body] of reads)await request(method,'/control-view'+path,body,renewed,401);
  assert.equal(f.service.get('SELECT revoked_at FROM sessions WHERE account_id=3').revoked_at,null);
  assert.equal(b.account.id,3);
});

test('old rights migrate with viewing denied by default and grants persist without changing ordinary credentials',async t=>{
  const f=setup(t),credentials=await provision(f),a=await register(f);
  f.service.run("INSERT INTO mouse_rights(id,plan,cheese,revision) VALUES(2,'pro',17,8)");
  f.service.db.exec('ALTER TABLE mouse_rights DROP COLUMN can_view_control');
  f.reopen();
  const previous=f.service.operations.rights(2);
  assert.deepEqual(previous,{id:2,blocked:0,plan:'pro',cheese:17,revision:8,canViewControl:false});
  const entry=await f.service.control.login(payload(f,credentials),f.context());
  const owner=f.service.control.authenticate(entry.accessToken,f.context());
  f.service.operations.operate(command(2,8,'control-view',true),owner);
  f.reopen();
  assert.equal(f.service.operations.benefits(auth(f,a)).canViewControl,true);
  assert.equal(f.service.operations.rights(2).cheese,17);
  assert.equal(f.service.operations.rights(2).plan,'pro');
  assert.equal(f.service.me(auth(f,a)).account.id,2);
  assert.equal(f.service.control.sessions.size,0);
});
