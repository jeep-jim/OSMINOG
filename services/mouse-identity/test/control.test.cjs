'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {randomBytes, randomUUID} = require('node:crypto');
const {provision, payload, httpClient, enter} = require('./control-helpers.cjs');
const {CONTROL_TTL_MS} = require('../control.cjs');
const {setup, device, challenge, login, register, auth, PASSWORD} = require('./helpers.cjs');
const denied = {code: 'AUTH_FAILED'};
const expired = {code: 'AUTH_REQUIRED'};

test('Control requires both independent proofs for every sign-in, no ordinary ID 1 session or replay', async t => {
  const f = setup(t,{maxAccounts:2}), credentials = await provision(f), ordinary = await register(f);
  const {control} = f.service;
  for (const mutate of [
    p => { delete p.keySignature; },
    p => { delete p.password; },
    p => { p.password = PASSWORD; },
    p => { p.keySignature = randomBytes(64).toString('base64'); },
    p => { p.signature = randomBytes(64).toString('base64'); },
    p => { p.keySignature = p.keySignature.replace(/=+$/, ''); }
  ]) {
    const body = payload(f,credentials), original = {...body};
    mutate(body);
    await assert.rejects(control.login(body,f.context()),denied);
    await assert.rejects(control.login(original,f.context()),denied);
  }
  await assert.rejects(control.login(payload(f,credentials,ordinary.dev,2),f.context()),denied);
  assert.equal(f.service.get('SELECT status FROM accounts WHERE id=1').status, 'reserved');
  const correct = payload(f,credentials,ordinary.dev);
  const {dashboard,accessToken,...other} = await control.login(correct,f.context());
  assert.deepEqual(other,{});
  await assert.rejects(control.login(correct,f.context()),denied);
  assert.equal(dashboard.accountId,1);
  assert.equal(dashboard.name,'Маус');
  assert.equal(dashboard.accounts,1);
  assert.equal(dashboard.devices,1);
  assert.equal(dashboard.sessions,1);
  assert.equal(dashboard.controlSessions,1);
  assert.equal(dashboard.expiresAt - dashboard.serverTime,300000);
  assert.ok(dashboard.audit.every(row => Object.keys(row).sort().join(',') === 'at,event'));
  assert.throws(() => auth(f,{accessToken}),expired);
  assert.throws(() => control.authenticate(ordinary.accessToken,f.context()),expired);
  await assert.rejects(login(f,ordinary.dev,1,credentials.password),denied);
  assert.equal(f.service.me(auth(f,ordinary)).account.id,2);
  assert.equal(f.service.get('SELECT count(*) n FROM sessions WHERE account_id=1').n,0);
  assert.equal(f.service.get('SELECT count(*) n FROM devices WHERE account_id=1').n,0);
  const row = f.service.get('SELECT password_hash,password_salt,recovery_hash FROM accounts WHERE id=1');
  assert.deepEqual(Object.values(row), [null,null,null]);
  f.reopen();
  assert.throws(() => f.service.control.authenticate(accessToken,f.context()), expired);
  assert.equal(f.service.me(auth(f,ordinary)).account.id,2);
  const raw = fs.readFileSync(path.join(f.directory,'accounts.sqlite'));
  for (const value of [accessToken,credentials.password,correct.keySignature,credentials.config.passwordHash]) {
    assert.equal(raw.includes(Buffer.from(value)),false);
  }
  const missingKey = payload(f,credentials);
  delete missingKey.keySignature;
  await assert.rejects(f.service.control.login(missingKey,f.context()),denied);
  assert.equal((await f.service.control.login(payload(f,credentials),f.context())).dashboard.name,'Маус');
});

test('missing, unsafe, malformed and linked verifier files leave ID 1 closed and ID 2 available', async t => {
  const f = setup(t), ordinary = await register(f), credentials = await provision(f);
  const {file, config} = credentials;
  const sibling = file + '.fixture';
  fs.renameSync(file,sibling);
  const deniedAndOrdinary = async () => {
    f.reopen();
    await assert.rejects(f.service.control.login(payload(f,credentials),f.context()),denied);
    assert.equal(f.service.me(auth(f,ordinary)).account.id,2);
    assert.equal(f.service.get('SELECT status FROM accounts WHERE id=1').status, 'reserved');
  };
  await deniedAndOrdinary();
  if (process.platform !== 'win32') {
    fs.symlinkSync(sibling,file); await deniedAndOrdinary(); fs.unlinkSync(file);
    fs.linkSync(sibling,file); await deniedAndOrdinary(); fs.unlinkSync(file);
    fs.copyFileSync(sibling,file); fs.chmodSync(file,0o644); await deniedAndOrdinary(); fs.unlinkSync(file);
  }
  for (const malformed of [{...config, passwordHash:'x'}, {...config,v:2}, {...config,publicKey:device().encryptionKey},
    {...config,publicKey:f.service.serverPublicKey}, {...config,privateKey:'no private data accepted'}]) {
    fs.writeFileSync(file,JSON.stringify(malformed),{mode:0o600});
    await deniedAndOrdinary();
  }
});

