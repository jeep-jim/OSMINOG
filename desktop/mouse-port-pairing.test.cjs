'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { AdbPairing, PAIRING_TTL_MS, MAX_OUTPUT_BYTES } = require('./mouse-port-pairing.cjs');

const VERSION = 'Android Debug Bridge version 1.0.41\nVersion 36.0.0-13206524\n';
const MDNS = 'mdns daemon version [Openscreen discovery 0.0.0]\n';
const HEADER = 'List of discovered mdns services\n';
const flush = async () => { for (let i = 0; i < 50; i++) await Promise.resolve(); };

function clock() {
  let now = 1700000000000, sequence = 0;
  const timers = new Map();
  return {
    now: () => now,
    setTimeout(fn, delay) {
      const handle = { id: ++sequence, unref() {} };
      timers.set(handle, { at: now + delay, fn });
      return handle;
    },
    clearTimeout(handle) { timers.delete(handle); },
    async advance(ms) {
      const end = now + ms;
      for (;;) {
        const next = [...timers].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at || a[0].id - b[0].id)[0];
        if (!next) break;
        now = next[1].at; timers.delete(next[0]); next[1].fn(); await flush();
      }
      now = end; await flush();
    },
    jump(ms) { now += ms; },
    pending: () => timers.size
  };
}

function fixture(t, options = {}) {
  const time = clock(), calls = [], accesses = [], states = [], randomness = [];
  let randomSequence = 0, adapter;
  const makeChild = call => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter(); child.stderr = new EventEmitter(); child.stdin = new EventEmitter();
    child.stdin.destroyed = false;
    child.stdin.destroy = () => { child.stdin.destroyed = true; };
    child.stdin.end = (data, callback) => {
      call.inputReference = data || null;
      call.input = data ? Buffer.from(data).toString('utf8') : '';
      if (!options.holdInputCallback) queueMicrotask(() => callback?.());
    };
    child.kill = signal => {
      call.signals.push(signal);
      if (!options.ignoreKill) queueMicrotask(() => child.emit('close', null, signal));
      return true;
    };
    call.reply = (stdout = '', code = 0, stderr = '') => {
      if (stdout) child.stdout.emit('data', Buffer.from(stdout));
      if (stderr) child.stderr.emit('data', Buffer.from(stderr));
      child.emit('close', code, null);
    };
    return child;
  };
  const spawn = (executable, args, spawnOptions) => {
    const call = { executable, args: [...args], options: spawnOptions, input: '', signals: [] };
    calls.push(call);
    const child = makeChild(call); call.child = child;
    queueMicrotask(() => {
      if (options.command?.(call, adapter) === true) return;
      if (args[0] === 'version') call.reply(VERSION);
      else if (args.join(' ') === 'mdns check') call.reply(MDNS);
      else if (args.join(' ') === 'mdns services') call.reply(HEADER);
      else if (args[0] === 'pair') call.reply(`Enter pairing code: Successfully paired to ${args[1]} [guid=android-test-guid]\n`);
      else throw new Error('Unexpected command in pairing test.');
    });
    return child;
  };
  adapter = new AdbPairing({
    platform: 'darwin', homedir: () => '/Users/test', spawn,
    access: async candidate => {
      accesses.push(candidate);
      if (options.access) return options.access(candidate);
      if (candidate !== '/opt/homebrew/bin/adb') throw Object.assign(new Error('not found'), { code: 'ENOENT' });
    },
    now: time.now, setTimeout: time.setTimeout, clearTimeout: time.clearTimeout,
    randomBytes: size => { const value = Buffer.alloc(size, ++randomSequence); randomness.push(value); return value; },
    onChange: state => { states.push(state); options.onChange?.(state, adapter); },
    ...options.dependencies
  });
  t.after(async () => { adapter.dispose(); await time.advance(250); });
  return { adapter, calls, accesses, states, time, randomness };
}

