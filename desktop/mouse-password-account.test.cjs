'use strict';

// Real files/KDF/encryption and native bridge authorization. The OS authenticator
// below is a test double, not evidence of Touch ID or Windows Hello acceptance.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {PasswordVault} = require('./mouse-password-vault.cjs');
const {initializeAccountVault, bindAccountVault} = require('./mouse-password-account.cjs');
const OLD = 'Legacy saved passwords phrase';
const MOUSE = 'My actual Mouse ID phrase 2026';
const NEXT = 'Changed Mouse ID phrase December';
const SITE = {origin: 'https://accounts.example.test', username: 'test-person', password: 'local-site-secret-not-cloud', title: 'Fixture'};
const code = name => error => error?.code === name;

async function fixture(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'mouse54-bound-vault-'));
  const file = path.join(directory, 'mouse-credentials.enc'); const instances = [];
  const native = {async status() { return {available: false, reason: 'MOUSE_LOCAL_AUTH_ENTITLEMENT'}; }, cancel() {}, dispose() {}};
  const make = accountId => { const value = new PasswordVault({file, namespace: directory, accountId, localAuth: native}); instances.push(value); return value; };
  const account = {snapshot: () => ({accountId: 234}), async verifyPassword(value, {expectedAccountId, guard}) { guard(); assert.equal(expectedAccountId, 234); assert.equal(value, MOUSE); return {accountId: 234}; }};
  t.after(async () => { for (const value of instances) value.dispose(); await Promise.all(instances.map(v => v.flush())); await fs.rm(directory, {recursive: true, force: true}); });
  return {directory, file, make, account};
}

test('new account vault uses Mouse ID password immediately with no second recovery setup', async t => {
  const f = await fixture(t); const vault = f.make(234); await vault.init();
  await assert.rejects(vault.configure({password: OLD}), code('MOUSE_PASSWORD_ACCOUNT'));
  const result = await bindAccountVault({vault, account: f.account, accountId: 234, password: MOUSE});
  assert.equal(result.state.accountBound, true); assert.equal(result.state.accountId, 234);
  assert.equal(result.state.recoveryAcknowledged, true); assert.equal(result.recoveryCode, undefined);
  const saved = await vault.upsert(SITE); vault.lock();
  const before = await fs.readFile(f.file);
  await assert.rejects(vault.unlock({password: OLD}), code('MOUSE_PASSWORD_AUTH'));
  assert.deepEqual(await fs.readFile(f.file), before);
  await vault.unlock({password: MOUSE}); await vault.authorize({id: saved.item.id, purpose: 'reveal', password: MOUSE});
  assert.equal(await vault.reveal(saved.item.id), SITE.password);
  for (const secret of [MOUSE, SITE.password, SITE.username]) assert.equal(before.includes(Buffer.from(secret)), false);
  await assert.rejects(vault.changePassword({password: MOUSE, newPassword: OLD}), code('MOUSE_PASSWORD_ACCOUNT'));
  await assert.rejects(vault.rotateRecovery({password: MOUSE}), code('MOUSE_PASSWORD_ACCOUNT'));
});

test('the authenticated registration hook creates only a Mouse ID-bound vault and a guest hook writes nothing', async t => {
  const f = await fixture(t);
  await assert.rejects(initializeAccountVault({account: {snapshot: () => null}, accountId: null, password: MOUSE,
    directory: f.directory}), code('MOUSE_PASSWORD_ACCOUNT'));
  assert.deepEqual(await fs.readdir(f.directory), []);
  const initialized = await initializeAccountVault({account: f.account, accountId: 234, password: MOUSE, directory: f.directory});
  assert.deepEqual(initialized, {configured: true, accountBound: true});
  const reopened = f.make(234); await reopened.init();
  assert.equal(reopened.state().accountBound, true); assert.equal(reopened.state().unlocked, false);
  await reopened.unlock({password: MOUSE});
  assert.equal(reopened.state().recoveryAcknowledged, true);
  assert.deepEqual(await fs.readdir(f.directory), ['mouse-credentials.enc']);
});

