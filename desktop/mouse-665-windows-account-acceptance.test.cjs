'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {createHash} = require('node:crypto');
const smoke = require('./mouse-665-windows-retained-645-account-smoke.cjs');
const reader = require('../tools/mouse665-windows-account-verify.cjs');
const {exportWorkspace, mergeWorkspace} = require('./mouse-config-sync.cjs');
const L = require('./mouse/layout.js');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function workspace() {
  const value = exportWorkspace({}), room = value.desktops.items[0];
  value.desktops.active = room.id; room.name = 'Four local chats'; room.layout.tree = L.preset(4);
  room.layout.slots = {}; room.layout.tabOrder = []; room.layout.pinnedPanes = {};
  for (let index = 1; index <= 4; index++) {
    const id = String(index).repeat(8) + '-1111-4111-8111-111111111111';
    value.tabs.push({id, url: 'http://127.0.0.1:32123/page/' + index, lane: 'main'});
    value.desktops.members[id] = room.id; room.layout.slots['p' + index] = id; room.layout.tabOrder.push(id);
  }
  room.layout.pinnedPanes.p1 = value.tabs[0].id;
  return value;
}
function live() {
  const state = workspace();
  return {pid: 101, shellWebContentsId: 10, shellTimeOrigin: 100000, userData: 'D:\\Mouse test',
    sessionStoragePath: 'D:\\Mouse test\\Partitions\\persist-mouse', workspace: state,
    pages: state.tabs.map((row, index) => ({id: row.id, url: row.url, webContentsId: 11 + index,
      navigationEpoch: 0, timeOrigin: 100100 + index}))};
}
function envelope() {
  const before = live(), row = {index: 4, pid: before.pid, runId: 'a'.repeat(32), completedAt: 200000,
    executableSha256: 'b'.repeat(64), sessionStoragePath: before.sessionStoragePath, transitionKind: 'in-place',
    inPlace: {kind: 'login', ownerAfter: 2, before, after: structuredClone(before)}};
  const seal = () => {
    const bytes = Buffer.from(JSON.stringify(row));
    return {bytes, continuation: {schema: 1, runId: row.runId, index: row.index, next: 5, pid: row.pid,
      completedAt: row.completedAt, executableSha256: row.executableSha256, stageSha256: digest(bytes)}};
  };
  return {row, seal, check() { const sealed = seal(); return reader.verifyInPlaceTransition(row, sealed.continuation, sealed.bytes, before.userData); }};
}
test('new retained chain observes nine actual processes and fourteen stages without fictional authentication exits', () => {
  const {STAGES, IN_PLACE, LAUNCHES, INSTALLED_PROCESSES} = smoke.constants;
  assert.equal(STAGES.length, 14); assert.equal(INSTALLED_PROCESSES, 9);
  assert.deepEqual(IN_PLACE, [0, 2, 4, 7, 10]);
  assert.deepEqual(LAUNCHES.flat().slice().sort((a, b) => a - b), STAGES.map(row => row.index));
  for (const chain of LAUNCHES) for (let index = 0; index < chain.length - 1; index++) assert.equal(STAGES[chain[index]].next, chain[index + 1]);
  assert.equal(STAGES[12].profile, 2); assert.equal(STAGES[12].operation, 'finish');
});
test('real CIM creation identity distinguishes reused Windows PIDs and cannot be replaced by renderer timing', () => {
  const executable = 'D:\\Mouse\\Mouse Browser.exe', raw = {ProcessId: 101, ParentProcessId: 90,
    ExecutablePath: executable, CreationDate: '2026-12-08T05:00:00.1234567Z'};
  const first = reader.parseWindowsProcess(JSON.stringify(raw), 101, executable);
  const second = reader.parseWindowsProcess(JSON.stringify({...raw, CreationDate: '2026-12-08T05:00:03.1234567Z'}), 101, executable);
  assert.notEqual(reader.windowsProcessIdentity(first), reader.windowsProcessIdentity(second));
  assert.equal(reader.windowsProcessIdentity(first), reader.windowsProcessIdentity({...first}));
  for (const CreationDate of [undefined, null, 12345, 'renderer-time-origin', '2026-12-08T05:00:00.123Z'])
    assert.throws(() => reader.parseWindowsProcess(JSON.stringify({...raw, CreationDate}), 101, executable), /CreationDate/);
});
test('cleanup never terminates a different Windows lifetime that reused an owned PID', async () => {
  const executable = 'D:\\Mouse\\Mouse Browser.exe', signals = [];
  const result = await reader.terminateOwnedProcesses([101], executable, {
    creationDates: new Map([[101, '2026-12-08T05:00:00.1234567Z']]),
    observe: async () => ({pid: 101, executable, creationDate: '2026-12-08T05:00:03.1234567Z'}),
    signal: (pid, signal) => signals.push({pid, signal})});
  assert.equal(result.completed, true); assert.equal(result.processes[0].superseded, true);
  assert.deepEqual(result.processes[0].signals, []); assert.ok(signals.every(row => row.pid === 101 && row.signal === 0));
});
test('independent reader binds a real in-place continuation to unchanged four-view identities and bytes', () => {
  const fixture = envelope(); assert.equal(fixture.check(), true);
  const sealed = fixture.seal(); sealed.continuation.stageSha256 = 'c'.repeat(64);
  assert.throws(() => reader.verifyInPlaceTransition(fixture.row, sealed.continuation, sealed.bytes, fixture.row.inPlace.before.userData), /boundary/);
});
test('rehashing a claimed PASS cannot conceal a relaunch, view replacement, reload, room move or storage replacement', () => {
  const mutations = [after => after.pid++, after => after.shellWebContentsId++, after => after.shellTimeOrigin++,
    after => after.pages[0].webContentsId++, after => after.pages[2].timeOrigin++, after => after.pages.pop(),
    after => after.userData += '-different', after => after.sessionStoragePath += '-different',
    after => after.workspace.desktops.active = after.workspace.desktops.items[1].id,
    after => after.workspace.desktops.items[0].layout.slots.p1 = '',
    after => delete after.workspace.desktops.items[0].layout.pinnedPanes.p1];
  for (const mutate of mutations) { const fixture = envelope(); mutate(fixture.row.inPlace.after); assert.throws(() => fixture.check()); }
});
test('cold reader preserves room semantics independently of the merge implementation and still permits global settings', () => {
  const before = workspace(), permitted = structuredClone(before); permitted.preferences.theme = 'dark';
  assert.equal(reader.verifyColdLocalRooms(before, permitted), true);
  const remote = structuredClone(before), room = remote.desktops.items[0];
  room.name = 'Remote room'; room.layout.tree = L.preset(2); room.layout.slots = {}; room.layout.pinnedPanes = {};
  const oldColdImport = mergeWorkspace(before, before, remote);
  assert.equal(oldColdImport.tabs.length, 4, 'The concrete old bug keeps IDs while losing placed chats');
  assert.throws(() => reader.verifyColdLocalRooms(before, oldColdImport), /room/);
  for (const mutate of [after => after.desktops.items[0].name = 'renamed', after => after.desktops.items[0].layout.slots.p1 = '',
    after => delete after.desktops.items[0].layout.pinnedPanes.p1,
    after => after.desktops.members[after.tabs[0].id] = after.desktops.items[1].id,
    after => after.desktops.active = after.desktops.items[1].id]) {
    const after = structuredClone(before); mutate(after); assert.throws(() => reader.verifyColdLocalRooms(before, after));
  }
});
function literalTransition(filename, {replaceView = false} = {}) {
  const source = fs.readFileSync(path.join(__dirname, filename), 'utf8'), start = source.indexOf('  async function transition(payload = {}) {'), end = source.indexOf('  try {\n    await save();', start);
  assert.ok(start > 0 && end > start);
  const before = live(), facts = {runId: 'a'.repeat(32), pid: before.pid, executableSha256: 'b'.repeat(64)}, writes = [], calls = [];
  let saved, snapshots = 0, continued = false;
  const context = {assert, path, spec: smoke.constants.STAGES[4], STAGES: smoke.constants.STAGES, IN_PLACE: smoke.constants.IN_PLACE,
    facts, STAGE_FILE: smoke.constants.STAGE_FILE, staged: {index: 4}, base: '/owned/profile', output: '/owned/evidence', filename: '/owned/evidence/stage.json',
    profileContext: {active: null}, process: {pid: before.pid}, watchdog: 1, clearTimeout() {}, console: {log() {}},
    js: async () => ({}), presentationReadback() {}, liveIdentity: async () => {
      const value = structuredClone(before); if (++snapshots > 1 && replaceView) value.pages[0].webContentsId++; return value;
    }, call: async action => { calls.push(action); context.profileContext.active = 2; },
    save: async () => { saved = Buffer.from(JSON.stringify(facts)); }, sha: digest,
    writePrivateJSON: async (file, data) => { writes.push({file, data}); }, fsp: {readFile: async () => saved},
    reportName: smoke.reportName, ctx: {sameLiveServices: true}, smoke: async ctx => { assert.equal(ctx, context.ctx); continued = true; return 'continued'; },
    app: {relaunch() { throw Error('Unexpected relaunch'); }, quit() { throw Error('Unexpected quit'); }},
    win: {isDestroyed: () => false, webContents: {isDestroyed: () => false}}, fail: async error => { throw error; }};
  vm.createContext(context); vm.runInContext(source.slice(start, end) + '\nglobalThis.executeTransition=transition;', context);
  return {run: () => context.executeTransition({accountId: 2}), facts, writes, calls, continued: () => continued};
}
test('literal installed producer advances login in the same process; the retained64 caller would wait forever for a relaunch', async () => {
  const current = literalTransition('mouse-665-windows-retained-645-account-smoke.cjs');
  assert.equal(await current.run(), 'continued'); assert.deepEqual(current.calls, ['login']); assert.equal(current.continued(), true);
  assert.equal(current.writes.length, 2); assert.equal(current.writes[1].data.next, 5); assert.equal(current.writes[1].data.pid, 101);
  const old = literalTransition('mouse-664-windows-retained-645-account-smoke.cjs'); let finished = false;
  void old.run().then(() => { finished = true; }); await new Promise(setImmediate);
  assert.deepEqual(old.calls, ['login']); assert.equal(finished, false); assert.equal(old.continued(), false);
});
test('literal installed producer rejects replacement of a live page before emitting a continued-stage receipt', async () => {
  const changed = literalTransition('mouse-665-windows-retained-645-account-smoke.cjs', {replaceView: true});
  await assert.rejects(changed.run(), /retain every live view/); assert.equal(changed.continued(), false); assert.equal(changed.writes.length, 0);
});
function vaultProof() {
  const selectors = ['#settings-button', '.settings-nav-item[data-settings-page="imports"]', '#settings-password-manager',
    '#owned656-submit', '#password-save-now', '[data-pw="lock"]', '#password-unlock-form button[type="submit"]', '#private-button'];
  const proof = {schema: 1, version: '6.0.65', platform: 'win32', arch: 'x64', pid: 101, accountId: 2,
    packaged: true, physicalUserDeviceVerified: false, startedAt: 100, completedAt: 900, completed: true,
    binding: Object.fromEntries(['configured','accountBound','sameMouseIdCredential','noExtraMasterSetup','noRecoveryCode','managementInSettings','noFooterKey'].map(key => [key,true])),
    website: Object.fromEntries(['trustedSubmit','explicitSave','encryptedAtRest','wrongPasswordRejected','filledExact','noAutomaticSubmit',
      'savedWhileLocked','savePromptHasNoKeyField','primaryPreservedDuringSave','pendingOsEncrypted','revealedAfterSingleUnlock','repeatedItemAuthAbsent','revealCleared'].map(key => [key,true])),
    privateGuard: {enteredViaNative: true, blocked: true, iconHidden: true, lockedAfterReturn: true},
    preservation: {workspaceRestored: true, sameAccount: true, ownedPagesClosed: true, realSyncRestored: true},
    nativeInputs: Array.from({length: 20}, (_, index) => { const selector = selectors[index % selectors.length]; return {selector,
      pid: 101, webContentsId: 10, source: 'User32', posted: true, at: 200, observedAt: 210,
      events: [{type: 'click', trusted: true, matches: true, selector}]}; }),
    fieldInputs: Array.from({length: 8}, () => ({completed: true, cleanupAcknowledged: true, budgetMs: 12000,
      elapsedMs: 100, observed: {matchesExpected: true, focused: true, documentFocused: true}})),
    resultReadiness: [1,2,2].map(action => ({action, startedAt: 300, completedAt: 350, samples: [{requestedAt: 300,
      receivedAt: 340, rendererAt: 310, ready: true, ariaBusy: 'false', loadingVisible: false, authVisible: false, entryCount: 1,
      dialogOpen: true, listVisible: true, queryMatches: true, entryMatches: true, targetAttached: true, targetEnabled: true}]})),
    primaryBefore: {filename: 'mouse-645-account-01-vault-before.enc', bytes: 100, sha256: '1'.repeat(64)},
    pendingFile: {filename: 'mouse-645-account-01-vault-pending.enc', bytes: 100, sha256: '2'.repeat(64), realSafeStorage: true, accountId: 2, entryCount: 1},
    encryptedFile: {filename: 'mouse-645-account-01-vault-final.enc', bytes: 100, sha256: '3'.repeat(64)},
    capture: {pid: 101, filename: 'mouse-645-account-01-vault.png', sha256: '4'.repeat(64), source: 'globalCapture.acquire(display)', kind: 'screen', match: {accepted: true}}};
  proof.binding.systemAuthenticationExercised = false; return proof;
}
test('vault receipt requires keyless locked save and repeated use of one explicit view instead of the obsolete per-item key form', () => {
  const {assertProof} = require('./mouse-665-windows-retained-656-vault-smoke.cjs');
  assert.equal(assertProof(vaultProof()), true);
  for (const mutate of [proof => proof.website.savedWhileLocked = false, proof => proof.website.primaryPreservedDuringSave = false,
    proof => proof.website.pendingOsEncrypted = false, proof => proof.website.repeatedItemAuthAbsent = false,
    proof => proof.pendingFile.accountId = 3, proof => proof.encryptedFile.sha256 = proof.primaryBefore.sha256,
    proof => proof.resultReadiness.pop(), proof => { const row = proof.nativeInputs[0]; row.selector = '#password-auth-form button[type="submit"]'; row.events[0].selector = row.selector; }]) {
    const proof = vaultProof(); mutate(proof); assert.throws(() => assertProof(proof));
  }
});

