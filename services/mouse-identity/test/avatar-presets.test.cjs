'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {randomBytes} = require('node:crypto');
const {AvatarCatalog, COLLECTION} = require('../avatar-catalog.cjs');
const {avatar} = require('../avatar.cjs');
const {createIdentityServer} = require('../http.cjs');
const proof = require('../../../desktop/mouse-account-proof.cjs');
const {setup, device, challenge, register, login, auth, PASSWORD} = require('./helpers.cjs');

const BUNDLE = path.resolve(__dirname, '../../../shared/mouse-avatars');
const LEV = 'mouse-m10-lev', TAYA = 'mouse-f08-taya', COMMON = 'mouse-m01-erik';
const code = expected => error => error.code === expected;
// Independent synthetic 2x2 photo fixture; not part of the bundled collection.
const PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGP838Dwn4GBgYGJAQoAJxcCgnGUo04AAAAASUVORK5CYII=';
const entry = id => new AvatarCatalog().preset(id);

function copyCatalog(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mouse-avatar-bundle-'));
  fs.cpSync(BUNDLE, directory, {recursive: true});
  t.after(() => fs.rmSync(directory, {recursive: true, force: true}));
  return directory;
}
function editManifest(directory, change) {
  const filename = path.join(directory, 'manifest.json'), value = JSON.parse(fs.readFileSync(filename, 'utf8'));
  change(value); fs.writeFileSync(filename, JSON.stringify(value));
}
function achievement(f, session) { return f.service.avatars(auth(f, session)).achievements[0]; }
async function registerAvatar(f, image, {owner = false} = {}) {
  const dev = device(), context = f.context();
  const c = challenge(f.service, dev, owner ? 'claim-owner' : 'register', {
    profile: {name: 'Avatar test', avatarHash: avatar(image).avatarHash}, context});
  const value = await f.service.register({challengeId: c.challengeId, signature: c.signature, password: PASSWORD, avatar: image,
    ...(owner ? {ownerBootstrapSecret: f.config.ownerBootstrapSecret} : {})}, context, {owner});
  return {dev, ...value};
}
function verifyProfile(f, session, value, presetId) {
  const claims = proof.verifyAccountCertificate({certificate: value.certificate, serverPublicKey: f.service.serverPublicKey,
    deviceId: session.dev.identity.deviceId, now: f.clock.value}).claims;
  assert.equal(claims.v, 2); assert.equal(claims.accountId, session.account.id);
  assert.equal(claims.name, value.account.name); assert.equal(claims.avatarHash, entry(presetId).avatarHash);
  assert.equal(value.account.avatar, entry(presetId).avatar);
  assert.deepEqual(Object.keys(value).sort(), ['account', 'certificate']);
  assert.deepEqual(Object.keys(value.account).sort(), ['avatar', 'id', 'name']);
}

test('bundled collection is read-only, canonical, contains 28 common and exactly Lev/Taya gated by two-devices', () => {
  const catalog = new AvatarCatalog(), entries = catalog.entries();
  assert.equal(entries.length, 30);
  assert.equal(entries.filter(item => item.achievementId === null).length, 28);
  assert.deepEqual(entries.filter(item => item.achievementId).map(item => item.presetId).sort(), [TAYA, LEV].sort());
  for (const item of entries) {
    assert.equal(catalog.byHash(item.avatarHash), item);
    assert.equal(avatar(item.avatar).avatarHash, item.avatarHash);
    assert.equal(Object.isFrozen(item), true);
  }
  assert.throws(() => catalog.preset('../manifest.json'), code('AVATAR_PRESET_INVALID'));
  assert.throws(() => catalog.preset('mouse-m99-unknown'), code('AVATAR_PRESET_INVALID'));
  assert.throws(() => catalog.preset({presetId: COMMON}), code('AVATAR_PRESET_INVALID'));
  assert.equal(catalog.byHash(null), null);
  assert.equal(catalog.byHash(avatar(PHOTO).avatarHash), null);
});

