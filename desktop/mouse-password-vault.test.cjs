'use strict';

// Real files, scrypt and authenticated encryption. Native authentication is
// explicitly doubled; these tests do not claim a Mac/Touch ID acceptance.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {createCipheriv, createDecipheriv, randomBytes, hkdfSync} = require('node:crypto');
const {PasswordVault, GRANT_TTL_MS} = require('./mouse-password-vault.cjs');
const {CredentialStore} = require('./mouse-credentials.cjs');
const PASSWORD = 'Only for vault tests 2026';
const NEW_PASSWORD = 'A different vault passphrase 2026';
const SITE = {origin: 'https://login.example', username: 'alice@example.test', password: 'site-secret-Я-private', title: 'Private site label'};
const code = expected => error => error?.code === expected;
function decryptBox(key, box, aad) {
  const cipher = createDecipheriv('aes-256-gcm', key, Buffer.from(box.iv, 'base64'));
  cipher.setAuthTag(Buffer.from(box.tag, 'base64')); cipher.setAAD(Buffer.from(JSON.stringify(aad)));
  const partial = cipher.update(Buffer.from(box.data, 'base64'));
  try { return Buffer.concat([partial, cipher.final()]); } finally { partial.fill(0); }
}

function auth() {
  const keys = new Map(), calls = [];
  return {keys, calls, available: false,
    async status() { return {available: this.available, touchIdAvailable: this.available, reason: this.available ? '' : 'MOUSE_LOCAL_AUTH_ENTITLEMENT'}; },
    async put(id, key) { calls.push(['put', id]); if (!this.available) throw Error('unavailable'); keys.set(id, Buffer.from(key)); },
    async get(id) { calls.push(['get', id]); if (!this.available || !keys.has(id)) throw Error('unavailable'); return Buffer.from(keys.get(id)); },
    async remove(id) { calls.push(['remove', id]); keys.get(id)?.fill(0); keys.delete(id); },
    cancel() { calls.push(['cancel']); }, dispose() { this.cancel(); }
  };
}
function safeStorage() {
  const key = randomBytes(32);
  return {isEncryptionAvailable: () => true,
    encryptString(value) { const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv); return Buffer.concat([iv, cipher.update(value, 'utf8'), cipher.final(), cipher.getAuthTag()]); },
    decryptString(bytes) { const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12)); cipher.setAuthTag(bytes.subarray(-16)); return Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()]).toString('utf8'); }
  };
}
async function fixture(t, options = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'mouse-vault-test-'));
  const file = path.join(directory, 'mouse-credentials.enc'), native = auth(), storage = safeStorage(), instances = [];
  let now = 1700000000000, allowed = true;
  const make = extra => {
    const vault = new PasswordVault({file, namespace: directory, safeStorage: storage, localAuth: native,
      isAllowed: () => allowed, now: () => now, ...options, ...extra}); instances.push(vault); return vault;
  };
  const vault = make(); await vault.init();
  t.after(async () => { for (const instance of instances) instance.dispose(); await Promise.all(instances.map(instance => instance.flush())); await fs.rm(directory, {recursive: true, force: true}); });
  return {directory, file, vault, make, native, storage, setAllowed: value => { allowed = value; }, advance: ms => { now += ms; },
    async configure(ack = true) { const result = await vault.configure({password: PASSWORD}); if (ack) await vault.acknowledgeRecovery({recoveryCode: result.recoveryCode}); return result; },
    async save() { return (await vault.upsert(SITE)).item; }};
}