test('Windows resolves the bundled adb.exe before its SDK and keeps pairing stdin-only without a shell', async t => {
  const executable = 'C:\\Program Files\\Mouse Browser\\resources\\port-tools\\adb.exe';
  const f = fixture(t, {dependencies: {platform: 'win32', resourcesPath: 'C:\\Program Files\\Mouse Browser\\resources', homedir: () => 'C:\\Users\\owner'}, access: async value => { assert.equal(value, executable); }});
  await f.adapter.start();
  assert.equal(f.adapter.state().status, 'awaiting');
  assert.deepEqual(f.accesses, [executable]);
  for (const call of f.calls) { assert.equal(call.executable, executable); assert.equal(call.options.shell, false); assert.equal(call.options.windowsHide, true); }
  f.adapter.stop(); assert.equal(f.adapter.state().qrPayload, null);
});

test('Windows rejects drive-relative, shell and non-executable ADB selections without falling back', async t => {
  for (const value of ['C:adb.exe', 'adb.exe', 'C:\\Windows\\System32\\cmd.exe', 'C:\\Android\\adb']) {
    const f = fixture(t, {dependencies: {platform: 'win32', adbPath: value}});
    const state = await f.adapter.start(); assert.equal(state.available, false); assert.equal(state.qrPayload, null);
    assert.equal(f.calls.length, 0); assert.equal(f.accesses.length, 0);
  }
});

function parts(adapter) {
  const match = /^WIFI:T:ADB;S:(studio-[0-9a-f]{32});P:([0-9a-f]{48});;$/.exec(adapter.state().qrPayload);
  assert.ok(match, 'QR follows the actual Android ADB format with delimiter-safe random fields');
  return { service: match[1], secret: match[2] };
}
function discover(call, adapter, address = '192.168.10.12:41235') {
  if (call.args.join(' ') !== 'mdns services') return false;
  call.reply(`${HEADER}${parts(adapter).service}\t_adb-tls-pairing._tcp\t${address}\n`);
  return true;
}

test('QR exists only after actual adb version and mDNS checks; state copies cannot mutate the session', async t => {
  const f = fixture(t);
  const state = await f.adapter.start();
  assert.equal(state.status, 'awaiting'); assert.equal(state.available, true);
  assert.equal(state.expiresAt - f.time.now(), PAIRING_TTL_MS);
  assert.deepEqual(f.calls.map(c => c.args), [['version'], ['mdns', 'check']]);
  assert.ok(f.states.slice(0, -1).every(s => s.qrPayload === null));
  const expected = parts(f.adapter);
  state.qrPayload = 'modified'; state.available = false;
  assert.equal(parts(f.adapter).secret, expected.secret);
  assert.equal((await f.adapter.check()).status, 'awaiting');
  assert.equal(f.calls.length, 2, 'availability reads preserve an active QR');
  assert.ok(f.randomness.every(buffer => buffer.every(byte => byte === 0)));
});

test('missing adb never yields a dummy QR or attempts PATH lookup, install, server reset, or TCP downgrade', async t => {
  const f = fixture(t, { access: async () => { throw new Error('missing'); } });
  const state = await f.adapter.start();
  assert.equal(state.status, 'unavailable'); assert.equal(state.available, false); assert.equal(state.qrPayload, null);
  assert.deepEqual(f.accesses, ['/opt/homebrew/bin/adb', '/usr/local/bin/adb', '/Users/test/Library/Android/sdk/platform-tools/adb']);
  assert.equal(f.calls.length, 0);
});

test('selected adb is explicit and absolute; invalid selection never falls back to another executable', async t => {
  for (const adbPath of ['adb', '/bin/sh', '/tmp/adb\n', '', '$(echo secret)/adb']) {
    await t.test(JSON.stringify(adbPath), async t => {
      const f = fixture(t);
      const state = await f.adapter.start({ adbPath });
      assert.equal(state.status, 'unavailable'); assert.equal(state.qrPayload, null);
      assert.equal(f.calls.length, 0); assert.equal(f.accesses.length, 0);
    });
  }
  await t.test('an explicitly selected executable may have spaces in its absolute path', async t => {
    const f = fixture(t, { access: async () => {} });
    assert.equal((await f.adapter.check({ adbPath: '/Applications/Android SDK/platform-tools/adb' })).status, 'ready');
    assert.ok(f.calls.every(c => c.executable === '/Applications/Android SDK/platform-tools/adb' && c.options.shell === false));
    assert.equal(f.adapter.state().qrPayload, null);
  });
});

