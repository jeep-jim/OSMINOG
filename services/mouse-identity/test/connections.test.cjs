'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), http = require('node:http');
const {randomBytes} = require('node:crypto');
const {createIdentityServer} = require('../http.cjs');
const {REQUEST_TTL_MS, CODE_ONLY_MS, MAX_PENDING_ACCOUNT} = require('../connections.cjs');
const {setup, device, register, login, auth} = require('./helpers.cjs');
const code = expected => error => error.code === expected;
const id = () => randomBytes(32).toString('base64url');
const sealed = () => ({v: 1, ephemeralKey: device().encryptionKey, nonce: randomBytes(12).toString('base64'), ciphertext: randomBytes(80).toString('base64')});
const body = (target, purpose = 'files', extra = {}) => ({requestId: id(), recipientAccountId: target.account.id,
  recipientDeviceId: target.dev.identity.deviceId, purpose, envelope: sealed(), ...extra});
const live = (f, session, capabilities = ['files', 'screen']) => f.service.flashPresence(auth(f, session), {capabilities});
async function linked(f, session, name = 'Second device') { const dev = device(name); return {dev, ...await login(f, dev, session.account.id)}; }
const send = (f, sender, receiver, purpose = 'files', extra = {}) => f.service.connectionCreate(auth(f, sender), body(receiver, purpose, extra));
const decide = (f, receiver, request, decision, extra = {}) => f.service.connectionDecide(auth(f, receiver), request.requestId, {decision, ...extra});
const policy = (f, sender) => f.service.connectionPolicy(auth(f, sender)).policy;

test('request mailbox is non-consuming, device-isolated, canonical, idempotent and durable across restart', async t => {
  const f = setup(t), a = await register(f), b = await register(f), secondB = await linked(f, b), stranger = await register(f);
  live(f, b); live(f, secondB);
  const payload = body(b), first = f.service.connectionCreate(auth(f, a), payload);
  assert.equal(first.request.status, 'pending'); assert.equal(first.request.expiresAt - first.request.createdAt, REQUEST_TTL_MS);
  assert.equal(Object.hasOwn(first.request, 'envelope'), false); assert.deepEqual(first.policy, {codeOnlyUntil: 0, declinedTargetCount: 0});
  for (let i = 0; i < 2; i++) {
    const incoming = f.service.connectionList(auth(f, b)).incoming;
    assert.equal(incoming.length, 1); assert.deepEqual(incoming[0].envelope, payload.envelope);
    assert.equal(f.service.connectionList(auth(f, secondB)).incoming.length, 0);
  }
  assert.equal(f.service.flashInbox(auth(f, b)).invitations.length, 0, 'Legacy consume-once mailbox cannot steal a new request');
  assert.throws(() => f.service.connectionGet(auth(f, secondB), payload.requestId), code('REQUEST_NOT_FOUND'));
  assert.throws(() => f.service.connectionGet(auth(f, stranger), payload.requestId), code('REQUEST_NOT_FOUND'));
  assert.throws(() => decide(f, a, first.request, 'decline'), code('REQUEST_NOT_FOUND'));
  assert.throws(() => decide(f, secondB, first.request, 'decline'), code('REQUEST_NOT_FOUND'));
  assert.throws(() => f.service.connectionCancel(auth(f, b), payload.requestId, {}), code('REQUEST_NOT_FOUND'));
  const reordered = {...payload, envelope: {ciphertext: payload.envelope.ciphertext, nonce: payload.envelope.nonce, ephemeralKey: payload.envelope.ephemeralKey, v: 1}};
  assert.deepEqual(f.service.connectionCreate(auth(f, a), reordered), first, 'JSON key ordering is not a new request');
  assert.throws(() => f.service.connectionCreate(auth(f, a), {...payload, envelope: sealed()}), code('REQUEST_CONFLICT'));
  assert.throws(() => f.service.connectionCreate(auth(f, stranger), payload), code('REQUEST_CONFLICT'));
  assert.throws(() => send(f, a, b), code('REQUEST_PENDING'));
  f.reopen();
  assert.deepEqual(f.service.connectionGet(auth(f, b), payload.requestId).request.envelope, payload.envelope);
  assert.deepEqual(f.service.connectionCreate(auth(f, a), payload).request, first.request, 'Retry does not need a fresh presence or re-deliver mail');
  assert.equal(f.service.get('SELECT count(*) AS count FROM connection_requests').count, 1);
});

