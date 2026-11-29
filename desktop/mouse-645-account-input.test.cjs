'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {installAccountInputClearProbe, replaceAccountFixtureInput} = require('./mouse-645-account-smoke.cjs');

function renderer(initial = '') {
  const listeners = new Map(), input = {value: initial, selectionStart: initial.length, selectionEnd: initial.length};
  const document = {activeElement: input, current: input, querySelector: () => document.current,
    addEventListener(type, listener) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(listener); },
    removeEventListener(type, listener) { listeners.get(type)?.delete(listener); }};
  const scope = {document}, context = vm.createContext(scope);
  const emit = (type, properties = {}) => {
    const event = {type, target: input, isTrusted: true, key: 'Backspace', ...properties};
    for (const listener of listeners.get(type) || []) listener(event);
  };
  const clear = () => { input.value = ''; input.selectionStart = input.selectionEnd = 0; emit('input', {inputType: 'deleteContentBackward'}); };
  return {input, document, scope, emit, clear, js: async source => vm.runInContext(source, context),
    listenerCount: () => [...listeners.values()].reduce((count, rows) => count + rows.size, 0)};
}
function harness(initial = '') {
  const render = renderer(initial), proof = {}, sent = [], inserted = [], queue = [], barriers = [];
  let step = null, clock = 0;
  const webContents = {sendInputEvent(event) {
    sent.push(event);
    // Reproduce the permitted cross-channel interleaving: select-all already
    // ran, while the Backspace keyboard event is still pending.
    if (event.keyCode === 'A' && event.type === 'keyDown') {
      render.input.selectionStart = 0; render.input.selectionEnd = render.input.value.length;
    }
    if (event.keyCode === 'Backspace') queue.push(() => {
      render.emit(event.type === 'keyDown' ? 'keydown' : 'keyup');
      if (event.type === 'keyDown') {
        const {value, selectionStart: from, selectionEnd: to} = render.input;
        const start = from === to ? Math.max(0, from - 1) : from;
        render.input.value = value.slice(0, start) + value.slice(to);
        render.input.selectionStart = render.input.selectionEnd = start;
        if (render.input.value !== value) render.emit('input', {inputType: 'deleteContentBackward'});
      }
    });
  }, async insertText(value) {
    inserted.push(value);
    const {selectionStart: from, selectionEnd: to} = render.input;
    render.input.value = render.input.value.slice(0, from) + value + render.input.value.slice(to);
    render.input.selectionStart = render.input.selectionEnd = from + value.length;
  }};
  const until = async (check, label, maximum) => {
    barriers.push({label, maximum});
    for (let index = 0; index < 6; index++) {
      if (await check()) return;
      if (step) await step(label, index);
    }
    throw Error('controlled account fixture deadline');
  };
  const args = {selector: '#field', value: 'Mouse646 unsaved fixture name', webContents, js: render.js,
    until, proof, platform: 'darwin', now: () => clock};
  return {...render, args, proof, sent, inserted, queue, barriers, advance(value) { clock = value; },
    onWait(value) { step = value; }};
}

test('queued Backspace must be processed and released before one insertText call', async () => {
  const fixture = harness('previous fixture text');
  fixture.onWait(label => {
    assert.equal(label, 'account fixture clear key delivery');
    assert.equal(fixture.inserted.length, 0, 'text must not overtake the pending keyboard queue');
    fixture.queue.shift()?.();
  });
  await replaceAccountFixtureInput(fixture.args);
  assert.equal(fixture.input.value, fixture.args.value);
  assert.deepEqual(fixture.inserted, [fixture.args.value]);
  assert.equal(fixture.queue.length, 0); assert.equal(fixture.sent.length, 4);
  assert.deepEqual(fixture.sent.slice(0, 2).map(row => row.modifiers), [['meta'], ['meta']]);
  assert.equal(fixture.proof.fieldInputs[0].exactValueVerified, true);
  assert.equal(fixture.proof.fieldInputs[0].clearAck.clearInput, true);
  assert.equal(fixture.listenerCount(), 0); assert.equal(fixture.scope.__mouse646AccountInput, undefined);
});