test('bad catalog hashes, traversal, missing assets and edited rare policy fail closed', async t => {
  const cases = [
    value => { value.items[0].sha256 = '0'.repeat(64); },
    value => { value.items[0].path = '../outside.png'; },
    value => { value.items[1].presetId = value.items[0].presetId; },
    value => { value.items.find(item => item.presetId === LEV).rarity = 'common'; },
    value => { value.items.find(item => item.presetId === TAYA).achievementId = null; },
    value => { value.items[0].unlocked = true; }
  ];
  for (const change of cases) {
    const directory = copyCatalog(t); editManifest(directory, change);
    assert.throws(() => new AvatarCatalog(directory).entries(), code('AVATAR_CATALOG_UNAVAILABLE'));
  }
  const missing = copyCatalog(t); fs.unlinkSync(path.join(missing, 'png/m01-erik.png'));
  assert.throws(() => new AvatarCatalog(missing).entries(), code('AVATAR_CATALOG_UNAVAILABLE'));
  const altered = copyCatalog(t), filename = path.join(altered, 'png/m01-erik.png');
  fs.appendFileSync(filename, 'untrusted trailing data');
  assert.throws(() => new AvatarCatalog(altered).entries(), code('AVATAR_CATALOG_UNAVAILABLE'));
});

test('read-only catalog works without changing permissions, files or account storage', t => {
  const directory = copyCatalog(t), manifest = path.join(directory, 'manifest.json');
  const png = path.join(directory, 'png/m01-erik.png');
  fs.chmodSync(manifest, 0o444); fs.chmodSync(png, 0o444);
  const beforeManifest = fs.readFileSync(manifest), beforePng = fs.readFileSync(png);
  assert.equal(new AvatarCatalog(directory).entries().length, 30);
  assert.deepEqual(fs.readFileSync(manifest), beforeManifest); assert.deepEqual(fs.readFileSync(png), beforePng);
  assert.equal(fs.statSync(manifest).mode & 0o777, 0o444); assert.equal(fs.statSync(png).mode & 0o777, 0o444);
});

test('two distinct successfully authenticated nonrevoked device identities earn a durable account-only grant', async t => {
  const f = setup(t), initial = await register(f), other = await register(f);
  assert.deepEqual(achievement(f, initial), {id: 'two-devices', unlocked: false, progress: 1, target: 2});
  const repeat = {dev: initial.dev, ...await login(f, initial.dev, initial.account.id)};
  assert.equal(achievement(f, repeat).unlocked, false, 'Another login from the same device key is not another device');
  await assert.rejects(login(f, device(), initial.account.id, 'an incorrect but sufficiently long password'), code('AUTH_FAILED'));
  assert.equal(achievement(f, repeat).progress, 1);
  const next = device('Second registered identity'), second = {dev: next, ...await login(f, next, initial.account.id)};
  assert.equal(f.service.get('SELECT count(*) AS count FROM avatar_achievements WHERE account_id=?', initial.account.id).count, 1,
    'The grant is committed on successful device binding, before any catalog request');
  assert.deepEqual(achievement(f, repeat), {id: 'two-devices', unlocked: true, progress: 2, target: 2});
  assert.equal(achievement(f, other).unlocked, false);
  const selected = f.service.selectAvatarPreset(auth(f, second), {presetId: LEV}); verifyProfile(f, second, selected, LEV);
  f.service.revokeDevice(auth(f, repeat), next.identity.deviceId);
  assert.throws(() => auth(f, second), code('AUTH_REQUIRED'));
  assert.deepEqual(achievement(f, repeat), {id: 'two-devices', unlocked: true, progress: 1, target: 2});
  f.reopen();
  assert.deepEqual(achievement(f, repeat), {id: 'two-devices', unlocked: true, progress: 1, target: 2});
  verifyProfile(f, repeat, f.service.selectAvatarPreset(auth(f, repeat), {presetId: TAYA}), TAYA);
  assert.throws(() => f.service.selectAvatarPreset(auth(f, other), {presetId: TAYA}), code('AVATAR_LOCKED'));
});

