'use strict';

// Installation-level language and a fail-closed startup decision. This module
// does not own Chromium, profile selection, authentication, or deletion. Main
// supplies callbacks for a deliberate guest transition or an allowed continue.
const path = require('node:path');
const {readPrivateJSON, writePrivateJSON, accountId} = require('./mouse-profile-context.cjs');

const LANGUAGES = new Set(["ru","en","sq","am","ar","hy","bn","bs","bg","my","ca","zh-Hans","zh-Hant","hr","cs","da","nl","et","fi","fr","ka","de","el","gu","hi","hu","is","id","it","ja","kn","kk","ko","lv","lt","mk","ms","ml","mr","mn","nb","fa","pl","pt-BR","pt-PT","pa","ro","sr","sk","sl","so","es","sw","sv","fil","ta","te","th","tr","uk","ur","vi","he","uz","az","af","eu","gl","km","lo","ne","si"]);
const record = value => value && typeof value === 'object' && !Array.isArray(value);
function error(code, message) { return Object.assign(new Error(message), {code}); }

class MouseOnboarding {
  constructor({directory, account, activeAccountId = null, legacyLocale = Intl.DateTimeFormat().resolvedOptions().locale,
    onState = () => {}, onContinue = async () => {}, onGuest = async () => {}}) {
    if (!path.isAbsolute(directory)) throw new Error('Absolute onboarding directory required');
    if (activeAccountId !== null) accountId(activeAccountId);
    Object.assign(this, {account, activeAccountId, onState, onContinue, onGuest});
    this.filename = path.join(directory, 'onboarding.json');
    this.fallbackLocale = LANGUAGES.has(legacyLocale) ? legacyLocale : LANGUAGES.has(String(legacyLocale).split('-')[0]) ? String(legacyLocale).split('-')[0] : 'en';
    this.saved = {v: 1, locale: null, completed: false};
    this.access = {allowed: activeAccountId === null, accountId: activeAccountId,
      reason: activeAccountId === null ? 'guest' : 'authentication', retryable: false, offline: false};
    this.busy = false; this.closed = false; this.prepared = false;
    this.queue = Promise.resolve(); this.ready = this.load(); this.ready.catch(() => {});
  }
  async load() {
    const value = await readPrivateJSON(this.filename, 2048);
    if (!value) return;
    if (!record(value) || Object.keys(value).sort().join(',') !== 'completed,locale,v' || value.v !== 1 ||
      value.locale !== null && !LANGUAGES.has(value.locale) || typeof value.completed !== 'boolean') {
      throw error('ONBOARDING_STORAGE', 'Не удалось прочитать сохранённый язык Mouse. Данные профиля не изменены.');
    }
    this.saved = value;
  }
  state() {
    const source = this.account?.state?.() || {};
    // Intentionally exclude recoveryKey, credentials, storage paths and tokens.
    const account = {phase: ['guest', 'locked', 'authenticated'].includes(source.phase) ? source.phase : 'guest',
      accountId: Number.isSafeInteger(source.accountId) && source.accountId > 0 ? source.accountId : null,
      name: typeof source.name === 'string' ? source.name : '', avatar: source.avatar || null,
      available: source.available === true, recoveryPending: source.recoveryPending === true,
      touchIdAvailable: source.touchIdAvailable === true, touchIdEnabled: source.touchIdEnabled === true};
    const blocked = this.activeAccountId !== null && !this.access.allowed;
    return {v: 1, locale: this.saved.locale || this.fallbackLocale, languageChosen: this.saved.locale !== null,
      completed: this.saved.completed, required: blocked || !this.saved.completed || this.saved.locale === null,
      blocked, access: {...this.access}, account, busy: this.busy};
  }
  emit() { this.onState(this.state()); }
  async prepare({retry = false} = {}) {
    await this.ready;
    if (this.closed) throw error('ONBOARDING_CLOSED', 'Начальный экран уже закрыт.');
    if (this.account?.startupAccess) this.access = await this.account.startupAccess(this.activeAccountId, {retry});
    else if (this.activeAccountId !== null) this.access = {...this.access, allowed: false, reason: 'authentication'};
    this.prepared = true; this.emit(); return this.state();
  }
  async accountActivated(id) {
    accountId(id); await this.ready;
    const access = await this.account.startupAccess(id);
    if (!access.allowed || access.accountId !== id) throw error('ONBOARDING_AUTH_REQUIRED', 'Не удалось подтвердить локальный профиль Mouse ID.');
    this.activeAccountId = id; this.access = access;
    // Authentication in Settings happens after welcome was dismissed. It must
    // update installation preferences without reopening or closing a window.
    await this.save({completed: true}); return this.state();
  }
  async save(patch) {
    const work = this.queue.then(async () => {
      const next = {...this.saved, ...patch};
      await writePrivateJSON(this.filename, next); this.saved = next; this.emit();
    });
    this.queue = work.catch(() => {}); return work;
  }
  async setLocale(locale) {
    await this.ready;
    if (!LANGUAGES.has(locale)) throw error('ONBOARDING_LANGUAGE', 'Choose a supported language.');
    await this.save({locale}); return this.state();
  }
  async call(action, payload = {}) {
    await this.ready;
    if (typeof action !== 'string' || !record(payload) || Object.keys(payload).some(key => key !== 'locale') ||
      Object.keys(payload).length && action !== 'set-language') throw error('ONBOARDING_ACTION', 'Некорректное действие начального экрана.');
    if (action === 'state') return this.state();
    if (action === 'set-language') return this.setLocale(payload.locale);
    if (this.closed) throw error('ONBOARDING_CLOSED', 'Начальный экран уже закрыт.');
    if (!['retry', 'continue', 'guest', 'dismiss'].includes(action)) throw error('ONBOARDING_ACTION', 'Неизвестное действие начального экрана.');
    if (this.busy) throw error('ONBOARDING_BUSY', 'Дождитесь предыдущего действия.');
    this.busy = true; this.emit();
    try {
      if (action === 'retry') return {...await this.prepare({retry: true}), busy: false};
      // Re-check the native proof at the last boundary before revealing an
      // existing account; UI booleans and an earlier success are not authority.
      await this.prepare();
      const current = this.state();
      const guest = action === 'guest';
      if (guest && this.activeAccountId !== null) throw error('ONBOARDING_SIGNOUT_REQUIRED', 'Профиль сохранён. Для выхода используйте «Выйти из аккаунта».');
      if (!guest && current.blocked) throw error('ONBOARDING_AUTH_REQUIRED', 'Профиль защищён. Войдите в Mouse ID или продолжите без аккаунта.');
      if (action === 'continue' && !current.languageChosen) throw error('ONBOARDING_LANGUAGE', 'Сначала выберите язык Mouse.');
      // Only the labelled guest action selects a different profile. Closing
      // a window is never a sign-out intent, including a damaged startup gate.
      await this.save({completed: true, ...(action === 'dismiss' && this.saved.locale === null ? {locale: this.fallbackLocale} : {})});
      if (guest) await this.onGuest({reason: action, preserveExisting: true});
      await this.onContinue({reason: action, locale: this.state().locale, access: {...this.access}});
      this.closed = true;
      return {...this.state(), busy: false, closed: true, continuedAs: guest ? 'guest' : 'current'};
    } finally { this.busy = false; this.emit(); }
  }
}

module.exports = {MouseOnboarding};
