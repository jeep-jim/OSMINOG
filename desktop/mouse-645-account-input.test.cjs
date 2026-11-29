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
