'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const smoke = require('./mouse-645-account-smoke.cjs');

// Model independent browser-input and insertText deliveries. This is an
// ordering regression, not a claim that a fake DOM proves installed acceptance.
function fixture(options = {}) {
  const selector = '#settings-profile-name-input', expected = 'synthetic replacement secret';
  const initial = options.initial ?? 'synthetic previous secret';
  let text = initial, clock = 1000, serial = 0, insertedReads = 0;
  const listeners = new Map(), pending = [], actions = [], proof = {nativeInputs: []};
  const input = {isConnected: true, disabled: !!options.disabled, readOnly: !!options.readOnly,
    selectionStart: options.selected ? 0 : text.length, selectionEnd: text.length};
  Object.defineProperty(input, 'value', {get: () => text, set() { assert.fail('No DOM value mutation'); }});
  const document = {activeElement: null, hasFocus: () => !options.documentBlurred,
    querySelector: value => value === selector ? input : null,
    addEventListener(type, callback) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(callback); },
    removeEventListener(type, callback) { listeners.get(type)?.delete(callback); }};
  const scope = vm.createContext({document});
  function emit(type, detail = {}) {
    const event = {type, target: input, isTrusted: true, ...detail};
    for (const listener of [...(listeners.get(type) || [])]) listener(event);
  }
  function enqueue(delay, action) { pending.push({at: clock + delay, serial: ++serial, action}); }
  function advance(to) {
    pending.sort((a, b) => a.at - b.at || a.serial - b.serial);
    while (pending[0]?.at <= to) { const next = pending.shift(); clock = next.at; next.action(); }
    clock = to;
  }
  const webContents = {
    id: 42,
    sendInputEvent(event) {
      actions.push({action: 'key', at: clock, ...event});
      if (event.type !== 'keyDown') return;
      if (event.keyCode === 'A') enqueue(options.selectDelay ?? 80, () => {
        if (options.noSelect) return;
        input.selectionStart = 0; input.selectionEnd = text.length;
        // Accepted macOS traces contain selection events without DOM A key-up.
        emit('select'); emit('selectionchange');
      });
      else if (event.keyCode === 'Backspace') enqueue(options.clearDelay ?? 80, () => {
        emit('keydown', {key: 'Backspace', code: 'Backspace'});
        if (options.noClear) return;
        emit('beforeinput', {inputType: 'deleteContentBackward'});
        text = text.slice(0, input.selectionStart) + text.slice(input.selectionEnd);
        input.selectionEnd = input.selectionStart;
        if (!options.noClearEvent) emit('input', {inputType: 'deleteContentBackward', isTrusted: !options.untrustedClear});
        // Key-up may arrive much later; it performs no further text edit.
        enqueue(options.keyUpDelay ?? 500, () => emit('keyup', {key: 'Backspace', code: 'Backspace'}));
      });
      else assert.fail('Unexpected native key');
    },
    async insertText(value) {
      actions.push({action: 'insert', at: clock});
      if (options.insertError) throw options.insertError;
      if (!options.noInsert) {
        emit('beforeinput', {inputType: 'insertText', data: value});
        text = text.slice(0, input.selectionStart) + value + text.slice(input.selectionEnd);
        input.selectionStart = input.selectionEnd = text.length;
        emit('input', {inputType: 'insertText', data: value});
      }
      advance(clock + (options.insertAckDelay ?? 40));
    }
  };
  async function js(source) {
    if (source.includes('?.dispose();delete')) {
      if (options.cleanupError) throw options.cleanupError;
      if (options.expireOnCleanup) clock = 13000;
    }
    if (source === 'globalThis.__mouse646AccountInput.read()' && actions.some(action => action.action === 'insert')) {
      if (++insertedReads === 2 && options.expireOnFinalRead) clock = 13000;
    }
    return structuredClone(vm.runInContext(source, scope));
  }
  async function until(check, label, maximum = 12000) {
    const end = clock + maximum;
    do { if (await check()) return; advance(Math.min(clock + 40, end)); } while (clock < end);
    throw Error('Account fixture timeout: ' + label);
  }
  async function click({beforePost} = {}) {
    beforePost?.(); actions.push({action: 'click', at: clock});
    if (!options.noFocus) { document.activeElement = input; emit('focus'); }
  }
  const args = {selector, value: expected, win: {webContents}, js, until, click, proof,
    platform: options.platform || 'darwin', now: () => clock};
  return {args, actions, proof, scope, document, input, emit, advance, expected, initial,
    now: () => clock, value: () => text,
    listeners: () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0)};
}

test('staged replacement waits for delayed selection and real clear before the single insertion, without DOM key-up', async () => {
  const f = fixture({selectDelay: 400, clearDelay: 800, keyUpDelay: 4000});
  const row = await smoke.replaceAccountControlText(f.args);
  assert.equal(f.value(), f.expected); assert.equal(row.completed, true); assert.equal(row.cleanupAcknowledged, true);
  assert.deepEqual(f.actions.map(action => action.action === 'key' ? action.type + ':' + action.keyCode : action.action),
    ['click', 'keyDown:A', 'keyUp:A', 'keyDown:Backspace', 'keyUp:Backspace', 'insert']);
  assert.ok(f.actions.at(-1).at >= 2200);
  assert.equal(row.events.some(event => event.type === 'keyup'), false);
  assert.ok(row.events.some(event => event.type === 'input' && event.trusted && event.empty));
  assert.deepEqual(row.snapshots.map(state => state.phase), ['focus', 'select-all', 'clear', 'insert']);
  assert.equal(f.listeners(), 0);
  f.advance(7000); assert.equal(f.value(), f.expected, 'Late key-up cannot erase the insertion');
});

