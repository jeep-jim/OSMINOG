'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const {randomBytes} = require('node:crypto');
const {createIdentityServer, SYNC_BODY_LIMIT} = require('../http.cjs');
const proof = require('../../../desktop/mouse-account-proof.cjs');
const {setup, device, register, PASSWORD, state} = require('./helpers.cjs');

async function server(t, options = {}) {
  const fixture = setup(t), listener = createIdentityServer({service: fixture.service, allowInsecureLoopback: true, ...options});
  await new Promise((resolve, reject) => { listener.once('error', reject); listener.listen(0, '127.0.0.1', resolve); });
  t.after(async () => { listener.closeAllConnections(); await new Promise(resolve => listener.close(resolve)); });
  fixture.port = listener.address().port; fixture.listener = listener;
  return fixture;
}
function request(f, method, route, body, extraHeaders = {}) {
  return new Promise((resolve, reject) => {
    const bytes = body === undefined ? null : Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    const headers = {...(bytes ? {'Content-Type': 'application/json', 'Content-Length': String(bytes.length)} : {}), ...extraHeaders};
    const req = http.request({host: '127.0.0.1', port: f.port, method, path: route, headers}, res => {
      const chunks = [];
      res.on('data', data => chunks.push(data)); res.on('error', reject);
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8'); let json;
        try { json = text ? JSON.parse(text) : null; } catch { json = null; }
        resolve({status: res.statusCode, headers: res.headers, json, text});
      });
    });
    req.on('error', reject); req.end(bytes);
  });
}
const bearer = session => ({Authorization: 'Bearer ' + session.accessToken});

test('actual HTTP registration, sync CAS, settings isolation and logout', async t => {
  const f = await server(t), dev = device();
  const begin = await request(f, 'POST', '/v1/accounts/challenge', {action: 'register', identity: dev.identity,
    encryptionKey: dev.encryptionKey, registrationId: randomBytes(32).toString('base64url'), profile: {name: 'Антон', avatarHash: null}});
  assert.equal(begin.status, 200); assert.equal(begin.json.accountId, null);
  const created = await request(f, 'POST', '/v1/accounts/register', {challengeId: begin.json.challengeId,
    signature: dev.sign(proof.authChallengeTranscript(begin.json)), password: PASSWORD, avatar: null});
  assert.equal(created.status, 200); assert.equal(created.json.account.id, 2);
  assert.equal(created.headers['cache-control'], 'no-store'); assert.equal(created.headers['x-content-type-options'], 'nosniff');
  const config = state();
  const written = await request(f, 'PUT', '/v1/accounts/sync', {revision: 0, state: config}, bearer(created.json));
  assert.equal(written.status, 200); assert.equal(written.json.revision, 1);
  const stamp = await request(f, 'GET', '/v1/accounts/sync/revision', undefined, bearer(created.json));
  assert.equal(stamp.status, 200); assert.deepEqual(Object.keys(stamp.json).sort(), ['revision', 'updatedAt']); assert.equal(stamp.json.revision, 1);
  const conflict = await request(f, 'PUT', '/v1/accounts/sync', {revision: 0, state: config}, bearer(created.json));
  assert.equal(conflict.status, 409); assert.equal(conflict.json.error, 'SYNC_CONFLICT'); assert.equal(conflict.json.state.preferences.theme, 'dark');
  assert.equal((await request(f, 'GET', '/v1/accounts/sync', undefined, bearer(created.json))).json.revision, 1);
  assert.equal((await request(f, 'POST', '/v1/accounts/logout', {}, bearer(created.json))).status, 200);
  assert.equal((await request(f, 'GET', '/v1/accounts/me', undefined, bearer(created.json))).status, 401);
});

test('revision polling stays under 100 bytes for a large workspace and requires the correct account session', async t => {
  const f = await server(t), a = await register(f), b = await register(f), large = state();
  large.bookmarks = Array.from({length: 1500}, (_, index) => ({id: 'large-' + index, url: 'https://example.com/' + index,
    title: 'x'.repeat(400), at: 1}));
  f.service.syncPut(f.service.authenticate(a.accessToken, f.context()), {revision: 0, state: large});
  const full = await request(f, 'GET', '/v1/accounts/sync', undefined, bearer(a)); assert.ok(Buffer.byteLength(full.text) > 500000);
  const revision = await request(f, 'GET', '/v1/accounts/sync/revision', undefined, bearer(a));
  assert.equal(revision.status, 200); assert.equal(revision.json.revision, 1); assert.ok(Buffer.byteLength(revision.text) < 100);
  const other = await request(f, 'GET', '/v1/accounts/sync/revision', undefined, bearer(b)); assert.equal(other.json.revision, 0);
  assert.equal((await request(f, 'GET', '/v1/accounts/sync/revision')).status, 401);
});