test('legacy migration preserves IDs, settings and entries and fails without old access', async t => {
  const f = await fixture(t); const legacy = f.make(null); await legacy.init();
  const setup = await legacy.configure({password: OLD}); await legacy.acknowledgeRecovery({recoveryCode: setup.recoveryCode});
  const saved = await legacy.upsert(SITE); await legacy.setSettings({autoLockMinutes: 15}); legacy.lock();
  const bound = f.make(234); await bound.init(); assert.equal(bound.state().migrationRequired, true);
  const before = await fs.readFile(f.file);
  await assert.rejects(bindAccountVault({vault: bound, account: f.account, accountId: 234, password: MOUSE, auth: {password: 'Incorrect previous vault phrase'}}), code('MOUSE_PASSWORD_AUTH'));
  assert.deepEqual(await fs.readFile(f.file), before);
  const result = await bindAccountVault({vault: bound, account: f.account, accountId: 234, password: MOUSE, auth: {password: OLD}});
  assert.equal(result.state.accountBound, true); assert.equal(result.state.migrationRequired, false);
  assert.equal(result.state.settings.autoLockMinutes, 15); assert.equal((await bound.list()).items[0].id, saved.item.id);
  bound.lock(); await assert.rejects(bound.unlock({password: OLD}), code('MOUSE_PASSWORD_AUTH'));
  await bound.unlock({password: MOUSE}); await bound.authorize({id: saved.item.id, purpose: 'reveal', password: MOUSE}); assert.equal(await bound.reveal(saved.item.id), SITE.password);
  assert.deepEqual(await fs.readdir(f.directory), ['mouse-credentials.enc']);
});

test('existing recovery binds legacy entries to the verified Mouse ID password without a new code or data key', async t => {
  const f = await fixture(t), legacy = f.make(null); await legacy.init();
  const setup = await legacy.configure({password: OLD}); await legacy.acknowledgeRecovery({recoveryCode: setup.recoveryCode});
  const saved = await legacy.upsert(SITE); await legacy.setSettings({autoLockMinutes: 15}); legacy.lock();
  const before = await fs.readFile(f.file), envelope = bytes => JSON.parse(bytes.subarray(bytes.indexOf(10) + 1));
  const original = envelope(before), bound = f.make(234); await bound.init(); let verified = 0;
  const account = {...f.account, async verifyPassword(password, options) { verified++; return f.account.verifyPassword(password, options); }};
  const result = await bindAccountVault({vault: bound, account, accountId: 234, password: MOUSE, auth: {recoveryCode: setup.recoveryCode}});
  assert.equal(verified, 1); assert.equal(result.recoveryCode, undefined); assert.equal(result.state.accountBound, true);
  assert.equal(result.state.migrationRequired, false); assert.equal(result.state.settings.autoLockMinutes, 15);
  const current = envelope(await fs.readFile(f.file)); assert.equal(current.id, original.id);
  // The old recovery wrapper still decrypts the same data key; no recovery
  // generation or entry-ID replacement is part of an account rewrap.
  assert.deepEqual(current.recovery, original.recovery); assert.equal(current.accountId, 234);
  assert.equal((await bound.list()).items[0].id, saved.item.id); bound.lock();
  await assert.rejects(bound.unlock({password: OLD}), code('MOUSE_PASSWORD_AUTH'));
  await bound.unlock({password: MOUSE}); await bound.authorize({id: saved.item.id, purpose: 'reveal', password: MOUSE});
  assert.equal(await bound.reveal(saved.item.id), SITE.password);
  for (const secret of [MOUSE, SITE.password, setup.recoveryCode]) assert.equal((await fs.readFile(f.file)).includes(Buffer.from(secret)), false);
});

test('recovery binding refuses wrong code, account password, guest, mixed authority and changed profile without mutation', async t => {
  const f = await fixture(t), legacy = f.make(null); await legacy.init();
  const setup = await legacy.configure({password: OLD}); await legacy.acknowledgeRecovery({recoveryCode: setup.recoveryCode});
  await legacy.upsert(SITE); legacy.lock(); const before = await fs.readFile(f.file), bound = f.make(234); await bound.init();
  const auth = {recoveryCode: setup.recoveryCode}, bind = overrides => bindAccountVault({vault: bound, account: f.account, accountId: 234, password: MOUSE, auth, ...overrides});
  const wrongCode = setup.recoveryCode.replace(/[A-F0-9]$/, value => value === 'A' ? 'B' : 'A');
  await assert.rejects(bind({auth: {recoveryCode: wrongCode}}), code('MOUSE_PASSWORD_RECOVERY'));
  assert.deepEqual(await fs.readFile(f.file), before);
  await assert.rejects(bind({account: {...f.account, async verifyPassword() { throw Object.assign(Error('Wrong Mouse ID password'), {code: 'INVALID_PASSWORD'}); }}}), code('INVALID_PASSWORD'));
  assert.deepEqual(await fs.readFile(f.file), before);
  await assert.rejects(bind({account: {snapshot: () => null}, accountId: null}), code('MOUSE_PASSWORD_ACCOUNT'));
  await assert.rejects(bind({accountId: 235}), code('MOUSE_PASSWORD_ACCOUNT'));
  for (const mixed of [{...auth, password: OLD}, {...auth, method: 'system'}, {...auth, extra: true}]) await assert.rejects(bind({auth: mixed}), /Некорректное/);
  let active = true;
  await assert.rejects(bind({account: {...f.account, async verifyPassword() { active = false; }}, guard: () => { if (!active) throw Error('profile changed'); }}), /profile changed/);
  assert.deepEqual(await fs.readFile(f.file), before); assert.equal(bound.state().unlocked, false);
});