test('delayed editing commands cannot overtake insertion through its separate acknowledgement path', async () => {
  const f = fixture({selectDelay: 80, clearDelay: 80, insertAckDelay: 160});
  await smoke.replaceAccountControlText(f.args);
  assert.equal(f.value(), f.expected);
  assert.ok(f.actions.at(-1).at >= 1160, 'Insert is sent only after both earlier edits have taken effect');
});

test('a genuinely empty field queues no unobservable select/delete operation that could arrive after insertion', async () => {
  const f = fixture({initial: '', selectDelay: 9000, clearDelay: 9000});
  await smoke.replaceAccountControlText(f.args); f.advance(12000);
  assert.equal(f.value(), f.expected); assert.deepEqual(f.actions.map(action => action.action), ['click', 'insert']);
  assert.equal(f.proof.fieldInputs[0].initiallyEmpty, true);
});

test('already-selected nonempty input needs one real clear; Windows uses the original Ctrl+A pair when selection is required', async () => {
  const selected = fixture({selected: true}); await smoke.replaceAccountControlText(selected.args);
  assert.deepEqual(selected.actions.filter(action => action.action === 'key').map(action => action.keyCode), ['Backspace', 'Backspace']);
  const windows = fixture({platform: 'win32'}); await smoke.replaceAccountControlText(windows.args);
  assert.deepEqual(windows.actions.filter(action => action.keyCode === 'A').map(action => action.modifiers), [['control'], ['control']]);
  assert.ok(windows.actions.filter(action => action.keyCode === 'Backspace').every(action => !('modifiers' in action)));
});

test('owned Mac native select-all replaces only the chord and still observes a real clear before one insertion', async () => {
  const f = fixture({clearDelay: 400});let selections = 0;
  f.args.nativeSelectAll = () => {
    selections++;f.actions.push({action: 'native-select-all', at: f.now()});
    assert.equal(f.document.activeElement, f.input);
    f.advance(f.now() + 120);f.input.selectionStart = 0;f.input.selectionEnd = f.value().length;
    f.emit('select');f.emit('selectionchange');return true;
  };
  const row = await smoke.replaceAccountControlText(f.args);
  assert.equal(selections, 1);assert.equal(f.value(), f.expected);assert.equal(row.completed, true);
  assert.deepEqual(f.actions.map(a => a.action === 'key' ? a.type + ':' + a.keyCode : a.action),
    ['click', 'native-select-all', 'keyDown:Backspace', 'keyUp:Backspace', 'insert']);
  assert.deepEqual(row.snapshots.map(s => s.phase), ['focus', 'select-all', 'clear', 'insert']);
  assert.ok(row.events.some(e => e.type === 'input' && e.trusted && e.empty));
  assert.deepEqual(row.selectionInput, {source: 'CGEvent', action: 'SELECT_ALL', pid: process.pid,
    webContentsId: 42, at: 1000, posted: true});
  assert.equal(row.deadlineAt - row.startedAt, 12000);assert.equal(f.listeners(), 0);
});

for (const [name, options, accepted] of [
  ['refused native post', {}, false], ['posted without selection', {}, true],
  ['expired native callback', {expired: true}, true], ['lost focus after native post', {blurred: true}, true]
]) test(name + ' never falls back, deletes or inserts into the field', async () => {
  const f = fixture();let selections = 0;
  f.args.nativeSelectAll = () => {
    selections++;
    if (options.expired) f.advance(13000);
    if (options.blurred) {f.input.selectionStart = 0;f.input.selectionEnd = f.value().length;f.document.activeElement = null;}
    return accepted;
  };
  await assert.rejects(smoke.replaceAccountControlText(f.args), /Native select-all posted|Account fixture timeout/);
  assert.equal(selections, 1);assert.equal(f.value(), f.initial);
  assert.deepEqual(f.actions.map(a => a.action), ['click']);
  assert.equal(f.proof.fieldInputs[0].completed, false);assert.ok(f.now() <= 13000);
});

test('native select-all is unused for empty/already-selected fields and rejects a non-Mac injection', async () => {
  for (const options of [{initial: ''}, {selected: true}]) {
    const f = fixture(options);f.args.nativeSelectAll = () => assert.fail('Unexpected native select-all');
    await smoke.replaceAccountControlText(f.args);assert.equal(f.value(), f.expected);
    assert.equal(f.proof.fieldInputs[0].selectionInput, undefined);
  }
  const f = fixture({platform: 'win32'});f.args.nativeSelectAll = () => assert.fail('Unexpected non-Mac native select-all');
  await assert.rejects(smoke.replaceAccountControlText(f.args));
  assert.deepEqual(f.actions.map(a => a.action), ['click']);
});