test('current account reader accepts actual v5 live-directory claims, explicit selection and fresh-guest logout', async t => {
  const {MouseProfileContext} = require('./mouse-profile-context.cjs');
  const base = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'mouse665-reader-owner-'));
  t.after(() => fs.rmSync(base, {recursive: true, force: true}));
  const record = context => ({guestGeneration: context.guestGeneration,
    selector: JSON.parse(fs.readFileSync(context.marker, 'utf8'))});
  const check = (context, profile) => reader.verifyProfileDirectoryOwner(record(context), {profile},
    {profileBase: base, userData: context.directory, guestIsolated: context.guestIsolated, paths: path});
  const initial = new MouseProfileContext(base);
  assert.equal(reader.verifyProfileDirectoryOwner({selector: null, guestGeneration: null}, {profile: null},
    {profileBase: base, userData: base, guestIsolated: false, paths: path}), true);
  await initial.activate(2);
  assert.equal(record(initial).selector.v, 5); assert.equal(initial.directory, base);
  assert.equal(record(initial).selector.selectedStorage, 'base'); assert.equal(check(initial, 2), true);
  await initial.select(null, {isolateGuest: true, freshGuest: true});
  const guest = new MouseProfileContext(base);
  assert.notEqual(guest.directory, base); assert.equal(record(guest).selector.selectedStorage, null);
  assert.equal(check(guest, null), true);
  const liveDirectory = guest.directory;
  await guest.activate(2);
  assert.equal(guest.directory, liveDirectory); assert.equal(check(guest, 2), true);
  assert.equal(record(guest).selector.bindings.filter(value => value.accountId === 2).length, 2);
  // The v5 selector, not the ordering of this account's historical bindings,
  // chooses the real directory when the production context is reopened.
  const selected = record(guest).selector; selected.bindings.reverse();
  fs.writeFileSync(guest.marker, JSON.stringify(selected), {mode: 0o600});
  const reopened = new MouseProfileContext(base);
  assert.equal(reopened.directory, liveDirectory); assert.equal(check(reopened, 2), true);
  assert.notEqual(selected.bindings.at(-1).storage, selected.selectedStorage);
  await reopened.select(null, {isolateGuest: true, freshGuest: true});
  const next = new MouseProfileContext(base);
  assert.notEqual(next.directory, liveDirectory); assert.equal(check(next, null), true);
});