test('configure commits encrypted state before recovery disclosure, requires real ACK, and exposes metadata only', async t => {
  const f = await fixture(t);
  assert.equal((await f.vault.status()).settings.offerSave, true);
  const created = await f.configure(false);
  assert.match(created.recoveryCode, /^MOUSE47-(?:[A-F0-9]{8}-){7}[A-F0-9]{8}$/);
  assert.equal(created.state.configured, true); assert.equal(created.state.unlocked, true); assert.equal(created.state.recoveryAcknowledged, false);
  if (process.platform === 'win32') {
    const handle = await fs.open(f.file, 'r');
    try {
      const acl = await require('./mouse-windows-private.cjs').file(handle, f.file);
      assert.equal(acl.private, true); assert.equal(acl.protected, true); assert.equal(acl.links, 1);
    } finally { await handle.close(); }
  } else assert.equal((await fs.stat(f.file)).mode & 0o777, 0o600);
  await assert.rejects(f.vault.upsert(SITE), code('MOUSE_PASSWORD_ACK_REQUIRED'));
  await assert.rejects(f.vault.acknowledgeRecovery({recoveryCode: created.recoveryCode.replace(/[A-F0-9]$/, value => value === 'A' ? 'B' : 'A')}), code('MOUSE_PASSWORD_RECOVERY'));
  await f.vault.acknowledgeRecovery({recoveryCode: created.recoveryCode}); const row = await f.save();
  const list = await f.vault.list(); assert.equal(list.total, 1); assert.equal(list.items[0].id, row.id);
  assert.ok(!Object.hasOwn(list.items[0], 'password'));
  const bytes = await fs.readFile(f.file);
  for (const secret of [SITE.password, SITE.username, SITE.origin, SITE.title, PASSWORD, created.recoveryCode]) assert.ok(!bytes.includes(Buffer.from(secret)));
  assert.ok(!JSON.stringify(await f.vault.status()).includes(SITE.password));
});

test('locked/private vault and the import facade cannot expose or change passwords', async t => {
  const f = await fixture(t); await f.configure(); const row = await f.save(), facade = f.vault.facade();
  await assert.rejects(facade.withPassword(row.id, () => assert.fail('must not release')), code('MOUSE_PASSWORD_AUTH_REQUIRED'));
  f.vault.lock('manual'); assert.equal(facade.availability().available, false);
  assert.throws(() => facade.requireEncryption(), code('MOUSE_PASSWORD_LOCKED'));
  await assert.rejects(facade.list(), code('MOUSE_PASSWORD_LOCKED'));
  await assert.rejects(facade.merge([SITE]), code('MOUSE_PASSWORD_LOCKED'));
  await assert.rejects(f.vault.unlock({password: 'the wrong password entirely'}), code('MOUSE_PASSWORD_AUTH'));
  await f.vault.unlock({password: PASSWORD}); f.setAllowed(false);
  assert.equal((await f.vault.status()).unlocked, false);
  await assert.rejects(f.vault.list(), code('MOUSE_PASSWORD_BLOCKED'));
  f.setAllowed(true); await assert.rejects(f.vault.list(), code('MOUSE_PASSWORD_LOCKED'));
});

test('fresh grants bind exact entry, origin, purpose and expiry and are consumed once before secret delivery', async t => {
  const f = await fixture(t); await f.configure(); const row = await f.save();
  const authorize = purpose => f.vault.authorize({id: row.id, purpose, origin: SITE.origin, password: PASSWORD});
  await authorize('fill'); let received;
  const result = await f.vault.fill({id: row.id, origin: SITE.origin}, value => { received = {...value}; });
  assert.deepEqual(received, {origin: SITE.origin, username: SITE.username, password: SITE.password});
  assert.equal(result.filled, true); assert.ok(!JSON.stringify(result).includes(SITE.password));
  await assert.rejects(f.vault.fill({id: row.id, origin: SITE.origin}, () => assert.fail()), code('MOUSE_PASSWORD_AUTH_REQUIRED'));
  await authorize('fill'); await assert.rejects(f.vault.reveal(row.id), code('MOUSE_PASSWORD_AUTH_REQUIRED'));
  await authorize('fill'); await assert.rejects(f.vault.fill({id: row.id, origin: 'https://other.example'}, () => assert.fail()), code('MOUSE_PASSWORD_AUTH_REQUIRED'));
  await authorize('reveal'); f.advance(GRANT_TTL_MS + 1); await assert.rejects(f.vault.reveal(row.id), code('MOUSE_PASSWORD_AUTH_REQUIRED'));
  await authorize('copy'); assert.equal(await f.vault.facade().withPassword(row.id, password => password.length), SITE.password.length);
  await authorize('reveal'); assert.equal(await f.vault.reveal(row.id), SITE.password);
  await assert.rejects(f.vault.remove(row.id), code('MOUSE_PASSWORD_AUTH_REQUIRED'));
  await authorize('remove'); assert.equal(await f.vault.remove(row.id), true); assert.equal((await f.vault.list()).total, 0);
});