test('legacy PNG registration and profile cannot bypass rare grant; ordinary photos and common presets remain valid', async t => {
  const f = setup(t), a = await registerAvatar(f, PHOTO), before = f.service.me(auth(f, a));
  for (const id of [LEV, TAYA]) {
    assert.throws(() => f.service.updateProfile(auth(f, a), {name: 'Must not commit', avatar: entry(id).avatar}), code('AVATAR_LOCKED'));
    assert.equal(f.service.me(auth(f, a)).account.avatar, before.account.avatar);
    assert.equal(f.service.me(auth(f, a)).account.name, before.account.name);
    await assert.rejects(registerAvatar(f, entry(id).avatar), code('AVATAR_LOCKED'));
  }
  await assert.rejects(registerAvatar(f, entry(LEV).avatar, {owner: true}), code('AVATAR_LOCKED'));
  assert.equal(f.service.get('SELECT status FROM accounts WHERE id=1').status, 'reserved');
  assert.equal(f.service.get('SELECT count(*) AS count FROM accounts').count, 2);
  assert.equal((await registerAvatar(f, entry(COMMON).avatar)).account.avatar, entry(COMMON).avatar);
  assert.equal(f.service.updateProfile(auth(f, a), {name: 'Photo remains supported', avatar: PHOTO}).account.avatar, PHOTO);
  await login(f, device(), a.account.id);
  const rare = f.service.updateProfile(auth(f, a), {name: 'Earned through verified devices', avatar: entry(LEV).avatar});
  verifyProfile(f, a, rare, LEV);
  assert.equal(f.service.updateProfile(auth(f, a), {name: 'Remove avatar', avatar: null}).account.avatar, null);
});

test('additive migration backfills only currently eligible accounts and preserves data, sessions and later-earned grants', async t => {
  const f = setup(t), a = await registerAvatar(f, PHOTO), b = await register(f);
  await login(f, device(), a.account.id);
  const revoked = device(); await login(f, revoked, b.account.id); f.service.revokeDevice(auth(f, b), revoked.identity.deviceId);
  const before = f.service.me(auth(f, a)).account;
  // Recreate the pre-feature database shape while retaining real accounts,
  // authenticated device records and sessions from the normal service API.
  f.service.db.exec('DROP TABLE avatar_achievements');
  f.reopen();
  assert.equal(achievement(f, a).unlocked, true); assert.equal(achievement(f, b).unlocked, false);
  assert.deepEqual(f.service.me(auth(f, a)).account, before);
  assert.equal(f.service.get('SELECT value FROM meta WHERE key=?', 'schema_version').value, '1');
  const earned = f.service.get('SELECT earned_at FROM avatar_achievements WHERE account_id=?', a.account.id).earned_at;
  f.clock.value += 1000; f.reopen();
  assert.equal(f.service.get('SELECT earned_at FROM avatar_achievements WHERE account_id=?', a.account.id).earned_at, earned);
});

test('a rejected device-binding transaction does not leave a grant or second device behind', async t => {
  const f = setup(t), a = await register(f), second = device();
  const original = f.service.issueSession;
  f.service.issueSession = () => { throw Error('Synthetic failure after device binding'); };
  await assert.rejects(login(f, second, a.account.id), /Synthetic failure/);
  f.service.issueSession = original;
  assert.equal(achievement(f, a).unlocked, false);
  assert.equal(f.service.get('SELECT count(*) AS count FROM devices WHERE account_id=?', a.account.id).count, 1);
  assert.equal(f.service.get('SELECT count(*) AS count FROM avatar_achievements').count, 0);
});

