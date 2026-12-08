'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {MouseOnboarding} = require('./mouse-onboarding.cjs');
const {MouseProfileContext} = require('./mouse-profile-context.cjs');

async function fixture(t, {activeAccountId = null, allowed = activeAccountId === null, ...options} = {}) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'mouse47-onboarding-'));
  t.after(() => fs.rm(base, {recursive: true, force: true}));
  const context = new MouseProfileContext(base);
  if (activeAccountId !== null) await context.select(activeAccountId);
  let access = {allowed, accountId: activeAccountId, reason: allowed ? 'verified' : 'storage', retryable: !allowed, offline: false};
  const events = [], actions = [], account = {
    state: () => ({phase: allowed ? 'authenticated' : 'locked', accountId: activeAccountId, available: true, name: 'Owned local profile',
      recoveryKey: 'never-render-this-via-onboarding', accessToken: 'never-render-token'}),
    startupAccess: async (id, request) => { actions.push({id, request}); return {...access}; }
  };
  const service = new MouseOnboarding({directory: context.control, activeAccountId, account,
    onState: state => events.push(state), onContinue: async data => actions.push({continue: data}),
    onGuest: async data => actions.push({guest: data}), ...options});
  await service.ready;
  return {base, context, service, account, actions, events, setAccess: next => { access = {...access, ...next}; }};
}

test('language is installation-wide and survives account selection, guest rotation and service recreation', async t => {
  const f = await fixture(t, {legacyLocale: 'en'});
  assert.equal(f.service.state().locale, 'en'); assert.equal(f.service.state().languageChosen, false);
  await f.service.call('set-language', {locale: 'ru'});
  await f.context.select(12); await f.context.select(null, {isolateGuest: true, freshGuest: true});
  const reopened = new MouseOnboarding({directory: f.context.control, activeAccountId: null, legacyLocale: 'en'});
  await reopened.ready; assert.equal(reopened.state().locale, 'ru'); assert.equal(reopened.state().languageChosen, true);
  assert.deepEqual(JSON.parse(await fs.readFile(reopened.filename)), {v: 1, locale: 'ru', completed: false});
});

test('startup failure preserves selected account, its cookies and every existing guest without selecting a new profile', async t => {
  const f = await fixture(t, {activeAccountId: 12});
  const accountDirectory = f.context.directoryFor(12);
  await fs.writeFile(path.join(accountDirectory, 'Cookies'), 'owned account cookies');
  const selector = await fs.readFile(f.context.marker), before = (await fs.readdir(f.base)).sort();
  const state = await f.service.prepare();
  assert.equal(state.blocked, true); assert.equal(state.access.reason, 'storage');
  assert.deepEqual(await fs.readFile(f.context.marker), selector); assert.deepEqual((await fs.readdir(f.base)).sort(), before);
  assert.equal(await fs.readFile(path.join(accountDirectory, 'Cookies'), 'utf8'), 'owned account cookies');
  assert.equal(f.actions.some(value => value.guest || value.continue), false);
});

test('renderer-visible account phase cannot bypass the native startup decision', async t => {
  const f = await fixture(t, {activeAccountId: 12});
  f.account.state = () => ({phase: 'authenticated', accountId: 12, available: true});
  await f.service.setLocale('en');
  await assert.rejects(f.service.call('continue'), {code: 'ONBOARDING_AUTH_REQUIRED'});
  assert.equal(f.actions.some(value => value.continue), false);
});

test('continue rechecks authentication after an earlier successful startup and never opens an expired profile', async t => {
  const f = await fixture(t, {activeAccountId: 12, allowed: true});
  await f.service.setLocale('ru'); assert.equal((await f.service.prepare()).blocked, false);
  f.setAccess({allowed: false, reason: 'expired', retryable: false});
  await assert.rejects(f.service.call('continue'), {code: 'ONBOARDING_AUTH_REQUIRED'});
  assert.equal(f.actions.some(value => value.continue), false);
});

test('closing an unavailable startup screen never signs out or selects a guest', async t => {
  const f = await fixture(t, {activeAccountId: 12}); const directory = f.context.directoryFor(12);
  await fs.writeFile(path.join(directory, 'Cookies'), 'protected old account'); const selector = await fs.readFile(f.context.marker);
  await assert.rejects(f.service.call('dismiss'), {code: 'ONBOARDING_AUTH_REQUIRED'});
  assert.equal(f.actions.some(value => value.guest || value.continue), false);
  const reopened = new MouseProfileContext(f.base);
  assert.equal(reopened.active, 12); assert.equal(reopened.directory, directory);
  assert.deepEqual(await fs.readFile(f.context.marker), selector);
  assert.equal(await fs.readFile(path.join(directory, 'Cookies'), 'utf8'), 'protected old account');
});