test('unrecognized/old adb and unavailable mDNS are fail closed before displaying a credential', async t => {
  for (const [label, match, stdout, exit] of [
    ['unrecognized executable', 'version', 'fake adb\n', 0],
    ['old adb', 'version', 'Android Debug Bridge version 1.0.40\n', 0],
    ['mdns nonzero', 'mdns check', MDNS, 1],
    ['mdns disabled', 'mdns check', 'ERROR: mdns discovery disabled\n', 0],
    ['missing mdns proof', 'mdns check', '', 0]
  ]) {
    await t.test(label, async t => {
      const f = fixture(t, { command(call) {
        if (call.args.join(' ') !== match) return false;
        call.reply(stdout, exit); return true;
      } });
      const state = await f.adapter.start();
      assert.equal(state.status, 'unavailable'); assert.equal(state.available, false);
      assert.equal(state.qrPayload, null); assert.equal(f.randomness.length, 0);
    });
  }
});

test('only the exact unique pairing service receives the secret, on stdin; paired is not streaming', async t => {
  const f = fixture(t, { command: discover, dependencies: { env: {
    HOME: '/Users/test', ADB_TRACE: 'all', ADB_SERVER_SOCKET: 'tcp:remote:5037',
    ANDROID_ADB_SERVER_ADDRESS: 'remote', ANDROID_ADB_SERVER_PORT: '8888'
  } } });
  await f.adapter.start();
  const qr = parts(f.adapter);
  await f.time.advance(0);
  const pair = f.calls.find(c => c.args[0] === 'pair');
  assert.ok(pair); assert.deepEqual(pair.args, ['pair', '192.168.10.12:41235']);
  assert.equal(pair.input, `${qr.secret}\n`);
  assert.ok(pair.inputReference.every(byte => byte === 0), 'temporary stdin buffer is wiped after delivery');
  for (const call of f.calls) {
    assert.equal(call.options.shell, false);
    assert.ok(!JSON.stringify([call.executable, call.args, call.options]).includes(qr.secret));
    assert.deepEqual(call.options.env, { HOME: '/Users/test' });
  }
  const state = f.adapter.state();
  assert.equal(state.status, 'paired'); assert.equal(state.available, true); assert.equal(state.qrPayload, null); assert.equal(state.expiresAt, null);
  assert.ok(!Object.hasOwn(state, 'streaming') && !Object.hasOwn(state, 'connected'));
  assert.match(state.message, /Трансляция экрана ещё не запущена/);
  assert.equal(f.time.pending(), 0);
});

test('other phones, near-matching session names, and connect/legacy advertisements cannot cause pairing', async t => {
  const f = fixture(t, { command(call, adapter) {
    if (call.args.join(' ') !== 'mdns services') return false;
    const { service } = parts(adapter);
    call.reply(HEADER + [
      `${service}-other _adb-tls-pairing._tcp 192.168.1.2:4444`,
      `x${service} _adb-tls-pairing._tcp 192.168.1.3:4444`,
      `${service} _adb-tls-connect._tcp 192.168.1.4:4444`,
      `${service} _adb._tcp 192.168.1.5:5555`,
      'adb-otherphone _adb-tls-pairing._tcp 192.168.1.6:4444'
    ].join('\n') + '\n'); return true;
  } });
  await f.adapter.start(); await f.time.advance(3000);
  assert.equal(f.adapter.state().status, 'awaiting');
  assert.equal(f.calls.filter(c => c.args[0] === 'pair').length, 0);
});