test('an existing-recovery request cannot create an empty vault or use a guest setup path', async t => {
  const f = await fixture(t), bound = f.make(234); await bound.init();
  const auth = {recoveryCode: 'MOUSE47-' + Array(8).fill('A'.repeat(8)).join('-')};
  await assert.rejects(bindAccountVault({vault: bound, account: f.account, accountId: 234, password: MOUSE, auth}), code('MOUSE_PASSWORD_RECOVERY'));
  const guest = f.make(null); await guest.init();
  await assert.rejects(bindAccountVault({vault: guest, account: {snapshot: () => null}, accountId: null, password: MOUSE}), code('MOUSE_PASSWORD_ACCOUNT'));
  assert.deepEqual(await fs.readdir(f.directory), []);
});

test('account binding and profile namespace reject cross-account reuse and metadata tampering', async t => {
  const f = await fixture(t); const vault = f.make(234); await vault.init(); await vault.configureAccount({accountId: 234, password: MOUSE});
  const before = await fs.readFile(f.file); const foreign = f.make(235);
  await assert.rejects(foreign.unlock({password: MOUSE}), code('MOUSE_PASSWORD_FORMAT'));
  const guest = f.make(null); await assert.rejects(guest.unlock({password: MOUSE}), code('MOUSE_PASSWORD_FORMAT'));
  const boundary = before.indexOf(10) + 1, doc = JSON.parse(before.subarray(boundary)); delete doc.accountId;
  await fs.writeFile(f.file, Buffer.concat([before.subarray(0, boundary), Buffer.from(JSON.stringify(doc))]));
  await assert.rejects(guest.unlock({password: MOUSE}), code('MOUSE_PASSWORD_FORMAT'));
  await fs.writeFile(f.file, before);
  await assert.rejects(bindAccountVault({vault, account: f.account, accountId: 235, password: MOUSE}), code('MOUSE_PASSWORD_ACCOUNT'));
  assert.deepEqual(await fs.readFile(f.file), before);
});

test('same-account password rewrap preserves data and current password setup never destroys old vault', async t => {
  const f = await fixture(t); const vault = f.make(234); await vault.init(); await vault.configureAccount({accountId: 234, password: MOUSE});
  const saved = await vault.upsert(SITE); vault.lock();
  await vault.configureAccount({accountId: 234, password: NEXT, auth: {password: MOUSE}}); vault.lock();
  await assert.rejects(vault.unlock({password: MOUSE}), code('MOUSE_PASSWORD_AUTH')); await vault.unlock({password: NEXT});
  await vault.authorize({id: saved.item.id, purpose: 'reveal', password: NEXT}); assert.equal(await vault.reveal(saved.item.id), SITE.password); vault.lock();
  const before = await fs.readFile(f.file);
  const deferred = await initializeAccountVault({account: f.account, accountId: 234, password: MOUSE, directory: f.directory});
  assert.equal(deferred.reason, 'previous-password'); assert.deepEqual(await fs.readFile(f.file), before);
});

test('network verification failure and cancelled profile context leave bytes unchanged', async t => {
  const f = await fixture(t); const vault = f.make(234); await vault.init(); await vault.configureAccount({accountId: 234, password: MOUSE});
  const before = await fs.readFile(f.file);
  const offline = {...f.account, async verifyPassword() { throw Error('offline'); }};
  await assert.rejects(bindAccountVault({vault, account: offline, accountId: 234, password: NEXT}), /offline/);
  let active = true;
  const cancelled = {...f.account, async verifyPassword() { active = false; return {accountId: 234}; }};
  await assert.rejects(bindAccountVault({vault, account: cancelled, accountId: 234, password: NEXT, guard: () => { if (!active) throw Error('profile switched'); }}), /profile switched/);
  assert.deepEqual(await fs.readFile(f.file), before);
});