test('ordinary welcome close preserves an already authorized profile and never invokes guest selection', async t => {
  const f = await fixture(t, {activeAccountId: 12, allowed: true});
  const selector = await fs.readFile(f.context.marker);
  const result = await f.service.call('dismiss');
  assert.equal(result.continuedAs, 'current'); assert.equal(result.busy, false);
  assert.equal(f.actions.filter(value => value.continue).length, 1); assert.equal(f.actions.some(value => value.guest), false);
  assert.deepEqual(await fs.readFile(f.context.marker), selector);
  const reopened = new MouseOnboarding({directory: f.context.control, activeAccountId: 12, account: f.account});
  await reopened.prepare(); assert.equal(reopened.state().languageChosen, true); assert.equal(reopened.state().required, false);
});
test('signup after welcome dismissal records the live owner without reopening onboarding or invoking logout', async t => {
  const f = await fixture(t); await f.service.call('dismiss'); assert.equal(f.service.closed, true);
  f.setAccess({allowed: true, accountId: 12, reason: 'verified'});
  const state = await f.service.accountActivated(12);
  assert.equal(state.required, false); assert.equal(state.blocked, false); assert.equal(state.access.accountId, 12);
  assert.equal(f.service.closed, true); assert.equal(f.actions.some(value => value.guest), false);
});

test('guest onboarding cannot sign an account out and an unowned guest continues without a relaunch', async t => {
  const owner = await fixture(t, {activeAccountId: 12, allowed: true}), selector = await fs.readFile(owner.context.marker);
  await assert.rejects(owner.service.call('guest'), {code: 'ONBOARDING_SIGNOUT_REQUIRED'});
  assert.equal(owner.actions.some(value => value.guest || value.continue), false);
  assert.deepEqual(await fs.readFile(owner.context.marker), selector);
  const f = await fixture(t); const result = await f.service.call('guest'); assert.equal(result.continuedAs, 'guest');
  assert.deepEqual(f.actions.find(value => value.guest).guest, {reason: 'guest', preserveExisting: true});
  assert.equal(f.actions.filter(value => value.continue).length, 1);
  assert.equal(new MouseProfileContext(f.base).directory, f.base);
});

test('a selected language is required for continue, invalid payloads never persist, and preferences contain no account secrets', async t => {
  const f = await fixture(t);
  await assert.rejects(f.service.call('continue'), {code: 'ONBOARDING_LANGUAGE'});
  for (const locale of ['de', '', 7, null]) await assert.rejects(f.service.call('set-language', {locale}), {code: 'ONBOARDING_LANGUAGE'});
  await assert.rejects(f.service.call('set-language', {locale: 'en', password: 'forbidden'}), {code: 'ONBOARDING_ACTION'});
  await f.service.call('set-language', {locale: 'en'}); await f.service.call('continue');
  const persisted = JSON.parse(await fs.readFile(f.service.filename));
  assert.deepEqual(persisted, {v: 1, locale: 'en', completed: true});
  assert.equal(JSON.stringify(f.service.state()).includes('never-render'), false);
  await f.service.call('set-language', {locale: 'ru'});
  assert.equal(JSON.parse(await fs.readFile(f.service.filename)).locale, 'ru', 'Settings may change the installation language after welcome closes');
});

test('network retry is explicit, remains fail-closed, and returns a settled busy flag', async t => {
  const f = await fixture(t, {activeAccountId: 12});
  f.setAccess({reason: 'network', retryable: true, offline: true});
  const result = await f.service.call('retry'); assert.equal(result.blocked, true); assert.equal(result.busy, false);
  assert.deepEqual(f.actions.at(-1), {id: 12, request: {retry: true}});
  assert.equal(f.service.state().account.accountId, 12); assert.equal(f.actions.some(value => value.guest || value.continue), false);
});

test('duplicate continue clicks cannot invoke profile callbacks twice', async t => {
  let release; const blocked = new Promise(resolve => { release = resolve; });
  const f = await fixture(t, {onContinue: () => blocked}); await f.service.setLocale('en');
  const first = f.service.call('continue'); await new Promise(resolve => setImmediate(resolve));
  await assert.rejects(f.service.call('continue'), {code: 'ONBOARDING_BUSY'});
  release(); assert.equal((await first).closed, true);
  await assert.rejects(f.service.call('continue'), {code: 'ONBOARDING_CLOSED'});
});

test('failed preference persistence never transitions or destroys existing data', async t => {
  const f = await fixture(t);
  await f.service.setLocale('ru'); const original = await fs.readFile(f.service.filename);
  const rename = fs.rename; t.mock.method(fs, 'rename', (from, to) => to === f.service.filename ? Promise.reject(Object.assign(Error('owned disk full'), {code: 'ENOSPC'})) : rename(from, to));
  await assert.rejects(f.service.call('guest'), {code: 'ENOSPC'});
  assert.equal(f.actions.some(value => value.guest || value.continue), false); assert.equal(f.service.closed, false);
  assert.deepEqual(await fs.readFile(f.service.filename), original);
});

test('unsafe or malformed language records fail closed without replacing their bytes', async t => {
  const f = await fixture(t); const bytes = JSON.stringify({v: 1, locale: 'en', completed: true, accountId: 1});
  await fs.writeFile(f.service.filename, bytes);
  const bad = new MouseOnboarding({directory: f.context.control});
  await assert.rejects(bad.ready, {code: 'ONBOARDING_STORAGE'}); assert.equal(await fs.readFile(f.service.filename, 'utf8'), bytes);
  await fs.unlink(f.service.filename); const target = path.join(f.base, 'foreign.json'); await fs.writeFile(target, '{}'); await fs.symlink(target, f.service.filename);
  const linked = new MouseOnboarding({directory: f.context.control}); await assert.rejects(linked.ready, /Unsafe private Mouse record/);
  assert.equal(await fs.readFile(target, 'utf8'), '{}');
});
