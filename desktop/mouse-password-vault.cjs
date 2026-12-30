'use strict';

// Profile-local, main-process vault. Its file replaces the legacy encrypted
// import store atomically; no login, password, capture or key enters sync.
const fs = require('node:fs/promises');
const {constants} = require('node:fs');
const path = require('node:path');
const {randomBytes, randomUUID, createHash, createCipheriv, createDecipheriv, scrypt, hkdfSync, timingSafeEqual} = require('node:crypto');
const {promisify} = require('node:util');
const {origin, cleanTitle, validCredential, clearSecrets: clearCredentialSecrets} = require('./mouse-credentials.cjs');
const {LocalAuth} = require('./mouse-local-auth.cjs');

const MAGIC = Buffer.from('MOUSE-PASSWORD-VAULT-1\n');
const LEGACY_MAGIC = Buffer.from('MOUSE-CREDENTIALS-1\n');
const MAX_BYTES = 48 * 1024 * 1024, MAX_PLAIN_BYTES = 32 * 1024 * 1024, MAX_ENTRIES = 10000;
const GRANT_TTL_MS = 15000;
const DEFAULT_SETTINGS = Object.freeze({offerSave: true, fill: true, lockOnSleep: true, autoLockMinutes: 5});
// OWASP's scrypt minimum; one global async derivation bounds peak KDF memory.
// https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#scrypt
const SCRYPT = Object.freeze({N: 131072, r: 8, p: 1, maxmem: 256 * 1024 * 1024});
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const queues = new Map();
let kdfQueue = Promise.resolve();
const scryptAsync = promisify(scrypt);
const MESSAGES = Object.freeze({
  MOUSE_PASSWORD_INPUT: 'Проверьте введённые данные хранилища.',
  MOUSE_PASSWORD_UNCONFIGURED: 'Хранилище ещё не подготовлено. Откройте раздел «Пароли» в настройках.',
  MOUSE_PASSWORD_EXISTS: 'Хранилище уже настроено. Используйте разблокировку или восстановление.',
  MOUSE_PASSWORD_LOCKED: 'Хранилище заблокировано. Откройте менеджер паролей и разблокируйте его.',
  MOUSE_PASSWORD_AUTH_REQUIRED: 'Для этого пароля нужно новое подтверждение доступа.',
  MOUSE_PASSWORD_AUTH: 'Неверный пароль или повреждённое хранилище. Данные не изменены.',
  MOUSE_PASSWORD_RECOVERY: 'Код восстановления не подходит. Данные не изменены.',
  MOUSE_PASSWORD_ACK_REQUIRED: 'Сохраните код восстановления и подтвердите это в менеджере паролей.',
  MOUSE_PASSWORD_BLOCKED: 'Хранилище недоступно в приватном режиме, при блокировке или смене профиля.',
  MOUSE_PASSWORD_CANCELLED: 'Операция хранилища отменена.',
  MOUSE_IMPORT_CANCELLED: 'Операция хранилища отменена.',
  MOUSE_PASSWORD_FORMAT: 'Файл хранилища повреждён или принадлежит другому профилю. Он не изменён.',
  MOUSE_PASSWORD_IO: 'Не удалось прочитать или сохранить зашифрованное хранилище.',
  MOUSE_PASSWORD_CONFLICT: 'Файл хранилища изменился. Разблокируйте его заново.',
  MOUSE_PASSWORD_LIMIT: 'Хранилище достигло допустимого размера или числа записей.',
  MOUSE_PASSWORD_BUSY: 'Дождитесь завершения текущих операций хранилища.',
  MOUSE_PASSWORD_NOT_FOUND: 'Сохранённый пароль не найден.',
  MOUSE_PASSWORD_DISABLED: 'Эта функция отключена в настройках хранилища.',
  MOUSE_PASSWORD_SYSTEM: 'Системное подтверждение недоступно. Подтвердите доступ паролем.',
  MOUSE_PASSWORD_ACCOUNT_REQUIRED: 'Для сохранения и импорта паролей создайте Mouse ID или войдите в него. Пароли сайтов останутся только на этом устройстве.',
  MOUSE_PASSWORD_ACCOUNT: 'Используйте пароль своего Mouse ID. Прежние записи можно связать с ним после подтверждения старого доступа.',
  MOUSE_PASSWORD_LEGACY: 'Не удалось открыть прежние импортированные пароли. Разблокируйте системную связку ключей; исходный файл не изменён.'
});
function fail(code) { return Object.assign(new Error(MESSAGES[code] || MESSAGES.MOUSE_PASSWORD_IO), {code: Object.hasOwn(MESSAGES, code) ? code : 'MOUSE_PASSWORD_IO'}); }
function normalized(error) {
  if (typeof error?.code === 'string' && error.code.startsWith('MOUSE_LOCAL_AUTH_')) {
    const code = error.code === 'MOUSE_LOCAL_AUTH_CANCELLED' ? 'MOUSE_PASSWORD_CANCELLED' : 'MOUSE_PASSWORD_SYSTEM';
    return fail(code);
  }
  return fail(error?.code);
}
function shape(value, keys) { return value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key)); }
function b64(value, size, maximum = size) {
  if (typeof value !== 'string' || value.length > Math.ceil(maximum * 4 / 3) + 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) throw fail('MOUSE_PASSWORD_FORMAT');
  const bytes = Buffer.from(value, 'base64');
  if (bytes.toString('base64') !== value || bytes.length < size || bytes.length > maximum) { bytes.fill(0); throw fail('MOUSE_PASSWORD_FORMAT'); }
  return bytes;
}
function hash(value) { return createHash('sha256').update(value).digest('hex'); }
function validSettings(value) {
  return shape(value, ['offerSave', 'fill', 'lockOnSleep', 'autoLockMinutes'])
    && ['offerSave', 'fill', 'lockOnSleep'].every(key => typeof value[key] === 'boolean')
    && Number.isInteger(value.autoLockMinutes) && value.autoLockMinutes >= 1 && value.autoLockMinutes <= 30;
}
function validId(id) { return typeof id === 'string' && id.length > 0 && id.length <= 100 && !/[\x00-\x1f\x7f]/.test(id); }
function metadata(row) { const {id, origin, username, title, createdAt, updatedAt} = row; return {id, origin, username, title, createdAt, updatedAt}; }
function clearSecrets(rows) { if (Array.isArray(rows)) clearCredentialSecrets(rows); }
function validateRows(rows, legacy = false) {
  if (!Array.isArray(rows) || rows.length > MAX_ENTRIES) throw fail('MOUSE_PASSWORD_FORMAT');
  const ids = new Set(), keys = new Set();
  for (const row of rows) {
    const key = row?.origin + '\n' + row?.username;
    if (!validCredential(row) || !validId(row.id) || ids.has(row.id) || keys.has(key)
      || typeof row.title !== 'string' || row.title.length > 500
      || !Number.isSafeInteger(row.createdAt) || row.createdAt < 0
      || !legacy && (!Number.isSafeInteger(row.updatedAt) || row.updatedAt < row.createdAt)) throw fail('MOUSE_PASSWORD_FORMAT');
    ids.add(row.id); keys.add(key);
  }
  return rows;
}
function passwordBytes(value) {
  if (typeof value !== 'string' || value.includes('\0') || Buffer.byteLength(value, 'utf8') > 512) throw fail('MOUSE_PASSWORD_INPUT');
  const count = [...value].length;
  if (count < 15 || count > 128) throw fail('MOUSE_PASSWORD_INPUT');
  return Buffer.from(value, 'utf8');
}
async function masterKey(password, salt) {
  const bytes = passwordBytes(password);
  const work = kdfQueue.catch(() => {}).then(() => scryptAsync(bytes, salt, 32, SCRYPT));
  kdfQueue = work.then(() => {}, () => {});
  try { return await work; } finally { bytes.fill(0); }
}
function recoverySecret(code) {
  if (typeof code !== 'string' || code.length > 200) throw fail('MOUSE_PASSWORD_RECOVERY');
  const compact = code.replace(/\s/g, '').toUpperCase();
  if (!/^MOUSE47-(?:[A-F0-9]{8}-){7}[A-F0-9]{8}$/.test(compact)) throw fail('MOUSE_PASSWORD_RECOVERY');
  return Buffer.from(compact.slice(8).replace(/-/g, ''), 'hex');
}
function recoveryKey(code, salt, profile) {
  const bytes = recoverySecret(code);
  try { return Buffer.from(hkdfSync('sha256', bytes, salt, Buffer.from('mouse-vault-recovery-v1:' + profile), 32)); }
  finally { bytes.fill(0); }
}
function seal(key, bytes, aad) {
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(aad));
  const encrypted = Buffer.concat([cipher.update(bytes), cipher.final()]);
  try { return {iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: encrypted.toString('base64')}; }
  finally { encrypted.fill(0); iv.fill(0); }
}
function validBox(box, min = 32, max = 32) {
  if (!shape(box, ['iv', 'tag', 'data'])) throw fail('MOUSE_PASSWORD_FORMAT');
  for (const [value, minimum, maximum] of [[box.iv, 12, 12], [box.tag, 16, 16], [box.data, min, max]]) b64(value, minimum, maximum).fill(0);
}
function openBox(key, box, aad) {
  const iv = b64(box.iv, 12), tag = b64(box.tag, 16), encrypted = b64(box.data, 1, MAX_PLAIN_BYTES);
  let first;
  try {
    const cipher = createDecipheriv('aes-256-gcm', key, iv); cipher.setAAD(Buffer.from(aad)); cipher.setAuthTag(tag);
    first = cipher.update(encrypted); const last = cipher.final();
    try { return Buffer.concat([first, last]); } finally { last.fill(0); }
  } finally { iv.fill(0); tag.fill(0); encrypted.fill(0); first?.fill(0); }
}
function wrapAAD(doc, purpose) { return JSON.stringify(['MousePasswordVault', 1, doc.profile, doc.id, purpose]); }
function payloadAAD(doc) { return JSON.stringify(['MousePasswordVaultPayload', 1, doc.profile, doc.id, doc.master, doc.recovery, doc.system, ...(doc.accountId === undefined ? [] : [doc.accountId])]); }
function validAccountId(value) { return Number.isSafeInteger(value) && value >= 1 && value <= 999999999999999; }
function validateEnvelope(doc, profile, accountId) {
  if (!shape(doc, ['schema', 'id', 'profile', 'master', 'recovery', 'system', 'payload', ...(doc?.accountId === undefined ? [] : ['accountId'])]) || doc.schema !== 1
    || doc.accountId !== undefined && (!validAccountId(doc.accountId) || doc.accountId !== accountId)
    || !UUID.test(doc.id) || doc.profile !== profile
    || !shape(doc.master, ['kdf', 'N', 'r', 'p', 'salt', 'box']) || doc.master.kdf !== 'scrypt'
    || doc.master.N !== SCRYPT.N || doc.master.r !== SCRYPT.r || doc.master.p !== SCRYPT.p
    || !shape(doc.recovery, ['kdf', 'salt', 'box']) || doc.recovery.kdf !== 'hkdf-sha256'
    || !(doc.system === null || shape(doc.system, ['keyId']) && UUID.test(doc.system.keyId))) throw fail('MOUSE_PASSWORD_FORMAT');
  b64(doc.master.salt, 32).fill(0); b64(doc.recovery.salt, 32).fill(0);
  validBox(doc.master.box); validBox(doc.recovery.box); validBox(doc.payload, 1, MAX_PLAIN_BYTES);
  return doc;
}
function decodeData(doc, key) {
  let bytes, value;
  try {
    bytes = openBox(key, doc.payload, payloadAAD(doc));
    if (bytes.length > MAX_PLAIN_BYTES) throw fail('MOUSE_PASSWORD_LIMIT');
    value = JSON.parse(bytes.toString('utf8'));
    if (!shape(value, ['schema', 'settings', 'recoveryAcknowledged', 'entries']) || value.schema !== 1
      || !validSettings(value.settings) || typeof value.recoveryAcknowledged !== 'boolean') throw fail('MOUSE_PASSWORD_FORMAT');
    validateRows(value.entries); return value;
  } catch { clearSecrets(value?.entries); throw fail('MOUSE_PASSWORD_FORMAT'); }
  finally { bytes?.fill(0); }
}
function encodeData(doc, key, value) {
  const bytes = Buffer.from(JSON.stringify(value));
  try { if (bytes.length > MAX_PLAIN_BYTES) throw fail('MOUSE_PASSWORD_LIMIT'); doc.payload = seal(key, bytes, payloadAAD(doc)); }
  finally { bytes.fill(0); }
}

