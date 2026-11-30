'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {IPhoneMirroring, IPHONE_MIRRORING_APP, LAUNCH_TIMEOUT_MS} = require('./mouse-port-ios.cjs');

function adapter(options = {}) {
  return new IPhoneMirroring({platform: 'darwin', arch: 'arm64',
    release: () => '24.6.0', access: async () => {}, openPath: async () => '', ...options});
}

test('preflight rejects unsupported OS/platform and an unverified version before touching the app', async () => {
  for (const [options, reason] of [
    [{platform: 'win32'}, 'unsupported-platform'],
    [{release: () => '23.6.0'}, 'unsupported-macos'],
    [{release: () => 'macOS 15'}, 'system-version-unknown'],
    [{release: () => { throw Error('unavailable'); }}, 'system-version-unknown']
  ]) {
    let touched = false, launched = false;
    const instance = adapter({...options, access: async () => { touched = true; },
      openPath: async () => { launched = true; return ''; }});
    const result = await instance.preflight();
    assert.equal(result.available, false);
    assert.equal(result.reason, reason);
    await assert.rejects(instance.open(), error => error.reason === reason);
    assert.equal(touched, false);
    assert.equal(launched, false);
  }
});

test('Intel/T2 and Rosetta processes are not rejected by an arm64-only gate', async () => {
  const intel = await adapter({arch: 'x64'}).preflight();
  assert.equal(intel.available, true);
  assert.equal(intel.hardware, 'requires-system-check');
  assert.equal(intel.hardwareRequirement, 'apple-silicon-or-t2');
  const future = await adapter({release: () => '25.0.0'}).preflight();
  assert.equal(future.available, true);
  assert.equal(future.hardware, 'apple-silicon');
  assert.deepEqual(future.facts, {platformSupported: true, osSupported: true, applicationPresent: true});
});

test('missing app and unreadable app are distinct and never launch', async () => {
  for (const [code, reason, present] of [
    ['ENOENT', 'application-missing', false],
    ['ENOTDIR', 'application-missing', false],
    ['EACCES', 'application-inaccessible', null]
  ]) {
    let launches = 0;
    const instance = adapter({access: async target => {
      assert.equal(target, IPHONE_MIRRORING_APP);
      throw Object.assign(new Error('private OS details'), {code});
    }, openPath: async () => { launches++; return ''; }});
    const state = await instance.preflight();
    assert.equal(state.reason, reason);
    assert.equal(state.facts.applicationPresent, present);
    await assert.rejects(instance.open(), error => error.reason === reason && !error.message.includes('private OS details'));
    assert.equal(launches, 0);
  }
});

test('open checks the fixed app on every attempt and never calls launch success phone connection', async () => {
  let checks = 0, opens = 0;
  const instance = adapter({access: async target => {
    assert.equal(target, IPHONE_MIRRORING_APP); checks++;
    if (checks > 1) throw Object.assign(new Error('gone'), {code: 'ENOENT'});
  }, openPath: async target => { assert.equal(target, IPHONE_MIRRORING_APP); opens++; return ''; }});
  const result = await instance.open();
  assert.equal(result.opened, true);
  assert.equal(result.launchRequested, true);
  assert.equal(result.embedded, false);
  assert.equal(result.connectionState, 'managed-by-system');
  assert.equal(Object.hasOwn(result, 'connected'), false);
  assert.equal(Object.hasOwn(result, 'captureId'), false);
  await assert.rejects(instance.open(), error => error.reason === 'application-missing');
  assert.equal(opens, 1);
});

test('private/locked state blocks launch, including revocation while preflight is pending', async () => {
  let allowed = false, opens = 0, releaseAccess;
  const instance = adapter({isAllowed: () => allowed,
    access: () => new Promise(resolve => { releaseAccess = resolve; }),
    openPath: async () => { opens++; return ''; }});
  await assert.rejects(instance.open(), error => error.reason === 'launch-not-allowed');
  assert.equal(releaseAccess, undefined);
  allowed = true;
  const pending = instance.open();
  allowed = false;
  releaseAccess();
  await assert.rejects(pending, error => error.reason === 'launch-not-allowed');
  assert.equal(opens, 0);
});

test('Electron reported errors, throws and invalid return values cannot become an opened result', async () => {
  for (const openPath of [async () => 'LaunchServices failure', async () => undefined,
    async () => { throw Error('native error'); }, () => { throw Error('synchronous error'); }]) {
    await assert.rejects(adapter({openPath}).open(), error => error.reason === 'launch-failed');
  }
});

test('fallback launcher uses bounded execFile and fixed argv, with failed execution propagated', async () => {
  let call;
  const execFile = (file, args, options, done) => {
    call = {file, args, options};
    queueMicrotask(() => done(null));
    return {kill() { throw Error('should not kill a successful launch'); }};
  };
  const result = await adapter({openPath: undefined, execFile}).open();
  assert.equal(result.opened, true);
  assert.equal(call.file, '/usr/bin/open');
  assert.deepEqual(call.args, ['-a', IPHONE_MIRRORING_APP]);
  assert.equal(call.options.shell, false);
  assert.equal(call.options.timeout, LAUNCH_TIMEOUT_MS);
  assert.equal(call.options.maxBuffer, 4096);
  await assert.rejects(adapter({openPath: undefined, execFile: (_file, _args, _options, done) => {
    queueMicrotask(() => done(Object.assign(new Error('denied'), {code: 'EPERM'})));
    return {kill() {}};
  }}).open(), error => error.reason === 'launch-failed');
});

test('a hanging launcher times out and late completion cannot report success', async () => {
  let timeout, finishOpen, killed = 0, cleared = 0;
  const instance = adapter({openPath: undefined,
    setTimer: (callback, delay) => { assert.equal(delay, LAUNCH_TIMEOUT_MS); timeout = callback; return 17; },
    clearTimer: id => { assert.equal(id, 17); cleared++; },
    execFile: (_file, _args, _options, done) => { finishOpen = done; return {kill(signal) {
      assert.equal(signal, 'SIGTERM'); killed++;
      // Even a termination callback in the same turn cannot replace timeout.
      done(new Error('process stopped'));
    }}; }
  });
  const pending = instance.open();
  // Let the async filesystem preflight complete before firing the timer.
  await new Promise(resolve => setImmediate(resolve));
  timeout();
  await assert.rejects(pending, error => error.reason === 'launch-timeout');
  finishOpen(null);
  assert.equal(killed, 1);
  assert.equal(cleared, 1);
});