test('previously activated ID 1 and its old tokens cannot be repurposed or silently overwritten', async t => {
  const f = setup(t), credentials = await provision(f), user = await register(f), other = await register(f);
  const account = f.service.account(2), d = f.service.device(2,user.dev.identity.deviceId);
  f.service.run("UPDATE accounts SET status='active',name=?,password_hash=?,password_salt=?,recovery_hash=? WHERE id=1",
    'legacy',account.password_hash,account.password_salt,account.recovery_hash);
  f.service.run('INSERT INTO devices VALUES(1,?,?,?,?,?,?,NULL)',d.device_id,d.public_key,d.encryption_key,d.name,d.created_at,d.last_seen_at);
  f.service.run('UPDATE sessions SET account_id=1 WHERE account_id=2');
  f.service.run('UPDATE registrations SET account_id=1,owner=1 WHERE account_id=2');
  f.reopen();
  const before = f.service.get('SELECT * FROM accounts WHERE id=1');
  assert.throws(() => auth(f,user),expired);
  await assert.rejects(login(f,user.dev,1),denied);
  await assert.rejects(f.service.control.login(payload(f,credentials),f.context()),denied);
  let c = challenge(f.service,user.dev,'recover',{id:1});
  await assert.rejects(f.service.recover({challengeId:c.challengeId,signature:c.signature,recoveryCode:user.recoveryCode,newPassword:PASSWORD},f.context()),denied);
  c = challenge(f.service,user.dev,'refresh',{id:1});
  assert.throws(() => f.service.refresh({challengeId:c.challengeId,signature:c.signature,refreshToken:user.refreshToken},f.context()),denied);
  assert.deepEqual(f.service.get('SELECT * FROM accounts WHERE id=1'),before);
  assert.equal(f.service.me(auth(f,other)).account.id,3);
});

test('Control on real HTTP denies ALL private actions after logout, revoke, hard expiry or regular sign-in', async t => {
  const f = setup(t), credentials = await provision(f), ordinary = await register(f);
  const request = await httpClient(t,f);
  const tiles = [{id:'first',label:'Пример',url:'https://example.org/?ref=ok',campaign:'private'}];
  const operation = {id:2,revision:0,action:'cheese',value:1,request:randomUUID()};
  async function assertLocked(session) {
    for (const [method,endpoint,body] of [
      ['GET','/dashboard'], ['PUT','/profile',{name:'Should not change'}], ['POST','/revoke-others',{}], ['POST','/logout',{}],
      ['GET','/overview'], ['POST','/user',{id:2}], ['POST','/operate',operation],
      ['GET','/recommendations/ru'], ['PUT','/recommendations/ru',{action:'publish',revision:0,tiles}],
      ['GET','/recommendations/global'], ['PUT','/recommendations/global',{action:'publish',revision:0,tiles}]
    ]) {
      const error = await request(method,'/control'+endpoint,body,session,401);
      assert.deepEqual(error,{error:'AUTH_REQUIRED'});
    }
    assert.equal(f.service.operations.rights(2).cheese,0);
    assert.equal(f.service.recommendations.read('RU').revision,0);
  }
  await assertLocked(undefined); await assertLocked(ordinary);
  await request('POST','/claim-owner',{},undefined,401);
  const a = await enter(request,credentials);
  await request('GET','/me',undefined,a,401);
  await request('GET','/benefits',undefined,a,401);
  await request('GET','/control/dashboard',undefined,a);
  await request('PUT','/control/profile',{name:'  Маус 🐭  '},a);
  await request('POST','/control/logout',{},a);
  await assertLocked(a);
  const b = await enter(request,credentials), c = await enter(request,credentials);
  assert.equal(c.dashboard.name,'Маус 🐭');
  assert.equal(c.dashboard.controlSessions,2);
  assert.equal((await request('POST','/control/revoke-others',{},c)).controlSessions,1);
  await assertLocked(b);
  f.clock.value += CONTROL_TTL_MS - 1;
  assert.equal((await request('GET','/control/dashboard',undefined,c)).name,'Маус 🐭');
  f.clock.value += 1;
  await assertLocked(c);
  assert.equal((await request('GET','/me',undefined,ordinary)).account.id,2);
});