test('native-only origin policy, HTTPS proxy trust, route/query and header rejection', async t => {
  const f = await server(t, {allowInsecureLoopback: false, trustLoopbackProxy: true});
  assert.equal((await request(f, 'GET', '/health')).status, 200);
  assert.equal((await request(f, 'GET', '/v1/accounts/info')).json.error, 'HTTPS_REQUIRED');
  const proxy = {'X-Forwarded-Proto': 'https', 'X-Real-IP': '192.0.2.25'};
  const info = await request(f, 'GET', '/v1/accounts/info', undefined, proxy);
  assert.equal(info.status, 200); assert.equal(info.headers['strict-transport-security'], 'max-age=31536000');
  assert.equal((await request(f, 'GET', '/v1/accounts/info', undefined, {...proxy, Origin: 'https://evil.example'})).status, 403);
  assert.equal((await request(f, 'GET', '/v1/accounts/info', undefined, {...proxy, Origin: 'null'})).status, 403);
  assert.equal((await request(f, 'GET', '/v1/accounts/info', undefined, {...proxy, 'X-Forwarded-For': '1.2.3.4, 5.6.7.8'})).json.error, 'INVALID_PROXY');
  assert.equal((await request(f, 'GET', '/v1/accounts/info?access_token=never-accepted', undefined, proxy)).status, 404);
  assert.equal((await request(f, 'GET', '/v1/accounts/info', undefined, {...proxy, Host: 'attacker.example'})).status, 400);
  const publicNoProxy = await server(t);
  assert.equal((await request(publicNoProxy, 'GET', '/health', undefined, proxy)).json.error, 'INVALID_PROXY');
});

test('body caps, malformed JSON/UTF8, compressed requests and unknown sync fields fail closed while health stays live', async t => {
  const f = await server(t), a = await register(f);
  assert.equal((await request(f, 'POST', '/v1/accounts/challenge', 'x'.repeat(20000))).status, 413);
  assert.equal((await request(f, 'POST', '/v1/accounts/challenge', '{"broken":')).json.error, 'INVALID_JSON');
  assert.equal((await request(f, 'POST', '/v1/accounts/challenge', Buffer.from([123, 34, 120, 34, 58, 34, 0xc0, 0xaf, 34, 125]))).json.error, 'INVALID_JSON');
  assert.equal((await request(f, 'POST', '/v1/accounts/challenge', {}, {'Content-Encoding': 'gzip'})).status, 415);
  assert.equal((await request(f, 'POST', '/v1/accounts/challenge', {}, {'Content-Type': 'text/plain'})).status, 415);
  const giant = Buffer.alloc(SYNC_BODY_LIMIT + 1, 32);
  assert.equal((await request(f, 'PUT', '/v1/accounts/sync', giant, bearer(a))).status, 413);
  const bad = {...state(), screenshots: ['private screenshot']};
  const rejected = await request(f, 'PUT', '/v1/accounts/sync', {revision: 0, state: bad}, bearer(a));
  assert.equal(rejected.status, 400); assert.equal(rejected.json.error, 'SYNC_INVALID'); assert.equal(rejected.text.includes('private screenshot'), false);
  assert.equal((await request(f, 'GET', '/health')).status, 200);
});

test('async password load leaves health responsive and excessive challenge traffic receives bounded retry', async t => {
  const f = await server(t), a = await register(f), devices = [device(), device(), device()];
  const challenges = [];
  for (const dev of devices) {
    const result = await request(f, 'POST', '/v1/accounts/challenge', {action: 'login', identity: dev.identity, encryptionKey: dev.encryptionKey, accountId: a.account.id});
    assert.equal(result.status, 200); challenges.push(result.json);
  }
  let completed = 0;
  const pending = challenges.map((c, index) => request(f, 'POST', '/v1/accounts/login', {challengeId: c.challengeId,
    signature: devices[index].sign(proof.authChallengeTranscript(c)), password: PASSWORD}).then(result => { completed++; return result; }));
  const health = await request(f, 'GET', '/health'); assert.equal(health.status, 200); assert.ok(completed < 3);
  assert.ok((await Promise.all(pending)).every(value => value.status === 200));
  let last;
  for (let i = 0; i < 28; i++) last = await request(f, 'POST', '/v1/accounts/challenge', {action: 'login', identity: devices[0].identity,
    encryptionKey: devices[0].encryptionKey, accountId: a.account.id});
  assert.equal(last.status, 429); assert.equal(last.headers['retry-after'], '60');
  assert.equal((await request(f, 'GET', '/health')).status, 200);
});

