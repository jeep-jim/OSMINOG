'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {assertVaultProof, formHTML, FIELD_SEQUENCE} = require('./mouse-647-passwords-smoke.cjs');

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