test('relaunch/update reopens the same profile, preserves IDs and passwords, and does not unlock automatically', async t => {
  const f = await fixture(t); await f.configure(); const row = await f.save(); f.vault.dispose();
  const next = f.make(); await next.init(); assert.equal((await next.status()).configured, true); assert.equal((await next.status()).unlocked, false);
  await next.unlock({password: PASSWORD}); assert.equal((await next.list()).items[0].id, row.id);
  await next.authorize({id: row.id, purpose: 'reveal', password: PASSWORD}); assert.equal(await next.reveal(row.id), SITE.password);
});

test('legacy safeStorage credentials migrate in place with original IDs and no second permanent store', async t => {
  const f = await fixture(t), legacy = new CredentialStore({file: f.file, safeStorage: f.storage, platform: 'darwin'});
  await legacy.merge([SITE]); const original = (await legacy.list()).items[0], before = await fs.readFile(f.file);
  assert.ok(before.subarray(0, 20).toString().startsWith('MOUSE-CREDENTIALS-1'));
  const configured = await f.vault.configure({password: PASSWORD});
  assert.equal((await f.vault.list()).items[0].id, original.id);
  await f.vault.acknowledgeRecovery({recoveryCode: configured.recoveryCode});
  await f.vault.authorize({id: original.id, purpose: 'reveal', password: PASSWORD}); assert.equal(await f.vault.reveal(original.id), SITE.password);
  assert.deepEqual(await fs.readdir(f.directory), ['mouse-credentials.enc']);
});

test('failed migration, failed decryption and failed atomic rename never destroy the legacy encrypted file', async t => {
  const f = await fixture(t), legacy = new CredentialStore({file: f.file, safeStorage: f.storage, platform: 'darwin'});
  await legacy.merge([SITE]); const before = await fs.readFile(f.file);
  const badStorage = f.make({safeStorage: {isEncryptionAvailable: () => true, decryptString() { throw Error('SECRET'); }}});
  await assert.rejects(badStorage.configure({password: PASSWORD}), code('MOUSE_PASSWORD_LEGACY')); assert.deepEqual(await fs.readFile(f.file), before);
  const brokenWrite = f.make({fsImpl: {...fs, rename: async () => { throw Object.assign(Error('disk failed SECRET'), {code: 'EIO'}); }}});
  await assert.rejects(brokenWrite.configure({password: PASSWORD}), error => error.code === 'MOUSE_PASSWORD_IO' && !error.message.includes('SECRET'));
  assert.deepEqual(await fs.readFile(f.file), before); assert.deepEqual(await fs.readdir(f.directory), ['mouse-credentials.enc']);
});

test('GCM and profile binding reject altered ciphertext/header/KDF and copied foreign-profile files', async t => {
  const f = await fixture(t); await f.configure(); await f.save(); const original = await fs.readFile(f.file);
  const prefix = original.subarray(0, original.indexOf(10) + 1), doc = JSON.parse(original.subarray(prefix.length));
  for (const mutate of [value => { value.payload.tag = Buffer.alloc(16).toString('base64'); },
    value => { value.master.N = 2 ** 28; }, value => { value.system = {keyId: '11111111-2222-4333-8444-555555555555'}; }]) {
    const changed = structuredClone(doc); mutate(changed); const altered = Buffer.concat([prefix, Buffer.from(JSON.stringify(changed))]); await fs.writeFile(f.file, altered);
    const isolated = f.make(); await assert.rejects(isolated.unlock({password: PASSWORD})); assert.deepEqual(await fs.readFile(f.file), altered); isolated.dispose();
  }
  await fs.writeFile(f.file, original);
  const foreign = f.make({namespace: f.directory + '/another-profile'}); await assert.rejects(foreign.unlock({password: PASSWORD}), code('MOUSE_PASSWORD_FORMAT'));
  assert.deepEqual(await fs.readFile(f.file), original);
});

