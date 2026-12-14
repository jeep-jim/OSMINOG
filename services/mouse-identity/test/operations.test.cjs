'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {randomUUID, randomBytes} = require('node:crypto');
const {downloads} = require('../operations.cjs');
const {setup, register, device, challenge, login, auth, PASSWORD} = require('./helpers.cjs');
const {provision, payload, httpClient, enter} = require('./control-helpers.cjs');

const command = (id,revision,action,value) => ({id,revision,action,value,request:randomUUID()});

async function ownerSession(f, credentials) {
  const result = await f.service.control.login(payload(f,credentials), f.context());
  return f.service.control.authenticate(result.accessToken, f.context());
}

test('user actions target only the stated ID, require a live session and retain idempotency after restart', async t => {
  const f = setup(t), credentials = await provision(f), a = await register(f), b = await register(f);
  const owner = await ownerSession(f,credentials);
  const issue = command(2,0,'cheese',37);
  const perform = input => f.service.operations.operate(input,owner);
  for (const actor of [undefined, {accountId:1,expiresAt:f.clock.value+30000}, auth(f,b), {...owner}]) {
    assert.throws(() => f.service.operations.operate(issue,actor),{code:'AUTH_REQUIRED'});
  }
  assert.throws(() => perform(command(1,0,'cheese',1)),{code:'INVALID_REQUEST'});
  assert.throws(() => perform(command(9999,0,'cheese',1)),{code:'ACCOUNT_NOT_FOUND'});
  for (const [action,value] of [['cheese',-1],['cheese',1.1],['cheese',1000001],['plan','owner'],['block','false'],
    ['message','   '],['message','x'.repeat(2001)],['message','a\u0000b'],['root',true]]) {
    assert.throws(() => perform(command(2,0,action,value)),{code:'INVALID_REQUEST'});
  }
  assert.equal(perform(issue).cheese,37);
  assert.equal(perform(issue).revision,1);
  assert.throws(() => perform({...issue,id:3}),{code:'REQUEST_CONFLICT'});
  assert.throws(() => perform({...issue,value:100}),{code:'REQUEST_CONFLICT'});
  assert.throws(() => perform(command(2,0,'cheese',7)),{code:'REVISION_CONFLICT'});
  let revision = 1;
  for (const plan of ['pro','unlimited','free','unlimited']) {
    const order = command(2,revision,'plan',plan);
    assert.equal(perform(order).plan,plan);
    assert.equal(perform(order).revision,++revision);
    assert.equal(f.service.operations.benefits(auth(f,a)).plan,plan);
    assert.equal(f.service.operations.benefits(auth(f,b)).plan,'free');
  }
  f.reopen();
  assert.throws(() => perform(issue),{code:'AUTH_REQUIRED'});
  const current = await ownerSession(f,credentials);
  const retried = f.service.operations.operate(issue,current);
  assert.equal(retried.cheese,37); assert.equal(retried.revision,revision);
  assert.equal(retried.history.length,revision);
  assert.equal(f.service.operations.benefits(auth(f,b)).cheese,0);
  assert.equal(f.service.operations.benefits(auth(f,a)).plan,'unlimited');
  assert.equal(f.service.operations.overview().plans.unlimited,1);
});

test('notices use account-bound retrieval and never leak into overview, action details or Control audit', async t => {
  const f = setup(t), credentials = await provision(f), a = await register(f), b = await register(f);
  const request = await httpClient(t,f), owner = await enter(request,credentials);
  const text = 'Для выбранного получателя ' + randomUUID();
  const notice = command(3,0,'message',text);
  const details = await request('POST','/control/operate',notice,owner);
  await request('POST','/control/operate',notice,owner);
  const summary = await request('GET','/control/overview',undefined,owner);
  const dashboard = await request('GET','/control/dashboard',undefined,owner);
  const user = await request('POST','/control/user',{id:3},owner);
  const self = await request('GET','/benefits',undefined,a);
  assert.deepEqual(self,{id:2,plan:'free',cheese:0,canViewControl:false,notices:[]});
  const target = await request('GET','/benefits',undefined,b);
  assert.equal(target.notices.length,1);
  assert.equal(target.notices[0].text,text);
  assert.equal(user.history[0].kind,'message');
  assert.equal(user.history[0].detail,'');
  assert.equal(dashboard.audit.filter(x => x.event==='operation').length,1);
  await request('POST','/control/user',{id:2,extra:true},owner,400);
  await request('POST','/control/user',{id:1},owner,400);
  await request('GET','/benefits?id=3',undefined,a,404);
  await request('GET','/benefits/3',undefined,a,404);
  await request('POST','/control/operate',command(2,0,'message',text),b,401);
  const outputs = JSON.stringify([details,summary,dashboard,user,self]);
  for (const protectedValue of [text, PASSWORD, credentials.password, owner.accessToken, b.account.name,
    b.accessToken,b.refreshToken,b.recoveryCode,b.dev.identity.deviceId,b.dev.identity.publicKey,b.dev.encryptionKey]) {
    assert.equal(outputs.includes(protectedValue),false);
  }
  for (const key of ['account','avatar','deviceId','password','recoveryCode','ip','refreshToken','name']) {
    assert.equal(Object.hasOwn(user,key),false);
  }
  f.clock.value += 91*86400000;
  const current = await login(f,b.dev,3);
  assert.deepEqual(f.service.operations.benefits(auth(f,current)).notices,[]);
});