test('invalid or ambiguous matching mDNS endpoints are rejected instead of being passed to adb', async t => {
  for (const address of ['example.com:1234', '192.168.1.2:0', '192.168.1.2:65536', '999.1.1.1:1234', '0.0.0.0:1234', '192.168.1.2:1234;echo']) {
    await t.test(address, async t => {
      const f = fixture(t, { command: (call, adapter) => discover(call, adapter, address) });
      await f.adapter.start(); await f.time.advance(0);
      assert.equal(f.adapter.state().status, 'error'); assert.equal(f.adapter.state().qrPayload, null);
      assert.equal(f.calls.filter(c => c.args[0] === 'pair').length, 0);
    });
  }
  await t.test('two addresses for one session', async t => {
    const f = fixture(t, { command(call, adapter) {
      if (call.args.join(' ') !== 'mdns services') return false;
      const { service } = parts(adapter);
      call.reply(`${HEADER}${service} _adb-tls-pairing._tcp 192.168.1.2:1234\n${service} _adb-tls-pairing._tcp 192.168.1.3:1234\n`); return true;
    } });
    await f.adapter.start(); await f.time.advance(0);
    assert.equal(f.adapter.state().status, 'error');
    assert.equal(f.calls.filter(c => c.args[0] === 'pair').length, 0);
  });
  await t.test('bracketed IPv6 is an IP endpoint, not a shell expression', async t => {
    const f = fixture(t, { command: (call, adapter) => discover(call, adapter, '[fd12::1]:1234') });
    await f.adapter.start(); await f.time.advance(0);
    assert.equal(f.adapter.state().status, 'paired');
    assert.deepEqual(f.calls.find(c => c.args[0] === 'pair').args, ['pair', '[fd12::1]:1234']);
  });
});

test('a zero exit without matching pairing confirmation cannot report paired, and raw failures never leak', async t => {
  for (const mode of ['empty', 'wrong-endpoint', 'nonzero', 'exception']) {
    await t.test(mode, async t => {
      const f = fixture(t, { command(call, adapter) {
        if (discover(call, adapter)) return true;
        if (call.args[0] !== 'pair') return false;
        const { secret } = parts(adapter);
        if (mode === 'exception') call.child.emit('error', new Error(`private ${secret}`));
        else call.reply(mode === 'wrong-endpoint' ? 'Successfully paired to 192.168.99.99:1\n' : '', mode === 'nonzero' ? 1 : 0, `private ${secret}`);
        return true;
      } });
      await f.adapter.start(); const { secret } = parts(f.adapter); await f.time.advance(0);
      const state = f.adapter.state();
      assert.equal(state.status, 'error'); assert.equal(state.qrPayload, null); assert.equal(state.expiresAt, null);
      assert.ok(!JSON.stringify(state).includes(secret));
      assert.ok(f.states.filter(s => !['awaiting', 'connecting'].includes(s.status)).every(s => !JSON.stringify(s).includes(secret)));
    });
  }
});

test('TTL erases the QR and cancels polling without touching adb server or already paired transports', async t => {
  const f = fixture(t);
  await f.adapter.start();
  await f.time.advance(PAIRING_TTL_MS);
  const count = f.calls.length;
  assert.equal(f.adapter.state().status, 'expired'); assert.equal(f.adapter.state().qrPayload, null);
  await f.time.advance(10000);
  assert.equal(f.calls.length, count); assert.equal(f.time.pending(), 0);
  assert.ok(f.calls.every(c => ['version', 'mdns'].includes(c.args[0])));
});

