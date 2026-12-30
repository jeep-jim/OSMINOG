'use strict';

// Real files/KDF/encryption and native bridge authorization. The OS authenticator
// below is a test double, not evidence of Touch ID or Windows Hello acceptance.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {EventEmitter} = require('node:events');
const {randomBytes, createCipheriv, createDecipheriv} = require('node:crypto');
const {PasswordVault} = require('./mouse-password-vault.cjs');
const {initializeAccountVault, bindAccountVault} = require('./mouse-password-account.cjs');
const {BrowserImportService} = require('./mouse-browser-import.cjs');
const {CredentialStore} = require('./mouse-credentials.cjs');
const OLD = 'Legacy saved passwords phrase';
const MOUSE = 'My actual Mouse ID phrase 2026';
const NEXT = 'Changed Mouse ID phrase December';
const SITE = {origin: 'https://accounts.example.test', username: 'test-person', password: 'local-site-secret-not-cloud', title: 'Fixture'};
const code = name => error => error?.code === name;

async function fixture(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'mouse54-bound-vault-'));
  const file = path.join(directory, 'mouse-credentials.enc'); const instances = [];
  const native = {async status() { return {available: false, reason: 'MOUSE_LOCAL_AUTH_ENTITLEMENT'}; }, cancel() {}, dispose() {}};
  const make = (accountId, options = {}) => { const value = new PasswordVault({file, namespace: directory, accountId, localAuth: native, ...options}); instances.push(value); return value; };
  const account = {snapshot: () => ({accountId: 234}), async verifyPassword(value, {expectedAccountId, guard}) { guard(); assert.equal(expectedAccountId, 234); assert.equal(value, MOUSE); return {accountId: 234}; }};
  t.after(async () => { for (const value of instances) value.dispose(); await Promise.all(instances.map(v => v.flush())); await fs.rm(directory, {recursive: true, force: true}); });
  return {directory, file, make, account};
}

const IMPORTED = {origin: 'https://import.example.test', username: 'csv-import-user', password: 'owned-csv-local-secret', title: 'Imported'};
async function importFixture(t, f, vault) {
  const csv = path.join(f.directory, 'owned-export.csv');
  await fs.writeFile(csv, `name,url,username,password\n${IMPORTED.title},${IMPORTED.origin},${IMPORTED.username},${IMPORTED.password}\n`, {mode: 0o600});
  const app = new EventEmitter(), win = new EventEmitter(), prompts = []; let copied = '';
  app.getPath = () => f.directory; win.isDestroyed = () => false;
  const service = new BrowserImportService({app, win, browser: {}, library: {data: {bookmarks: []}},
    store: vault.facade({requireAccount: true}),
    dialog: {
      async showOpenDialog(_window, options) { prompts.push(options); return {canceled: false, filePaths: [csv]}; },
      async showMessageBox(_window, options) { prompts.push(options); return {response: 1}; }
    },
    clipboard: {async writeText(value) { copied = value; }, async readText() { return copied; }, async clear() { copied = ''; }}
  });
  t.after(() => service.dispose());
  return {service, csv, prompts, get copied() { return copied; }};
}

test('the production import adapter requires Mouse ID before the chooser and all guest credential operations', async t => {
  const f = await fixture(t), vault = f.make(null); await vault.init(); const imported = await importFixture(t, f, vault);
  const state = (await imported.service.handle('state')).passwords;
  assert.equal(state.available, false); assert.equal(state.accountLoginRequired, true);
  assert.equal(state.reasonCode, 'MOUSE_PASSWORD_ACCOUNT_REQUIRED'); assert.match(state.reason, /Mouse ID/);
  assert.match(state.reason, /только на этом устройстве/); assert.doesNotMatch(state.reason, /главн.*парол|master/i);
  await assert.rejects(imported.service.handle('passwords'), error => error.code === state.reasonCode && error.message === state.reason);
  const adapter = imported.service.store;
  for (const operation of [() => adapter.list(), () => adapter.merge([IMPORTED]),
    () => adapter.withPassword('unavailable', () => assert.fail('guest password callback')), () => adapter.remove('unavailable')]) {
    await assert.rejects(operation(), code('MOUSE_PASSWORD_ACCOUNT_REQUIRED'));
  }
  assert.equal(imported.prompts.length, 0); assert.equal(imported.copied, '');
  assert.deepEqual(await fs.readdir(f.directory), ['owned-export.csv']);
  assert.equal(vault.state().configured, false); assert.equal(vault.state().accountBound, false);
});