test('existing saved rare photo is preserved across upgrade and login without retroactive entitlement or data deletion', async t => {
  const f = setup(t), a = await register(f), image = entry(LEV);
  // Explicit pre-upgrade fixture: legacy service accepted an unrestricted PNG.
  f.service.run('UPDATE accounts SET avatar=?,avatar_hash=? WHERE id=?', image.avatar, image.avatarHash, a.account.id);
  f.reopen();
  const relogin = {dev: a.dev, ...await login(f, a.dev, a.account.id)};
  assert.equal(relogin.account.avatar, image.avatar); assert.equal(achievement(f, relogin).unlocked, false);
  assert.equal(f.service.me(auth(f, relogin)).certificate.claims.avatarHash, image.avatarHash);
  assert.throws(() => f.service.selectAvatarPreset(auth(f, relogin), {presetId: TAYA}), code('AVATAR_LOCKED'));
  assert.equal(f.service.me(auth(f, relogin)).account.avatar, image.avatar);
});

test('unavailable bundle advertises no readiness and refuses new image writes without disrupting saved identity', async t => {
  const f = setup(t, {avatarCatalogDirectory: path.join(os.tmpdir(), 'missing-avatar-bundle-' + randomBytes(10).toString('hex'))});
  const a = await register(f);
  assert.equal(f.service.info().avatarPresets, 0);
  assert.throws(() => f.service.avatars(auth(f, a)), code('AVATAR_CATALOG_UNAVAILABLE'));
  assert.throws(() => f.service.selectAvatarPreset(auth(f, a), {presetId: COMMON}), code('AVATAR_CATALOG_UNAVAILABLE'));
  assert.throws(() => f.service.updateProfile(auth(f, a), {name: 'Not committed', avatar: PHOTO}), code('AVATAR_CATALOG_UNAVAILABLE'));
  assert.equal(f.service.me(auth(f, a)).account.name, a.account.name);
  assert.equal(f.service.updateProfile(auth(f, a), {name: 'Name only', avatar: null}).account.name, 'Name only');
});

async function server(t) {
  const fixture = setup(t); let listener;
  const start = async () => {
    listener = createIdentityServer({service: fixture.service, allowInsecureLoopback: true});
    await new Promise((resolve, reject) => { listener.once('error', reject); listener.listen(0, '127.0.0.1', resolve); });
    fixture.port = listener.address().port;
  };
  const stop = async () => { listener.closeAllConnections(); await new Promise(resolve => listener.close(resolve)); };
  await start();
  fixture.restart = async () => { await stop(); fixture.reopen(); await start(); };
  t.after(stop);
  return fixture;
}
async function request(f, method, route, body, session) {
  const response = await fetch('http://127.0.0.1:' + f.port + '/v1/accounts' + route, {method,
    headers: {...(body === undefined ? {} : {'Content-Type': 'application/json'}), ...(session ? {Authorization: 'Bearer ' + session.accessToken} : {})},
    ...(body === undefined ? {} : {body: JSON.stringify(body)})});
  return {status: response.status, value: await response.json()};
}
async function httpAuth(f, dev, {id, password = PASSWORD} = {}) {
  const begin = await request(f, 'POST', '/challenge', {action: id ? 'login' : 'register', identity: dev.identity, encryptionKey: dev.encryptionKey,
    ...(id ? {accountId: id} : {registrationId: randomBytes(32).toString('base64url'), profile: {name: 'HTTP Mouse', avatarHash: null}})});
  assert.equal(begin.status, 200);
  return request(f, 'POST', id ? '/login' : '/register', {challengeId: begin.value.challengeId,
    signature: dev.sign(proof.authChallengeTranscript(begin.value)), password, ...(id ? {} : {avatar: null})});
}