for (const [name, options, phase, keys, insertions] of [
  ['missing focus', {noFocus: true}, 'focus', 0, 0],
  ['unfocused document', {documentBlurred: true}, 'focus', 0, 0],
  ['disabled field', {disabled: true}, 'focus', 0, 0],
  ['readonly field', {readOnly: true}, 'focus', 0, 0],
  ['missing selection', {noSelect: true}, 'select-all', 2, 0],
  ['missing clear', {noClear: true}, 'clear', 4, 0],
  ['empty state without edit event', {noClearEvent: true}, 'clear', 4, 0],
  ['untrusted clear', {untrustedClear: true}, 'clear', 4, 0],
  ['missing insertion', {noInsert: true}, 'insert', 4, 1]
]) test(name + ' fails within one deadline, preserves redacted failure proof and never resends', async () => {
  const f = fixture(options);
  await assert.rejects(smoke.replaceAccountControlText(f.args), /Account fixture timeout/);
  const row = f.proof.fieldInputs[0]; assert.equal(row.completed, false); assert.equal(row.error.phase, phase);
  assert.equal(row.budgetMs, 12000); assert.ok(f.now() <= 13000);
  assert.equal(f.actions.filter(action => action.action === 'key').length, keys);
  assert.equal(f.actions.filter(action => action.action === 'insert').length, insertions);
  assert.equal(f.actions.filter(action => action.action === 'click').length, 1);
  const receipt = JSON.stringify(row); assert.ok(!receipt.includes(f.expected)); assert.ok(!receipt.includes(f.initial));
  assert.equal(f.listeners(), 0);
});

test('selection and deletion share the same twelve-second budget rather than resetting per phase', async () => {
  const f = fixture({selectDelay: 7000, clearDelay: 7000});
  await assert.rejects(smoke.replaceAccountControlText(f.args), /Account fixture timeout/);
  assert.equal(f.now(), 13000); assert.equal(f.proof.fieldInputs[0].error.phase, 'clear');
  assert.equal(f.actions.some(action => action.action === 'insert'), false);
});

test('passive observer never records text/event data, normalizes only harmless key metadata and disposes', () => {
  const f = fixture(); smoke.installAccountInputObserver({selector: f.args.selector, expected: f.expected}, f.scope);
  f.document.activeElement = f.input;
  f.emit('keyup', {key: 'a', code: 'KeyA'}); f.emit('keyup', {key: 'A'});
  f.emit('input', {data: f.expected, inputType: 'insertText'});
  const read = f.scope.__mouse646AccountInput.read(); assert.deepEqual(read.events.slice(0, 2).map(row => row.key), ['A', 'A']);
  for (let i = 0; i < 100; i++) f.emit('selectionchange');
  assert.equal(f.scope.__mouse646AccountInput.read().events.length, 64);
  assert.ok(!JSON.stringify(read).includes(f.expected)); assert.ok(!JSON.stringify(read).includes(f.initial));
  f.scope.__mouse646AccountInput.dispose(); assert.equal(f.listeners(), 0);
});

test('cleanup failure preserves the original insertion error; a cleanup failure alone still prevents PASS', async () => {
  const original = Error('original native insertion error'), cleanup = Error('cleanup error');
  const failed = fixture({insertError: original, cleanupError: cleanup});
  await assert.rejects(smoke.replaceAccountControlText(failed.args), error => error === original);
  assert.equal(failed.proof.fieldInputs[0].completed, false); assert.ok(failed.proof.fieldInputs[0].cleanupError);
  const otherwisePassed = fixture({cleanupError: cleanup});
  await assert.rejects(smoke.replaceAccountControlText(otherwisePassed.args), error => error === cleanup);
  assert.equal(otherwisePassed.proof.fieldInputs[0].completed, false);
});

for (const option of ['expireOnFinalRead', 'expireOnCleanup']) test('verified text cannot PASS if ' + option + ' reaches the shared deadline', async () => {
  const f = fixture({[option]: true});
  await assert.rejects(smoke.replaceAccountControlText(f.args), /Account fixture timeout/);
  const row = f.proof.fieldInputs[0]; assert.equal(row.completed, false); assert.notEqual(row.cleanupAcknowledged, true);
  assert.equal(f.value(), f.expected); assert.equal(f.now(), 13000);
});

test('the existing account reader accepts redacted field diagnostics while retaining its profile persistence gates', async () => {
  const {envelope} = require('./testfixtures/mouse-645-account-evidence.cjs');
  const reader = require('../tools/mouse-645-account-verify.cjs');
  const f = fixture(); await smoke.replaceAccountControlText(f.args);
  const valid = envelope(); valid.edit(smoke.reportName(1), row => { row.profileControls.fieldInputs = f.proof.fieldInputs; });
  assert.equal(reader.verify(valid.read).status, 'PASS');
  valid.edit(smoke.reportName(1), row => { row.profileControls.fixtureNameRestored = false; });
  assert.throws(() => reader.verify(valid.read), /profile editing or restored draft/);
});
