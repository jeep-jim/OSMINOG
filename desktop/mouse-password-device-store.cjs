'use strict';

// Save consent is independent of revealing the vault. This encrypted inbox is
// also usable after upgrading an older vault whose data key is still locked.
// Only PasswordVault drains it, after the owner unlocks the existing vault.
const fs = require('node:fs/promises');
const {constants} = require('node:fs');
const path = require('node:path');
const {createHash, randomUUID} = require('node:crypto');
const {validCredential, cleanTitle, clearSecrets} = require('./mouse-credentials.cjs');
const MAGIC = Buffer.from('MOUSE-PASSWORD-SAVE-1\n');
const MAX_BYTES = 48 * 1024 * 1024, MAX_ENTRIES = 10000, queues = new Map();
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const failure = code => Object.assign(Error(code === 'MOUSE_PASSWORD_ACCOUNT_REQUIRED'
  ? 'Войдите в Mouse ID, чтобы сохранять пароли на этом устройстве.'
  : 'Не удалось открыть защищённое хранилище устройства. Сохранённые пароли не изменены.'), {code});
const settingsValid = value => value && typeof value === 'object' && !Array.isArray(value)
  && Object.keys(value).length === 4 && ['offerSave', 'fill', 'lockOnSleep'].every(key => typeof value[key] === 'boolean')
  && Number.isInteger(value.autoLockMinutes) && value.autoLockMinutes >= 1 && value.autoLockMinutes <= 30;
const metadata = ({id, origin, username, title, createdAt, updatedAt}) => ({id, origin, username, title, createdAt, updatedAt});

