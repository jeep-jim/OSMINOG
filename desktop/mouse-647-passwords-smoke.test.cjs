'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {createVaultFixture, assertVaultProof, formHTML, FIELD_SEQUENCE, installVaultContextObserver, vaultReadinessReadback, vaultFailureReadback} = require('./mouse-647-passwords-smoke.cjs');

test('vault context diagnostics observe bounded booleans without state IPC, secrets or retained event objects', () => {
  let listener, unsubscribed = 0;
  const scope = {MouseNative: {passwords() {throw Error('Diagnostic invoked product state');},
    onPasswords(callback) {listener = callback;return () => {unsubscribed++;};}}};
  installVaultContextObserver(scope);const observer = scope.__mouse647VaultContext;
  const forbidden = object => {
    for (const key of ['origin', 'username', 'password', 'recoveryCode', 'value']) Object.defineProperty(object, key, {get() {throw Error('Diagnostic read private contents');}});
    return object;
  };
  listener(forbidden({kind: 'save'}));assert.equal(observer.read().received, 0);
  for (let i = 0; i < 20; i++) listener(forbidden({kind: 'form', hasPassword: i % 2 === 0}));
  const state = forbidden({configured: true, unlocked: true, recoveryAcknowledged: true,
    context: forbidden({hasForm: true}), settings: {fill: true}});
  listener(forbidden({kind: 'state', state}));state.context.hasForm = false;
  const read = observer.read();assert.equal(read.received, 21);assert.equal(read.events.length, 16);
  assert.equal(read.events[0].sequence, 6);assert.equal(read.events.at(-1).hasForm, true);
  assert.equal(read.events.at(-1).unlocked, true);assert.equal(read.events.at(-1).fillEnabled, true);
  read.events.at(-1).hasForm = false;assert.equal(observer.read().events.at(-1).hasForm, true);
  assert.doesNotMatch(JSON.stringify(read), /origin|username|password|recoveryCode|value/);
  listener({kind: 'state', state: {unlocked: true}});
  assert.equal(observer.read().events.at(-1).hasForm, null, 'A status-only event does not claim there is no form');
  assert.equal(observer.read().events.at(-1).private, null);assert.equal(observer.read().events.at(-1).fillEnabled, null);
  listener({kind: 'form', hasPassword: false});assert.equal(observer.read().events.at(-1).hasForm, false);
  observer.dispose();observer.dispose();assert.equal(unsubscribed, 1);assert.equal(scope.__mouse647VaultContext, undefined);
  listener({kind: 'form', hasPassword: false});assert.equal(observer.read().received, 23);
});

test('vault pre-cleanup projection records only dialog state, action disability and the passive context ledger', () => {
  const sections = {'#mouse-password-dialog': {open: true, matches: () => true}, '#password-auth': {hidden: true},
    '#password-list-section': {hidden: false}, '#password-recovery-code': {hidden: true}};
  const buttons = Array.from({length: 12}, (_, index) => ({disabled: index === 0}));
  for (const object of [...Object.values(sections), ...buttons]) for (const key of ['value', 'textContent', 'innerHTML']) {
    Object.defineProperty(object, key, {get() {throw Error('Diagnostic read displayed secret');}});
  }
  const scope = {MouseTest: {model: {privateMode: false}}, MouseNative: {passwords() {throw Error('Diagnostic invoked state');}},
    __mouse647VaultContext: {read: () => ({received: 2, events: [{sequence: 2, kind: 'form', hasForm: false}]})},
    document: {querySelector: selector => sections[selector], querySelectorAll: selector => selector.endsWith('button') ? buttons : [{}, {}]}};
  const read = vaultReadinessReadback(scope);
  assert.equal(read.dialogOpen, true);assert.equal(read.dialogModal, true);assert.equal(read.authHidden, true);
  assert.equal(read.listHidden, false);assert.equal(read.entries, 2);assert.equal(read.actionDisabled.length, 8);
  assert.equal(read.actionDisabled[0], true);assert.equal(read.events.events[0].hasForm, false);
  assert.doesNotMatch(JSON.stringify(read), /origin|username|password|recoveryCode|value|textContent|innerHTML/);
  delete scope.MouseTest.model.privateMode;assert.equal(vaultReadinessReadback(scope).privateMode, null);
});

