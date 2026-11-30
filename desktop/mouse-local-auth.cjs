'use strict';

// Main process only. Successful authentication means an ACL-protected Keychain
// item released the key, never merely that an application dialog was accepted.
const {createHash} = require('node:crypto');
const PREFIX = 'black.mouse.browser.passwords.v1.';
const TIMEOUT_MS = 120000;
const MESSAGES = Object.freeze({
  MOUSE_LOCAL_AUTH_UNAVAILABLE: 'Системное подтверждение недоступно в этой сборке. Используйте главный пароль хранилища.',
  MOUSE_LOCAL_AUTH_ENTITLEMENT: 'Для системного подтверждения нужна подписанная сборка с доступом к защищённой связке ключей. Используйте главный пароль хранилища.',
  MOUSE_LOCAL_AUTH_NOT_READY: 'Системное подтверждение сейчас недоступно. Разблокируйте Mac или используйте главный пароль хранилища.',
  MOUSE_LOCAL_AUTH_CANCELLED: 'Системное подтверждение отменено.',
  MOUSE_LOCAL_AUTH_FAILED: 'macOS не подтвердила доступ к хранилищу.',
  MOUSE_LOCAL_AUTH_KEYCHAIN: 'Не удалось открыть защищённый ключ хранилища.',
  MOUSE_LOCAL_AUTH_INPUT: 'Недопустимый запрос к защищённому хранилищу.'
});
function failure(code) {
  const key = Object.hasOwn(MESSAGES, code || '') ? code : 'MOUSE_LOCAL_AUTH_KEYCHAIN';
  return Object.assign(new Error(MESSAGES[key]), {code: key});
}
function keyId(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value)) throw failure('MOUSE_LOCAL_AUTH_INPUT');
  return value;
}

class LocalAuth {
  #addon = null; #service; #generation = 0; #disposed = false; #isAllowed; #setTimer; #clearTimer;
  #capability = {available: false, touchIdAvailable: false, reason: 'MOUSE_LOCAL_AUTH_UNAVAILABLE'};
  #pending = new Set(); #ready;
  constructor({namespace, addon, platform = process.platform, isAllowed = () => true,
    setTimer = setTimeout, clearTimer = clearTimeout} = {}) {
    if (typeof namespace !== 'string' || !namespace || namespace.length > 4096 || namespace.includes('\0')) throw failure('MOUSE_LOCAL_AUTH_INPUT');
    this.#service = PREFIX + createHash('sha256').update(namespace).digest('hex');
    this.#isAllowed = isAllowed; this.#setTimer = setTimer; this.#clearTimer = clearTimer;
    if (platform === 'darwin') { try { this.#addon = addon === undefined ? require('./mouse-local-auth.node') : addon; } catch {} }
    if (!this.#addon || !['probe', 'put', 'get', 'remove', 'cancel'].every(name => typeof this.#addon[name] === 'function')) this.#addon = null;
    this.#ready = this.#addon ? this.#probe() : Promise.resolve();
  }
  async #probe() {
    try {
      const value = await this.#call('probe');
      this.#capability = {available: value?.available === true,
        touchIdAvailable: value?.available === true && value?.touchIdAvailable === true,
        reason: value?.available === true ? '' : Object.hasOwn(MESSAGES, value?.reason || '') ? value.reason : 'MOUSE_LOCAL_AUTH_UNAVAILABLE'};
    } catch (error) { this.#capability = {available: false, touchIdAvailable: false, reason: failure(error?.code).code}; }
  }
  async status() {
    await this.#ready;
    if (this.#disposed || !this.#isAllowed()) return {available: false, touchIdAvailable: false, reason: 'MOUSE_LOCAL_AUTH_NOT_READY'};
    return {...this.#capability};
  }
  #call(operation, ...args) {
    if (!this.#addon || this.#disposed) return Promise.reject(failure('MOUSE_LOCAL_AUTH_UNAVAILABLE'));
    if (!this.#isAllowed()) return Promise.reject(failure('MOUSE_LOCAL_AUTH_NOT_READY'));
    const generation = this.#generation;
    return new Promise((resolve, reject) => {
      let done = false;
      const finish = (error, value) => {
        if (done) { if (Buffer.isBuffer(value)) value.fill(0); return; }
        done = true; this.#clearTimer(timer); this.#pending.delete(cancel);
        if (!error && (generation !== this.#generation || this.#disposed || !this.#isAllowed())) error = failure('MOUSE_LOCAL_AUTH_CANCELLED');
        if (error) { if (Buffer.isBuffer(value)) value.fill(0); reject(failure(error?.code)); }
        else resolve(value);
      };
      const cancel = () => finish(failure('MOUSE_LOCAL_AUTH_CANCELLED'));
      const timer = this.#setTimer(() => { this.cancel(); }, TIMEOUT_MS);
      this.#pending.add(cancel);
      Promise.resolve().then(() => {
        if (done || generation !== this.#generation) throw failure('MOUSE_LOCAL_AUTH_CANCELLED');
        return this.#addon[operation](this.#service, ...args);
      }).then(value => finish(null, value), error => finish(error));
    });
  }
  async #requireAvailable() {
    const status = await this.status();
    if (!status.available) throw failure(status.reason);
  }
  async put(id, key) {
    keyId(id);
    if (!Buffer.isBuffer(key) || key.length !== 32) throw failure('MOUSE_LOCAL_AUTH_INPUT');
    const generation = this.#generation, copy = Buffer.from(key);
    try { await this.#requireAvailable(); if (generation !== this.#generation) throw failure('MOUSE_LOCAL_AUTH_CANCELLED'); await this.#call('put', id, copy); }
    finally { copy.fill(0); }
  }
  async get(id) {
    keyId(id); const generation = this.#generation; let value;
    try {
      await this.#requireAvailable(); if (generation !== this.#generation) throw failure('MOUSE_LOCAL_AUTH_CANCELLED'); value = await this.#call('get', id);
      if (!Buffer.isBuffer(value) || value.length !== 32) throw failure('MOUSE_LOCAL_AUTH_KEYCHAIN');
      return Buffer.from(value);
    } finally { if (Buffer.isBuffer(value)) value.fill(0); }
  }
  async remove(id) { keyId(id); await this.#call('remove', id); }
  cancel() {
    this.#generation++;
    for (const cancel of [...this.#pending]) cancel();
    try { this.#addon?.cancel(this.#service); } catch {}
  }
  dispose() { if (this.#disposed) return; this.#disposed = true; this.cancel(); }
}

module.exports = {LocalAuth, TIMEOUT_MS};