test('recovery resets the master password, preserves entries, rotates keys/codes and requires a new ACK', async t => {
  const f = await fixture(t), first = await f.configure(); const row = await f.save(); f.vault.lock();
  const previousBytes = await fs.readFile(f.file), previous = JSON.parse(previousBytes.subarray(previousBytes.indexOf(10) + 1));
  const recoveryBytes = Buffer.from(first.recoveryCode.slice(8).replace(/-/g, ''), 'hex');
  const previousWrapping = Buffer.from(hkdfSync('sha256', recoveryBytes, Buffer.from(previous.recovery.salt, 'base64'), Buffer.from('mouse-vault-recovery-v1:' + previous.profile), 32));
  const previousDataKey = decryptBox(previousWrapping, previous.recovery.box, ['MousePasswordVault', 1, previous.profile, previous.id, 'recovery']);
  recoveryBytes.fill(0); previousWrapping.fill(0);
  const restored = await f.vault.recover({recoveryCode: first.recoveryCode, password: NEW_PASSWORD});
  const currentBytes = await fs.readFile(f.file), current = JSON.parse(currentBytes.subarray(currentBytes.indexOf(10) + 1));
  try { assert.throws(() => decryptBox(previousDataKey, current.payload, ['MousePasswordVaultPayload', 1, current.profile, current.id, current.master, current.recovery, current.system])); }
  finally { previousDataKey.fill(0); }
  assert.notEqual(restored.recoveryCode, first.recoveryCode); assert.equal(restored.state.recoveryAcknowledged, false);
  assert.equal((await f.vault.list()).items[0].id, row.id);
  await assert.rejects(f.vault.recover({recoveryCode: first.recoveryCode, password: PASSWORD}), code('MOUSE_PASSWORD_RECOVERY'));
  f.vault.lock(); await assert.rejects(f.vault.unlock({password: PASSWORD}), code('MOUSE_PASSWORD_AUTH'));
  await f.vault.unlock({password: NEW_PASSWORD}); await f.vault.acknowledgeRecovery({recoveryCode: restored.recoveryCode});
  await f.vault.authorize({id: row.id, purpose: 'reveal', password: NEW_PASSWORD}); assert.equal(await f.vault.reveal(row.id), SITE.password);
});

test('recovery may be reissued after closing before ACK; rotation preserves the master and disables the old code', async t => {
  const f = await fixture(t), original = await f.configure(false); f.vault.lock();
  const newCode = await f.vault.rotateRecovery({password: PASSWORD}); assert.notEqual(newCode.recoveryCode, original.recoveryCode);
  await assert.rejects(f.vault.acknowledgeRecovery({recoveryCode: original.recoveryCode}), code('MOUSE_PASSWORD_RECOVERY'));
  await f.vault.acknowledgeRecovery({recoveryCode: newCode.recoveryCode}); await f.save();
  const changed = await f.vault.changePassword({password: PASSWORD, newPassword: NEW_PASSWORD});
  await f.vault.acknowledgeRecovery({recoveryCode: changed.recoveryCode}); f.vault.lock(); await f.vault.unlock({password: NEW_PASSWORD}); assert.equal((await f.vault.list()).total, 1);
});

test('system path is unavailable without an actual protected-key capability and never treats a flag as authentication', async t => {
  const f = await fixture(t); await f.configure(); const row = await f.save(), before = await fs.readFile(f.file);
  assert.equal((await f.vault.status()).systemAvailable, false);
  await assert.rejects(f.vault.setSystemEnabled({enabled: true, password: PASSWORD}), code('MOUSE_PASSWORD_SYSTEM'));
  assert.deepEqual(await fs.readFile(f.file), before);
  await assert.rejects(f.vault.authorize({id: row.id, purpose: 'reveal', authorized: true}));
  await assert.rejects(f.vault.authorize({id: row.id, purpose: 'reveal', method: 'system'}), code('MOUSE_PASSWORD_SYSTEM'));
  await assert.rejects(f.vault.reveal(row.id), code('MOUSE_PASSWORD_AUTH_REQUIRED'));
});