module.exports = {request};

test('developer payment belongs only to authenticated Mouse ID and grants one year once',async t=>{
 const f=await server(t), a=await register(f), b=await register(f);
 const path='/v1/accounts/developer',hook='/v1/accounts/lava/webhook';
 const id=require('node:crypto').randomUUID(),offer=require('node:crypto').randomUUID();
 const env={MOUSE_LAVA_KEY:'mock',MOUSE_LAVA_OFFER:offer,MOUSE_LAVA_HOOK:randomBytes(32).toString('hex')};
 const old={...process.env};
 t.after(()=>{for(const k of Object.keys(env))if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k];});
 Object.assign(process.env,env);
 const email='developer@example.org';
 assert.equal((await request(f,'GET',path+'/available')).json.enabled,true);
 const mock=t.mock.method(globalThis,'fetch',async(url,opts)=>{
  assert.equal(url,'https://gate.lava.top/api/v3/invoice');
  assert.deepEqual(JSON.parse(opts.body),{offerId:offer,email,currency:'USD'});
  return Response.json({id,paymentUrl:'https://app.lava.top/pay/mock'});
 });
 const buy=(body,headers)=>request(f,'POST',path+'/checkout',body,headers);
 assert.equal((await buy({email})).status,401);
 assert.equal((await buy({email,owner:b.account.id},bearer(a))).status,400);
 const web=(password=PASSWORD,origin='https://mouse.black')=>request(f,'POST',path+'/web',{accountId:a.account.id,password,email},{Origin:origin});
 assert.equal((await web(PASSWORD,'https://other.example')).status,403);
 assert.equal((await web('wrong password')).status,401);
 assert.equal(mock.mock.callCount(),0);
 assert.equal((await request(f,"POST",path+"/web",{accountId:a.account.id,password:PASSWORD,email,checkOnly:true},{Origin:"https://mouse.black"})).json.expires,null);
 assert.equal(mock.mock.callCount(),0);
 assert.deepEqual((await web()).json,{paymentUrl:'https://app.lava.top/pay/mock'});
 for(let i=0;i<2;i++)assert.equal((await buy({email},bearer(a))).status,200);
 assert.equal(mock.mock.callCount(),1);
 const status=async who=>(await request(f,'GET',path,undefined,bearer(who))).json;
 const post=(overrides={},key=env.MOUSE_LAVA_HOOK)=>request(f,'POST',hook,{
  eventType:'payment.success',status:'completed',currency:'USD',amount:300,contractId:id,...overrides
 },{'X-Api-Key':key});
 assert.equal((await post({},'invalid')).status,403);
 for(const data of [{currency:'EUR'},{amount:299},{status:'failed'}])assert.equal((await post(data)).status,400);
 assert.equal((await post({contractId:offer})).json.ignored,true);
 assert.equal((await status(a)).productLimit,0);
 assert.equal((await post()).status,200);
 const active=await status(a);
 assert.equal(active.productLimit,5);
 assert.deepEqual((await web()).json,{expires:active.expires});
 assert.equal((await post()).json.ignored,true);
 assert.deepEqual(await status(a),active);
 assert.equal((await status(b)).productLimit,0);
 assert.equal((await buy({email},bearer(a))).status,409);
 f.clock.value=active.expires;
 assert.equal(require('../developer.cjs').status(f.service,a.account.id).productLimit,0);
});

test('only the authenticated technical owner grants Developer, independently of Lava',async t=>{
 const f=await server(t),a=await register(f),owner=await register(f,device(),{owner:true});
 const path='/v1/accounts/developer',target=a.account.id;
 const grant=(who,body={target})=>request(f,'POST',path+'/grant',body,who?bearer(who):{});
 assert.equal((await grant()).status,401);
 assert.equal((await grant(a,{target,actor:1})).status,403);
 assert.equal((await grant(owner,{target,expires:42})).status,400);
 assert.equal((await grant(owner,{target:9123456})).status,404);
 const first=await grant(owner);
 assert.equal(first.status,200);
 assert.equal(first.json.created,true);
 assert.deepEqual((await grant(owner)).json,{...first.json,created:false});
 const plan=(await request(f,'GET',path,undefined,bearer(a))).json;
 assert.equal(plan.productLimit,5);
 assert.equal(plan.expires,first.json.expires);
 assert.equal(f.service.get('SELECT count(*) AS n FROM developer_orders').n,0);
 assert.equal(f.service.get('SELECT count(*) AS n FROM developer_grants WHERE actor=1 AND owner=?',target).n,1);
});

