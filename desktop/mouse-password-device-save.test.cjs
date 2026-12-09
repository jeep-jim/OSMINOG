'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {randomBytes, createCipheriv, createDecipheriv} = require('node:crypto');
const {PasswordVault} = require('./mouse-password-vault.cjs');
const {initializeAccountVault} = require('./mouse-password-account.cjs');
const {revealExpression} = require('../tools/mouse665-windows-account-upgrade.cjs');
const KEY = 'MouseKey1234567', SITE = {origin: 'https://account.example', username: 'owner', password: 'site-password-only', title: 'Account'};
const code = expected => error => error?.code === expected;

async function fixture(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'mouse65-passwords-')), file = path.join(directory, 'mouse-credentials.enc');
  const key = randomBytes(32); let available = true, allowed = true, now = 1700000000000;
  const safeStorage = {
    isEncryptionAvailable: () => available, getSelectedStorageBackend: () => 'gnome_libsecret',
    encryptString(value) { const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv); return Buffer.concat([iv, cipher.update(value, 'utf8'), cipher.final(), cipher.getAuthTag()]); },
    decryptString(bytes) { const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12)); cipher.setAuthTag(bytes.subarray(-16)); return Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()]).toString('utf8'); }
  };
  const instances = [], make = (extra = {}) => {
    const vault = new PasswordVault({file, namespace: directory, safeStorage, accountId: 42, deviceSave: true,
      isAllowed: () => allowed, now: () => now, ...extra}); instances.push(vault); return vault;
  };
  t.after(async () => { for (const vault of instances) vault.dispose(); await Promise.all(instances.map(vault => vault.flush())); key.fill(0); await fs.rm(directory, {recursive: true, force: true}); });
  return {directory, file, pending: file + '.pending', safeStorage, make,
    setAllowed(value) { allowed = value; }, setAvailable(value) { available = value; }, advance(ms) { now += ms; }};
}

test('upgrading a locked existing vault saves without its key and preserves all old encrypted bytes until explicit reveal', async t => {
  const f = await fixture(t), old = f.make({deviceSave: false}); await old.init(); await old.configureAccount({accountId: 42, password: KEY});
  const prior = await old.upsert({...SITE, username: 'previous', password: 'old-site-secret'}); old.lock();
  const original = await fs.readFile(f.file), current = f.make(); await current.init();
  assert.equal(current.state().unlocked, false); assert.equal(current.state().saveWithoutUnlock, true);
  const saved = await current.upsert(SITE); assert.equal(saved.action, 'saved');
  assert.deepEqual(await fs.readFile(f.file), original); assert.equal(current.state().unlocked, false);
  const pending = await fs.readFile(f.pending);
  for (const secret of [KEY, SITE.password, SITE.username, SITE.origin]) assert.equal(pending.includes(Buffer.from(secret)), false);
  await assert.rejects(current.list(), code('MOUSE_PASSWORD_LOCKED'));
  await assert.rejects(current.authorize({id: saved.item.id, purpose: 'reveal'}), code('MOUSE_PASSWORD_LOCKED'));
  await assert.rejects(current.unlock({password: 'IncorrectKey1234'}), code('MOUSE_PASSWORD_AUTH'));
  assert.deepEqual(await fs.readFile(f.file), original); assert.deepEqual(await fs.readFile(f.pending), pending);
  current.dispose(); await current.flush(); const restarted = f.make(); await restarted.init();
  assert.equal(restarted.state().unlocked, false); await restarted.unlock({password: KEY});
  const rows = (await restarted.list()).items; assert.equal(rows.length, 2); assert.ok(rows.some(row => row.id === prior.item.id));
  assert.ok(rows.some(row => row.id === saved.item.id));
  // Execute the installed migration driver's renderer expression against the
  // real encrypted vault. The old bare reveal fails even after correct unlock.
  await assert.rejects(restarted.reveal(prior.item.id), code('MOUSE_PASSWORD_AUTH_REQUIRED'));
  const calls=[],MouseNative={passwords:async(action,args)=>{calls.push({action,args});
    if(action==='authorize')return restarted.authorize(args);
    assert.equal(action,'reveal');return{password:await restarted.reveal(args.id)};
  }};
  for(const [id,password]of [[prior.item.id,'old-site-secret'],[saved.item.id,SITE.password],[prior.item.id,'old-site-secret']]){
    const result=await require('node:vm').runInNewContext(revealExpression({id,origin:SITE.origin},password),{MouseNative});
    assert.deepEqual(JSON.parse(JSON.stringify(result)),{authorized:true,matches:true,length:password.length});
    assert.equal(JSON.stringify(result).includes(password),false);
  }
  assert.deepEqual(JSON.parse(JSON.stringify(calls)),[prior.item.id,saved.item.id,prior.item.id].flatMap(id=>[
    {action:'authorize',args:{id,purpose:'reveal',origin:SITE.origin}},{action:'reveal',args:{id}}
  ]));
  await assert.rejects(restarted.reveal(saved.item.id), code('MOUSE_PASSWORD_AUTH_REQUIRED'));
  restarted.lock('view-closed'); await assert.rejects(restarted.authorize({id: saved.item.id, purpose: 'reveal'}), code('MOUSE_PASSWORD_LOCKED'));
});