test('stop/private/lock/dispose erase credentials and cancel an in-flight pair; late success is ignored', async t => {
  for (const action of ['stop', 'private', 'lock', 'dispose']) {
    await t.test(action, async t => {
      const f = fixture(t, { holdInputCallback: true, ignoreKill: true, command(call, adapter) {
        if (discover(call, adapter)) return true;
        return call.args[0] === 'pair';
      } });
      await f.adapter.start(); await f.time.advance(0);
      const pair = f.calls.find(c => c.args[0] === 'pair'); assert.ok(pair);
      assert.equal(f.adapter.state().status, 'connecting');
      if (action === 'dispose') f.adapter.dispose(); else f.adapter.stop(action);
      const expected = action === 'dispose' ? 'disposed' : 'stopped';
      assert.equal(f.adapter.state().status, expected); assert.equal(f.adapter.state().qrPayload, null);
      assert.equal(pair.child.stdin.destroyed, true);
      assert.ok(pair.inputReference.every(byte => byte === 0));
      assert.deepEqual(pair.signals, ['SIGTERM']);
      await f.time.advance(250);
      assert.deepEqual(pair.signals, ['SIGTERM', 'SIGKILL']);
      pair.reply(`Enter pairing code: Successfully paired to ${pair.args[1]} [guid=late]\n`);
      await flush();
      assert.equal(f.adapter.state().status, expected); assert.equal(f.adapter.state().qrPayload, null);
      if (action === 'dispose') assert.equal((await f.adapter.start()).status, 'disposed');
      assert.ok(f.calls.every(c => !['kill-server', 'disconnect', 'tcpip', 'install'].includes(c.args[0])));
    });
  }
});

test('cancelled async executable discovery and subprocess completion cannot resurrect a stopped or newer session', async t => {
  await t.test('late filesystem result', async t => {
    let release;
    const f = fixture(t, { access: () => new Promise(resolve => { release = resolve; }) });
    const pending = f.adapter.start(); await flush(); f.adapter.stop('lock'); release();
    assert.equal((await pending).status, 'stopped'); assert.equal(f.calls.length, 0);
  });
  await t.test('old mdns result after a new session starts', async t => {
    let held;
    const f = fixture(t, { ignoreKill: true, command(call) {
      if (call.args.join(' ') === 'mdns services') { held = call; return true; }
      return false;
    } });
    await f.adapter.start(); const first = parts(f.adapter); await f.time.advance(0);
    const stale = held;
    await f.adapter.start(); const second = parts(f.adapter);
    assert.notEqual(first.service, second.service); assert.notEqual(first.secret, second.secret);
    stale.reply(`${HEADER}${first.service} _adb-tls-pairing._tcp 192.168.1.1:1234\n`);
    await flush();
    assert.equal(parts(f.adapter).service, second.service); assert.equal(f.adapter.state().status, 'awaiting');
    assert.equal(f.calls.filter(c => c.args[0] === 'pair').length, 0);
  });
});

test('command deadlines/output limits stop owned children and clear QR, including a blocked pair', async t => {
  for (const [label, command, oversized] of [
    ['version timeout', 'version', false], ['mDNS timeout', 'mdns services', false],
    ['pair timeout', 'pair', false], ['stdout limit', 'mdns services', true]
  ]) {
    await t.test(label, async t => {
      let held;
      const f = fixture(t, { command(call, adapter) {
        if (call.args.join(' ') === command || (command === 'pair' && call.args[0] === 'pair')) {
          held = call;
          if (oversized) call.child.stdout.emit('data', Buffer.alloc(MAX_OUTPUT_BYTES + 1, 65));
          return true;
        }
        if (command === 'pair' && discover(call, adapter)) return true;
        return false;
      } });
      const pending = f.adapter.start(); await flush();
      await f.time.advance(command === 'pair' ? 20000 : 5000); await pending; await flush();
      assert.ok(held); assert.ok(held.signals.includes('SIGTERM'));
      assert.equal(f.adapter.state().qrPayload, null);
      assert.ok(['unavailable', 'error'].includes(f.adapter.state().status));
    });
  }
});

test('expiration is checked after async completion even if the timer callback has not run yet', async t => {
  let pair;
  const f = fixture(t, { command(call, adapter) {
    if (discover(call, adapter)) return true;
    if (call.args[0] === 'pair') { pair = call; return true; }
    return false;
  } });
  await f.adapter.start(); await f.time.advance(0);
  f.time.jump(PAIRING_TTL_MS + 1);
  pair.reply(`Enter pairing code: Successfully paired to ${pair.args[1]}\n`);
  await flush();
  assert.equal(f.adapter.state().status, 'expired'); assert.equal(f.adapter.state().qrPayload, null);
});