test('real HTTP validates authority, body shape, official hash, account isolation and durable two-device selection', async t => {
  const f = await server(t), first = device(), stranger = device();
  assert.equal((await request(f, 'GET', '/info')).value.avatarPresets, 1);
  assert.equal((await request(f, 'GET', '/avatars')).status, 401);
  const created = await httpAuth(f, first), foreign = await httpAuth(f, stranger);
  assert.equal(created.status, 200); assert.equal(foreign.status, 200);
  let a = {dev: first, ...created.value}; const b = {dev: stranger, ...foreign.value};
  const initial = await request(f, 'GET', '/avatars', undefined, a);
  assert.equal(initial.status, 200); assert.equal(initial.value.collection, COLLECTION); assert.equal(initial.value.schemaVersion, 1);
  assert.equal(initial.value.unlockedPresetIds.length, 28); assert.equal(initial.value.unlockedPresetIds.includes(LEV), false);
  for (const payload of [{presetId: COMMON, accountId: b.account.id}, {presetId: LEV, unlocked: true}, {presetId: LEV, balance: 999999}, {}]) {
    const denied = await request(f, 'PUT', '/profile/avatar-preset', payload, a);
    assert.equal(denied.status, 400); assert.equal(denied.value.error, 'INVALID_REQUEST');
  }
  for (const presetId of ['../png/m10-lev.png', 'mouse-m99-unknown', null, 1]) {
    assert.equal((await request(f, 'PUT', '/profile/avatar-preset', {presetId}, a)).value.error, 'AVATAR_PRESET_INVALID');
  }
  const locked = await request(f, 'PUT', '/profile/avatar-preset', {presetId: LEV}, a);
  assert.equal(locked.status, 403); assert.equal(locked.value.error, 'AVATAR_LOCKED');
  const common = await request(f, 'PUT', '/profile/avatar-preset', {presetId: COMMON}, a);
  assert.equal(common.status, 200); verifyProfile(f, a, common.value, COMMON);
  const bypass = await request(f, 'PUT', '/profile', {name: 'Bypass must not save', avatar: entry(LEV).avatar}, a);
  assert.equal(bypass.status, 403); assert.equal(bypass.value.error, 'AVATAR_LOCKED');
  assert.deepEqual((await request(f, 'GET', '/me', undefined, a)).value.account, common.value.account);
  const repeated = await httpAuth(f, first, {id: a.account.id}); assert.equal(repeated.status, 200); a = {dev: first, ...repeated.value};
  assert.equal((await request(f, 'GET', '/avatars', undefined, a)).value.achievements[0].unlocked, false);
  const next = device('HTTP second device'), linked = await httpAuth(f, next, {id: a.account.id});
  assert.equal(linked.status, 200);
  assert.equal((await request(f, 'GET', '/avatars', undefined, a)).value.unlockedPresetIds.length, 30);
  assert.equal((await request(f, 'GET', '/avatars', undefined, b)).value.unlockedPresetIds.length, 28);
  const selected = await request(f, 'PUT', '/profile/avatar-preset', {presetId: TAYA}, a);
  assert.equal(selected.status, 200); verifyProfile(f, a, selected.value, TAYA);
  assert.equal((await request(f, 'GET', '/me', undefined, {dev: next, ...linked.value})).value.account.avatar, entry(TAYA).avatar);
  assert.equal((await request(f, 'PUT', '/profile/avatar-preset', {presetId: TAYA}, b)).status, 403);
  assert.equal((await request(f, 'DELETE', '/devices/' + next.identity.deviceId, undefined, a)).status, 200);
  assert.equal((await request(f, 'GET', '/avatars', undefined, a)).value.achievements[0].unlocked, true);
  assert.equal((await request(f, 'GET', '/avatars', undefined, linked.value)).status, 401);
  await f.restart();
  assert.deepEqual((await request(f, 'GET', '/avatars', undefined, a)).value.achievements,
    [{id: 'two-devices', unlocked: true, progress: 1, target: 2}]);
  assert.equal((await request(f, 'GET', '/avatars', undefined, b)).value.achievements[0].unlocked, false);
  assert.equal((await request(f, 'GET', '/me', undefined, a)).value.account.avatar, entry(TAYA).avatar);
  assert.equal((await request(f, 'PUT', '/profile/avatar-preset', {presetId: LEV}, a)).status, 200);
  assert.equal((await request(f, 'POST', '/logout', {}, a)).status, 200);
  assert.equal((await request(f, 'PUT', '/profile/avatar-preset', {presetId: COMMON}, a)).status, 401);
});