test('native-key path authenticates for each secret and supports recovery rotation without storing the master password', async t => {
  const f = await fixture(t); f.native.available = true; await f.vault.init(); const original = await f.configure(); const row = await f.save();
  await f.vault.setSystemEnabled({enabled: true, password: PASSWORD}); f.vault.lock();
  await f.vault.unlock({method: 'system'}); await f.vault.authorize({id: row.id, purpose: 'reveal', method: 'system'});
  assert.equal(await f.vault.reveal(row.id), SITE.password);
  await assert.rejects(f.vault.reveal(row.id), code('MOUSE_PASSWORD_AUTH_REQUIRED'));
  const rotated = await f.vault.rotateRecovery({method: 'system'});
  await f.vault.acknowledgeRecovery({recoveryCode: rotated.recoveryCode});
  await assert.rejects(f.vault.recover({recoveryCode: original.recoveryCode, password: NEW_PASSWORD}), code('MOUSE_PASSWORD_RECOVERY'));
  f.vault.lock(); await f.vault.unlock({password: PASSWORD}); assert.equal((await f.vault.list()).total, 1);
  await f.vault.setSystemEnabled({enabled: false, password: PASSWORD}); assert.equal(f.native.keys.size, 0);
  await assert.rejects(f.vault.unlock({method: 'system'}), code('MOUSE_PASSWORD_SYSTEM'));
});

test('settings persist, cannot change authentication policy, and timeout/revocation clears one-shot grants', async t => {
  const f = await fixture(t); await f.configure(); const row = await f.save();
  await f.vault.setSettings({autoLockMinutes: 1, offerSave: false, fill: false});
  await assert.rejects(f.vault.setSettings({autoLockMinutes: 0}), code('MOUSE_PASSWORD_INPUT'));
  await assert.rejects(f.vault.setSettings({requireAuthentication: false}), code('MOUSE_PASSWORD_INPUT'));
  await assert.rejects(f.vault.upsert({...SITE, password: 'another'}), code('MOUSE_PASSWORD_DISABLED'));
  await assert.rejects(f.vault.authorize({id: row.id, origin: SITE.origin, purpose: 'fill', password: PASSWORD}), code('MOUSE_PASSWORD_DISABLED'));
  await f.vault.authorize({id: row.id, purpose: 'reveal', password: PASSWORD}); f.advance(60001);
  assert.equal(f.vault.state().unlocked, false); await assert.rejects(f.vault.reveal(row.id), code('MOUSE_PASSWORD_AUTH_REQUIRED'));
  await f.vault.unlock({password: PASSWORD}); assert.equal((await f.vault.status()).settings.offerSave, false);
  await f.vault.setSettings({offerSave: true}); assert.equal((await f.vault.list()).total, 1, 'settings update must not wipe the live encryption key');
});

test('update/import changes invalidate previous grants while preserving duplicate/conflict semantics', async t => {
  const f = await fixture(t); await f.configure(); const row = await f.save();
  await f.vault.authorize({id: row.id, purpose: 'reveal', password: PASSWORD});
  const updated = await f.vault.upsert({...SITE, password: 'updated-site-password'}); assert.equal(updated.action, 'updated'); assert.equal(updated.item.id, row.id);
  await assert.rejects(f.vault.reveal(row.id), code('MOUSE_PASSWORD_AUTH_REQUIRED'));
  assert.deepEqual(await f.vault.facade().merge([{...SITE, password: 'updated-site-password'}, SITE, {...SITE, username: 'second'}]), {imported: 1, duplicates: 1, conflicts: 1});
  assert.equal((await f.vault.list()).total, 2);
});

