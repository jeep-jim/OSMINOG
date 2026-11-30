'use strict';

// Installed Mac acceptance only. All text is entered through the retained
// native focus/edit observer; no vault, page-preload or authorization seam is
// replaced. The form and every credential belong to this isolated CI profile.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {randomUUID, createHash} = require('node:crypto');
const {replaceAccountControlText, postNativeClick} = require('./mouse-645-account-smoke.cjs');
const {installInputProbe} = require('./mouse-633-smoke-helpers.cjs');
const FIELD_SEQUENCE = Object.freeze([
  '#password-setup-form [name="password"]', '#password-setup-form [name="confirm"]',
  '#password-search', '#password-auth-form [name="password"]',
  '#owned-user', '#owned-password', '#owned-user', '#owned-password',
  '#password-search', '#password-auth-form [name="password"]', '#password-auth-form [name="password"]', '#owned-password',
  '#password-recover-form [name="code"]', '#password-recover-form [name="password"]', '#password-recover-form [name="confirm"]',
  '#password-search', '#password-auth-form [name="password"]', '#password-auth-form [name="password"]'
]);

function formHTML() {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>Owned Mouse47 sign-in fixture</title>
<style>body{font:16px system-ui;background:#f3f0e8;color:#18252d;margin:24px}form{display:grid;gap:16px;max-width:360px}label{display:grid;gap:6px}input,button{font:inherit;min-height:36px;box-sizing:border-box;width:100%}</style>
<h1>Owned local sign-in</h1><form id="owned-login" action="/password-login" method="post"><label>Username<input id="owned-user" name="username" autocomplete="username"></label><label>Password<input id="owned-password" name="password" type="password" autocomplete="current-password"></label><button id="owned-submit" type="submit">Sign in</button></form>
<script>globalThis.mouse647Form={submits:[]};document.querySelector('form').addEventListener('submit',event=>{event.preventDefault();mouse647Form.submits.push({trusted:event.isTrusted,at:Date.now()});});</script></html>`;
}

// CI-only observer of the product's existing event stream. Calling passwords
// state() would itself publish page policies, so diagnostics must never do so.
// Only context/state booleans are retained; no origin, username or secret bytes.
function installVaultContextObserver(scope = globalThis) {
  scope.__mouse647VaultContext?.dispose();
  const events = [];let received = 0, stopped = false;
  const unsubscribe = scope.MouseNative.onPasswords(event => {
    if (stopped || !['state', 'form', 'locked'].includes(event?.kind)) return;
    const row = {sequence: ++received, at: Date.now(), kind: event.kind};
    const boolean = value => typeof value === 'boolean' ? value : null;
    if (event.kind === 'form') row.hasForm = boolean(event.hasPassword);
    else if (event.kind === 'state') {
      const state = event.state || {};
      for (const key of ['configured', 'unlocked', 'recoveryAcknowledged', 'private']) row[key] = boolean(state[key]);
      row.hasForm = boolean(state.context?.hasForm);
      row.fillEnabled = boolean(state.settings?.fill);
    }
    if (events.length === 16) events.shift();events.push(row);
  });
  const observer = {read: () => ({received, events: events.map(row => ({...row}))}),
    dispose() {if (stopped) return;stopped = true;try {unsubscribe?.();}
      finally {if (scope.__mouse647VaultContext === observer) delete scope.__mouse647VaultContext;}}};
  scope.__mouse647VaultContext = observer;
}

function vaultReadinessReadback(scope = globalThis) {
  const document = scope.document, dialog = document.querySelector('#mouse-password-dialog');
  const hidden = selector => {const element = document.querySelector(selector);return element ? element.hidden === true : null;};
  const inputs = document.querySelectorAll('#password-entries .password-entry .password-actions button');
  return {dialogOpen: dialog?.open === true, dialogModal: dialog?.matches?.(':modal') === true,
    authHidden: hidden('#password-auth'), listHidden: hidden('#password-list-section'),
    recoveryHidden: hidden('#password-recovery-code'),
    privateMode: typeof scope.MouseTest?.model?.privateMode === 'boolean' ? scope.MouseTest.model.privateMode : null,
    entries: document.querySelectorAll('#password-entries .password-entry').length,
    actionDisabled: Array.from(inputs).slice(0, 8).map(button => button.disabled === true),
    events: scope.__mouse647VaultContext?.read() || null};
}

function vaultFailureReadback(read, scope = globalThis) {
  let observed;
  try {observed = read(scope);}catch {observed = {diagnosticError: 'readback-failed'};}
  finally {
    try {scope.__mouse647VaultContext?.dispose();}
    catch {observed.observerCleanupFailed = true;}
    finally {scope.MouseTest.passwordsUI.close();}
  }
  return observed;
}

function assertVaultProof(proof, {privateGuard = true} = {}) {
  assert.equal(proof.schema, 1);assert.equal(proof.version, '6.0.47');assert.equal(proof.platform, 'darwin');
  assert.equal(proof.physicalUserDeviceVerified, false);
  assert.equal(typeof proof.setup?.systemAvailable, 'boolean');assert.equal(proof.setup.systemAuthenticationExercised, false);
  for (const [section, names] of Object.entries({
    setup: ['configured', 'unconfiguredImportRejected', 'ackRequiredBeforeImport', 'recoveryAcknowledged', 'recoveryHiddenAfterAcknowledgement'],
    importCopy: ['missingGrantRejected', 'clipboardMatched', 'ownedClipboardCleared', 'oneShotRejected'],
    website: ['offered', 'explicitSave', 'wrongMasterRejected', 'filledExact', 'noAutomaticSubmit', 'updatedSameEntry', 'encryptedAtRest'],
    recovery: ['locked', 'rotated', 'oldMasterRejected', 'entriesPreserved', 'updatedSecretRecovered']
  })) for (const name of names) assert.equal(proof[section]?.[name], true, section + '.' + name);
  assert.deepEqual(proof.importCopy.result, {copied: true, clearAfterSeconds: 30});
  assert.deepEqual(proof.recovery.result, {copied: true, clearAfterSeconds: 30});
  assert.deepEqual(proof.fieldInputs?.map(input => input.selector), FIELD_SEQUENCE);
  for (const input of proof.fieldInputs) {
    assert.equal(input.completed, true);assert.equal(input.cleanupAcknowledged, true);
    assert.equal(input.budgetMs, 12000);assert.equal(input.deadlineAt - input.startedAt, 12000);assert.ok(input.elapsedMs >= 0 && input.elapsedMs < 12000);
    assert.equal(input.observed?.matchesExpected, true);assert.equal(input.observed?.focused, true);
    assert.equal(input.observed?.documentFocused, true);assert.ok(!input.error && !input.cleanupError);
  }
  assert.ok(Array.isArray(proof.nativeInputs) && proof.nativeInputs.length >= 16);
  for (const input of proof.nativeInputs) {
    assert.equal(input.source, 'CGEvent');assert.equal(input.posted, true);
    assert.ok(Number.isSafeInteger(input.pid) && input.pid > 0 && Number.isSafeInteger(input.webContentsId) && input.webContentsId > 0);
    assert.ok(input.events?.some(event => event.type === 'click' && event.trusted === true && event.matches === true && event.selector === input.selector));
    assert.ok(input.observedAt >= input.at);
  }
  assert.ok(proof.capture?.filename && /^[a-f0-9]{64}$/.test(proof.capture.sha256));
  if (privateGuard) for (const name of ['blocked', 'iconHidden', 'lockedAfterReturn']) assert.equal(proof.privateGuard?.[name], true, 'privateGuard.' + name);
  const scan = value => {
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      assert.ok(!['password', 'recoveryCode', 'masterPassword', 'expected', 'value', 'credential'].includes(key), 'Raw secret field in native vault receipt');scan(child);
    }
  };scan(proof);
  return true;
}

function createVaultFixture({app, win, fixture, nativeInput, importService, importEvents, clipboard, facts, file, base, screenCapture}) {
  assert.equal(process.platform, 'darwin');assert.equal(app.isPackaged, true);assert.equal(app.getVersion(), '6.0.47');
  assert.equal(process.env.CI, 'true');assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
  const proof = {schema: 1, version: '6.0.47', platform: 'darwin', physicalUserDeviceVerified: false,
    source: 'Installed app, native pointer input, real local vault and isolated loopback login form',
    setup: {}, importCopy: {}, website: {}, recovery: {}, fieldInputs: [], nativeInputs: [], hitReadiness: [], completed: false};
  facts.vault647 = proof;
  let master = 'Owned vault phrase ' + randomUUID(), recoveryCode = '', disposed = false;
  const js = code => fixture.js(code), until = (...args) => fixture.until(...args);
  const state = () => js('MouseNative.passwords("state")');

  async function click(selector, {record, until: wait = until, beforePost = () => {}} = {}) {
    assert.equal(disposed, false);
    app.focus({steal: true});win.show();win.focus();
    const wc = record ? record.page.view.webContents : win.webContents;
    const read = record ? code => fixture.pageJS(record, code) : js;
    wc.focus();await wait(() => win.isFocused(), 'vault native window focus');
    await read('document.querySelector(' + JSON.stringify(selector) + ')?.scrollIntoView({block:"nearest",inline:"nearest"});true');
    const target = record ? {webContents: wc, getContentBounds() {
      const origin = win.getContentBounds(), bounds = record.page.bounds;
      return {x: origin.x + bounds.x, y: origin.y + bounds.y, width: bounds.width, height: bounds.height};
    }} : win;
    return postNativeClick({selector, win: target, nativeInput, js: read, until: wait, beforePost, ledger: proof.nativeInputs,
      readinessLedger: proof.hitReadiness, readinessContext: record ? undefined : vaultReadinessReadback});
  }
  async function text(selector, value, record) {
    const read = record ? code => fixture.pageJS(record, code) : js;
    const target = record ? {webContents: record.page.view.webContents} : win;
    return replaceAccountControlText({selector, value, win: target, js: read, until,
      click: options => click(selector, {...options, record}), proof,
      // Electron sendInputEvent forwards Blink keys without AppKit's edit
      // command interpretation. Only the owned Mac guest needs a native Cmd+A;
      // shell editing keeps its existing production before-input handler.
      nativeSelectAll: record && process.platform === 'darwin' ? () => {
        assert.equal(win.isFocused(), true, 'Owned vault window retains native focus');
        assert.equal(target.webContents.isFocused(), true, 'Owned vault field retains guest focus');
        return nativeInput.testKey('SELECT_ALL');
      } : undefined});
  }
  async function open() {
    if (!await js('document.querySelector("#mouse-password-dialog").open')) await click('#passwords-button');
    await until(() => js('document.querySelector("#mouse-password-dialog").open'), 'vault dialog opens');
  }
  async function close() {
    if (await js('document.querySelector("#mouse-password-dialog").open')) await click('#mouse-password-dialog .password-close');
    await until(() => js('!document.querySelector("#mouse-password-dialog").open'), 'vault dialog closes');
  }
  async function choose(username, index) {
    await open();await text('#password-search', username);
    await until(() => js('document.querySelectorAll("#password-entries .password-entry").length===1'), 'one exact owned vault entry');
    assert.equal(await js('document.querySelector("#password-entries .password-entry span").textContent===' + JSON.stringify(username)), true);
    await click('#password-entries .password-entry .password-actions button:nth-child(' + index + ')');
    await until(() => js('!document.querySelector("#password-auth").hidden'), 'fresh master confirmation is visible');
  }
  async function authenticate(password) {
    await text('#password-auth-form [name="password"]', password);
    await click('#password-auth-form button[type="submit"]');
  }
  async function noCopyGrant(id) {
    await assert.rejects(importService.handle('credentials/copy', {id}), error => error.code === 'MOUSE_PASSWORD_AUTH_REQUIRED');
    return true;
  }
  async function acknowledgeCode() {
    let code;
    await until(async () => { code = await js('document.querySelector("#password-recovery-code code").textContent');return /^MOUSE47-(?:[A-F0-9]{8}-){7}[A-F0-9]{8}$/.test(code); }, 'actual recovery code is presented');
    const before = await state();assert.equal(before.unlocked, true);assert.equal(before.recoveryAcknowledged, false);
    await assert.rejects(importService.handle('passwords'), error => error.code === 'MOUSE_PASSWORD_ACK_REQUIRED');
    await click('[data-pw="ack-recovery"]');
    await until(async () => (await state()).recoveryAcknowledged === true, 'explicit recovery acknowledgement');
    assert.equal(await js('document.querySelector("#password-recovery-code code").textContent===""'), true);
    return code;
  }
  async function setup() {
    await js('(' + installVaultContextObserver.toString() + ')()');
    const before = await state();assert.equal(before.configured, false);assert.equal(before.unlocked, false);
    await assert.rejects(importService.handle('passwords'), error => error.code === 'MOUSE_PASSWORD_UNCONFIGURED');
    proof.setup.unconfiguredImportRejected = true;
    await open();await text('#password-setup-form [name="password"]', master);await text('#password-setup-form [name="confirm"]', master);
    await click('#password-setup-form button[type="submit"]');
    recoveryCode = await acknowledgeCode();
    const after = await state();assert.equal(after.configured, true);assert.equal(after.unlocked, true);
    Object.assign(proof.setup, {configured: true, ackRequiredBeforeImport: true, recoveryAcknowledged: true,
      recoveryHiddenAfterAcknowledgement: true, systemAvailable: after.systemAvailable, systemAuthenticationExercised: false});
    await close();return proof.setup;
  }
  async function copied({id, username, password, section = proof.importCopy, oldMaster}) {
    section.missingGrantRejected = await noCopyGrant(id);
    const firstImport = importEvents.length;
    await choose(username, 3);
    if (oldMaster) {
      await authenticate(oldMaster);
      await until(() => js('document.querySelector("#password-notice").dataset.error==="true"'), 'old master rejected after recovery');
      section.oldMasterRejected = true;
      assert.equal(await js('!document.querySelector("#password-auth").hidden'), true);
    }
    await authenticate(master);
    await until(() => js('document.querySelector("#password-auth").hidden'), 'authenticated copy completes');
    const actual = importEvents.slice(firstImport).find(event => event.action === 'credentials/copy' && !event.error);
    assert.deepEqual(actual?.result, {copied: true, clearAfterSeconds: 30});section.result = structuredClone(actual.result);
    assert.equal((await clipboard.readText()) === password, true);section.clipboardMatched = true;
    section.oneShotRejected = await noCopyGrant(id);
    await importService.clearClipboard();assert.equal((await clipboard.readText()) === '', true);section.ownedClipboardCleared = true;
    await close();return {result: structuredClone(actual.result), clipboardMatched: true, ownedClipboardCleared: true};
  }
  async function exerciseWebsite() {
    const username = 'owned47-' + randomUUID(), firstPassword = 'Owned first site ' + randomUUID(), updatedPassword = 'Owned changed site ' + randomUUID();
    const before = await js('MouseNative.passwords("list")'), originalRecords = fixture.records.slice();
    const record = await fixture.open(base + '/password-login', 647, {prepare: false});
    await fixture.setLayout([record, originalRecords[1]]);
    await fixture.pageJS(record, '(' + installInputProbe.toString() + ')()');
    await text('#owned-user', username, record);await text('#owned-password', firstPassword, record);await click('#owned-submit', {record});
    await until(() => js('document.querySelector("#passwords-button").dataset.pending==="true"'), 'actual trusted form offers save');
    assert.equal((await js('MouseNative.passwords("list")')).total, before.total);proof.website.offered = true;
    await open();await click('[data-pw="save"]');
    await until(() => js('document.querySelector("#passwords-button").dataset.pending==="false"'), 'explicit save completed in the real UI');
    let entry;await until(async () => {const list = await js('MouseNative.passwords("list",{query:' + JSON.stringify(username) + '})');entry = list.items[0];return list.total === 1;}, 'explicit site Save is persisted');
    assert.equal(entry.origin, base);assert.equal(entry.username, username);assert.equal((await js('MouseNative.passwords("list")')).total, before.total + 1);proof.website.explicitSave = true;
    await close();await text('#owned-user', '', record);await text('#owned-password', '', record);await click('#owned-password', {record});
    await choose(username, 1);await authenticate('wrong owned master phrase');
    await until(() => js('document.querySelector("#password-notice").dataset.error==="true"'), 'wrong master cannot fill');
    assert.equal(await fixture.pageJS(record, 'document.querySelector("#owned-password").value===""'), true);proof.website.wrongMasterRejected = true;
    await authenticate(master);await until(() => js('!document.querySelector("#mouse-password-dialog").open'), 'real selected form fill completes');
    assert.equal(await fixture.pageJS(record, 'document.querySelector("#owned-user").value===' + JSON.stringify(username) + '&&document.querySelector("#owned-password").value===' + JSON.stringify(firstPassword)), true);
    const submits = await fixture.pageJS(record, 'mouse647Form.submits');assert.equal(submits.length, 1);assert.equal(submits[0].trusted, true);
    Object.assign(proof.website, {filledExact: true, noAutomaticSubmit: true, formWebContentsId: record.page.view.webContents.id, origin: base});
    await text('#owned-password', updatedPassword, record);await click('#owned-submit', {record});
    await until(() => js('document.querySelector("#passwords-button").dataset.pending==="true"'), 'changed owned password offers update');
    await open();await click('[data-pw="save"]');
    await until(() => js('document.querySelector("#passwords-button").dataset.pending==="false"'), 'explicit update completed in the real UI');
    await until(async () => {const list = await js('MouseNative.passwords("list",{query:' + JSON.stringify(username) + '})');return list.total === 1 && list.items[0].id === entry.id;}, 'site update keeps one credential identity');
    assert.equal((await js('MouseNative.passwords("list")')).total, before.total + 1);proof.website.updatedSameEntry = true;
    const encrypted = await fs.readFile(file);
    for (const secret of [username, firstPassword, updatedPassword, master, recoveryCode]) assert.equal(encrypted.includes(Buffer.from(secret)), false);
    Object.assign(proof.website, {encryptedAtRest: true, cipherBytes: encrypted.length, cipherSha256: createHash('sha256').update(encrypted).digest('hex')});
    const preserved = await js('MouseNative.passwords("list")');
    await click('[data-pw="lock"]');await until(async () => (await state()).unlocked === false, 'vault locks before recovery');proof.recovery.locked = true;
    await click('[data-pw="recovery-mode"]');
    const previousMaster = master, previousCode = recoveryCode;master = 'Recovered owned phrase ' + randomUUID();
    await text('#password-recover-form [name="code"]', recoveryCode);await text('#password-recover-form [name="password"]', master);await text('#password-recover-form [name="confirm"]', master);
    await click('#password-recover-form button[type="submit"]');recoveryCode = await acknowledgeCode();assert.equal(recoveryCode === previousCode, false);proof.recovery.rotated = true;
    assert.deepEqual(await js('MouseNative.passwords("list")'), preserved);proof.recovery.entriesPreserved = true;
    await copied({id: entry.id, username, password: updatedPassword, section: proof.recovery, oldMaster: previousMaster});proof.recovery.updatedSecretRecovered = true;
    await open();proof.capture = await screenCapture('mouse-647-password-vault.png', 'native vault after recovery and acknowledgement; no visible secret');await close();
    await fixture.setLayout(originalRecords);
    assertVaultProof(proof, {privateGuard: false});proof.completed = true;return proof;
  }
  async function privateState() {
    const value = await js('MouseNative.passwords("state").then(s=>({available:s.available===true,unlocked:s.unlocked===true,private:s.private===true}),()=>({rejected:true}))');
    assert.equal(value.rejected === true || value.available === false && value.unlocked === false && value.private === true, true);
    await until(() => js('!document.querySelector("#passwords-button")||document.querySelector("#passwords-button").hidden'), 'vault icon hidden in private mode');
    const iconHidden = true;
    proof.privateGuard = {blocked: true, iconHidden: true};
  }
  async function returnedFromPrivate() {
    assert.equal((await state()).unlocked, false);proof.privateGuard.lockedAfterReturn = true;assertVaultProof(proof);
  }
  async function hideSecretsForFailure() {
    proof.failureReadback = await js('(' + vaultFailureReadback.toString() + ')(' + vaultReadinessReadback.toString() + ')');
    assert.equal(await js('document.querySelector("#password-recovery-code code").textContent===""&&Array.from(document.querySelectorAll("#mouse-password-dialog input[type=password]")).every(input=>input.value==="")'), true);
  }
  async function cleanup() {
    try {if (!disposed) {await js('(()=>{try{globalThis.__mouse647VaultContext?.dispose();}catch{}'
      + 'finally{MouseTest.passwordsUI.close();}return MouseNative.passwords("lock");})()');await importService.flush();}}
    finally {disposed = true;master = '';recoveryCode = '';}
  }
  return {setup, copied, exerciseWebsite, privateState, returnedFromPrivate, hideSecretsForFailure, cleanup, proof};
}

module.exports = {createVaultFixture, assertVaultProof, formHTML, FIELD_SEQUENCE, installVaultContextObserver, vaultReadinessReadback, vaultFailureReadback};