test('failed passive reads or unsubscribe cannot prevent the original secret-hiding close', () => {
  for (const readThrows of [false, true]) {
    const order = [];let listener;
    const scope = {MouseNative: {onPasswords(callback) {listener = callback;return () => {order.push('unsubscribe');throw Error('secret diagnostic failure');};}},
      MouseTest: {passwordsUI: {close() {order.push('close');}}}};
    installVaultContextObserver(scope);const observer = scope.__mouse647VaultContext;
    const result = vaultFailureReadback(() => {order.push('read');if (readThrows) throw Error('secret context');return {dialogOpen: true};}, scope);
    assert.deepEqual(order, ['read', 'unsubscribe', 'close']);assert.equal(result.observerCleanupFailed, true);
    assert.equal(result.diagnosticError, readThrows ? 'readback-failed' : undefined);
    assert.equal(scope.__mouse647VaultContext, undefined);listener({kind: 'form', hasPassword: true});
    assert.equal(observer.read().received, 0);assert.doesNotMatch(JSON.stringify(result), /secret/);
  }
});

// These are negative reader-contract fixtures. They make no installed/native
// claim; actual receipts come only from the packaged Mac/CGEvent fixture.
function proof() {
  const flags = names => Object.fromEntries(names.split(' ').map(name => [name, true]));
  return {schema: 1, version: '6.0.47', platform: 'darwin', physicalUserDeviceVerified: false,
    setup: {...flags('configured unconfiguredImportRejected ackRequiredBeforeImport recoveryAcknowledged recoveryHiddenAfterAcknowledgement'), systemAvailable: false, systemAuthenticationExercised: false},
    importCopy: {...flags('missingGrantRejected clipboardMatched ownedClipboardCleared oneShotRejected'), result: {copied: true, clearAfterSeconds: 30}},
    website: flags('offered explicitSave wrongMasterRejected filledExact noAutomaticSubmit updatedSameEntry encryptedAtRest'),
    recovery: {...flags('locked rotated oldMasterRejected entriesPreserved updatedSecretRecovered'), result: {copied: true, clearAfterSeconds: 30}},
    privateGuard: flags('blocked iconHidden lockedAfterReturn'),
    fieldInputs: FIELD_SEQUENCE.map(selector => ({selector, completed: true, cleanupAcknowledged: true, budgetMs: 12000, startedAt: 1000, deadlineAt: 13000, elapsedMs: 100,
      observed: {matchesExpected: true, focused: true, documentFocused: true}})),
    nativeInputs: Array.from({length: 20}, (_, index) => ({selector: '#owned-' + index, source: 'CGEvent', posted: true, pid: 23, webContentsId: 27,
      at: 1000, observedAt: 1010, events: [{type: 'click', trusted: true, matches: true, selector: '#owned-' + index}]})),
    capture: {filename: 'mouse-647-password-vault.png', sha256: 'a'.repeat(64)}};
}