test('lock during pending native authorization cannot resurrect keys or grants after re-enabling the UI', async t => {
  const f = await fixture(t); f.native.available = true; await f.vault.init(); await f.configure(); const row = await f.save();
  await f.vault.setSystemEnabled({enabled: true, password: PASSWORD});
  const originalGet = f.native.get.bind(f.native); let release, entered;
  const waiting = new Promise(resolve => { entered = resolve; });
  f.native.get = async id => { const key = await originalGet(id); entered(); return new Promise(resolve => { release = () => resolve(key); }); };
  const pending = f.vault.authorize({id: row.id, purpose: 'reveal', method: 'system'}), rejected = assert.rejects(pending, code('MOUSE_PASSWORD_CANCELLED'));
  await waiting; f.setAllowed(false); f.vault.lock('private'); f.setAllowed(true); release(); await rejected;
  assert.equal(f.vault.state().unlocked, false); await assert.rejects(f.vault.reveal(row.id), code('MOUSE_PASSWORD_AUTH_REQUIRED'));
});

test('cancellation during an atomic write preserves previous encrypted bytes and removes temporary files', async t => {
  const f = await fixture(t); await f.configure(); await f.save(); const before = await fs.readFile(f.file);
  let held = false, entered, release;
  const waiting = new Promise(resolve => { entered = resolve; }), resume = new Promise(resolve => { release = resolve; });
  const controlled = f.make({fsImpl: {...fs, open: async (...args) => {
    const handle = await fs.open(...args);
    if (held && String(args[0]).endsWith('.tmp')) return new Proxy(handle, {get(target, property) {
      if (property === 'writeFile') return async bytes => { await target.writeFile(bytes); entered(); await resume; };
      const value = Reflect.get(target, property); return typeof value === 'function' ? value.bind(target) : value;
    }});
    return handle;
  }}});
  await controlled.init(); await controlled.unlock({password: PASSWORD}); held = true;
  const pending = controlled.upsert({...SITE, username: 'should-not-persist'}), rejected = assert.rejects(pending, code('MOUSE_PASSWORD_CANCELLED'));
  await waiting; controlled.lock(); release(); await rejected; await controlled.flush();
  assert.deepEqual(await fs.readFile(f.file), before); assert.deepEqual(await fs.readdir(f.directory), ['mouse-credentials.enc']);
});

test('a grant expiring during disk I/O cannot release a password or delete its entry; import flush observes pending work', async t => {
  const f = await fixture(t); await f.configure(); const row = await f.save();
  let blockNextRead = false, entered, release;
  const controlled = f.make({fsImpl: {...fs, open: async (...args) => {
    const handle = await fs.open(...args);
    if (blockNextRead && args[0] === f.file) {
      blockNextRead = false; let paused = false;
      return new Proxy(handle, {get(target, property) {
        if (property === 'read') return async (...readArgs) => { const result = await target.read(...readArgs); if (!paused) { paused = true; entered(); await new Promise(resolve => { release = resolve; }); } return result; };
        const value = Reflect.get(target, property); return typeof value === 'function' ? value.bind(target) : value;
      }});
    }
    return handle;
  }}});
  await controlled.init(); await controlled.unlock({password: PASSWORD});
  for (const purpose of ['copy', 'remove']) {
    await controlled.authorize({id: row.id, purpose, password: PASSWORD});
    const waiting = new Promise(resolve => { entered = resolve; }); blockNextRead = true;
    const pending = purpose === 'copy' ? controlled.facade().withPassword(row.id, () => assert.fail('expired secret must not reach callback')) : controlled.remove(row.id);
    const rejected = assert.rejects(pending, code('MOUSE_PASSWORD_AUTH_REQUIRED'));
    await waiting; let flushed = false; const flushing = controlled.facade().queue.then(() => { flushed = true; });
    await Promise.resolve(); assert.equal(flushed, false);
    f.advance(GRANT_TTL_MS + 1); release(); await rejected; await flushing;
    assert.equal((await controlled.list()).items[0].id, row.id);
  }
});
