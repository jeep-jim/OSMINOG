'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {randomBytes, createCipheriv, createDecipheriv} = require('node:crypto');
const {MouseAccountClient, nativeJSON} = require('./mouse-account-client.cjs');
const {MouseProfile, avatarHash} = require('./mouse-profile.cjs');
const {MouseProfileContext} = require('./mouse-profile-context.cjs');
const {createAvatarCatalog} = require('./mouse-avatar-catalog.cjs');
const {createIdentityServer} = require('../services/mouse-identity/http.cjs');
const {setup, device, PASSWORD} = require('../services/mouse-identity/test/helpers.cjs');

const COMMON = 'mouse-m01-erik', OTHER = 'mouse-f01-leya', LEV = 'mouse-m10-lev', TAYA = 'mouse-f08-taya';
// Existing, independent synthetic PNG photo fixture; these tests do not claim
// native macOS image decoding, Keychain, or physical-device attestation.
const PHOTO_BYTES = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGP838Dwn4GBgYGJAQoAJxcCgnGUo04AAAAASUVORK5CYII=', 'base64');
const PHOTO = 'data:image/png;base64,' + PHOTO_BYTES.toString('base64');
const code = expected => error => error.code === expected;
const turn = () => new Promise(resolve => setImmediate(resolve));

async function environment(t) {
  const f = setup(t), catalog = createAvatarCatalog();
  const listener = createIdentityServer({service: f.service, allowInsecureLoopback: true});
  await new Promise((resolve, reject) => { listener.once('error', reject); listener.listen(0, '127.0.0.1', resolve); });
  const origin = 'http://127.0.0.1:' + listener.address().port;
  let listening = true;
  const installations = [], allProfiles = [], allClients = [];
  f.catalog = catalog;
  f.stopHTTP = async () => {
    if (!listening) return; listening = false;
    listener.closeAllConnections(); await new Promise(resolve => listener.close(resolve));
  };
  f.native = async (label, {actor = device(label)} = {}) => {
    const n = {base: path.join(f.directory, 'desktop-' + label), actor, normal: true, key: randomBytes(32)};
    n.identity = {...actor, sign: hash => ({signature: actor.sign(hash)})};
    n.context = new MouseProfileContext(n.base);
    const protect = async value => {
      const nonce = randomBytes(12), cipher = createCipheriv('aes-256-gcm', n.key, nonce);
      const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
      return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]);
    };
    const unprotect = async value => {
      const decipher = createDecipheriv('aes-256-gcm', n.key, value.subarray(0, 12));
      decipher.setAuthTag(value.subarray(12, 28));
      return Buffer.concat([decipher.update(value.subarray(28)), decipher.final()]).toString('utf8');
    };
    n.photoFile = path.join(n.base, 'synthetic-photo.png'); await fs.writeFile(n.photoFile, PHOTO_BYTES);
    n.makeProfile = async () => {
      n.profile = new MouseProfile({directory: path.join(n.context.directory, 'mouse-profile'),
        electron: {dialog: {showOpenDialog: async () => ({canceled: false, filePaths: [n.photoFile]})},
          nativeImage: {createThumbnailFromPath: async filename => {
            assert.equal(filename, n.photoFile); return {isEmpty: () => false, toPNG: () => PHOTO_BYTES};
          }}},
        window: {}, canUse: () => n.normal, getIdentity: async () => n.identity, serverPublicKey: f.service.serverPublicKey,
        avatarCatalog: catalog,
        getAvatarAccess: async () => {
          const current = n.client.snapshot();
          if (!current || current.accountId !== n.context.active) return {authenticated: false};
          return {authenticated: true, access: await n.client.request('GET', '/avatars', undefined, {expectedAccountId: current.accountId})};
        },
        selectAvatarPreset: async item => {
          const current = n.client.snapshot();
          if (!current) {
            if (n.context.active !== null) throw Error('The selected account must be unlocked before editing its avatar');
            return null;
          }
          if (current.accountId !== n.context.active) throw Error('Complete the Mouse ID transition first');
          return n.client.selectAvatarPreset(item.presetId, {expectedAvatarHash: item.sha256});
        }});
      allProfiles.push(n.profile); await n.profile.ready;
      return n.profile;
    };
    n.makeClient = () => {
      n.client = new MouseAccountClient({directory: n.context.control, origin, serverPublicKey: f.service.serverPublicKey,
        getIdentity: async () => n.identity, protect, unprotect, canUse: () => n.normal, allowLoopback: true,
        now: () => f.clock.value,
        onActivate: async id => {
          await n.context.select(id);
          // MouseProfileContext deliberately keeps the old in-process context.
          // Recreate it as main does on relaunch, without opening Chromium.
          n.context = new MouseProfileContext(n.base);
          await n.makeProfile(); await n.profile.acceptPresentation(n.client.snapshot());
        },
        onLogout: async () => {
          await n.context.select(null, {isolateGuest: true, freshGuest: true});
          n.context = new MouseProfileContext(n.base); await n.makeProfile();
        }});
      allClients.push(n.client); return n.client;
    };
    n.makeClient(); await n.client.ready; await n.makeProfile();
    n.reopen = async () => {
      await n.profile.flush(); n.client.dispose();
      n.context = new MouseProfileContext(n.base);
      n.makeClient(); await n.client.ready; await n.makeProfile();
      return n;
    };
    installations.push(n); return n;
  };
  t.after(async () => {
    for (const client of allClients) client.dispose();
    await Promise.all(allProfiles.map(profile => profile.flush()));
    await f.stopHTTP(); for (const n of installations) n.key.fill(0);
  });
  return f;
}