test('HTTP regional drafts and click totals stay private; public route reads only published fields', async t => {
  const f = setup(t), credentials = await provision(f), ordinary = await register(f);
  const request = await httpClient(t,f), owner = await enter(request,credentials);
  const tiles = [{id:'first',label:'Пример',url:'https://example.org/?ref=ok',campaign:'private'}];
  const route = '/recommendations/ru', control = '/control' + route;
  const staged = await request('PUT',control,{action:'draft',revision:0,tiles},owner);
  assert.equal(staged.draft[0].campaign,'private');
  assert.deepEqual((await request('GET',route)).tiles,[]);
  await request('PUT',control,{action:'publish',revision:1,tiles},ordinary,401);
  await request('PUT',control,{action:'publish',revision:0,tiles},owner,409);
  const data = await request('PUT',control,{action:'publish',revision:1,tiles},owner);
  assert.equal(data.draft,null);
  const published = await request('GET',route);
  assert.equal(published.tiles[0].id,'first');
  assert.equal(published.scope,'RU');
  assert.equal(published.tiles[0].campaign,undefined);
  assert.equal(published.clicks,undefined);
  assert.equal(published.history,undefined);
  await request('POST',route+'/click',{scope:'RU',revision:published.revision,id:'first'});
  assert.equal((await request('GET',control,undefined,owner)).clicks.first,1);
  const dashboard = await request('GET','/control/dashboard',undefined,owner);
  assert.equal(dashboard.audit.filter(row => row.event === 'recommendations').length,2);
  await request('PUT',control,{overflow:'x'.repeat(1024*1024+4096)},owner,413);
  await request('GET','/control/recommendations/ru/click',undefined,owner,404);
});

test('HTTP user blocking takes effect for existing tokens, refresh, concurrent login and recovery', async t => {
  const f = setup(t), credentials = await provision(f), ordinary = await register(f);
  const request = await httpClient(t,f), owner = await enter(request,credentials);
  const original = f.service.passwords.verify.bind(f.service.passwords);
  let resume;
  const paused = new Promise(resolve => { resume = resolve; });
  f.service.passwords.verify = async (...args) => { await paused; return original(...args); };
  const inFlight = login(f,ordinary.dev,2);
  const result = await request('POST','/control/operate',{id:2,revision:0,action:'block',value:true,request:randomUUID()},owner);
  assert.equal(result.blocked,true);
  resume();
  await assert.rejects(inFlight,denied);
  await request('GET','/me',undefined,ordinary,401);
  await request('GET','/benefits',undefined,ordinary,401);
  await assert.rejects(login(f,ordinary.dev,2),denied);
  let c = challenge(f.service,ordinary.dev,'refresh',{id:2});
  assert.throws(() => f.service.refresh({challengeId:c.challengeId,signature:c.signature,refreshToken:ordinary.refreshToken},f.context()),denied);
  c = challenge(f.service,ordinary.dev,'recover',{id:2});
  await assert.rejects(f.service.recover({challengeId:c.challengeId,signature:c.signature,recoveryCode:ordinary.recoveryCode,newPassword:PASSWORD},f.context()),denied);
  await request('POST','/control/operate',{id:2,revision:1,action:'block',value:false,request:randomUUID()},owner);
  await request('GET','/me',undefined,ordinary,401);
  const user = await login(f,ordinary.dev,2);
  assert.equal((await request('GET','/benefits',undefined,user)).id,2);
});

test('owner renewal and regional publication are scoped, idempotent and revocable',async t=>{
 const f=setup(t),credentials=await provision(f),request=await httpClient(t,f),a=await enter(request,credentials);
 f.clock.value+=CONTROL_TTL_MS-2000;
 await request('POST','/control/renew',{},a);
 f.clock.value+=3000;
 const apply=publish=>request('POST','/control/regions',{publish},a);
 const before=await apply(false);
 assert.ok(before.changed>1 && before.added>1000);
 assert.equal(f.service.recommendations.public('RU').tiles.length,0);
 const repo=f.service.recommendations;
 repo.edit('RU',{action:'draft',revision:0,tiles:[{id:'site_own123456',label:'Private',url:'https://example.org/',campaign:'',category:'Local',icon:'',partner:false}]});
 const out=await apply(true);
 assert.ok(repo.read('RU').draft.some(x=>x.label==='Private'));
 assert.ok(!repo.public('RU').tiles.some(x=>x.label==='Private'));
 assert.equal(out.added,before.added);
 assert.equal((await apply(true)).added,0);
 for(const cc of ['RU','DE','KZ']){
  const set=new Set(f.service.recommendations.public(cc).tiles.map(x=>x.id));
  for(const t of require('../catalog-seed.cjs'))assert.equal(set.has("site_"+t.id),t.regions.includes(cc)||t.regions.includes('*'));
 }
 await request('POST','/control/logout',{},a);
 await request('POST','/control/renew',{},a,401);
 await request('POST','/control/regions',{publish:true},a,401);
});