test('a signed-in profile with no configured vault can save, then its verified existing Mouse ID key opens the saved entries', async t => {
  const f = await fixture(t), vault = f.make(); await vault.init();
  const saved = await vault.upsert(SITE); assert.equal(vault.state().configured, false);
  await assert.rejects(fs.stat(f.file), error => error.code === 'ENOENT');
  const result = await initializeAccountVault({vault, account: {snapshot: () => ({accountId: 42})}, accountId: 42, password: KEY,
    directory: f.directory, safeStorage: f.safeStorage});
  assert.equal(result.configured, true); assert.equal(vault.state().unlocked, false, 'account activation must not reveal passwords');
  await vault.unlock({password: KEY}); assert.equal((await vault.list()).items[0].id, saved.item.id);
  await vault.authorize({id: saved.item.id, purpose: 'reveal'}); assert.equal(await vault.reveal(saved.item.id), SITE.password);
  for (const name of await fs.readdir(f.directory)) assert.equal((await fs.readFile(path.join(f.directory, name))).includes(Buffer.from(KEY)), false);
});

test('pending saves update existing credentials once, preserve IDs and remain valid after repeated unlock', async t => {
  const f = await fixture(t), vault = f.make(); await vault.init(); await vault.configureAccount({accountId: 42, password: KEY});
  const first = await vault.upsert(SITE); await vault.list(); vault.lock();
  await vault.upsert({...SITE, password: 'new-secret'}); await vault.upsert({...SITE, password: 'newest-secret'});
  await vault.unlock({password: KEY}); const list = await vault.list(); assert.equal(list.total, 1); assert.equal(list.items[0].id, first.item.id);
  await vault.authorize({id: first.item.id, purpose: 'reveal'}); assert.equal(await vault.reveal(first.item.id), 'newest-secret');
  vault.lock(); await vault.unlock({password: KEY}); assert.equal((await vault.list()).total, 1);
});

test('account, namespace, corruption and guest boundaries never reinterpret another inbox or overwrite it', async t => {
  const f = await fixture(t), vault = f.make(); await vault.init(); await vault.upsert(SITE);
  const bytes = await fs.readFile(f.pending);
  const foreign = f.make({accountId: 43}); await assert.rejects(foreign.upsert(SITE), code('MOUSE_PASSWORD_FORMAT'));
  const namespace = f.make({namespace: f.directory + '-other'}); await assert.rejects(namespace.upsert(SITE), code('MOUSE_PASSWORD_FORMAT'));
  const guest = f.make({accountId: null}); await assert.rejects(guest.upsert(SITE), code('MOUSE_PASSWORD_UNCONFIGURED'));
  assert.throws(() => vault.adoptAccountId(43), code('MOUSE_PASSWORD_ACCOUNT')); assert.deepEqual(await fs.readFile(f.pending), bytes);
  const corrupt = Buffer.from(bytes); corrupt[corrupt.length - 1] ^= 1; await fs.writeFile(f.pending, corrupt);
  await assert.rejects(vault.upsert(SITE), code('MOUSE_PASSWORD_FORMAT')); assert.deepEqual(await fs.readFile(f.pending), corrupt);
});

test('device encryption and privacy guards refuse saving without modifying existing encrypted files', async t => {
  const f = await fixture(t), vault = f.make(); await vault.init(); await vault.upsert(SITE); const bytes = await fs.readFile(f.pending);
  f.setAvailable(false); assert.equal(vault.state().saveWithoutUnlock, false); await assert.rejects(vault.upsert({...SITE, password: 'unprotected'}), code('MOUSE_PASSWORD_IO'));
  assert.deepEqual(await fs.readFile(f.pending), bytes); f.setAvailable(true); f.setAllowed(false);
  await assert.rejects(vault.upsert({...SITE, password: 'private-secret'}), code('MOUSE_PASSWORD_BLOCKED')); assert.deepEqual(await fs.readFile(f.pending), bytes);
  f.setAllowed(true); assert.equal(vault.state().unlocked, false);
});

test('save preference survives lock/restart while a view key expires independently of saving', async t => {
  const f = await fixture(t), vault = f.make(); await vault.init(); await vault.configureAccount({accountId: 42, password: KEY});
  const saved = await vault.upsert(SITE); await vault.list(); await vault.setSettings({offerSave: false, autoLockMinutes: 1}); vault.lock();
  const restarted = f.make(); await restarted.init(); assert.equal(restarted.state().settings.offerSave, false);
  await assert.rejects(restarted.upsert(SITE), code('MOUSE_PASSWORD_DISABLED'));
  await restarted.unlock({password: KEY}); await restarted.setSettings({offerSave: true}); f.advance(60001);
  await assert.rejects(restarted.authorize({id: saved.item.id, purpose: 'reveal'}), code('MOUSE_PASSWORD_LOCKED'));
  assert.equal((await restarted.upsert({...SITE, password: 'after-expiry'})).action, 'saved');
});

test('verified guest adoption changes only owner metadata and keeps the same physical password namespace', async t => {
  const f = await fixture(t), vault = f.make({accountId: null}); await vault.init();
  const result = await initializeAccountVault({vault, account: {snapshot: () => ({accountId: 42})}, accountId: 42,
    password: KEY, directory: f.directory, safeStorage: f.safeStorage});
  assert.equal(result.accountBound, true); assert.equal(vault.state().accountId, 42); assert.equal(vault.state().unlocked, false);
  await vault.upsert(SITE); await vault.unlock({password: KEY}); assert.equal((await vault.list()).total, 1);
  assert.deepEqual((await fs.readdir(f.directory)).sort(), ['mouse-credentials.enc', 'mouse-credentials.enc.pending']);
});