class PasswordVault {
  #file; #safeStorage; #profile; #fs; #auth; #isAllowed; #now; #setTimer; #clearTimer; #onChange; #accountId; #accountBound = false;
  #deviceStore = null;
  #generation = 0; #pending = 0; #queue = Promise.resolve(); #key = null; #vaultId = null; #grant = null; #timer = null; #expiresAt = 0;
  #initialized = false; #configured = false; #legacy = false; #disposed = false; #count = 0; #ack = false;
  #settings = {...DEFAULT_SETTINGS}; #system = null; #systemStatus = {available: false, touchIdAvailable: false, reason: 'MOUSE_LOCAL_AUTH_UNAVAILABLE'};
  constructor({file, legacyFile, safeStorage, localAuth, namespace = path.dirname(file || ''), accountId = null, isAllowed = () => true,
    onChange = () => {}, now = Date.now, fsImpl = fs, setTimer = setTimeout, clearTimer = clearTimeout, deviceSave = false} = {}) {
    if (typeof file !== 'string' || !path.isAbsolute(file) || file.includes('\0') || !namespace || typeof namespace !== 'string'
      || legacyFile && path.resolve(legacyFile) !== path.resolve(file) || accountId !== null && !validAccountId(accountId)) throw fail('MOUSE_PASSWORD_INPUT');
    this.#accountId = accountId;
    this.#file = path.resolve(file); this.#profile = hash(namespace); this.#safeStorage = safeStorage;
    this.#fs = fsImpl; this.#isAllowed = isAllowed; this.#now = now; this.#onChange = onChange; this.#setTimer = setTimer; this.#clearTimer = clearTimer;
    this.#auth = localAuth || new LocalAuth({namespace, isAllowed});
    if (deviceSave) this.#deviceStore = new (require('./mouse-password-device-store.cjs').PasswordDeviceStore)({
      file: this.#file + '.pending', namespace, accountId: () => this.#accountId, safeStorage,
      settings: DEFAULT_SETTINGS, now, fsImpl});
  }
  // Only the verified, native profile-adoption path may claim a guest vault.
  // Neither its physical file nor the Chromium/storage namespace changes.
  adoptAccountId(accountId) {
    if (!validAccountId(accountId) || this.#accountId !== null && this.#accountId !== accountId) throw fail('MOUSE_PASSWORD_ACCOUNT');
    if (this.#accountId !== accountId) { this.lock('account-adopted'); this.#accountId = accountId; this.#initialized = false; }
  }
  #guard(ticket) {
    if (this.#disposed || ticket !== this.#generation) throw fail('MOUSE_PASSWORD_CANCELLED');
    if (!this.#isAllowed()) { this.lock('blocked'); throw fail('MOUSE_PASSWORD_BLOCKED'); }
  }
  #unlocked(ticket, acknowledgement = false) {
    this.#guard(ticket);
    if (!this.#configured) throw fail('MOUSE_PASSWORD_UNCONFIGURED');
    if (this.#key && this.#now() >= this.#expiresAt) this.lock('expired');
    if (!this.#key) throw fail('MOUSE_PASSWORD_LOCKED');
    if (acknowledgement && !this.#ack) throw fail('MOUSE_PASSWORD_ACK_REQUIRED');
  }
  #run(work) {
    const ticket = this.#generation;
    if (this.#pending >= 16) return Promise.reject(fail('MOUSE_PASSWORD_BUSY'));
    this.#pending++;
    const previous = queues.get(this.#file) || Promise.resolve();
    const task = previous.catch(() => {}).then(async () => { this.#guard(ticket); const value = await work(ticket); this.#guard(ticket); return value; })
      .catch(error => { throw normalized(error); }).finally(() => { this.#pending--; });
    const tail = task.then(() => {}, () => {}); queues.set(this.#file, tail); this.#queue = tail;
    void tail.then(() => { if (queues.get(this.#file) === tail) queues.delete(this.#file); });
    return task;
  }
  #notify() { try { this.#onChange(this.state()); } catch {} }
  state() {
    if (this.#key && (this.#now() >= this.#expiresAt || !this.#isAllowed())) this.lock('expired');
    const available = !this.#disposed && this.#isAllowed();
    return {available, configured: this.#configured, legacy: this.#legacy, unlocked: available && !!this.#key,
      accountId: this.#accountId, accountBound: this.#accountBound,
      saveWithoutUnlock: available && this.#accountId !== null && !!this.#deviceStore?.available(),
      revealSession: !!this.#deviceStore,
      migrationRequired: this.#accountId !== null && (this.#configured || this.#legacy) && !this.#accountBound,
      count: available && this.#key ? this.#count : 0, recoveryAcknowledged: this.#ack,
      settings: {...this.#settings}, expiresAt: available && this.#key ? this.#expiresAt : null,
      systemAvailable: available && this.#systemStatus.available === true,
      touchIdAvailable: available && this.#systemStatus.touchIdAvailable === true,
      systemEnabled: !!this.#system, systemReason: this.#systemStatus.reason || '',
      reason: available ? '' : MESSAGES.MOUSE_PASSWORD_BLOCKED};
  }
  async status() {
    if (!this.#isAllowed() || this.#disposed) return this.state();
    if (!this.#initialized) await this.init();
    return this.state();
  }
  init() {
    return this.#run(async ticket => {
      const read = await this.#read(); this.#guard(ticket);
      read.legacyBytes?.fill(0);
      this.#configured = read.kind === 'vault'; this.#legacy = read.kind === 'legacy'; this.#system = read.doc?.system || null;
      this.#accountBound = this.#accountId !== null && read.doc?.accountId === this.#accountId;
      this.#systemStatus = await this.#auth.status(); this.#guard(ticket);
      if (this.#deviceStore && this.#accountId !== null && this.#deviceStore.available()) {
        this.#settings = await this.#deviceStore.loadSettings(() => this.#guard(ticket)); this.#guard(ticket);
      }
      this.#initialized = true; return this.state();
    });
  }
  lock(_reason = 'user') {
    this.#generation++;
    this.#key?.fill(0); this.#key = null; this.#vaultId = null; this.#grant = null; this.#expiresAt = 0; this.#count = 0;
    if (this.#timer !== null) this.#clearTimer(this.#timer); this.#timer = null;
    this.#auth.cancel?.(); this.#notify(); return this.state();
  }
  #adopt(doc, key, data) {
    const copy = Buffer.from(key);
    this.#key?.fill(0); this.#key = copy; this.#vaultId = doc.id; this.#grant = null;
    this.#configured = true; this.#legacy = false; this.#initialized = true; this.#system = doc.system;
    this.#accountBound = this.#accountId !== null && doc.accountId === this.#accountId;
    this.#count = data.entries.length; this.#settings = {...data.settings}; this.#ack = data.recoveryAcknowledged;
    this.#expiresAt = this.#now() + data.settings.autoLockMinutes * 60000;
    if (this.#timer !== null) this.#clearTimer(this.#timer);
    this.#timer = this.#setTimer(() => this.lock('expired'), data.settings.autoLockMinutes * 60000); this.#timer?.unref?.();
  }
  async #read() {
    let handle, bytes;
    try {
      handle = await this.#fs.open(this.#file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
      if (process.platform === 'win32') await require('./mouse-windows-private.cjs').file(handle, this.#file, {files: this.#fs});
      const stat = await handle.stat(); if (!stat.isFile() || stat.size > MAX_BYTES || stat.size < 1) throw fail('MOUSE_PASSWORD_FORMAT');
      bytes = Buffer.alloc(stat.size + 1); let used = 0;
      while (used < bytes.length) { const result = await handle.read(bytes, used, bytes.length - used, null); if (!result.bytesRead) break; used += result.bytesRead; }
      if (used !== stat.size) throw fail('MOUSE_PASSWORD_FORMAT');
      const content = bytes.subarray(0, used), digest = hash(content);
      if (content.subarray(0, LEGACY_MAGIC.length).equals(LEGACY_MAGIC)) return {kind: 'legacy', hash: digest, legacyBytes: Buffer.from(content.subarray(LEGACY_MAGIC.length))};
      if (!content.subarray(0, MAGIC.length).equals(MAGIC)) throw fail('MOUSE_PASSWORD_FORMAT');
      let doc; try { doc = JSON.parse(content.subarray(MAGIC.length).toString('utf8')); } catch { throw fail('MOUSE_PASSWORD_FORMAT'); }
      return {kind: 'vault', hash: digest, doc: validateEnvelope(doc, this.#profile, this.#accountId)};
    } catch (error) { if (error.code === 'ENOENT') return {kind: 'missing', hash: null}; throw normalized(error); }
    finally { bytes?.fill(0); await handle?.close().catch(() => {}); }
  }
  async #write(doc, expected, ticket, extraGuard = () => {}) {
    this.#guard(ticket); extraGuard();
    const bytes = Buffer.concat([MAGIC, Buffer.from(JSON.stringify(doc))]);
    let temporary, handle;
    try {
      if (bytes.length > MAX_BYTES) throw fail('MOUSE_PASSWORD_LIMIT');
      await this.#fs.mkdir(path.dirname(this.#file), {recursive: true, mode: 0o700}); this.#guard(ticket); extraGuard();
      temporary = this.#file + '.' + randomUUID() + '.tmp';
      handle = await this.#fs.open(temporary, 'wx', 0o600); this.#guard(ticket); extraGuard();
      if (process.platform === 'win32') await require('./mouse-windows-private.cjs').file(handle, temporary, {protect: true, files: this.#fs});
      await handle.writeFile(bytes); this.#guard(ticket); extraGuard();
      await handle.sync(); this.#guard(ticket); extraGuard(); await handle.close(); handle = null;
      const current = await this.#read(); current.legacyBytes?.fill(0); this.#guard(ticket); extraGuard();
      if (current.hash !== expected) throw fail('MOUSE_PASSWORD_CONFLICT');
      await this.#fs.rename(temporary, this.#file); temporary = null;
      // Flush file contents before atomic publication. Node cannot fsync a
      // Windows directory; verify its ordinary path without pretending it can.
      if (process.platform === 'win32') {
        const directory = await this.#fs.lstat(path.dirname(this.#file));
        if (!directory.isDirectory() || directory.isSymbolicLink()) throw fail('MOUSE_PASSWORD_FORMAT');
      } else {
        let directory;
        try { directory = await this.#fs.open(path.dirname(this.#file), constants.O_RDONLY); await directory.sync(); }
        finally { await directory?.close().catch(() => {}); }
      }
      this.#guard(ticket); extraGuard(); this.#grant = null;
    } finally { bytes.fill(0); await handle?.close().catch(() => {}); if (temporary) await this.#fs.unlink(temporary).catch(() => {}); }
  }
  async #loaded(ticket, acknowledgement = false) {
    this.#unlocked(ticket, acknowledgement);
    const read = await this.#read(); this.#unlocked(ticket, acknowledgement);
    if (read.kind !== 'vault' || read.doc.id !== this.#vaultId) { read.legacyBytes?.fill(0); this.lock('changed'); throw fail('MOUSE_PASSWORD_CONFLICT'); }
    let data;
    try { data = decodeData(read.doc, this.#key); }
    catch (error) { this.lock('changed'); throw error; }
    return {...read, data};
  }
  async #mergeDeviceSaves(ticket) {
    if (!this.#deviceStore || this.#accountId === null || !this.#accountBound || !this.#key) return;
    await this.#deviceStore.drain(async entries => {
      const read = await this.#loaded(ticket, true);
      try {
        for (const item of entries) {
          const old = read.data.entries.find(row => row.origin === item.origin && row.username === item.username);
          if (old) {
            if (item.mode === 'save' && old.password !== item.password) {
              old.password = item.password; old.title = item.title; old.updatedAt = Math.max(old.createdAt, item.updatedAt);
            }
          } else {
            if (read.data.entries.length >= MAX_ENTRIES) throw fail('MOUSE_PASSWORD_LIMIT');
            const {mode: _mode, ...row} = item; read.data.entries.push({...row});
          }
        }
        encodeData(read.doc, this.#key, read.data); await this.#write(read.doc, read.hash, ticket); this.#guard(ticket);
        this.#count = read.data.entries.length;
      } finally { clearSecrets(read.data.entries); }
    }, () => this.#guard(ticket));
  }
  async #authenticated(read, auth, ticket) {
    if (read.kind !== 'vault') throw fail('MOUSE_PASSWORD_UNCONFIGURED');
    this.#guard(ticket);
    let wrapping, key, salt;
    try {
      if (auth?.method === 'system') {
        if (auth.password !== undefined || !read.doc.system) throw fail('MOUSE_PASSWORD_SYSTEM');
        wrapping = await this.#auth.get(read.doc.system.keyId); this.#guard(ticket);
        if (!Buffer.isBuffer(wrapping) || wrapping.length !== 32) throw fail('MOUSE_PASSWORD_SYSTEM');
      } else {
        if (auth?.method !== undefined && !['master', 'password'].includes(auth.method)) throw fail('MOUSE_PASSWORD_INPUT');
        salt = b64(read.doc.master.salt, 32);
        const password = read.doc.accountId !== undefined && typeof auth?.password === 'string' ? auth.password.normalize('NFC') : auth?.password;
        wrapping = await masterKey(password, salt); this.#guard(ticket);
      }
      try { key = openBox(wrapping, read.doc.master.box, wrapAAD(read.doc, 'master')); }
      catch { throw fail('MOUSE_PASSWORD_AUTH'); }
      if (key.length !== 32) throw fail('MOUSE_PASSWORD_AUTH');
      const data = decodeData(read.doc, key);
      return {key, wrapping, data};
    } catch (error) { key?.fill(0); wrapping?.fill(0); throw error; }
    finally { salt?.fill(0); }
  }
  #newRecovery(doc, key) {
    const secret = randomBytes(32), salt = randomBytes(32);
    const recoveryCode = 'MOUSE47-' + secret.toString('hex').toUpperCase().match(/.{8}/g).join('-');
    let wrapping;
    try {
      wrapping = recoveryKey(recoveryCode, salt, doc.profile);
      doc.recovery = {kdf: 'hkdf-sha256', salt: salt.toString('base64'), box: seal(wrapping, key, wrapAAD(doc, 'recovery'))};
      return recoveryCode;
    } finally { secret.fill(0); salt.fill(0); wrapping?.fill(0); }
  }
  async #newEnvelope(password, data, ticket, id = randomUUID(), accountId = null) {
    const salt = randomBytes(32), key = randomBytes(32); let wrapping;
    try {
      wrapping = await masterKey(password, salt); this.#guard(ticket);
      const doc = {schema: 1, id, profile: this.#profile, master: null, recovery: null, system: null, payload: null};
      doc.master = {kdf: 'scrypt', N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, salt: salt.toString('base64'), box: seal(wrapping, key, wrapAAD(doc, 'master'))};
      if (accountId !== null) doc.accountId = accountId;
      data.recoveryAcknowledged = accountId !== null;
      const recoveryCode = this.#newRecovery(doc, key); encodeData(doc, key, data);
      return {doc, key, recoveryCode};
    } catch (error) { key.fill(0); throw error; }
    finally { salt.fill(0); wrapping?.fill(0); }
  }
  configure({password} = {}) {
    return this.#run(async ticket => {
      if (this.#accountId !== null) throw fail('MOUSE_PASSWORD_ACCOUNT');
      const read = await this.#read(); this.#guard(ticket);
      let rows = [], created;
      try {
        if (read.kind === 'vault') throw fail('MOUSE_PASSWORD_EXISTS');
        if (read.kind === 'legacy') {
          try {
            if (!this.#safeStorage?.isEncryptionAvailable?.()) throw Error();
            const old = JSON.parse(this.#safeStorage.decryptString(read.legacyBytes));
            if (old?.schema !== 1) throw Error();
            rows = old.entries; validateRows(rows, true);
            for (const row of rows) row.updatedAt = row.createdAt;
          } catch { throw fail('MOUSE_PASSWORD_LEGACY'); }
        }
        this.#guard(ticket);
        const data = {schema: 1, settings: {...DEFAULT_SETTINGS}, recoveryAcknowledged: false, entries: rows};
        created = await this.#newEnvelope(password, data, ticket); this.#guard(ticket);
        await this.#write(created.doc, read.hash, ticket); this.#guard(ticket);
        this.#adopt(created.doc, created.key, data); this.#notify();
        return {state: this.state(), recoveryCode: created.recoveryCode};
      } finally { read.legacyBytes?.fill(0); clearSecrets(rows); created?.key.fill(0); }
    });
  }
  /** Native callers supply a freshly server-verified Mouse ID password.
   * An existing vault still requires its old password, existing recovery code
   * or genuine OS auth. Recovery never creates another password or code.
   * The account binding is authenticated as part of the encrypted payload. */
  configureAccount({accountId, password, auth} = {}) {
    return this.#run(async ticket => {
      if (!validAccountId(accountId) || accountId !== this.#accountId) throw fail('MOUSE_PASSWORD_ACCOUNT');
      const normalizedPassword = typeof password === 'string' ? password.normalize('NFC') : password;
      passwordBytes(normalizedPassword).fill(0);
      const read = await this.#read(); this.#guard(ticket);
      let unlocked, rows = [], data, created, salt, wrapping, previousSystem, recoverySalt, recoveryWrapping;
      try {
        if (auth?.recoveryCode !== undefined && (read.kind !== 'vault' || auth.method !== undefined || auth.password !== undefined)) throw fail('MOUSE_PASSWORD_RECOVERY');
        if (read.kind === 'vault') {
          if (auth?.recoveryCode !== undefined) {
            recoverySalt = b64(read.doc.recovery.salt, 32); recoveryWrapping = recoveryKey(auth.recoveryCode, recoverySalt, this.#profile);
            let recoveredKey;
            try {
              try { recoveredKey = openBox(recoveryWrapping, read.doc.recovery.box, wrapAAD(read.doc, 'recovery')); }
              catch { throw fail('MOUSE_PASSWORD_RECOVERY'); }
              if (recoveredKey.length !== 32) throw fail('MOUSE_PASSWORD_RECOVERY');
              unlocked = {key: recoveredKey, data: decodeData(read.doc, recoveredKey)};
            } catch (error) { recoveredKey?.fill(0); throw error; }
          } else unlocked = await this.#authenticated(read, auth || {password: normalizedPassword}, ticket);
          this.#guard(ticket);
          data = unlocked.data;
          if (read.doc.accountId === accountId && auth === undefined) {
            this.#adopt(read.doc, unlocked.key, data); this.#notify(); return {state: this.state()};
          }
          // Preserve the data key, IDs, entries and settings. Re-encrypting the
          // payload authenticates the new wrapper and account binding together.
          salt = randomBytes(32); wrapping = await masterKey(normalizedPassword, salt); this.#guard(ticket);
          previousSystem = read.doc.system;
          read.doc.accountId = accountId; read.doc.system = null;
          read.doc.master = {kdf: 'scrypt', N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, salt: salt.toString('base64'), box: seal(wrapping, unlocked.key, wrapAAD(read.doc, 'master'))};
          data.recoveryAcknowledged = true; encodeData(read.doc, unlocked.key, data);
          await this.#write(read.doc, read.hash, ticket); this.#guard(ticket); this.#adopt(read.doc, unlocked.key, data);
        } else {
          if (read.kind === 'legacy') {
            try {
              if (!this.#safeStorage?.isEncryptionAvailable?.()) throw Error();
              const old = JSON.parse(this.#safeStorage.decryptString(read.legacyBytes));
              if (old?.schema !== 1) throw Error();
              rows = old.entries; validateRows(rows, true); for (const row of rows) row.updatedAt = row.createdAt;
            } catch { throw fail('MOUSE_PASSWORD_LEGACY'); }
          }
          data = {schema: 1, settings: {...DEFAULT_SETTINGS}, recoveryAcknowledged: true, entries: rows};
          created = await this.#newEnvelope(normalizedPassword, data, ticket, randomUUID(), accountId); this.#guard(ticket);
          await this.#write(created.doc, read.hash, ticket); this.#guard(ticket); this.#adopt(created.doc, created.key, data);
        }
        this.#notify();
        if (previousSystem) { try { await this.#auth.remove(previousSystem.keyId); } catch {} }
        this.#guard(ticket); return {state: this.state()};
      } finally {
        read.legacyBytes?.fill(0); clearSecrets(data?.entries); clearSecrets(rows);
        unlocked?.key.fill(0); unlocked?.wrapping?.fill(0); created?.key.fill(0); salt?.fill(0); wrapping?.fill(0); recoverySalt?.fill(0); recoveryWrapping?.fill(0);
      }
    });
  }
  resumeLogin(source, current) {
    return this.#run(async ticket => {
      const read = await this.#read(); this.#guard(ticket);
      if (!current() || !this.#accountId || source.#file !== this.#file || !source.#accountBound ||
          source.#accountId !== this.#accountId || !source.#key || source.#expiresAt <= this.#now() ||
          read.kind !== 'vault' || read.doc.accountId !== this.#accountId || read.doc.id !== source.#vaultId) return;
      const data = decodeData(read.doc, source.#key);
      try { this.#adopt(read.doc, source.#key, data); await this.#mergeDeviceSaves(ticket); this.#guard(ticket); this.#notify(); }
      finally { clearSecrets(data.entries); }
    });
  }
  unlock(auth = {}) {
    return this.#run(async ticket => {
      const read = await this.#read(); this.#guard(ticket); let unlocked;
      try { unlocked = await this.#authenticated(read, auth, ticket); this.#guard(ticket); this.#adopt(read.doc, unlocked.key, unlocked.data); await this.#mergeDeviceSaves(ticket); this.#notify(); return this.state(); }
      finally { read.legacyBytes?.fill(0); unlocked?.key.fill(0); unlocked?.wrapping.fill(0); clearSecrets(unlocked?.data.entries); }
    });
  }
  acknowledgeRecovery({recoveryCode} = {}) {
    return this.#run(async ticket => {
      const read = await this.#loaded(ticket); let wrapping, key, salt;
      try {
        salt = b64(read.doc.recovery.salt, 32); wrapping = recoveryKey(recoveryCode, salt, this.#profile);
        try { key = openBox(wrapping, read.doc.recovery.box, wrapAAD(read.doc, 'recovery')); }
        catch { throw fail('MOUSE_PASSWORD_RECOVERY'); }
        if (key.length !== 32 || !timingSafeEqual(key, this.#key)) throw fail('MOUSE_PASSWORD_RECOVERY');
        read.data.recoveryAcknowledged = true; encodeData(read.doc, this.#key, read.data);
        await this.#write(read.doc, read.hash, ticket); this.#guard(ticket); this.#ack = true; this.#notify(); return this.state();
      } finally { clearSecrets(read.data.entries); wrapping?.fill(0); key?.fill(0); salt?.fill(0); }
    });
  }
  list({query = '', offset = 0} = {}) {
    return this.#run(async ticket => {
      await this.#mergeDeviceSaves(ticket);
      const read = await this.#loaded(ticket);
      try {
        const q = String(query).slice(0, 500).toLocaleLowerCase();
        const matched = read.data.entries.filter(row => !q || [row.origin, row.username, row.title].join(' ').toLocaleLowerCase().includes(q));
        const start = Math.max(0, Math.min(matched.length, Math.floor(Number(offset) || 0)));
        return {available: true, reason: '', total: matched.length, offset: start, items: matched.slice(start, start + 100).map(metadata)};
      } finally { clearSecrets(read.data.entries); }
    });
  }
  upsert(record) {
    return this.#run(async ticket => {
      if (!validCredential(record)) throw fail('MOUSE_PASSWORD_INPUT');
      if (this.#deviceStore && this.#accountId !== null) {
        const saved = await this.#deviceStore.upsert(record, () => this.#guard(ticket)); this.#guard(ticket); this.#notify(); return saved;
      }
      const read = await this.#loaded(ticket, true);
      try {
        if (!read.data.settings.offerSave) throw fail('MOUSE_PASSWORD_DISABLED');
        let row = read.data.entries.find(item => item.origin === record.origin && item.username === record.username), action;
        if (row) {
          action = row.password === record.password ? 'unchanged' : 'updated';
          if (action === 'unchanged') return {action, item: metadata(row)};
          row.password = record.password; row.title = cleanTitle(record.title) || row.title; row.updatedAt = Math.max(row.createdAt, this.#now());
        } else {
          if (read.data.entries.length >= MAX_ENTRIES) throw fail('MOUSE_PASSWORD_LIMIT');
          action = 'saved'; row = {id: randomUUID(), origin: record.origin, username: record.username, password: record.password,
            title: cleanTitle(record.title) || record.origin, createdAt: this.#now(), updatedAt: this.#now()}; read.data.entries.push(row);
        }
        encodeData(read.doc, this.#key, read.data); await this.#write(read.doc, read.hash, ticket); this.#guard(ticket);
        this.#count = read.data.entries.length; this.#notify(); return {action, item: metadata(row)};
      } finally { clearSecrets(read.data.entries); }
    });
  }
  merge(records, externalGuard = () => {}) {
    return this.#run(async ticket => {
      if (!Array.isArray(records) || records.length > MAX_ENTRIES) throw fail('MOUSE_PASSWORD_LIMIT');
      await this.#mergeDeviceSaves(ticket);
      externalGuard(); const read = await this.#loaded(ticket, true);
      try {
        externalGuard();
        if (!read.data.settings.offerSave) throw fail('MOUSE_PASSWORD_DISABLED');
        const keys = new Map(read.data.entries.map(row => [row.origin + '\n' + row.username, row])); let imported = 0, duplicates = 0, conflicts = 0;
        for (const item of records) {
          if (!validCredential(item)) throw fail('MOUSE_PASSWORD_INPUT');
          const lookup = item.origin + '\n' + item.username, old = keys.get(lookup);
          if (old) { if (old.password === item.password) duplicates++; else conflicts++; continue; }
          if (read.data.entries.length >= MAX_ENTRIES) throw fail('MOUSE_PASSWORD_LIMIT');
          const row = {id: randomUUID(), origin: item.origin, username: item.username, password: item.password,
            title: cleanTitle(item.title) || item.origin, createdAt: this.#now(), updatedAt: this.#now()};
          read.data.entries.push(row); keys.set(lookup, row); imported++;
        }
        if (imported) { encodeData(read.doc, this.#key, read.data); await this.#write(read.doc, read.hash, ticket, externalGuard); }
        this.#guard(ticket); externalGuard(); this.#count = read.data.entries.length; this.#notify(); return {imported, duplicates, conflicts};
      } finally { clearSecrets(read.data.entries); }
    });
  }
  remove(id, externalGuard = () => {}) {
    return this.#run(async ticket => {
      const grant = this.#grant; this.#grant = null;
      if (!grant || grant.generation !== ticket || grant.id !== id || grant.purpose !== 'remove' || grant.expiresAt <= this.#now()) throw fail('MOUSE_PASSWORD_AUTH_REQUIRED');
      const currentGrant = () => { this.#guard(ticket); externalGuard(); if (grant.expiresAt <= this.#now()) throw fail('MOUSE_PASSWORD_AUTH_REQUIRED'); };
      currentGrant(); const read = await this.#loaded(ticket, true);
      try {
        currentGrant();
        if (read.hash !== grant.hash) throw fail('MOUSE_PASSWORD_AUTH_REQUIRED');
        const at = read.data.entries.findIndex(row => row.id === id); if (at < 0) return false;
        read.data.entries[at].password = ''; read.data.entries.splice(at, 1);
        encodeData(read.doc, this.#key, read.data); await this.#write(read.doc, read.hash, ticket, currentGrant); currentGrant();
        this.#count = read.data.entries.length; this.#notify(); return true;
      } finally { clearSecrets(read.data.entries); }
    });
  }
  authorize(auth = {}) {
    return this.#run(async ticket => {
      this.#grant = null;
      if (!validId(auth.id) || !['fill', 'reveal', 'copy', 'remove'].includes(auth.purpose)
        || auth.purpose === 'fill' && (!auth.origin || origin(auth.origin) !== auth.origin)) throw fail('MOUSE_PASSWORD_INPUT');
      if (this.#deviceStore && auth.password === undefined && auth.method === undefined) {
        // One explicit key entry opens the manager. Row actions retain their
        // origin/purpose/expiry-bound grants without asking for that key again.
        await this.#mergeDeviceSaves(ticket);
        const read = await this.#loaded(ticket, true);
        try {
          const row = read.data.entries.find(item => item.id === auth.id);
          if (!row) throw fail('MOUSE_PASSWORD_NOT_FOUND');
          if (auth.purpose === 'fill' && (auth.origin !== row.origin || !read.data.settings.fill)) throw fail('MOUSE_PASSWORD_DISABLED');
          this.#grant = {id: row.id, purpose: auth.purpose, origin: auth.purpose === 'fill' ? row.origin : null,
            hash: read.hash, generation: ticket, expiresAt: Math.min(this.#expiresAt, this.#now() + GRANT_TTL_MS)};
          return {authorized: true, expiresAt: this.#grant.expiresAt};
        } finally { clearSecrets(read.data.entries); }
      }
      const read = await this.#read(); this.#guard(ticket); let unlocked;
      try {
        unlocked = await this.#authenticated(read, auth, ticket); this.#guard(ticket);
        if (!unlocked.data.recoveryAcknowledged) throw fail('MOUSE_PASSWORD_ACK_REQUIRED');
        const row = unlocked.data.entries.find(item => item.id === auth.id);
        if (!row) throw fail('MOUSE_PASSWORD_NOT_FOUND');
        if (auth.purpose === 'fill' && (auth.origin !== row.origin || !unlocked.data.settings.fill)) throw fail('MOUSE_PASSWORD_DISABLED');
        this.#adopt(read.doc, unlocked.key, unlocked.data);
        this.#grant = {id: row.id, purpose: auth.purpose, origin: auth.purpose === 'fill' ? row.origin : null,
          hash: read.hash, generation: ticket, expiresAt: Math.min(this.#expiresAt, this.#now() + GRANT_TTL_MS)};
        this.#notify(); return {authorized: true, expiresAt: this.#grant?.expiresAt || null};
      } finally { read.legacyBytes?.fill(0); unlocked?.key.fill(0); unlocked?.wrapping.fill(0); clearSecrets(unlocked?.data.entries); }
    });
  }
  #withCredential(id, purpose, requestedOrigin, writer, externalGuard = () => {}) {
    return this.#run(async ticket => {
      const grant = this.#grant; this.#grant = null;
      if (!grant || grant.generation !== ticket || grant.id !== id || grant.purpose !== purpose || grant.expiresAt <= this.#now()
        || purpose === 'fill' && grant.origin !== requestedOrigin) throw fail('MOUSE_PASSWORD_AUTH_REQUIRED');
      externalGuard(); const read = await this.#loaded(ticket, true);
      try {
        externalGuard();
        if (read.hash !== grant.hash || grant.expiresAt <= this.#now()) throw fail('MOUSE_PASSWORD_AUTH_REQUIRED');
        const row = read.data.entries.find(item => item.id === id);
        if (!row) throw fail('MOUSE_PASSWORD_NOT_FOUND');
        if (purpose === 'fill' && (row.origin !== requestedOrigin || !read.data.settings.fill)) throw fail('MOUSE_PASSWORD_DISABLED');
        this.#guard(ticket); externalGuard();
        const credential = {origin: row.origin, username: row.username, password: row.password};
        try {
          const value = await writer(credential); this.#guard(ticket); externalGuard();
          if (grant.expiresAt <= this.#now()) throw fail('MOUSE_PASSWORD_AUTH_REQUIRED');
          return value;
        }
        finally { credential.password = ''; }
      } finally { clearSecrets(read.data.entries); }
    });
  }
  fill({id, origin: requestedOrigin} = {}, writer) {
    if (typeof writer !== 'function' || origin(requestedOrigin) !== requestedOrigin) return Promise.reject(fail('MOUSE_PASSWORD_INPUT'));
    return this.#withCredential(id, 'fill', requestedOrigin, async credential => { await writer(credential); return {filled: true, id, origin: requestedOrigin}; });
  }
  reveal(id) { return this.#withCredential(id, 'reveal', null, credential => credential.password); }
  withPassword(id, writer, externalGuard) {
    if (typeof writer !== 'function') return Promise.reject(fail('MOUSE_PASSWORD_INPUT'));
    return this.#withCredential(id, 'copy', null, credential => writer(credential.password), externalGuard);
  }
  setSettings(changes) {
    return this.#run(async ticket => {
      if (!changes || typeof changes !== 'object' || Array.isArray(changes) || Object.keys(changes).some(key => !Object.hasOwn(DEFAULT_SETTINGS, key))) throw fail('MOUSE_PASSWORD_INPUT');
      const read = await this.#loaded(ticket);
      try {
        const next = {...read.data.settings, ...changes}; if (!validSettings(next)) throw fail('MOUSE_PASSWORD_INPUT');
        read.data.settings = next; encodeData(read.doc, this.#key, read.data); await this.#write(read.doc, read.hash, ticket); this.#guard(ticket);
        if (this.#deviceStore && this.#accountId !== null) await this.#deviceStore.setSettings(next, () => this.#guard(ticket));
        this.#adopt(read.doc, this.#key, read.data); this.#notify(); return this.state();
      } finally { clearSecrets(read.data.entries); }
    });
  }
  changePassword({password, newPassword} = {}) {
    return this.#replace({password}, newPassword);
  }
  recover({recoveryCode, password} = {}) { return this.#replace({recoveryCode}, password); }
  #replace(auth, newPassword) {
    return this.#run(async ticket => {
      const read = await this.#read(); this.#guard(ticket);
      if (read.kind !== 'vault') { read.legacyBytes?.fill(0); throw fail('MOUSE_PASSWORD_UNCONFIGURED'); }
      if (read.doc.accountId !== undefined) throw fail('MOUSE_PASSWORD_ACCOUNT');
      let unlocked, data, recoveryWrapping, recoverySalt, previousKey, created;
      try {
        if (auth.recoveryCode !== undefined) {
          recoverySalt = b64(read.doc.recovery.salt, 32); recoveryWrapping = recoveryKey(auth.recoveryCode, recoverySalt, this.#profile);
          try { previousKey = openBox(recoveryWrapping, read.doc.recovery.box, wrapAAD(read.doc, 'recovery')); }
          catch { throw fail('MOUSE_PASSWORD_RECOVERY'); }
          data = decodeData(read.doc, previousKey);
        } else { unlocked = await this.#authenticated(read, auth, ticket); this.#guard(ticket); data = unlocked.data; }
        created = await this.#newEnvelope(newPassword, data, ticket, read.doc.id); this.#guard(ticket);
        await this.#write(created.doc, read.hash, ticket); this.#guard(ticket); this.#adopt(created.doc, created.key, data); this.#notify();
        if (read.doc.system) { try { await this.#auth.remove(read.doc.system.keyId); } catch {} this.#guard(ticket); }
        return {state: this.state(), recoveryCode: created.recoveryCode};
      } finally { clearSecrets(data?.entries); unlocked?.key.fill(0); unlocked?.wrapping.fill(0); previousKey?.fill(0); recoveryWrapping?.fill(0); recoverySalt?.fill(0); created?.key.fill(0); }
    });
  }
  rotateRecovery(auth = {}) {
    return this.#run(async ticket => {
      const read = await this.#read(); this.#guard(ticket); let unlocked, key;
      try {
        if (read.doc?.accountId !== undefined) throw fail('MOUSE_PASSWORD_ACCOUNT');
        unlocked = await this.#authenticated(read, auth, ticket); this.#guard(ticket); key = randomBytes(32);
        read.doc.master.box = seal(unlocked.wrapping, key, wrapAAD(read.doc, 'master'));
        const recoveryCode = this.#newRecovery(read.doc, key); unlocked.data.recoveryAcknowledged = false;
        encodeData(read.doc, key, unlocked.data); await this.#write(read.doc, read.hash, ticket); this.#guard(ticket);
        this.#adopt(read.doc, key, unlocked.data); this.#notify(); return {state: this.state(), recoveryCode};
      } finally { read.legacyBytes?.fill(0); key?.fill(0); unlocked?.key.fill(0); unlocked?.wrapping.fill(0); clearSecrets(unlocked?.data.entries); }
    });
  }
  setSystemEnabled({enabled, password} = {}) {
    return this.#run(async ticket => {
      if (typeof enabled !== 'boolean') throw fail('MOUSE_PASSWORD_INPUT');
      const read = await this.#read(); this.#guard(ticket); let unlocked, newId, committed = false;
      try {
        unlocked = await this.#authenticated(read, {password}, ticket); this.#guard(ticket);
        if (!unlocked.data.recoveryAcknowledged) throw fail('MOUSE_PASSWORD_ACK_REQUIRED');
        if (enabled && !read.doc.system) {
          const capability = await this.#auth.status(); this.#guard(ticket); this.#systemStatus = capability;
          if (!capability.available) throw fail('MOUSE_PASSWORD_SYSTEM');
          newId = randomUUID(); await this.#auth.put(newId, unlocked.wrapping); this.#guard(ticket);
          read.doc.system = {keyId: newId};
        } else if (!enabled && read.doc.system) {
          // Removing the protected key is real; no UI-only disabled flag.
          await this.#auth.remove(read.doc.system.keyId); this.#guard(ticket); read.doc.system = null;
        } else return this.state();
        encodeData(read.doc, unlocked.key, unlocked.data); await this.#write(read.doc, read.hash, ticket); this.#guard(ticket); committed = true;
        this.#adopt(read.doc, unlocked.key, unlocked.data); this.#notify(); return this.state();
      } finally {
        if (newId && !committed) { try { await this.#auth.remove(newId); } catch {} }
        read.legacyBytes?.fill(0); unlocked?.key.fill(0); unlocked?.wrapping.fill(0); clearSecrets(unlocked?.data.entries);
      }
    });
  }
  facade({requireAccount = false} = {}) {
    const vault = this;
    // The current desktop importer must not use an unlocked legacy/guest vault
    // as authority. Only the verified account-binding path can set accountBound;
    // the default adapter remains available to the isolated legacy engine.
    const accountGuard = (externalGuard = () => {}) => () => {
      this.#guard(this.#generation);
      if (requireAccount && this.#accountId === null) throw fail('MOUSE_PASSWORD_ACCOUNT_REQUIRED');
      if (requireAccount && !this.#accountBound) throw fail('MOUSE_PASSWORD_ACCOUNT');
      externalGuard();
    };
    const guard = accountGuard();
    const availability = () => {
      const state = this.state();
      const reasonCode = !state.available ? 'MOUSE_PASSWORD_BLOCKED'
        : requireAccount && state.accountId === null ? 'MOUSE_PASSWORD_ACCOUNT_REQUIRED'
        : requireAccount && !state.accountBound ? 'MOUSE_PASSWORD_ACCOUNT'
        : !state.configured ? 'MOUSE_PASSWORD_UNCONFIGURED'
        : !state.unlocked ? 'MOUSE_PASSWORD_LOCKED'
        : !state.recoveryAcknowledged ? 'MOUSE_PASSWORD_ACK_REQUIRED' : '';
      return {available: !reasonCode, reason: reasonCode ? MESSAGES[reasonCode] : '',
        ...(requireAccount ? {reasonCode, accountLoginRequired: state.accountId === null, accountBindingRequired: state.accountId !== null && !state.accountBound} : {})};
    };
    return Object.freeze({
      get queue() { return vault.#queue; },
      flush: () => this.flush(),
      availability,
      requireEncryption: () => { guard(); this.#unlocked(this.#generation, true); },
      status: async () => ({...await this.status(), ...availability()}),
      list: async options => { guard(); const value = await this.list(options); guard(); return value; },
      merge: async (rows, externalGuard) => { guard(); return this.merge(rows, accountGuard(externalGuard)); },
      withPassword: async (id, work, externalGuard) => { guard(); return this.withPassword(id, work, accountGuard(externalGuard)); },
      remove: async (id, externalGuard) => { guard(); return this.remove(id, accountGuard(externalGuard)); }
    });
  }
  async flush() { await this.#queue; }
  dispose() { if (this.#disposed) return; this.#disposed = true; this.lock('disposed'); this.#auth.dispose?.(); this.#onChange = () => {}; }
}

module.exports = {PasswordVault, DEFAULT_SETTINGS, GRANT_TTL_MS, MAX_BYTES, MAX_ENTRIES};