test('receiver-initiated files use one opaque acceptance reply visible only to the exact requesting device', async t => {
  const f = setup(t), a = await register(f), secondA = await linked(f, a), b = await register(f); live(f, b);
  const initial = send(f, a, b), reply = sealed(), accepted = decide(f, b, initial.request, 'accept', {responseEnvelope: reply});
  assert.equal(accepted.request.status, 'accepted'); assert.equal(Object.hasOwn(accepted.request, 'envelope'), false); assert.equal(Object.hasOwn(accepted.request, 'responseEnvelope'), false);
  const outgoing = f.service.connectionGet(auth(f, a), initial.request.requestId).request; assert.deepEqual(outgoing.responseEnvelope, reply);
  assert.throws(() => f.service.connectionGet(auth(f, secondA), initial.request.requestId), code('REQUEST_NOT_FOUND'));
  assert.deepEqual(decide(f, b, initial.request, 'accept', {responseEnvelope: reply}), accepted);
  assert.throws(() => decide(f, b, initial.request, 'accept', {responseEnvelope: sealed()}), code('REQUEST_STATE'));
  assert.throws(() => decide(f, b, initial.request, 'decline'), code('REQUEST_STATE'));
  assert.equal(f.service.get('SELECT envelope FROM connection_requests WHERE request_id=?', initial.request.requestId).envelope, null);
  f.clock.value += REQUEST_TTL_MS + 1; f.service.prune();
  const expiredReply = f.service.connectionGet(auth(f, a), initial.request.requestId).request;
  assert.equal(expiredReply.status, 'accepted'); assert.equal(Object.hasOwn(expiredReply, 'responseEnvelope'), false);
  assert.equal(f.service.get('SELECT response_envelope FROM connection_requests WHERE request_id=?', initial.request.requestId).response_envelope, null);
});

test('two different declined target accounts impose one fixed durable day across purposes, devices, login and legacy API', async t => {
  const f = setup(t), a = await register(f), secondA = await linked(f, a), b = await register(f), secondB = await linked(f, b), c = await register(f);
  for (const peer of [b, secondB, c]) live(f, peer);
  const one = send(f, a, b); decide(f, b, one.request, 'decline'); assert.deepEqual(policy(f, a), {codeOnlyUntil: 0, declinedTargetCount: 1});
  const sameAccount = send(f, secondA, secondB, 'screen'); decide(f, secondB, sameAccount.request, 'decline');
  decide(f, secondB, sameAccount.request, 'decline'); assert.deepEqual(policy(f, a), {codeOnlyUntil: 0, declinedTargetCount: 1}, 'Different recipient devices still represent one entered ID');
  const delayedAcceptance = send(f, a, b, 'screen');
  const two = send(f, secondA, c); decide(f, c, two.request, 'decline');
  const until = f.clock.value + CODE_ONLY_MS, expected = {codeOnlyUntil: until, declinedTargetCount: 2};
  assert.deepEqual(policy(f, a), expected); assert.deepEqual(policy(f, secondA), expected);
  f.clock.value += 1000; decide(f, c, two.request, 'decline'); decide(f, b, delayedAcceptance.request, 'accept');
  assert.deepEqual(policy(f, a), expected, 'Replayed refusal or late acceptance cannot extend or erase an active deadline');
  const forbidden = error => error.code === 'ID_REQUESTS_CODE_ONLY' && error.status === 429 && error.policy.codeOnlyUntil === until && error.retryAfter === 86399;
  assert.throws(() => send(f, a, b), forbidden); assert.throws(() => send(f, secondA, c, 'screen'), forbidden);
  assert.throws(() => f.service.flashSend(auth(f, a), {recipientAccountId: b.account.id, recipientDeviceId: b.dev.identity.deviceId, envelope: sealed()}), forbidden);
  f.service.logout(auth(f, a)); const relogged = {dev: a.dev, ...await login(f, a.dev, a.account.id)}; f.reopen();
  assert.deepEqual(policy(f, relogged), expected); assert.deepEqual(policy(f, secondA), expected);
  f.clock.value = until - 1; const renewed = {dev: a.dev, ...await login(f, a.dev, a.account.id)};
  assert.throws(() => send(f, renewed, b), error => error.code === 'ID_REQUESTS_CODE_ONLY' && error.retryAfter === 1);
  f.clock.value = until; assert.deepEqual(policy(f, renewed), {codeOnlyUntil: 0, declinedTargetCount: 0});
  const newB = {dev: b.dev, ...await login(f, b.dev, b.account.id)}; live(f, newB);
  assert.equal(send(f, renewed, newB).request.status, 'pending');
});

test('same Mouse ID on several devices counts as one target, never two refusals', async t => {
  const f = setup(t), owner = await register(f), phone = await linked(f, owner, 'Phone'), tablet = await linked(f, owner, 'Tablet');
  live(f, phone); live(f, tablet);
  decide(f, phone, send(f, owner, phone).request, 'decline');
  decide(f, tablet, send(f, owner, tablet, 'screen').request, 'decline');
  assert.deepEqual(policy(f, owner), {codeOnlyUntil: 0, declinedTargetCount: 1});
  live(f, owner); assert.throws(() => send(f, owner, owner), code('INVALID_REQUEST'));
});