class PasswordDeviceStore {
  constructor({file, namespace, accountId, safeStorage, settings, now = Date.now, fsImpl = fs, platform = process.platform}) {
    this.file = file; this.profile = digest(namespace); this.accountId = accountId; this.safeStorage = safeStorage;
    this.settings = {...settings}; this.now = now; this.fs = fsImpl; this.platform = platform; this.queue = Promise.resolve();
  }
  available() {
    try { return this.safeStorage?.isEncryptionAvailable?.() === true
      && (this.platform !== 'linux' || ['gnome_libsecret', 'kwallet', 'kwallet5', 'kwallet6'].includes(this.safeStorage.getSelectedStorageBackend?.())); }
    catch { return false; }
  }
  owner() {
    const id = this.accountId();
    if (!Number.isSafeInteger(id) || id < 1) throw failure('MOUSE_PASSWORD_ACCOUNT_REQUIRED');
    if (!this.available()) throw failure('MOUSE_PASSWORD_IO');
    return id;
  }
  run(work, guard) {
    const id = this.owner();
    const check = () => { guard(); if (this.owner() !== id) throw failure('MOUSE_PASSWORD_CANCELLED'); };
    const result = (queues.get(this.file) || Promise.resolve()).catch(() => {}).then(async () => { check(); return work(check, id); });
    const tail = result.then(() => {}, () => {}); queues.set(this.file, tail); this.queue = tail;
    void tail.then(() => { if (queues.get(this.file) === tail) queues.delete(this.file); });
    return result;
  }
  async read(id) {
    let handle, bytes, value;
    try {
      handle = await this.fs.open(this.file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
      if (this.platform === 'win32') await require('./mouse-windows-private.cjs').file(handle, this.file, {files: this.fs});
      const stat = await handle.stat();
      if (!stat.isFile() || stat.nlink !== 1 || stat.size < MAGIC.length + 1 || stat.size > MAX_BYTES) throw Error('format');
      bytes = Buffer.alloc(stat.size + 1); let used = 0;
      while (used < bytes.length) { const read = await handle.read(bytes, used, bytes.length - used, null); if (!read.bytesRead) break; used += read.bytesRead; }
      if (used !== stat.size || !bytes.subarray(0, MAGIC.length).equals(MAGIC)) throw Error('format');
      value = JSON.parse(this.safeStorage.decryptString(bytes.subarray(MAGIC.length, used)));
      if (!value || Object.keys(value).length !== 5 || value.schema !== 1 || value.profile !== this.profile || value.accountId !== id
        || !settingsValid(value.settings) || !Array.isArray(value.entries) || value.entries.length > MAX_ENTRIES) throw Error('format');
      const ids = new Set(), keys = new Set();
      for (const row of value.entries) {
        const key = row.origin + '\n' + row.username;
        if (!validCredential(row) || !['save', 'import'].includes(row.mode) || typeof row.id !== 'string' || !/^[a-f0-9-]{36}$/.test(row.id)
          || typeof row.title !== 'string' || row.title.length > 500 || ids.has(row.id) || keys.has(key)
          || !Number.isSafeInteger(row.createdAt) || row.createdAt < 0 || !Number.isSafeInteger(row.updatedAt) || row.updatedAt < row.createdAt) throw Error('format');
        ids.add(row.id); keys.add(key);
      }
      return {value, hash: digest(bytes.subarray(0, used))};
    } catch (error) {
      clearSecrets(value?.entries);
      if (error.code === 'ENOENT') return {value: {schema: 1, profile: this.profile, accountId: id, settings: {...this.settings}, entries: []}, hash: null};
      throw failure('MOUSE_PASSWORD_FORMAT');
    } finally { bytes?.fill(0); await handle?.close().catch(() => {}); }
  }
  async write(value, expected, check) {
    let bytes, encrypted, temporary, handle;
    try {
      check(); const plain = JSON.stringify(value); if (Buffer.byteLength(plain) > MAX_BYTES - 4096) throw failure('MOUSE_PASSWORD_LIMIT');
      encrypted = this.safeStorage.encryptString(plain); bytes = Buffer.concat([MAGIC, encrypted]);
      if (bytes.length > MAX_BYTES) throw failure('MOUSE_PASSWORD_LIMIT');
      await this.fs.mkdir(path.dirname(this.file), {recursive: true, mode: 0o700}); check();
      temporary = this.file + '.' + randomUUID() + '.tmp'; handle = await this.fs.open(temporary, 'wx', 0o600);
      if (this.platform === 'win32') await require('./mouse-windows-private.cjs').file(handle, temporary, {protect: true, files: this.fs});
      await handle.writeFile(bytes); check(); await handle.sync(); await handle.close(); handle = null;
      const current = await this.read(value.accountId); clearSecrets(current.value.entries); check();
      if (current.hash !== expected) throw failure('MOUSE_PASSWORD_CONFLICT');
      await this.fs.rename(temporary, this.file); temporary = null;
      if (this.platform !== 'win32') { let directory; try { directory = await this.fs.open(path.dirname(this.file), constants.O_RDONLY); await directory.sync(); } finally { await directory?.close(); } }
      check(); this.settings = {...value.settings};
    } finally { bytes?.fill(0); encrypted?.fill(0); await handle?.close().catch(() => {}); if (temporary) await this.fs.unlink(temporary).catch(() => {}); }
  }
  loadSettings(guard) {
    return this.run(async (check, id) => { const read = await this.read(id); try { check(); this.settings = {...read.value.settings}; return {...this.settings}; } finally { clearSecrets(read.value.entries); } }, guard);
  }
  upsert(record, guard) {
    return this.run(async (check, id) => {
      if (!validCredential(record)) throw failure('MOUSE_PASSWORD_INPUT');
      const read = await this.read(id);
      try {
        check(); if (!read.value.settings.offerSave) throw failure('MOUSE_PASSWORD_DISABLED');
        let row = read.value.entries.find(item => item.origin === record.origin && item.username === record.username), action;
        if (row) { action = row.password === record.password ? 'unchanged' : 'updated'; row.password = record.password; row.title = cleanTitle(record.title) || row.title; row.mode = 'save'; row.updatedAt = Math.max(row.createdAt, this.now()); }
        else {
          if (read.value.entries.length >= MAX_ENTRIES) throw failure('MOUSE_PASSWORD_LIMIT');
          action = 'saved'; row = {...record, title: cleanTitle(record.title) || record.origin, mode: 'save', id: randomUUID(), createdAt: this.now(), updatedAt: this.now()}; read.value.entries.push(row);
        }
        await this.write(read.value, read.hash, check); return {action, item: metadata(row)};
      } finally { clearSecrets(read.value.entries); }
    }, guard);
  }
  merge(records, guard) {
    return this.run(async (check, id) => {
      if (!Array.isArray(records) || records.length > MAX_ENTRIES) throw failure('MOUSE_PASSWORD_LIMIT');
      const read = await this.read(id);
      try {
        check(); if (!read.value.settings.offerSave) throw failure('MOUSE_PASSWORD_DISABLED');
        const keys = new Map(read.value.entries.map(row => [row.origin + '\n' + row.username, row])); let imported = 0, duplicates = 0, conflicts = 0;
        for (const row of records) {
          if (!validCredential(row)) throw failure('MOUSE_PASSWORD_INPUT');
          const key = row.origin + '\n' + row.username, old = keys.get(key);
          if (old) { if (old.password === row.password) duplicates++; else conflicts++; continue; }
          if (read.value.entries.length >= MAX_ENTRIES) throw failure('MOUSE_PASSWORD_LIMIT');
          const next = {...row, title: cleanTitle(row.title) || row.origin, mode: 'import', id: randomUUID(), createdAt: this.now(), updatedAt: this.now()};
          read.value.entries.push(next); keys.set(key, next); imported++;
        }
        if (imported) await this.write(read.value, read.hash, check); check(); return {imported, duplicates, conflicts};
      } finally { clearSecrets(read.value.entries); }
    }, guard);
  }
  drain(writer, guard) {
    return this.run(async (check, id) => {
      const read = await this.read(id);
      try {
        check(); if (!read.value.entries.length) return;
        // Commit the primary vault before removing anything from this inbox.
        // Replaying after a failed second commit is idempotent by origin/login.
        await writer(read.value.entries); check(); clearSecrets(read.value.entries); read.value.entries = [];
        await this.write(read.value, read.hash, check);
      } finally { clearSecrets(read.value.entries); }
    }, guard);
  }
  setSettings(settings, guard) {
    return this.run(async (check, id) => { const read = await this.read(id); try { check(); read.value.settings = {...settings}; await this.write(read.value, read.hash, check); } finally { clearSecrets(read.value.entries); } }, guard);
  }
}
module.exports = {PasswordDeviceStore};