async function register(n, name = 'Native Mouse') {
  await n.client.operation('register', {name, password: PASSWORD}, await n.profile.state());
  await n.client.operation('ack-recovery');
  return n.client.snapshot().accountId;
}
async function login(n, accountId) { await n.client.operation('login', {accountId, password: PASSWORD}); }
async function select(n, presetId) { return n.profile.call('select-avatar', {presetId}); }
async function localBytes(n) {
  return {profile: await fs.readFile(n.profile.filename), session: await fs.readFile(n.client.filename)};
}
async function assertBytes(n, before) {
  assert.deepEqual(await fs.readFile(n.profile.filename), before.profile, 'Presentation file must retain its previous complete record');
  assert.deepEqual(await fs.readFile(n.client.filename), before.session, 'Protected session file must retain its previous complete record');
}
function holdSelectionResponse(client) {
  let entered, release;
  const arrived = new Promise(resolve => { entered = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  client.transport = async options => {
    const value = await nativeJSON(options);
    if (options.pathname.endsWith('/profile/avatar-preset')) { entered(); await gate; }
    return value;
  };
  return {arrived, release};
}

test('guest selection offers 28 common avatars, blocks rare grants, and retains skip/custom-photo choices across cold restart', async t => {
  const f = await environment(t), n = await f.native('guest');
  assert.equal((await n.profile.state()).avatarChoicePending, true);
  const catalog = await n.profile.call('avatar-catalog');
  assert.equal(catalog.items.length, 30); assert.equal(catalog.unlockedPresetIds.length, 28);
  assert.equal(catalog.authenticated, false); assert.equal(catalog.unlockedPresetIds.includes(LEV), false);
  await assert.rejects(select(n, LEV));
  assert.equal((await n.profile.state()).avatar, null); assert.equal((await n.profile.state()).mouseId, null);
  await n.profile.call('skip-avatar'); await n.reopen();
  assert.equal((await n.profile.state()).avatarChoicePending, false); assert.equal((await n.profile.state()).avatar, null);
  const selected = await select(n, COMMON); assert.equal(selected.avatarPresetId, COMMON); assert.equal(selected.verified, false);
  assert.equal(avatarHash(selected.avatar), f.catalog.get(COMMON).sha256);
  await n.reopen(); assert.equal((await n.profile.state()).avatarPresetId, COMMON);
  assert.equal((await n.profile.state()).avatarChoicePending, false);
  await n.profile.call('choose-avatar');
  assert.equal((await n.profile.state()).avatar, PHOTO); assert.equal((await n.profile.state()).avatarPresetId, null);
  // Read a genuine pre-feature shape, which contains no avatarChoiceVersion.
  const legacy = {v: 1, name: 'Existing custom photo', avatar: PHOTO, certificate: null};
  await fs.writeFile(n.profile.filename, JSON.stringify(legacy)); const prior = await fs.readFile(n.profile.filename);
  await n.reopen(); const restored = await n.profile.state(); await n.profile.call('avatar-catalog');
  assert.equal(restored.avatar, PHOTO); assert.equal(restored.name, legacy.name); assert.equal(restored.avatarChoicePending, false);
  assert.equal(restored.avatarPresetId, null); assert.deepEqual(await fs.readFile(n.profile.filename), prior);
});

test('real native HTTP sessions on two device keys unlock both rare presets, sync signed presentation and isolate accounts on one installation', async t => {
  const f = await environment(t), first = await f.native('first'), second = await f.native('second');
  const accountId = await register(first);
  await select(first, COMMON);
  assert.equal((await first.profile.call('avatar-catalog')).unlockedPresetIds.length, 28);
  assert.notEqual(first.actor.identity.deviceId, second.actor.identity.deviceId);
  await login(second, accountId);
  assert.equal((await first.profile.call('avatar-catalog')).unlockedPresetIds.length, 30);
  const rare = await select(first, LEV);
  assert.equal(rare.verified, true); assert.equal(rare.mouseId, accountId); assert.equal(rare.avatarPresetId, LEV);
  assert.equal(first.client.snapshot().certificate.claims.avatarHash, f.catalog.get(LEV).sha256);
  await second.client.restore(); await second.profile.acceptPresentation(second.client.snapshot());
  assert.equal((await second.profile.state()).avatarPresetId, LEV);
  await select(second, TAYA); await first.client.restore(); await first.profile.acceptPresentation(first.client.snapshot());
  assert.equal((await first.profile.state()).avatarPresetId, TAYA);
  await first.reopen();
  assert.equal(first.client.snapshot().certificate.claims.avatarHash, f.catalog.get(TAYA).sha256);
  assert.equal((await first.profile.state()).avatarPresetId, TAYA);
  const firstProfilePath = first.profile.filename, preserved = await fs.readFile(firstProfilePath);

  // Another account on exactly the same device key has only one device. Its
  // real server-issued certificate is valid for this device, but not this ID.
  const other = await f.native('other-account', {actor: first.actor});
  const otherId = await register(other, 'Other account'); await select(other, OTHER);
  assert.equal((await other.profile.call('avatar-catalog')).unlockedPresetIds.length, 28);
  await first.client.logout(); const guest = await first.profile.state();
  assert.equal(first.context.active, null); assert.equal(guest.avatar, null); assert.equal(guest.mouseId, null);
  await login(first, otherId);
  assert.notEqual(first.profile.filename, firstProfilePath);
  assert.equal((await first.profile.state()).avatarPresetId, OTHER);
  await assert.rejects(select(first, LEV), code('AVATAR_LOCKED'));
  assert.deepEqual(await fs.readFile(firstProfilePath), preserved);
  await first.client.logout(); await login(first, accountId);
  assert.equal(first.profile.filename, firstProfilePath); assert.equal((await first.profile.state()).avatarPresetId, TAYA);
});

test('actual server refusal and an unreachable service preserve the previous local image and certificate while guest common selection remains offline', async t => {
  const f = await environment(t), n = await f.native('refusal'); await register(n); await select(n, COMMON);
  const before = await localBytes(n), snapshot = n.client.snapshot();
  await assert.rejects(select(n, LEV), code('AVATAR_LOCKED')); await assertBytes(n, before);
  assert.deepEqual(n.client.snapshot(), snapshot);
  await f.stopHTTP();
  await assert.rejects(select(n, OTHER), code('ACCOUNT_NETWORK')); await assertBytes(n, before);
  assert.equal((await n.profile.state()).avatarPresetId, COMMON); assert.equal((await n.profile.state()).verified, true);
  const offlineCatalog = await n.profile.call('avatar-catalog');
  assert.equal(offlineCatalog.available, false); assert.equal(offlineCatalog.unlockedPresetIds.length, 28);
  const guest = await f.native('offline-guest'); const selected = await select(guest, OTHER);
  assert.equal(selected.avatarPresetId, OTHER); assert.equal(selected.mouseId, null);
});

test('validly signed responses with the wrong selected hash or another account cannot replace either durable native record', async t => {
  const f = await environment(t), n = await f.native('bound-response'); await register(n); await select(n, COMMON);
  const before = await localBytes(n), original = n.client.snapshot();
  // Deliver an actual, correctly signed response for a different preset from
  // the same server and account. Signature verification alone is insufficient.
  n.client.transport = options => nativeJSON(options.pathname.endsWith('/profile/avatar-preset')
    ? {...options, body: {presetId: COMMON}} : options);
  await assert.rejects(select(n, OTHER), code('ACCOUNT_PROOF_INVALID'));
  await assertBytes(n, before); assert.deepEqual(n.client.snapshot(), original);
  const foreign = await f.native('valid-foreign', {actor: n.actor}); await register(foreign); await select(foreign, OTHER);
  const foreignSnapshot = foreign.client.snapshot();
  n.client.transport = options => options.pathname.endsWith('/profile/avatar-preset')
    ? Promise.resolve({account: {id: foreignSnapshot.accountId, name: foreignSnapshot.name, avatar: foreignSnapshot.avatar}, certificate: foreignSnapshot.certificate})
    : nativeJSON(options);
  await assert.rejects(select(n, OTHER), code('ACCOUNT_PROOF_INVALID'));
  await assertBytes(n, before); assert.deepEqual(n.client.snapshot(), original);
  await n.reopen(); assert.equal(n.client.snapshot().accountId, original.accountId);
  assert.equal((await n.profile.state()).avatarPresetId, COMMON);
});

test('privacy cancels a late HTTP selection response and drains it without changing the saved profile or protected session', async t => {
  const f = await environment(t), n = await f.native('privacy'); await register(n); await select(n, COMMON);
  const before = await localBytes(n), original = n.client.snapshot(), hold = holdSelectionResponse(n.client);
  const pending = select(n, OTHER), rejected = assert.rejects(pending, code('ACCOUNT_CANCELLED'));
  await hold.arrived;
  n.normal = false; n.profile.cancelPending(); await n.client.operation('cancel');
  let flushed = false; const draining = n.profile.flush().then(() => { flushed = true; });
  try {
    await turn(); assert.equal(flushed, false, 'The native privacy barrier must drain an in-flight presentation operation');
    await assertBytes(n, before);
  } finally { hold.release(); await rejected; await draining; }
  n.normal = true;
  await assertBytes(n, before); assert.deepEqual(n.client.snapshot(), original);
  assert.equal((await n.profile.state()).avatarPresetId, COMMON);
  await n.reopen(); assert.equal((await n.profile.state()).avatarPresetId, COMMON);
});

test('logout during a late HTTP selection cannot restore a previous account or put its avatar into the clean guest profile', async t => {
  const f = await environment(t), n = await f.native('logout'); await register(n); await select(n, COMMON);
  const savedPath = n.profile.filename, saved = await fs.readFile(savedPath), hold = holdSelectionResponse(n.client);
  const pending = select(n, OTHER), rejected = assert.rejects(pending, code('ACCOUNT_CANCELLED'));
  await hold.arrived;
  try { await n.client.logout(); } finally { hold.release(); }
  await rejected;
  assert.equal(n.client.snapshot(), null); assert.equal(n.client.state().phase, 'guest');
  assert.equal(n.context.active, null); assert.equal((await n.profile.state()).avatar, null);
  assert.equal((await n.profile.state()).verified, false); assert.notEqual(n.profile.filename, savedPath);
  assert.deepEqual(await fs.readFile(savedPath), saved);
  await assert.rejects(fs.stat(n.client.filename), {code: 'ENOENT'});
  await n.reopen(); assert.equal(n.client.snapshot(), null); assert.equal((await n.profile.state()).avatar, null);
  assert.deepEqual(await fs.readFile(savedPath), saved);
});

test('failure to persist a verified selection rolls memory back and preserves the previous avatar through a cold restart', async t => {
  const f = await environment(t), n = await f.native('storage'); await register(n); await select(n, COMMON);
  const before = await localBytes(n), original = n.client.snapshot();
  n.client.protect = async () => { throw Object.assign(Error('Explicit test protector refusal'), {code: 'TEST_PROTECTOR_REFUSED'}); };
  await assert.rejects(select(n, OTHER), code('TEST_PROTECTOR_REFUSED'));
  await assertBytes(n, before); assert.deepEqual(n.client.snapshot(), original);
  assert.equal((await n.profile.state()).avatarPresetId, COMMON);
  await n.reopen(); assert.equal(n.client.snapshot().certificate.claims.avatarHash, f.catalog.get(COMMON).sha256);
  assert.equal((await n.profile.state()).avatarPresetId, COMMON);
});

test('privacy during asynchronous protected persistence cannot commit a cancelled avatar into the next cold-start session', async t => {
  const f = await environment(t), n = await f.native('privacy-storage'); await register(n); await select(n, COMMON);
  const before = await localBytes(n), original = n.client.snapshot(), protector = n.client.protect;
  let entered, release;
  const arrived = new Promise(resolve => { entered = resolve; }), gate = new Promise(resolve => { release = resolve; });
  n.client.protect = async value => { entered(); await gate; return protector(value); };
  const pending = select(n, OTHER), rejected = assert.rejects(pending, code('ACCOUNT_CANCELLED'));
  await arrived;
  try { n.normal = false; n.profile.cancelPending(); await n.client.operation('cancel'); }
  finally { release(); }
  await rejected; n.normal = true;
  assert.deepEqual(n.client.snapshot(), original);
  assert.equal((await fs.readFile(n.profile.filename)).equals(before.profile), true, 'Cancelled selection must leave its presentation bytes unchanged');
  assert.equal((await fs.readFile(n.client.filename)).equals(before.session), true,
    'Cancelled selection must not hide a different durable certificate behind the restored in-memory snapshot');
  await n.reopen();
  assert.equal(n.client.snapshot().certificate.claims.avatarHash, f.catalog.get(COMMON).sha256);
  assert.equal((await n.profile.state()).avatarPresetId, COMMON);
});