test('acceptance breaks the decline chain; offline, timeout, sender cancel and logout never count as refusals', async t => {
  const f = setup(t), a = await register(f), b = await register(f), c = await register(f); live(f, b);
  decide(f, b, send(f, a, b).request, 'decline');
  assert.throws(() => send(f, a, c), code('DEVICE_OFFLINE')); assert.equal(policy(f, a).declinedTargetCount, 1);
  live(f, c); const cancelled = send(f, a, c);
  f.service.connectionCancel(auth(f, a), cancelled.request.requestId, {}); f.service.connectionCancel(auth(f, a), cancelled.request.requestId, {});
  assert.throws(() => decide(f, c, cancelled.request, 'decline'), code('REQUEST_STATE')); assert.equal(policy(f, a).declinedTargetCount, 1);
  const abandoned = send(f, a, c, 'screen'); f.clock.value += REQUEST_TTL_MS + 1;
  assert.equal(f.service.connectionGet(auth(f, a), abandoned.request.requestId).request.status, 'expired');
  assert.throws(() => decide(f, c, abandoned.request, 'decline'), code('REQUEST_EXPIRED')); assert.equal(policy(f, a).declinedTargetCount, 1);
  live(f, b); decide(f, b, send(f, a, b).request, 'accept'); assert.deepEqual(policy(f, a), {codeOnlyUntil: 0, declinedTargetCount: 0});
  live(f, c); decide(f, c, send(f, a, c).request, 'decline'); assert.deepEqual(policy(f, a), {codeOnlyUntil: 0, declinedTargetCount: 1});
  const logout = send(f, a, b, 'screen'); f.service.logout(auth(f, b));
  assert.equal(f.service.connectionGet(auth(f, a), logout.request.requestId).request.status, 'cancelled'); assert.equal(policy(f, a).declinedTargetCount, 1);
});

test('decision and account policy commit atomically; rejected persistence cannot consume an incoming request', async t => {
  const f = setup(t), a = await register(f), b = await register(f); live(f, b); const request = send(f, a, b);
  const original = f.service.run; let injected = true;
  f.service.run = function(sql, ...args) { if (injected && sql.startsWith('INSERT INTO connection_policy')) { injected = false; throw Error('owned-test-storage-interruption'); } return original.call(this, sql, ...args); };
  try { assert.throws(() => decide(f, b, request.request, 'decline'), /owned-test-storage-interruption/); } finally { f.service.run = original; }
  assert.equal(f.service.connectionGet(auth(f, b), request.request.requestId).request.status, 'pending'); assert.equal(policy(f, a).declinedTargetCount, 0);
  decide(f, b, request.request, 'decline'); f.reopen(); decide(f, b, request.request, 'decline');
  assert.equal(policy(f, a).declinedTargetCount, 1); assert.equal(f.service.connectionGet(auth(f, a), request.request.requestId).request.status, 'declined');
});

test('strict capabilities, sealed envelopes and bounded pending mail cannot be bypassed with extra fields', async t => {
  const f = setup(t), a = await register(f), b = await register(f);
  for (const value of [[], ['screen','screen'], ['files','screen','extra'], ['control'], null, 'screen']) assert.throws(() => f.service.flashPresence(auth(f, b), {capabilities: value}), code('INVALID_REQUEST'));
  f.service.flashPresence(auth(f, b), {}); assert.deepEqual(f.service.flashDevices(auth(f, a), b.account.id).devices[0].capabilities, ['files']);
  assert.throws(() => send(f, a, b, 'screen'), code('PURPOSE_UNAVAILABLE'));
  const valid = body(b);
  for (const modified of [{...valid, invite: 'never-plaintext'}, {...valid, purpose: 'keyboard'}, {...valid, requestId: '_'.repeat(43)},
    {...valid, envelope: {...valid.envelope, plaintext: 'never'}}, {...valid, envelope: {...valid.envelope, nonce: 'bad'}},
    {...valid, envelope: {...valid.envelope, ciphertext: randomBytes(17000).toString('base64')}}]) {
    assert.throws(() => f.service.connectionCreate(auth(f, a), modified), code('INVALID_REQUEST'));
  }
  const pending = f.service.connectionCreate(auth(f, a), valid);
  assert.throws(() => decide(f, b, pending.request, 'decline', {responseEnvelope: sealed()}), code('INVALID_REQUEST'));
  assert.throws(() => f.service.connectionDecide(auth(f, b), pending.request.requestId, {decision: 'decline', policy: {declinedTargetCount: 0}}), code('INVALID_REQUEST'));
  const targets = [b]; for (let i = 1; i < MAX_PENDING_ACCOUNT; i++) { const target = await linked(f, b, 'Target ' + i); targets.push(target); live(f, target); send(f, a, target); }
  const extra = await linked(f, b, 'Capacity target'); live(f, extra);
  assert.throws(() => send(f, a, extra), code('FLASH_BUSY'));
  assert.equal(f.service.get("SELECT count(*) AS count FROM connection_requests WHERE status='pending'").count, MAX_PENDING_ACCOUNT);
  assert.equal(f.service.connectionGet(auth(f, b), pending.request.requestId).request.status, 'pending');
});