test('the unacknowledged interleaving loses the final character; the observed barrier preserves it', async () => {
  const prior = harness();
  for (const type of ['keyDown', 'keyUp']) prior.args.webContents.sendInputEvent({type, keyCode: 'A', modifiers: ['meta']});
  for (const type of ['keyDown', 'keyUp']) prior.args.webContents.sendInputEvent({type, keyCode: 'Backspace'});
  await prior.args.webContents.insertText(prior.args.value);
  while (prior.queue.length) prior.queue.shift()();
  assert.equal(prior.input.value, 'Mouse646 unsaved fixture nam');
  const current = harness(); current.onWait(() => current.queue.shift()?.());
  await replaceAccountFixtureInput(current.args);
  while (current.queue.length) current.queue.shift()();
  assert.equal(current.input.value, 'Mouse646 unsaved fixture name');
});

test('already empty field still requires trusted Backspace down and up without an input event', async () => {
  const fixture = harness(); fixture.args.platform = 'win32';
  fixture.onWait(() => { assert.equal(fixture.inserted.length, 0); fixture.queue.shift()?.(); });
  await replaceAccountFixtureInput(fixture.args);
  const ack = fixture.proof.fieldInputs[0].clearAck;
  assert.equal(ack.initiallyEmpty, true); assert.equal(ack.clearInput, false); assert.equal(ack.ready, true);
  assert.deepEqual(fixture.sent.slice(0, 2).map(row => row.modifiers), [['control'], ['control']]);
});

test('empty value alone never permits insertion or resending key input', async () => {
  const fixture = harness();
  await assert.rejects(replaceAccountFixtureInput(fixture.args), /controlled account fixture deadline/);
  assert.equal(fixture.inserted.length, 0); assert.equal(fixture.sent.length, 4);
  assert.equal(fixture.proof.fieldInputs[0].cleared, false); assert.equal(fixture.listenerCount(), 0);
});

test('keydown without keyup cannot let the insertion pass the pending clear', async () => {
  const fixture = harness('earlier value');
  fixture.onWait((_label, index) => { if (index === 0) fixture.queue.shift()(); });
  await assert.rejects(replaceAccountFixtureInput(fixture.args), /controlled account fixture deadline/);
  assert.equal(fixture.input.value, ''); assert.equal(fixture.inserted.length, 0);
  assert.equal(fixture.proof.fieldInputs[0].clearAck.keyDown, true);
  assert.equal(fixture.proof.fieldInputs[0].clearAck.keyUp, false);
  assert.equal(fixture.sent.length, 4); assert.equal(fixture.listenerCount(), 0);
});

test('wrong target, untrusted keys, reversed key order and nonempty values cannot acknowledge clear', () => {
  for (const kind of ['wrong-target', 'untrusted', 'reversed', 'nonempty', 'replacement', 'blurred']) {
    const fixture = renderer(kind === 'nonempty' ? 'still present' : '');
    installAccountInputClearProbe('#field', fixture.scope);
    const properties = kind === 'wrong-target' ? {target: {}} : kind === 'untrusted' ? {isTrusted: false} : {};
    for (const type of kind === 'reversed' ? ['keyup', 'keydown'] : ['keydown', 'keyup']) fixture.emit(type, properties);
    if (kind === 'replacement') fixture.document.current = {...fixture.input};
    if (kind === 'blurred') fixture.document.activeElement = null;
    assert.equal(fixture.scope.__mouse646AccountInput.read().ready, false, kind);
    fixture.scope.__mouse646AccountInput.dispose(); assert.equal(fixture.listenerCount(), 0);
  }
});