test('vault evidence requires the complete actual setup/import/form/recovery/private contract', () => {
  assert.equal(assertVaultProof(proof()), true);
  for (const section of ['setup', 'importCopy', 'website', 'recovery', 'privateGuard']) {
    for (const [key, value] of Object.entries(proof()[section])) {
      if (value !== true) continue;
      const bad = proof();delete bad[section][key];assert.throws(() => assertVaultProof(bad), section + '.' + key);
    }
  }
});
test('a missing/reordered input, late cleanup or lost focus cannot satisfy the native vault gate', () => {
  for (const mutate of [p => p.fieldInputs.pop(), p => p.fieldInputs.reverse(), p => {p.fieldInputs[0].elapsedMs = 12000;},
    p => {p.fieldInputs[0].deadlineAt++;}, p => {p.fieldInputs[0].cleanupAcknowledged = false;},
    p => {p.fieldInputs[0].observed.matchesExpected = false;}, p => {p.fieldInputs[0].observed.focused = false;},
    p => {p.fieldInputs[0].observed.documentFocused = false;}, p => {p.fieldInputs[0].error = {type: 'Error'};}]) {
    const bad = proof();mutate(bad);assert.throws(() => assertVaultProof(bad));
  }
});
test('untrusted clicks, borrowed platforms and a claimed clipboard result do not pass', () => {
  for (const mutate of [p => {p.platform = 'win32';}, p => {p.version = '6.0.46';}, p => {p.nativeInputs[0].posted = false;},
    p => {p.nativeInputs[0].events[0].trusted = false;}, p => {p.nativeInputs[0].events[0].selector = '#foreign';},
    p => {p.nativeInputs[0].source = 'DOM';}, p => {p.nativeInputs[0].observedAt = 999;},
    p => {p.importCopy.result.clearAfterSeconds = 0;}, p => {delete p.recovery.result;}, p => {p.capture.sha256 = '';},
    p => {p.physicalUserDeviceVerified = true;}]) {
    const bad = proof();mutate(bad);assert.throws(() => assertVaultProof(bad));
  }
});
test('native evidence rejects accidentally retained password/recovery/plaintext fields', () => {
  for (const key of ['password', 'recoveryCode', 'masterPassword', 'expected', 'value', 'credential']) {
    const bad = proof();bad.fieldInputs[0].observed[key] = 'synthetic secret never emitted';assert.throws(() => assertVaultProof(bad), /Raw secret/);
  }
});
test('the owned native form has only a local action and no automatic submit/fill or page API', () => {
  const html = formHTML();assert.match(html, /action="\/password-login"/);assert.match(html, /type="password" autocomplete="current-password"/);
  assert.match(html, /event\.preventDefault\(\)/);assert.match(html, /trusted:event\.isTrusted/);
  assert.doesNotMatch(html, /https?:\/\/|MouseNative|requestSubmit|\.submit\(|\.value\s*=/);
});

test('only the owned Mac guest receives the native selection adapter, with both focus barriers', async () => {
  const source = createVaultFixture.toString(), start = source.indexOf('async function text('), end = source.indexOf('\n  async function open()', start);
  assert.ok(start > 0 && end > start);
  for (const platform of ['darwin', 'win32', 'linux']) for (const guest of [false, true]) {
    let options, windowFocused = true, guestFocused = true;const posted = [], clicked = [];
    const wc = {id: 41, isFocused: () => guestFocused}, record = guest ? {page: {view: {webContents: wc}}} : undefined;
    const win = {webContents: {id: 11}, isFocused: () => windowFocused}, proof = {};
    const scope = {assert, process: {platform}, win, proof, js: code => 'shell:' + code,
      fixture: {pageJS(owner, code) {assert.equal(owner, record);return 'guest:' + code;}},
      until() {}, click: (...args) => {clicked.push(args);return 'clicked';},
      nativeInput: {testKey(command) {posted.push(command);return true;}},
      replaceAccountControlText(args) {options = args;return 'prepared';}};
    const text = vm.runInNewContext('(' + source.slice(start, end) + ')', scope);
    assert.equal(await text('#owned-user', 'synthetic', record), 'prepared');
    assert.equal(options.win.webContents, guest ? wc : win.webContents);
    assert.equal(options.js('probe'), (guest ? 'guest:' : 'shell:') + 'probe');
    assert.equal(options.proof, proof);assert.equal(posted.length, 0);
    const barrier = () => {};options.click({beforePost: barrier});
    assert.equal(clicked[0][1].record, record);assert.equal(clicked[0][1].beforePost, barrier);
    if (platform === 'darwin' && guest) {
      assert.equal(typeof options.nativeSelectAll, 'function');
      windowFocused = false;assert.throws(options.nativeSelectAll, /window retains native focus/);
      windowFocused = true;guestFocused = false;assert.throws(options.nativeSelectAll, /field retains guest focus/);
      assert.equal(posted.length, 0);guestFocused = true;
      assert.equal(options.nativeSelectAll(), true);assert.deepEqual(posted, ['SELECT_ALL']);
    } else assert.equal(options.nativeSelectAll, undefined);
  }
});

test('native vault preparation retains packaged Mac, exact version, CI and owned-loopback guards', () => {
  const instantiate = ({platform = 'darwin', ci = 'true', packaged = true, version = '6.0.47', base = 'http://127.0.0.1:4321'} = {}) => {
    const scope = {assert, process: {platform, env: {CI: ci}}, randomUUID: () => 'synthetic-fixture-id'};
    const create = vm.runInNewContext('(' + createVaultFixture.toString() + ')', scope);
    return create({app: {isPackaged: packaged, getVersion: () => version}, fixture: {}, facts: {}, base});
  };
  assert.equal(instantiate().proof.platform, 'darwin');
  for (const options of [{platform: 'linux'}, {platform: 'win32'}, {ci: undefined}, {ci: 'false'},
    {ci: 'TRUE'}, {packaged: false}, {version: '6.0.46'}, {base: 'https://127.0.0.1:4321'},
    {base: 'http://localhost:4321'}, {base: 'http://127.0.0.1:4321/foreign'}]) {
    if (Object.hasOwn(options, 'ci') && options.ci === undefined) options.ci = '';
    assert.throws(() => instantiate(options));
  }
});