test('blocking revokes every device of that ID only, including pending registration retries and refreshes', async t => {
  const f = setup(t), credentials = await provision(f), owner = await ownerSession(f,credentials);
  const first = device(), retry = randomBytes(32).toString('base64url');
  const attempt = () => {
    const {challengeId,signature} = challenge(f.service,first,'register',{registrationId:retry});
    return f.service.register({challengeId,signature,password:PASSWORD,avatar:null},f.context());
  };
  const a = await attempt(), second = await login(f,device(),2), b = await register(f,first);
  const oldAuth = auth(f,a);
  f.service.flashPresence(oldAuth,{});
  assert.equal(f.service.flashDevices(auth(f,b),2).devices.length,1);
  const op = input => f.service.operations.operate(input,owner);
  assert.equal(op(command(2,0,'block',true)).blocked,true);
  assert.throws(() => f.service.current(oldAuth),{code:'AUTH_REQUIRED'});
  assert.throws(() => op(command(2,1,'message','hello')),{code:'ACCOUNT_BLOCKED'});
  assert.equal(f.service.flashDevices(auth(f,b),2).devices.length,0);
  await assert.rejects(attempt(),{code:'AUTH_FAILED'});
  await assert.rejects(login(f,first,2),{code:'AUTH_FAILED'});
  const refresh = () => {
    const {challengeId,signature} = challenge(f.service,first,'refresh',{id:2});
    return f.service.refresh({challengeId,signature,refreshToken:a.refreshToken},f.context());
  };
  for (const blocked of [true,false]) {
    if (!blocked) assert.equal(op(command(2,1,'block',false)).blocked,false);
    assert.throws(() => auth(f,a),{code:'AUTH_REQUIRED'});
    assert.throws(() => auth(f,second),{code:'AUTH_REQUIRED'});
    assert.throws(refresh,{code:'AUTH_FAILED'});
    assert.equal(f.service.me(auth(f,b)).account.id,3);
  }
  const restored = await login(f,first,2);
  assert.equal(f.service.me(auth(f,restored)).account.id,2);
  assert.equal(f.service.get('SELECT count(*) n FROM sessions WHERE account_id=2 AND revoked_at IS NULL').n,1);
});

test('30-day usage separates distinct IDs, signed-in sessions and refresh events from live presence', async t => {
  const f = setup(t), credentials = await provision(f), a = await register(f);
  await login(f,device(),2);
  await ownerSession(f,credentials);
  const {challengeId,signature} = challenge(f.service,a.dev,'refresh',{id:2});
  f.service.refresh({challengeId,signature,refreshToken:a.refreshToken},f.context());
  const summary = f.service.operations.overview();
  assert.equal(summary.days.length,30);
  assert.equal(summary.days.at(-2).active,null);
  const today = summary.days.at(-1);
  assert.equal(today.active,1); assert.equal(today.registered,1);
  assert.equal(today.logins,2); assert.equal(today.refreshes,1);
  assert.deepEqual(summary.recent.map(x=>x.id),[2]);
  assert.equal(f.service.operations.user({id:2}).days,1);
  f.clock.value += 30*86400000;
  assert.equal(f.service.operations.user({id:2}).days,0);
  assert.deepEqual(f.service.operations.overview().recent,[]);
});

test('installer counters reject stale, malformed, duplicated or executable inputs', t => {
  const f = setup(t), now = f.clock.value;
  const file = path.join(f.directory,'stats.js');
  const item = {platform:'macos',version:'6.0.88',filename:'Mouse-Browser-6.0.88-mac-arm64.dmg',count:37};
  const data = {schema:1,metric:'qualified_download_starts',status:'active',updatedAt:new Date(now).toISOString(),
    since:new Date(now-86400000).toISOString(),files:[item]};
  const check = (patch={},suffix='') => {
    fs.writeFileSync(file,'window.MOUSE_DOWNLOAD_STATS = '+JSON.stringify({...data,...patch})+';'+suffix);
    return downloads(now,file);
  };
  assert.deepEqual(check().totals,{macos:37});
  assert.equal(check({updatedAt:new Date(now-700000).toISOString()}),null);
  assert.equal(check({files:[item,item]}),null);
  assert.equal(check({files:[{...item,count:-7}]}),null);
  assert.equal(check({metric:'installs'}),null);
  assert.equal(check({},'throw new Error()'),null);
});