test('a verified new account imports encrypted CSV without a second password and still cancels at a private boundary', async t => {
  const f = await fixture(t), vault = f.make(234); await vault.init(); const imported = await importFixture(t, f, vault);
  await assert.rejects(imported.service.handle('passwords'), code('MOUSE_PASSWORD_ACCOUNT'));
  assert.equal((await imported.service.store.status()).accountBindingRequired, true); assert.equal(imported.prompts.length, 0);
  const denied = {...f.account, async verifyPassword() { throw Object.assign(Error('Wrong Mouse ID password'), {code: 'INVALID_PASSWORD'}); }};
  await assert.rejects(bindAccountVault({vault, account: denied, accountId: 234, password: OLD}), code('INVALID_PASSWORD'));
  await assert.rejects(fs.stat(f.file), error => error.code === 'ENOENT');
  let verified = 0;
  const account = {...f.account, async verifyPassword(value, options) { verified++; return f.account.verifyPassword(value, options); }};
  await bindAccountVault({vault, account, accountId: 234, password: MOUSE}); assert.equal(verified, 1);
  assert.equal((await imported.service.store.status()).available, true);
  assert.deepEqual(await imported.service.handle('passwords'), {ok: true, canceled: false, imported: 1, duplicates: 0, conflicts: 0, skipped: 0, total: 1});
  const list = await imported.service.handle('credentials/list'); assert.equal(list.total, 1); assert.equal(list.items[0].username, IMPORTED.username);
  assert.equal('password' in list.items[0], false); assert.equal(imported.prompts.length, 2);
  const before = await fs.readFile(f.file);
  for (const secret of [MOUSE, IMPORTED.password, IMPORTED.username]) assert.equal(before.includes(Buffer.from(secret)), false);
  await vault.authorize({id: list.items[0].id, purpose: 'copy', password: MOUSE});
  assert.deepEqual(await imported.service.handle('credentials/copy', {id: list.items[0].id}), {copied: true, clearAfterSeconds: 30});
  assert.equal(imported.copied, IMPORTED.password); await imported.service.clearClipboard(); assert.equal(imported.copied, '');
  await fs.writeFile(imported.csv, 'url,username,password\nhttps://private-boundary.example,never-saved,never-saved-secret\n');
  imported.service.dialog.showMessageBox = async () => { imported.service.isPrivate = () => true; return {response: 1}; };
  await assert.rejects(imported.service.handle('passwords'), code('MOUSE_IMPORT_CANCELLED'));
  assert.deepEqual(await fs.readFile(f.file), before); assert.equal((await vault.list()).total, 1);
});

test('an unlocked legacy vault cannot bypass account-required imports and verified migration preserves old entries', async t => {
  const f = await fixture(t), legacy = f.make(null); await legacy.init();
  const setup = await legacy.configure({password: OLD}); await legacy.acknowledgeRecovery({recoveryCode: setup.recoveryCode});
  const saved = await legacy.upsert(SITE), before = await fs.readFile(f.file), guest = await importFixture(t, f, legacy);
  assert.equal(legacy.state().unlocked, true);
  await assert.rejects(guest.service.handle('passwords'), code('MOUSE_PASSWORD_ACCOUNT_REQUIRED'));
  assert.equal(guest.prompts.length, 0); assert.deepEqual(await fs.readFile(f.file), before); legacy.lock();
  const current = f.make(234); await current.init(); await current.unlock({password: OLD});
  const imported = await importFixture(t, f, current); assert.equal(current.state().unlocked, true); assert.equal(current.state().accountBound, false);
  await assert.rejects(imported.service.handle('passwords'), code('MOUSE_PASSWORD_ACCOUNT'));
  await assert.rejects(imported.service.store.merge([IMPORTED]), code('MOUSE_PASSWORD_ACCOUNT'));
  assert.equal(imported.prompts.length, 0); assert.deepEqual(await fs.readFile(f.file), before);
  await bindAccountVault({vault: current, account: f.account, accountId: 234, password: MOUSE, auth: {password: OLD}});
  assert.equal((await imported.service.handle('passwords')).imported, 1);
  const list = await current.list(); assert.equal(list.total, 2); assert.equal(list.items.find(row => row.username === SITE.username).id, saved.item.id);
  current.lock(); await current.unlock({password: MOUSE});
  await current.authorize({id: saved.item.id, purpose: 'reveal', password: MOUSE}); assert.equal(await current.reveal(saved.item.id), SITE.password);
});