test('TTL also cancels a pairing that starts just before expiration; its own timeout cannot extend the QR', async t => {
  let pair;
  const f = fixture(t, { command(call, adapter) {
    if (call.args.join(' ') === 'mdns services' && f.time.now() >= 1700000000000 + PAIRING_TTL_MS - 1000) return discover(call, adapter);
    if (call.args[0] === 'pair') { pair = call; return true; }
    return false;
  } });
  await f.adapter.start(); await f.time.advance(PAIRING_TTL_MS - 1000);
  assert.ok(pair); assert.equal(f.adapter.state().status, 'connecting');
  await f.time.advance(1000);
  assert.equal(f.adapter.state().status, 'expired'); assert.equal(f.adapter.state().qrPayload, null);
  assert.deepEqual(pair.signals, ['SIGTERM']);
});

test('an unavailable selected volume has a bounded check and cannot generate a QR after returning late', async t => {
  let release;
  const f = fixture(t, { access: () => new Promise(resolve => { release = resolve; }) });
  const pending = f.adapter.start({ adbPath: '/Volumes/Offline SDK/platform-tools/adb' });
  await f.time.advance(1000);
  assert.equal((await pending).status, 'unavailable');
  release(); await flush();
  assert.equal(f.calls.length, 0); assert.equal(f.adapter.state().qrPayload, null);
});

test('pipe errors, combined output overflow, and synchronous spawn failures remain redacted and bounded', async t => {
  for (const mode of ['stdout', 'stderr', 'stdin', 'combined']) {
    await t.test(mode, async t => {
      const f = fixture(t, { command(call, adapter) {
        if (discover(call, adapter)) return true;
        if (call.args[0] !== 'pair') return false;
        if (mode === 'combined') {
          call.child.stdout.emit('data', Buffer.alloc(MAX_OUTPUT_BYTES / 2 + 1, 65));
          call.child.stderr.emit('data', Buffer.alloc(MAX_OUTPUT_BYTES / 2 + 1, 66));
        } else call.child[mode].emit('error', new Error(`private ${parts(adapter).secret}`));
        return true;
      } });
      await f.adapter.start(); const { secret } = parts(f.adapter); await f.time.advance(0);
      const pair = f.calls.find(c => c.args[0] === 'pair');
      assert.equal(f.adapter.state().status, 'error'); assert.equal(f.adapter.state().qrPayload, null);
      assert.ok(!JSON.stringify(f.adapter.state()).includes(secret));
      assert.deepEqual(pair.signals, ['SIGTERM']);
      pair.child.emit('error', new Error('late process error'));
      await flush(); assert.equal(f.adapter.state().status, 'error');
    });
  }
  await t.test('synchronous spawn failure', async t => {
    const f = fixture(t, { dependencies: { spawn: () => { throw new Error('private environment content'); } } });
    const state = await f.adapter.start();
    assert.equal(state.status, 'unavailable'); assert.equal(state.qrPayload, null);
    assert.ok(!JSON.stringify(state).includes('private environment content'));
    assert.equal(f.time.pending(), 0);
  });
});

test('a reentrant private-mode callback stops before discovery/pairing, and notification exceptions do not leak', async t => {
  const f = fixture(t, { onChange(state, adapter) {
    if (state.status === 'awaiting') adapter.stop('private');
    if (state.status === 'stopped') throw new Error('renderer closed');
  } });
  assert.equal((await f.adapter.start()).status, 'stopped');
  await f.time.advance(10000);
  assert.equal(f.calls.filter(c => c.args.join(' ') === 'mdns services').length, 0);
  assert.equal(f.adapter.state().qrPayload, null); assert.equal(f.time.pending(), 0);
});