test('previously nonempty input requires actual trusted delete input and zero selection', () => {
  const fixture = renderer('earlier fixture'); installAccountInputClearProbe('#field', fixture.scope);
  fixture.emit('keydown'); fixture.input.value = ''; fixture.input.selectionStart = fixture.input.selectionEnd = 0;
  fixture.emit('keyup'); assert.equal(fixture.scope.__mouse646AccountInput.read().ready, false);
  fixture.emit('input', {inputType: 'deleteContentBackward', isTrusted: false});
  assert.equal(fixture.scope.__mouse646AccountInput.read().ready, false);
  fixture.emit('input', {inputType: 'deleteContentBackward'});
  assert.equal(fixture.scope.__mouse646AccountInput.read().ready, true);
  fixture.input.selectionEnd = 1; assert.equal(fixture.scope.__mouse646AccountInput.read().ready, false);
});

test('clear receipt excludes text, password, event data and ordinary typed keys', () => {
  const secret = 'synthetic-password-never-in-receipt', fixture = renderer(secret);
  installAccountInputClearProbe('#field', fixture.scope);
  fixture.emit('keydown', {key: secret, data: secret});
  fixture.emit('input', {inputType: 'insertText', data: secret});
  fixture.emit('keydown', {data: secret}); fixture.clear(); fixture.emit('keyup', {data: secret});
  const text = JSON.stringify(fixture.scope.__mouse646AccountInput.read());
  assert.equal(text.includes(secret), false); assert.equal(text.includes('"data"'), false);
  assert.equal(text.includes('"value"'), false); assert.equal(text.includes('insertText'), false);
});

test('focus, clear acknowledgement and exact-value checks share the original twelve-second budget', async () => {
  const fixture = harness();
  fixture.onWait(() => { fixture.advance(9000); fixture.queue.shift()?.(); });
  await replaceAccountFixtureInput(fixture.args);
  assert.deepEqual(fixture.barriers.map(row => row.maximum), [12000, 12000, 3000]);
});

test('exact final value remains mandatory and an incorrect insert is never retried', async () => {
  const fixture = harness(); fixture.onWait(() => fixture.queue.shift()?.());
  fixture.args.webContents.insertText = async value => { fixture.inserted.push(value); fixture.input.value = value.slice(0, -1); };
  await assert.rejects(replaceAccountFixtureInput(fixture.args), /controlled account fixture deadline/);
  assert.equal(fixture.inserted.length, 1); assert.equal(fixture.sent.length, 4);
  assert.equal(fixture.proof.fieldInputs[0].exactValueVerified, false); assert.equal(fixture.listenerCount(), 0);
});

test('late acknowledgement cannot extend the original budget or trigger text insertion', async () => {
  const fixture = harness();
  fixture.onWait(() => { fixture.advance(12001); while (fixture.queue.length) fixture.queue.shift()(); });
  await assert.rejects(replaceAccountFixtureInput(fixture.args), /input delivery/);
  assert.equal(fixture.inserted.length, 0); assert.equal(fixture.sent.length, 4);
  assert.equal(fixture.listenerCount(), 0);
});

// Preserve the accepted staged input observer and its independent regressions.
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

test('the staged account observer disposes the retained passive clear probe before using their shared renderer slot', async () => {
  const f = fixture(); f.document.activeElement = f.input;
  smoke.installAccountInputClearProbe(f.args.selector, f.scope);
  const prior = f.scope.__mouse646AccountInput;
  assert.equal(prior.read().sameNode, true); assert.equal(f.listeners(), 3);
  const row = await smoke.replaceAccountControlText(f.args);
  assert.equal(row.completed, true); assert.equal(f.value(), f.expected);
  assert.equal(row.cleanupAcknowledged, true); assert.equal(f.listeners(), 0);
  assert.equal(f.scope.__mouse646AccountInput, undefined);
  assert.equal(prior.read().keyDown, false, 'A disposed prior observer receives no staged input');
});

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