test('Store review, quota, expiry and authenticated ownership',async t=>{
 const f=await server(t),a=await register(f),owner=await register(f,device(),{owner:true});
 const call=(op,data={},who=a)=>request(f,'POST','/v1/accounts/store',{op,...data},bearer(who));
 const submit=n=>call('submit',{kind:'site',name:'Demo',description:'Example',url:'https://example.org/'+n});
 assert.equal((await submit(1)).status,403);
 const grant=await call('grant',{target:a.account.id},owner);
 for(let i=0;i<5;i++)assert.equal((await submit(i)).status,200);
 assert.equal((await submit(6)).status,409);
 const entry=(await call('queue',{},owner)).json.items[0].id;
 assert.equal((await call('approve',{entry})).status,403);
 assert.equal((await call('catalog')).json.items.length,0);
 assert.equal((await call('approve',{entry},owner)).status,200);
 assert.equal((await call('catalog')).json.items.length,1);
 f.clock.value=grant.json.expires;
 assert.equal(require('../store.cjs').run(f.service,a.account.id,{op:'catalog'}).items.length,0);
});

test('Mouse recommendations accept only linked active campaigns in eligible countries',async t=>{
 const f=await server(t),api=require('../admitad.cjs'),path='/v1/accounts/recommendations/';
 const data={id:12,name:'Example',status:'active',connection_status:'active',gotolink:'https://example.org/link',regions:[{region:'RU'},{region:'DE'}],action_countries:['RU']};
 const rows=await api.campaigns({website:'1',token:'test',approved:new Set(['12','13'])},async u=>{
  const offset=Number(u.searchParams.get('offset'));
  return {ok:true,json:async()=>({_meta:{count:2},results:[offset?{...data,id:13,connection_status:'pending'}:data]})};
 });
 api.publish(f.service,rows);
 const {json:r}=await request(f,'GET',path+'ru');
 assert.deepEqual(r.tiles.map(x=>x.id),['admitad_12']);
 assert.equal(r.tiles[0].partner,true);
 assert.equal((await request(f,'GET',path+'de')).json.tiles.length,0);
 assert.equal((await request(f,'POST',path+'ru/click',{id:r.tiles[0].id,scope:r.scope,revision:r.revision})).status,200);
 api.publish(f.service,new Map());
 assert.equal((await request(f,'GET',path+'ru')).json.tiles.length,0);
});

test('Admitad client requests only authorized program list without redirect',async()=>{
 const basic=Buffer.from('test:fixture').toString('base64');
 const api=require('../admitad.cjs');
 assert.equal(await api.authorize(basic,async(url,opts)=>{
  assert.equal(url,'https://api.admitad.com/token/');
  assert.equal(opts.headers.Authorization,'Basic '+basic);
  assert.equal(opts.redirect,'error');
  assert.equal(opts.body.get('scope'),'advcampaigns_for_website');
  assert.equal(opts.body.get('client_id'),'test');
  return {ok:true,json:async()=>({access_token:'sample'})};
 }),'sample');
 await assert.rejects(api.authorize(basic,async()=>({ok:false})));
});

test('regional catalog keeps direct URL for pending, expired and withdrawn campaigns',async t=>{
 const f=await server(t),s=f.service,repo=s.recommendations,api=require('../admitad.cjs');
 const item={id:'site_12',label:'Example',partner:false,url:'https://example.org/',campaign:'12'};
 repo.edit('RU',{action:'publish',revision:0,tiles:[item]});
 repo.edit('DE',{action:'publish',revision:0,tiles:[item]});
 const rows=new Map([['RU',[{...item,id:'admitad_12',partner:true,url:'https://example.org/link'}]]]);
 api.publish(s,rows);
 assert.equal(repo.public('RU').tiles.length,1);
 assert.equal(repo.public('RU').tiles[0].url,'https://example.org/link');
 assert.equal(repo.public('RU').tiles[0].partner,true);
 assert.equal(repo.read('RU').tiles[0].url,item.url);
 assert.equal(repo.public('DE').tiles[0].partner,false);
 repo.linksUntil=0;
 assert.equal(repo.public('RU').tiles[0].url,item.url);
 api.publish(s,rows);
 api.publish(s,new Map());
 assert.equal(repo.public('RU').tiles[0].url,item.url);
});
