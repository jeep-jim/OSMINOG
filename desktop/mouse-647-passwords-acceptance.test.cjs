'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {png} = require('./testfixtures/mouse-645-account-evidence.cjs');
const {FIELD_SEQUENCE} = require('./mouse-647-passwords-smoke.cjs');
const {NAME, CHECKS, verify, finalize, bind} = require('../tools/mouse-647-passwords-acceptance.cjs');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const REPORT = 'mouse-633-owner-feedback.json', LOG = 'mouse-633-owner-feedback.log';

// Synthetic rejection fixtures only: no Electron/native execution is claimed.
function fixture() {
  const flags = names => Object.fromEntries(names.split(' ').map(name => [name, true]));
  const cropped = png(16, 16), display = png(32, 32);
  const capture = {filename: 'mouse-647-password-vault.png', displayFilename: 'mouse-647-password-vault-display.png',
    source: 'globalCapture.acquire(display)', sha256: sha(cropped), displaySha256: sha(display), bytes: cropped.length,
    pixelSize: {width: 16, height: 16}, screenPixelSize: {width: 32, height: 32}};
  const proof = {schema: 1, version: '6.0.47', platform: 'darwin', physicalUserDeviceVerified: false, completed: true,
    setup: {...flags('configured unconfiguredImportRejected ackRequiredBeforeImport recoveryAcknowledged recoveryHiddenAfterAcknowledgement'), systemAvailable: false, systemAuthenticationExercised: false},
    importCopy: {...flags('missingGrantRejected clipboardMatched ownedClipboardCleared oneShotRejected'), result: {copied: true, clearAfterSeconds: 30}},
    website: {...flags('offered explicitSave wrongMasterRejected filledExact noAutomaticSubmit updatedSameEntry encryptedAtRest'), formWebContentsId: 27},
    recovery: {...flags('locked rotated oldMasterRejected entriesPreserved updatedSecretRecovered'), result: {copied: true, clearAfterSeconds: 30}},
    privateGuard: flags('blocked iconHidden lockedAfterReturn'), capture,
    fieldInputs: FIELD_SEQUENCE.map(selector => ({selector, completed: true, cleanupAcknowledged: true, budgetMs: 12000,
      startedAt: 1000, deadlineAt: 13000, elapsedMs: 100, observed: {matchesExpected: true, focused: true, documentFocused: true}})),
    nativeInputs: FIELD_SEQUENCE.map(selector => ({selector, source: 'CGEvent', posted: true, pid: 23,
      webContentsId: selector.startsWith('#owned-') ? 27 : 28, zoom: 1, contentBounds: {x: 0, y: 0, width: 100, height: 100},
      clientPoint: {x: 10, y: 20}, point: {x: 10, y: 20}, at: 1000, observedAt: 1010,
      events: [{type: 'click', trusted: true, matches: true, selector, at: 1005}]}))};
  const report = {schema: 1, version: '6.0.47', platform: 'darwin', arch: 'arm64', packaged: true, profileIsolated: true,
    physicalUserDeviceVerified: false, ok: true, restored: true, stage: 'complete', budgetMs: 240000, elapsedMs: 10000, pid: 23,
    cleanup: {restored: true, desktopStateRestored: true}, vault647: proof, captures: [capture]};
  const files = new Map([[REPORT, Buffer.from(JSON.stringify(report))],
    [LOG, Buffer.from('MOUSE_647_NATIVE_PASSWORD_VAULT_PASS\nMOUSE_633_OWNER_FEEDBACK_PASS\nMOUSE_NATIVE_PROCESS_RETURN pid=23 code=0 elapsedMs=11000\n')],
    [capture.filename, cropped], [capture.displayFilename, display]]);
  return {files, read: name => {assert.ok(files.has(name), 'Missing fixture artifact');return files.get(name);},
    edit(change) {const value = JSON.parse(files.get(REPORT));change(value);files.set(REPORT, Buffer.from(JSON.stringify(value)));}};
}