test('the Windows46 encrypted import store is unchanged until verified account migration', async t => {
  const f = await fixture(t), key = randomBytes(32);
  t.after(() => key.fill(0));
  // Real old/new file formats and authenticated encryption; this adapter is not
  // evidence of a native Windows DPAPI run (that remains an installed CI gate).
  const safeStorage = {
    isEncryptionAvailable: () => true,
    encryptString(value) { const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv), data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]); return Buffer.concat([iv, cipher.getAuthTag(), data]); },
    decryptString(bytes) { const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12)); cipher.setAuthTag(bytes.subarray(12, 28)); return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString('utf8'); }
  };
  const old = new CredentialStore({file: f.file, safeStorage, platform: 'win32'}); await old.merge([SITE]);
  const before = await fs.readFile(f.file), oldId = (await old.list()).items[0].id;
  const guest = f.make(null, {safeStorage}); await guest.init(); const blocked = await importFixture(t, f, guest);
  await assert.rejects(blocked.service.handle('passwords'), code('MOUSE_PASSWORD_ACCOUNT_REQUIRED'));
  assert.equal(blocked.prompts.length, 0); assert.deepEqual(await fs.readFile(f.file), before);
  const current = f.make(234, {safeStorage}); await current.init(); const imported = await importFixture(t, f, current);
  assert.equal(current.state().legacy, true); await assert.rejects(imported.service.handle('passwords'), code('MOUSE_PASSWORD_ACCOUNT'));
  assert.equal(imported.prompts.length, 0); assert.deepEqual(await fs.readFile(f.file), before);
  await bindAccountVault({vault: current, account: f.account, accountId: 234, password: MOUSE});
  assert.equal((await imported.service.handle('passwords')).imported, 1);
  const list = await current.list(); assert.equal(list.total, 2); assert.equal(list.items.find(row => row.username === SITE.username).id, oldId);
  for (const secret of [MOUSE, SITE.password, IMPORTED.password]) assert.equal((await fs.readFile(f.file)).includes(Buffer.from(secret)), false);
});

test('new account vault uses Mouse ID password immediately with no second recovery setup', async t => {
  const f = await fixture(t); const vault = f.make(234); await vault.init();
  await assert.rejects(vault.configure({password: OLD}), code('MOUSE_PASSWORD_ACCOUNT'));
  const result = await bindAccountVault({vault, account: f.account, accountId: 234, password: MOUSE});
  assert.equal(result.state.accountBound, true); assert.equal(result.state.accountId, 234);
  assert.equal(result.state.recoveryAcknowledged, true); assert.equal(result.recoveryCode, undefined);
  const saved = await vault.upsert(SITE); vault.lock();
  const before = await fs.readFile(f.file);
  for (const [auth, expected] of [[{password: OLD}, 'MOUSE_PASSWORD_AUTH'], [{password: 'short'}, 'MOUSE_PASSWORD_INPUT'], [{method: 'system'}, 'MOUSE_PASSWORD_SYSTEM']]) {
    await assert.rejects(vault.unlock(auth), error => { assert.doesNotMatch(error.message, /главн.*парол|master/i); return error.code === expected; });
  }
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

test('189: session handoff requires same account, file and current authorization and expires on lock',async t=>{
 const f=await fixture(t);let source;
 await initializeAccountVault({account:f.account,accountId:234,password:MOUSE,directory:f.directory,acceptSession:v=>source=v});
 const v=f.make(234);await v.init();
 await v.resumeLogin(source,()=>false);assert.equal(v.state().unlocked,false);
 await v.resumeLogin(source,()=>true);assert.equal(v.state().unlocked,true);
 source.dispose();v.lock('screen-lock');assert.equal(v.state().unlocked,false);
 await v.resumeLogin(source,()=>true);assert.equal(v.state().unlocked,false);
});