function selectedWindowsOwner() {
  const generation = '68c3114d70da4a089495e6d4141c6f5b', storage = 'mouse-guests/' + generation;
  const profileBase = 'D:\\Mouse fixture\\Accounts profile';
  return {row: {guestGeneration: generation, selector: {v: 5, accountId: 2, guestIsolated: true,
    guestGeneration: generation, bindings: [{accountId: 2, storage}, {accountId: 2, storage: 'base'}], selectedStorage: storage}},
    spec: {profile: 2}, options: {profileBase, userData: path.win32.join(profileBase, ...storage.split('/')),
      guestIsolated: true, paths: path.win32}};
}
test('current v5 reader binds the selected Windows storage to its exact owner and refuses substituted directory proofs', () => {
  const check = value => reader.verifyProfileDirectoryOwner(value.row, value.spec, value.options);
  assert.equal(check(selectedWindowsOwner()), true);
  const mutations = [
    value => { value.row.selector.v = 4; },
    value => { delete value.row.selector.selectedStorage; },
    value => { value.row.selector.selectedStorage = 'base'; },
    value => { value.row.selector.selectedStorage = 'mouse-guests/' + 'f'.repeat(32); },
    value => { value.row.selector.accountId = 3; },
    value => { value.row.selector.accountId = true; },
    value => { value.row.selector.guestIsolated = false; },
    value => { value.row.selector.guestGeneration = 'f'.repeat(32); },
    value => { value.row.selector.bindings[0].accountId = 3; },
    value => { value.row.selector.bindings.shift(); },
    value => { value.row.selector.bindings.push({...value.row.selector.bindings[0]}); },
    value => { value.row.selector.bindings.push({...value.row.selector.bindings[0], accountId: 3}); },
    value => { value.row.selector.bindings[0].accountId = true; },
    value => { value.options.userData += '-different'; },
    value => { value.options.userData = value.options.profileBase; },
    value => { const storage = '../foreign'; value.row.selector.selectedStorage = storage;
      value.row.selector.bindings[0].storage = storage; value.options.userData = path.win32.resolve(value.options.profileBase, storage); },
    value => { const storage = 'mouse-guests/' + value.row.guestGeneration + '/../' + 'f'.repeat(32);
      value.row.selector.selectedStorage = storage; value.row.selector.bindings[0].storage = storage; },
    value => { value.row.selector.bindings[1].storage = 'mouse-accounts/2'; },
    value => { value.row.selector.bindings[1].storage = 'C:\\foreign'; }
  ];
  for (const [index, mutate] of mutations.entries()) {
    const value = selectedWindowsOwner(); mutate(value);
    assert.throws(() => check(value), undefined, 'mutated selected owner case ' + index);
  }
});
test('current guest selector cannot retain an account directory selection or a stale generation', () => {
  const original = selectedWindowsOwner(); original.spec.profile = null;
  original.row.selector.accountId = null; original.row.selector.selectedStorage = null;
  original.row.guestGeneration = original.row.selector.guestGeneration = 'f'.repeat(32);
  original.options.userData = path.win32.join(original.options.profileBase, 'mouse-guests', original.row.guestGeneration);
  const check = value => reader.verifyProfileDirectoryOwner(value.row, value.spec, value.options);
  assert.equal(check(original), true);
  for (const mutate of [row => { row.selector.v = 4; }, row => { row.selector.accountId = 2; },
    row => { row.selector.guestIsolated = false; },
    row => { row.selector.selectedStorage = 'base'; }, row => { delete row.selector.selectedStorage; },
    row => { row.selector.guestGeneration = null; }]) {
    const value = {...original, row: structuredClone(original.row)}; mutate(value.row);
    assert.throws(() => check(value), /fresh guest/);
  }
});