test('independent vault reader binds all raw bytes and preserves its inputs', () => {
  const f = fixture(), original = new Map([...f.files].map(([name, raw]) => [name, Buffer.from(raw)]));
  const result = verify(f.read);
  assert.equal(result.status, 'PASS');assert.deepEqual(result.checks, CHECKS);
  assert.equal(result.fieldInputs, 18);assert.equal(result.physicalUserDeviceVerified, false);
  assert.equal(result.systemAuthenticationExercised, false);assert.equal(result.artifacts.length, 4);
  for (const item of result.artifacts) {
    assert.equal(item.sha256, sha(original.get(item.file)));assert.equal(item.bytes, original.get(item.file).length);
    assert.deepEqual(f.files.get(item.file), original.get(item.file));
  }
});
test('borrowed processes, another shell, untrusted clicks and incorrect screen mapping fail', () => {
  for (const change of [r => {r.pid++;}, r => {r.vault647.website.formWebContentsId++;},
    r => {r.vault647.nativeInputs[0].webContentsId++;}, r => {r.vault647.nativeInputs[0].point.x++;},
    r => {r.vault647.nativeInputs[0].clientPoint.x = -1;}, r => {r.vault647.nativeInputs[0].events[0].at = 999;},
    r => {r.vault647.nativeInputs[0].events[0].trusted = false;},
    r => {r.vault647.nativeInputs[0].events.push({...r.vault647.nativeInputs[0].events[0]});}]) {
    const f = fixture();f.edit(change);assert.throws(() => verify(f.read));
  }
});
test('success markers cannot replace exactly one normal process exit', () => {
  for (const log of ['MOUSE_647_NATIVE_PASSWORD_VAULT_PASS\nMOUSE_633_OWNER_FEEDBACK_PASS\n',
    'MOUSE_NATIVE_PROCESS_RETURN pid=23 code=0 elapsedMs=11000\n',
    ...['pid=24 code=0 elapsedMs=11000', 'pid=23 code=-9 elapsedMs=11000', 'pid=23 code=0 elapsedMs=270001'].map(tail =>
      'MOUSE_647_NATIVE_PASSWORD_VAULT_PASS\nMOUSE_633_OWNER_FEEDBACK_PASS\nMOUSE_NATIVE_PROCESS_RETURN ' + tail + '\n')]) {
    const f = fixture();f.files.set(LOG, Buffer.from(log));assert.throws(() => verify(f.read));
  }
  const f = fixture();f.files.set(LOG, Buffer.concat([f.files.get(LOG), Buffer.from('MOUSE_NATIVE_PROCESS_RETURN pid=23 code=0 elapsedMs=11000\n')]));
  assert.throws(() => verify(f.read));
});
test('incomplete cleanup, private guard, false system claims and expanded budgets fail', () => {
  for (const change of [r => {r.cleanup.restored = false;}, r => {r.cleanup.desktopStateRestored = false;},
    r => {r.budgetMs++;}, r => {r.elapsedMs = 240001;}, r => {r.stage = 'cleanup';}, r => {r.error = {message: 'failed'};},
    r => {r.vault647.completed = false;}, r => {r.vault647.fieldInputs[0].cleanupAcknowledged = false;},
    r => {r.vault647.privateGuard.lockedAfterReturn = false;}, r => {r.vault647.setup.systemAuthenticationExercised = true;},
    r => {r.vault647.recovery.password = 'must not enter evidence';}, r => {r.platform = 'win32';}]) {
    const f = fixture();f.edit(change);assert.throws(() => verify(f.read));
  }
});
test('full screenshot hashes, header dimensions and parent capture references are checked', () => {
  for (const change of [r => {r.vault647.capture.sha256 = 'a'.repeat(64);},
    r => {r.vault647.capture.pixelSize.width++;}, r => {r.vault647.capture.bytes++;},
    r => {r.vault647.capture.displayFilename = '../foreign.png';}, r => {r.captures = [];}]) {
    const f = fixture();f.edit(change);assert.throws(() => verify(f.read));
  }
  const f = fixture(), name = 'mouse-647-password-vault-display.png', changed = Buffer.from(f.files.get(name));
  changed[changed.length - 1] ^= 1;f.files.set(name, changed);assert.throws(() => verify(f.read));
});
test('build binding re-reads actual artifacts and rejects stale evidence or symlinked files', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mouse647-reader-'));t.after(() => fs.rmSync(directory, {recursive: true, force: true}));
  const f = fixture();for (const [name, raw] of f.files) fs.writeFileSync(path.join(directory, name), raw);
  const result = finalize(directory), binding = bind(directory), raw = fs.readFileSync(path.join(directory, NAME));
  assert.deepEqual(JSON.parse(raw), result);assert.equal(binding.sha256, sha(raw));assert.equal(binding.bytes, raw.length);
  fs.appendFileSync(path.join(directory, LOG), 'additional unbound bytes\n');assert.throws(() => bind(directory));
  fs.writeFileSync(path.join(directory, LOG), f.files.get(LOG));assert.deepEqual(bind(directory), binding);
  const display = 'mouse-647-password-vault-display.png', moved = path.join(directory, 'moved.png');
  fs.renameSync(path.join(directory, display), moved);fs.symlinkSync(moved, path.join(directory, display));
  assert.throws(() => bind(directory));
});