function request(f, method, route, payload, session) {
  return new Promise((resolve, reject) => {
    const bytes = payload === undefined ? null : Buffer.from(JSON.stringify(payload));
    const req = http.request({host: '127.0.0.1', port: f.port, path: route, method, headers: {
      ...(session ? {Authorization: 'Bearer ' + session.accessToken} : {}), ...(bytes ? {'Content-Type': 'application/json','Content-Length': String(bytes.length)} : {})}}, res => {
      const chunks = []; res.on('data', chunk => chunks.push(chunk)); res.on('error', reject); res.on('end', () => resolve({status: res.statusCode, headers: res.headers, json: JSON.parse(Buffer.concat(chunks).toString())}));
    }); req.on('error', reject); req.end(bytes);
  });
}
test('three legitimate incoming surfaces fit the shared device poll budget, with a finite boundary', async t => {
  const f=setup(t),a=await register(f),actor=auth(f,a);
  for(let round=0;round<30;round++)for(let surface=0;surface<3;surface++)assert.deepEqual(f.service.connectionList(actor).incoming,[]);
  assert.throws(()=>f.service.connectionList(actor),code('RATE_LIMITED'));
  f.clock.value+=60000;assert.deepEqual(f.service.connectionList(actor).incoming,[]);
});
test('real HTTP exposes additive request/reply routes, canonical underscore IDs and truthful fixed-ban retry metadata', async t => {
  const f = setup(t), listener = createIdentityServer({service: f.service, allowInsecureLoopback: true});
  await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve)); f.port = listener.address().port;
  t.after(async()=>{listener.closeAllConnections(); await new Promise(resolve=>listener.close(resolve));});
  const a = await register(f), b = await register(f), c = await register(f);
  const info = await request(f, 'GET', '/v1/accounts/info'); assert.deepEqual(info.json.connectionRequests, {version: 1, purposes: ['files','screen']});
  assert.equal((await request(f, 'GET', '/v1/accounts/connections/policy')).status, 401);
  for (const target of [b,c]) assert.equal((await request(f, 'PUT', '/v1/accounts/flash/presence', {capabilities:['files','screen']}, target)).status, 200);
  const input = body(b, 'files', {requestId: Buffer.alloc(32,255).toString('base64url')}), created = await request(f,'POST','/v1/accounts/connections/requests',input,a);
  assert.equal(created.status,200); const route='/v1/accounts/connections/requests/'+input.requestId;
  assert.equal((await request(f,'GET',route,undefined,a)).json.request.status,'pending');
  assert.deepEqual((await request(f,'GET','/v1/accounts/connections/requests',undefined,b)).json.incoming[0].envelope,input.envelope);
  assert.equal((await request(f,'POST',route+'/decision',{decision:'accept'},a)).status,404);
  const responseEnvelope=sealed();assert.equal((await request(f,'POST',route+'/decision',{decision:'accept',responseEnvelope},b)).status,200);
  assert.deepEqual((await request(f,'GET',route,undefined,a)).json.request.responseEnvelope,responseEnvelope);
  assert.equal((await request(f,'POST',route+'/cancel',{},a)).json.request.status,'cancelled');
  for(const target of [b,c]){
    const next=await request(f,'POST','/v1/accounts/connections/requests',body(target,'screen'),a);assert.equal(next.status,200);
    assert.equal((await request(f,'POST','/v1/accounts/connections/requests/'+next.json.request.requestId+'/decision',{decision:'decline'},target)).status,200);
  }
  const denied=await request(f,'POST','/v1/accounts/connections/requests',body(b),a);
  assert.equal(denied.status,429);assert.equal(denied.headers['retry-after'],'86400');assert.equal(denied.json.error,'ID_REQUESTS_CODE_ONLY');
  assert.deepEqual(denied.json.policy,{codeOnlyUntil:f.clock.value+CODE_ONLY_MS,declinedTargetCount:2});assert.equal(denied.json.serverTime,f.clock.value);
  assert.deepEqual(Object.keys(denied.json).sort(),['error','policy','serverTime']);assert.equal(denied.headers['cache-control'],'no-store');
  const old=await request(f,'POST','/v1/accounts/flash/invitations',{recipientAccountId:b.account.id,recipientDeviceId:b.dev.identity.deviceId,envelope:sealed()},a);
  assert.equal(old.status,429);assert.equal(old.json.policy.codeOnlyUntil,denied.json.policy.codeOnlyUntil);
});
