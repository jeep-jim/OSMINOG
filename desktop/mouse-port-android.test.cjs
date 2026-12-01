'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const net = require('node:net'), {EventEmitter, once} = require('node:events'), {PassThrough} = require('node:stream');
const {AndroidPort, AdbRunner, parseDevices, safeURL, shellQuote} = require('./mouse-port-android.cjs');
const later = () => new Promise(resolve => setImmediate(resolve));
function child() { const c = new EventEmitter(); Object.assign(c, {stdout: new PassThrough(), stderr: new PassThrough(), kills: [], kill(signal) { this.kills.push(signal); queueMicrotask(() => this.emit('close', 0, signal)); }}); return c; }
async function fixture(t, options = {}) {
  const sockets = [], received = [], commands = [], children = []; let video, control;
  const server = net.createServer(socket => {
    sockets.push(socket); socket.on('error', () => {});
    if (!video) { video = socket; socket.write(Buffer.from([0])); }
    else {
      control = socket;
      const name = Buffer.alloc(64); name.write('Fixture phone'); const meta = Buffer.from('68323634800000000000016800000280', 'hex');
      video.write(Buffer.concat([name, meta]));
      let pending = Buffer.alloc(0);
      socket.on('data', data => {
        pending = Buffer.concat([pending, data]);
        while (pending.length) {
          const fixed = {0: 14, 2: 32, 3: 21, 8: 2, 10: 2, 17: 1}[pending[0]];
          let length = fixed;
          if (pending[0] === 9) { if (pending.length < 14) return; length = 14 + pending.readUInt32BE(10); }
          if (pending[0] === 1) { if (pending.length < 5) return; length = 5 + pending.readUInt32BE(1); }
          if (!length) throw Error('Unexpected fixture control type ' + pending[0]);
          if (pending.length < length) return;
          const message = Buffer.from(pending.subarray(0, length)); pending = pending.subarray(length);
          received.push(message); options.control?.(socket, message);
        }
      });
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const runner = {env: {}, spawn(exe, args) { video = null; control = null; commands.push({exe, args}); const c = child(); children.push(c); options.spawn?.(c); return c; }, async run(exe, args, runOptions = {}) {
    commands.push({exe, args});
    const overridden = await options.onRun?.(args, runOptions); if (overridden) return overridden;
    if (args.includes('devices')) return {stdout: 'List of devices attached\nfixture-1 device model:Test_Phone transport_id:1\nforeign unauthorized\n', stderr: ''};
    if (args.includes('tcp:0')) return {stdout: String(server.address().port) + '\n', stderr: ''};
    return {stdout: 'Success\n', stderr: ''};
  }};
  const android = new AndroidPort({runner, resolveTools: async () => ({adb: '/fixture/adb', server: '/fixture/scrcpy-server.jar', version: '5.0.1'})});
  t.after(async () => { await android.dispose(); for (const socket of sockets) socket.destroy(); await new Promise(resolve => server.close(resolve)); });
  return {android, commands, children, received, sockets, server, get control() { return control; }};
}
const homePortComponent = 'black.mouse.home/black.mouse.home.port.PortActivity';
// Structure emitted by AOSP ResolveInfo / ActivityInfo / ApplicationInfo.dump.
// No camera, microphone or session-control runtime permission is pre-granted.
const homePortResolve = `priority=0 preferredOrder=0 match=0x0 specificIndex=-1 isDefault=false
ActivityInfo:
  name=black.mouse.home.port.PortActivity
  packageName=black.mouse.home
  enabled=true exported=true directBootAware=false
  taskAffinity=black.mouse.home targetActivity=null persistableMode=PERSIST_ROOT_ONLY
  launchMode=1 flags=0x0 theme=0x7f100001
  ApplicationInfo:
    name=black.mouse.home.HomeApp
    packageName=black.mouse.home
    processName=black.mouse.home
    uid=10234 flags=0x30c83e44
    sourceDir=/data/app/fixture/base.apk
    dataDir=/data/user/10/black.mouse.home
    enabled=true minSdkVersion=26 targetSdkVersion=35 versionCode=655 targetSandboxVersion=1
`;
function companionProbe({packages = 'package:black.mouse.home\n', resolved = homePortResolve, user = '10\n', launch} = {}) {
  return async args => {
    if (args.includes('get-current-user')) return {stdout: user, stderr: ''};
    if (args.includes('packages')) return {stdout: packages, stderr: ''};
    if (args.includes('resolve-activity')) return {stdout: resolved, stderr: ''};
    if (args.includes('am') && args.includes('start') && launch) return launch();
  };
}
const portLaunches = commands => commands.filter(command => command.args.slice(2, 5).join(' ') === 'shell am start');
test('USB Port launches integrated Home for the selected Android user without permission or install mutations', async t => {
  const f = await fixture(t, {onRun: companionProbe()});
  await f.android.connectDevice({deviceId: 'fixture-1', captureId: 'integrated-port'});
  const mark = f.commands.length;
  await f.android.companionBridge('integrated-port').launch();
  assert.deepEqual(portLaunches(f.commands).map(command => command.args), [
    ['-s', 'fixture-1', 'shell', 'am', 'start', '--user', '10', '-n', homePortComponent]
  ]);
  const commands = f.commands.slice(mark);
  assert.ok(commands.some(command => command.args.includes('resolve-activity') && command.args.at(-1) === homePortComponent));
  assert.equal(commands.some(command => command.args.some(arg => ['install', 'uninstall', 'grant', 'revoke', 'enable', 'disable', 'clear', 'settings', 'appops'].includes(arg))), false);
  assert.equal(commands.some(command => command.args.some(arg => arg.startsWith('black.mouse.port'))), false);
});
test('legacy Port is a fallback only when the exact production Home package is absent', async t => {
  for (const packages of ['', 'package:black.mouse.home.debug\npackage:black.mouse.home.tools\n']) await t.test(packages ? 'only similarly named apps' : 'no Home', async t => {
    const f = await fixture(t, {onRun: companionProbe({packages})});
    await f.android.connectDevice({deviceId: 'fixture-1', captureId: 'legacy-port'});
    await f.android.companionBridge('legacy-port').launch();
    assert.equal(portLaunches(f.commands).length, 1);
    assert.equal(portLaunches(f.commands)[0].args.at(-1), 'black.mouse.port/.MainActivity');
    assert.equal(f.commands.some(command => command.args.includes('resolve-activity')), false);
  });
});
test('an installed incompatible Home never silently falls back, grants permission or alters the app', async t => {
  const cases = {
    'old version': homePortResolve.replace('versionCode=655', 'versionCode=654'),
    'missing version': homePortResolve.replace(' versionCode=655', ''),
    'disabled application': homePortResolve.replace('enabled=true minSdkVersion', 'enabled=false minSdkVersion'),
    'disabled activity': homePortResolve.replace('enabled=true exported', 'enabled=false exported'),
    'nonexported activity': homePortResolve.replace('exported=true', 'exported=false'),
    'caller permission': homePortResolve.replace('  taskAffinity=', '  permission=android.permission.MANAGE_USERS\n  taskAffinity='),
    'application permission': homePortResolve.replace('    processName=', '    permission=private.permission\n    processName='),
    'alias target': homePortResolve.replace('targetActivity=null', 'targetActivity=black.mouse.home.MainActivity'),
    'wrong component': homePortResolve.replace('name=black.mouse.home.port.PortActivity', 'name=black.mouse.home.MainActivity'),
    'wrong application': homePortResolve.replace('    packageName=black.mouse.home', '    packageName=black.mouse.home.debug'),
    'ambiguous fields': homePortResolve.replace('  name=', '  packageName=black.mouse.home\n  name='),
    'no resolved activity': 'No activity found\n',
  };
  for (const [name, resolved] of Object.entries(cases)) await t.test(name, async t => {
    const f = await fixture(t, {onRun: companionProbe({resolved})});
    await f.android.connectDevice({deviceId: 'fixture-1', captureId: 'incompatible-port'});
    const mark = f.commands.length;
    await assert.rejects(f.android.companionBridge('incompatible-port').launch(), /Обновите Дом Мауса \(Home\).*6\.0\.55/);
    assert.deepEqual(portLaunches(f.commands), []);
    assert.equal(f.commands.slice(mark).some(command => command.args.some(arg => ['install', 'uninstall', 'grant', 'enable', 'settings'].includes(arg))), false);
  });
});
test('Home discovery failures do not become absence or expose Android diagnostics', async t => {
  for (const failure of ['bad-list', 'stderr', 'error']) await t.test(failure, async t => {
    const probe = companionProbe();
    const f = await fixture(t, {onRun: async args => {
      if (!args.includes('packages')) return probe(args);
      if (failure === 'error') throw Error('private fixture path and serial');
      return failure === 'stderr' ? {stdout: '', stderr: 'private fixture path and serial'} : {stdout: 'Error: private fixture path and serial\n', stderr: ''};
    }});
    await f.android.connectDevice({deviceId: 'fixture-1', captureId: 'failed-probe'});
    await assert.rejects(f.android.companionBridge('failed-probe').launch(), error => /Дом Мауса \(Home\)/.test(error.message) && !/private|fixture/.test(error.message));
    assert.deepEqual(portLaunches(f.commands), []);
  });
});
test('session cancellation during Home detection prevents either companion from launching', async t => {
  let entered, release;
  const ready = new Promise(resolve => { entered = resolve; });
  const blocked = new Promise(resolve => { release = resolve; });
  const probe = companionProbe();
  const f = await fixture(t, {onRun: async args => {
    if (args.includes('resolve-activity')) { entered(); await blocked; }
    return probe(args);
  }});
  await f.android.connectDevice({deviceId: 'fixture-1', captureId: 'cancelled-probe'});
  const launch = f.android.companionBridge('cancelled-probe').launch();
  const rejected = assert.rejects(launch, /Сеанс Android уже изменился/);
  await ready; await f.android.stop('user'); release(); await rejected;
  assert.deepEqual(portLaunches(f.commands), []);
});
test('Android user switching during Home detection cannot launch another profile', async t => {
  let currentUserReads = 0;
  const probe = companionProbe();
  const f = await fixture(t, {onRun: args => {
    if (args.includes('get-current-user')) return {stdout: ++currentUserReads === 1 ? '10\n' : '11\n', stderr: ''};
    return probe(args);
  }});
  await f.android.connectDevice({deviceId: 'fixture-1', captureId: 'changed-user'});
  await assert.rejects(f.android.companionBridge('changed-user').launch(), /Пользователь Android изменился/);
  assert.deepEqual(portLaunches(f.commands), []);
});
test('Home launch denial preserves permissions and recommends Home without legacy fallback', async t => {
  const f = await fixture(t, {onRun: companionProbe({launch: () => ({stdout: '', stderr: 'java.lang.SecurityException: private fixture data'})})});
  await f.android.connectDevice({deviceId: 'fixture-1', captureId: 'launch-denied'});
  await assert.rejects(f.android.companionBridge('launch-denied').launch(), error => /Обновите Дом Мауса \(Home\)/.test(error.message) && !/private|fixture/.test(error.message));
  assert.equal(portLaunches(f.commands).length, 1);
  assert.equal(portLaunches(f.commands)[0].args.at(-1), homePortComponent);
});
test('loopback scrcpy fixture drives owned video/control, clipboard ACK and exact cleanup', async t => {
  const f = await fixture(t, {control(socket, data) {
    if (data[0] === 9) socket.write(Buffer.concat([Buffer.from([1]), data.subarray(1, 9)]));
    else if (data[0] === 8) { const text = Buffer.from('Phone selection'), b = Buffer.alloc(5 + text.length); b.writeUInt32BE(text.length, 1); text.copy(b, 5); socket.write(b); }
  }});
  const packets = []; f.android.on('video', data => { packets.push(data); f.android.ack(data); });
  const firstVideo = once(f.android, 'video', {signal: AbortSignal.timeout(2000)});
  await f.android.connectDevice({deviceId: 'fixture-1', captureId: 'capture-1'}); await firstVideo;
  assert.equal(packets[0].type, 'session'); assert.equal(packets[0].width, 360); assert.equal(packets[0].height, 640);
  assert.equal(f.android.session.pending.size, 0);
  assert.deepEqual(await f.android.clipboard({captureId: 'capture-1', direction: 'write', text: 'Real wire fixture', paste: true}), {acknowledged: true});
  assert.deepEqual(await f.android.clipboard({captureId: 'capture-1', direction: 'read', copySelection: true}), {text: 'Phone selection'});
  f.android.input({captureId: 'capture-1', sequence: 1, kind: 'touch', action: 'down', width: 360, height: 640, x: 0.5, y: 0.5});
  assert.throws(() => f.android.input({captureId: 'capture-1', sequence: 2, kind: 'touch', action: 'move', width: 640, height: 360, x: 0.5, y: 0.5}));
  f.android.input({captureId: 'capture-1', sequence: 3, kind: 'touch', action: 'up', width: 360, height: 640, x: 0.6, y: 0.4});
  assert.throws(() => f.android.input({captureId: 'capture-1', sequence: 3, kind: 'key', key: 'home'}));
  await f.android.stop('user'); assert.equal(f.android.session, null); await later();
  assert.equal(f.children[0].kills[0], 'SIGTERM');
  assert.ok(f.commands.some(c => c.args.includes('--remove') && c.args.includes('tcp:' + f.server.address().port)));
  assert.ok(f.commands.some(c => c.args.includes('rm') && c.args.at(-1).startsWith('/data/local/tmp/mouse-port-')));
  assert.equal(f.commands.some(c => c.args.includes('kill-server') || c.args.includes('--remove-all') || c.args.includes('uninstall')), false);
});
test('new connection intent wins while old tool discovery is pending', async () => {
  const pending = [], runner = {env: {}, async run() { throw Error('Fixture stops before ADB'); }};
  const a = new AndroidPort({runner, resolveTools: () => new Promise(resolve => pending.push(resolve))});
  const first = a.connectDevice({deviceId: 'one', captureId: 'a'}); const firstRejected = assert.rejects(first, /отменено/); await later();
  const second = a.connectDevice({deviceId: 'two', captureId: 'b'}); const secondRejected = assert.rejects(second, error => error.code === 'android-device-failed' && error.failure.stage === 'device'); await later();
  pending[0]({adb: '/fixture', server: '/fixture', version: '5.0.1'}); await firstRejected;
  assert.equal(a.session, null); pending[1]({adb: '/fixture', server: '/fixture', version: '5.0.1'}); await secondRejected; await a.dispose();
});
test('an authorized user-selected mDNS transport starts even when its discovery address is unavailable', async t => {
  for (const missing of ['empty', 'failed']) await t.test(missing, async t => {
    const deviceId = 'adb-USB123-paired._adb-tls-connect._tcp';
    const f = await fixture(t, {onRun(args) {
      if (args.includes('devices')) return {stdout: `List of devices attached\n${deviceId} device model:Test_Phone\n`, stderr: ''};
      if (args.includes('getprop')) return {stdout: 'USB123\n', stderr: ''};
      if (args[0] === 'mdns') {
        if (missing === 'failed') throw Error('discovery unavailable');
        return {stdout: 'List of discovered mdns services\n', stderr: ''};
      }
    }});
    const faults = []; f.android.on('fault', value => faults.push(value));
    const [connected, [video]] = await Promise.all([
      f.android.connectDevice({deviceId, captureId: 'mdns-current'}),
      once(f.android, 'video', {signal: AbortSignal.timeout(2000)})
    ]);
    await later();
    assert.equal(connected.deviceId, deviceId); assert.equal(video.type, 'session');
    assert.equal(f.android.session.serial, deviceId); assert.equal(f.children.length, 1);
    assert.ok(f.commands.some(c => c.args.includes('push') && c.args[1] === deviceId));
    assert.deepEqual(f.received.filter(value => value[0] === 10).map(value => [...value]), [[10, 0]]);
    assert.deepEqual(await f.android.wireless.savedDevices(), []); assert.deepEqual(faults, []);
    assert.equal(f.commands.some(c => ['connect', 'disconnect', 'pair'].includes(c.args[0]) || c.args.includes('tcpip')), false);
  });
});
test('deferred mDNS persistence never ignores a known phone identity mismatch', async t => {
  const deviceId = 'adb-USB123-paired._adb-tls-connect._tcp';
  let serial = 'USB123', discovered = true;
  const f = await fixture(t, {onRun(args) {
    if (args.includes('devices')) return {stdout: `List of devices attached\n${deviceId} device model:Test_Phone\n`, stderr: ''};
    if (args.includes('getprop')) return {stdout: serial + '\n', stderr: ''};
    if (args[0] === 'mdns') return {stdout: 'List of discovered mdns services\n' + (discovered ? 'adb-USB123-paired _adb-tls-connect._tcp 192.168.10.40:38882\n' : ''), stderr: ''};
  }});
  await f.android.wireless.rememberConnected(deviceId);
  const before = JSON.stringify(f.android.wireless.records);
  serial = 'DIFFERENT456'; discovered = false;
  await assert.rejects(f.android.connectDevice({deviceId, captureId: 'wrong-phone'}),
    error => error.code === 'android-device-failed' && error.failure.stage === 'device');
  assert.equal(f.android.session, null); assert.equal(f.children.length, 0);
  assert.equal(f.commands.some(c => c.args.includes('push') || c.args.includes('tcp:0')), false);
  assert.equal(JSON.stringify(f.android.wireless.records), before);
});
test('cancellation during mDNS lookup cannot start a capture after persistence is deferred', async t => {
  const deviceId = 'adb-USB123-paired._adb-tls-connect._tcp';
  let release, started; const lookup = new Promise(resolve => started = resolve);
  const f = await fixture(t, {async onRun(args) {
    if (args.includes('devices')) return {stdout: `List of devices attached\n${deviceId} device model:Test_Phone\n`, stderr: ''};
    if (args.includes('getprop')) return {stdout: 'USB123\n', stderr: ''};
    if (args[0] === 'mdns') { started(); await new Promise(resolve => release = resolve); return {stdout: 'List of discovered mdns services\n', stderr: ''}; }
  }});
  const setup = f.android.connectDevice({deviceId, captureId: 'cancelled-mdns'});
  const rejected = assert.rejects(setup, /отменено|изменился/);
  await lookup; const stopped = f.android.stop('user'); release(); await rejected; await stopped;
  assert.equal(f.android.session, null); assert.equal(f.children.length, 0);
  assert.equal(f.commands.some(c => c.args.includes('push') || c.args.includes('tcp:0')), false);
  assert.deepEqual(await f.android.wireless.savedDevices(), []);
});
test('server exit during setup publishes its first failure before cleanup and never replaces it with abort', async t => {
  const f = await fixture(t, {spawn(c) { queueMicrotask(() => c.emit('close', 1)); }}), events = [];
  f.android.on('fault', value => events.push({type: 'fault', value}));
  f.android.on('ended', value => events.push({type: 'ended', value}));
  await assert.rejects(f.android.connectDevice({deviceId: 'fixture-1', captureId: 'server-failure'}),
    error => error.code === 'android-server-closed' && error.failure.stage === 'server');
  await f.android.stopPromise;
  assert.deepEqual(events.map(value => value.type), ['fault', 'ended']);
  assert.equal(events[0].value.failure.code, 'android-server-closed');
  assert.deepEqual(events[1].value.failure, events[0].value.failure);
  assert.equal(f.android.session, null);
});
const permissionDiagnostic = '[server] ERROR: Make sure you have enabled "USB debugging (Security Settings)" and then rebooted your device.\n';
test('exact split scrcpy permission denial stops control, keeps diagnostics private and restores the display', async t => {
  for (const stream of ['stdout', 'stderr']) await t.test(stream, async t => {
    const f = await fixture(t), events = [];
    f.android.on('fault', value => events.push({type: 'fault', value}));
    f.android.on('ended', value => events.push({type: 'ended', value}));
    await f.android.connectDevice({deviceId: 'fixture-1', captureId: 'denied-' + stream}); await later();
    const output = f.children[0][stream];
    output.write('private-before: fixture typed text\n' + permissionDiagnostic.slice(0, 7));
    output.write(permissionDiagnostic.slice(7, -1));
    assert.deepEqual(events, []);
    const ended = once(f.android, 'ended', {signal: AbortSignal.timeout(2000)});
    output.write('\nprivate-after: fixture clipboard text\n');
    await ended; await f.android.stopPromise; await later();
    assert.deepEqual(events.map(event => event.type), ['fault', 'ended']);
    assert.equal(events[0].value.code, 'android-input-permission-denied');
    assert.equal(events[0].value.stage, 'control');
    assert.equal(events[0].value.captureId, 'denied-' + stream);
    assert.match(events[0].value.message, /Android.*Если.*настройки безопасности/s);
    assert.equal(/private-|fixture typed|fixture clipboard|macOS|\[server\]|Make sure/.test(JSON.stringify(events)), false);
    assert.deepEqual(events[1].value.failure, events[0].value.failure);
    assert.equal(f.android.session, null);
    assert.throws(() => f.android.input({captureId: 'denied-' + stream, sequence: 1, kind: 'key', key: 'home'}));
    assert.deepEqual(f.received.filter(value => value[0] === 10).map(value => [...value]), [[10, 0], [10, 1]]);
    assert.equal(f.children[0].kills[0], 'SIGTERM');
    assert.ok(f.commands.some(command => command.args.includes('--remove') && command.args.includes('tcp:' + f.server.address().port)));
    assert.ok(f.commands.some(command => command.args.includes('rm') && command.args.at(-1).startsWith('/data/local/tmp/mouse-port-')));
  });
});
test('ordinary diagnostics, embedded guidance and separate streams cannot fabricate a permission denial', async t => {
  const decodedKeys = new EventEmitter(); let keyCount = 0;
  const f = await fixture(t, {control(_socket, message) {
    if (message[0] === 0 && ++keyCount === 2) decodedKeys.emit('pair');
  }}), faults = [];
  f.android.on('fault', value => faults.push(value));
  await f.android.connectDevice({deviceId: 'fixture-1', captureId: 'ordinary'}); await later();
  const c = f.children[0], split = 53;
  c.stdout.write(permissionDiagnostic.slice(0, split));
  c.stderr.write(permissionDiagnostic.slice(split));
  c.stdout.write('\n');
  c.stderr.write('[server] ERROR: Could not invoke method\n[server] ERROR: INJECT_EVENTS permission\n');
  c.stdout.write(permissionDiagnostic.replace('ERROR:', 'WARN:'));
  c.stderr.write('private quotation: ' + permissionDiagnostic);
  c.stderr.write(permissionDiagnostic.trimEnd() + ' additional diagnostic\n');
  c.stdout.write(Buffer.alloc(32000, 120)); c.stdout.write('\n');
  await later();
  assert.deepEqual(faults, []); assert.equal(f.android.session.captureId, 'ordinary');
  assert.equal(f.children[0].kills.length, 0);
  const bothKeys = once(decodedKeys, 'pair', {signal: AbortSignal.timeout(2000)});
  f.android.input({captureId: 'ordinary', sequence: 1, kind: 'key', key: 'home'}); await bothKeys;
  assert.equal(f.received.filter(value => value[0] === 0).length, 2);
});
test('late permission diagnostics from a stopped server cannot stop the replacement capture', async t => {
  const decodedKeys = new EventEmitter(); let keyCount = 0;
  const f = await fixture(t, {control(_socket, message) {
    if (message[0] === 0 && ++keyCount === 2) decodedKeys.emit('pair');
  }}), faults = [];
  f.android.on('fault', value => faults.push(value));
  await f.android.connectDevice({deviceId: 'fixture-1', captureId: 'old'}); await later();
  const old = f.children[0], split = 44;
  old.stderr.write(permissionDiagnostic.slice(0, split));
  await f.android.connectDevice({deviceId: 'fixture-1', captureId: 'replacement'}); await later();
  old.stderr.write(permissionDiagnostic.slice(split));
  old.stdout.write(permissionDiagnostic); old.stderr.write(Buffer.alloc(65537));
  await later();
  assert.deepEqual(faults, []); assert.equal(f.android.session.captureId, 'replacement');
  assert.equal(f.children[1].kills.length, 0);
  const bothKeys = once(decodedKeys, 'pair', {signal: AbortSignal.timeout(2000)});
  f.android.input({captureId: 'replacement', sequence: 1, kind: 'key', key: 'home'}); await bothKeys;
  assert.equal(f.received.filter(value => value[0] === 0).length, 2);
});
test('permission denial during startup preserves the fixed control failure through cleanup', async t => {
  const f = await fixture(t, {spawn(c) { queueMicrotask(() => c.stderr.write(permissionDiagnostic)); }}), events = [];
  f.android.on('fault', value => events.push({type: 'fault', value}));
  f.android.on('ended', value => events.push({type: 'ended', value}));
  await assert.rejects(f.android.connectDevice({deviceId: 'fixture-1', captureId: 'startup-denied'}),
    error => error.code === 'android-input-permission-denied' && error.failure.stage === 'control');
  await f.android.stopPromise;
  assert.deepEqual(events.map(value => value.type), ['fault', 'ended']);
  assert.deepEqual(events[1].value.failure, events[0].value.failure);
  assert.equal(f.android.session, null);
});
test('server diagnostic byte limit still stops the owned capture without retaining its text', async t => {
  const f = await fixture(t), faults = [];
  f.android.on('fault', value => faults.push(value));
  await f.android.connectDevice({deviceId: 'fixture-1', captureId: 'large-diagnostic'}); await later();
  const ended = once(f.android, 'ended', {signal: AbortSignal.timeout(2000)});
  f.children[0].stderr.write(Buffer.alloc(65537, 120));
  await ended; await f.android.stopPromise;
  assert.equal(faults.length, 1); assert.equal(faults[0].code, 'android-server-failed');
  assert.equal(faults[0].stage, 'server'); assert.equal(f.android.session, null);
  assert.ok(JSON.stringify(faults).length < 1024);
});
test('late generation frame ACK and clipboard requests cannot control another capture', async t => {
  const f = await fixture(t); await f.android.connectDevice({deviceId: 'fixture-1', captureId: 'new'}); await later();
  assert.equal(f.android.ack({captureId: 'old', sequence: 1}), false);
  await assert.rejects(f.android.clipboard({captureId: 'old', direction: 'write', text: 'No'}));
  assert.throws(() => f.android.input({captureId: 'old', sequence: 1, kind: 'key', key: 'back'}));
  const read = f.android.clipboard({captureId: 'new', direction: 'read'}); const rejected = assert.rejects(read, /завершено/);
  await f.android.stop(); await rejected;
});
test('ADB output bounds cancel only the owned child and remove hostile environment routing', async () => {
  let c, spawnOptions;
  const runner = new AdbRunner({env: {PATH: '/bin', ADB_TRACE: 'all', ADB_SERVER_SOCKET: 'tcp:remote:1'}, spawn(_exe, _args, options) { spawnOptions = options; c = child(); queueMicrotask(() => c.stdout.write(Buffer.alloc(100))); return c; }});
  await assert.rejects(runner.run('/fixture/adb', ['version'], {maxBytes: 50}), /размер/); await later();
  assert.deepEqual(c.kills, ['SIGTERM']); assert.equal(spawnOptions.shell, false); assert.equal(spawnOptions.env.ADB_TRACE, undefined); assert.equal(spawnOptions.env.ADB_SERVER_SOCKET, undefined); assert.equal(runner.children.size, 0);
});
test('device/URL validation has no implicit shell interpolation or unauthorized device acceptance', () => {
  const rows = parseDevices('List of devices attached\nx device model:Pixel_9\ny unauthorized\nz offline\n');
  assert.deepEqual(rows.map(r => r.authorized), [true, false, false]); assert.equal(rows[0].name, 'Pixel 9');
  assert.throws(() => parseDevices('List of devices attached\nx device\nx unauthorized'));
  for (const url of ['javascript:alert(1)', 'file:///etc/passwd', 'https://user:secret@example.com']) assert.throws(() => safeURL(url));
  assert.equal(shellQuote("a'$(id)"), "'a'\\''$(id)'"); assert.equal(safeURL('https://example.com/?a=1&b=2'), 'https://example.com/?a=1&b=2');
});
test('physical display off stays an independent control and stop flushes restoration', async t => {
  const f = await fixture(t);
  await f.android.connectDevice({deviceId: 'fixture-1', captureId: 'dark'}); await later();
  f.android.displayPower({captureId: 'dark', off: false});
  f.android.input({captureId: 'dark', sequence: 1, kind: 'key', key: 'sleep'});
  assert.throws(() => f.android.displayPower({captureId: 'stale', off: false}));
  const stop = f.android.stop('user'), waitingStop = f.android.stop('lock');
  await Promise.all([stop, waitingStop]); await later();
  assert.deepEqual(f.received.filter(v => v[0] === 10).map(v => [...v]), [[10, 0], [10, 1], [10, 0], [10, 1]]);
  assert.equal(f.received.some(v => v[0] === 0 && [223, 224, 26].includes(v.readUInt32BE(2))), false);
  const start = f.commands.find(v => v.args.includes('app_process'));
  assert.ok(start.args.includes('keep_active=true')); assert.ok(start.args.includes('cleanup=true'));
  assert.equal(start.args.some(v => v.startsWith('turn_screen_off=')), false);
});
test('Unicode uses acknowledged paste, shares input replay protection, and rejects stale scroll', async t => {
  const f = await fixture(t, {control(socket, data) { if (data[0] === 9) socket.write(Buffer.concat([Buffer.from([1]), data.subarray(1, 9)])); }});
  const firstVideo = once(f.android, 'video', {signal: AbortSignal.timeout(2000)});
  await f.android.connectDevice({deviceId: 'fixture-1', captureId: 'type'}); await firstVideo;
  assert.deepEqual(await f.android.input({captureId: 'type', sequence: 1, kind: 'unicode', text: 'Привет, Mouse 📱'}), {acknowledged: true});
  assert.throws(() => f.android.input({captureId: 'type', sequence: 1, kind: 'key', key: 'enter'}));
  assert.throws(() => f.android.input({captureId: 'type', sequence: 2, kind: 'text', text: 'Привет'}));
  assert.throws(() => f.android.input({captureId: 'type', sequence: 2, kind: 'unicode', text: 'я'.repeat(2049)}));
  assert.throws(() => f.android.input({captureId: 'type', sequence: 2, kind: 'scroll', x: 0.5, y: 0.5, width: 640, height: 360, vScroll: 1}));
  f.android.input({captureId: 'type', sequence: 2, kind: 'scroll', x: 0.5, y: 0.5, width: 360, height: 640, vScroll: -0.5});
  f.android.input({captureId: 'type', sequence: 3, kind: 'key', key: 'left', down: true, metastate: 1});
  const ended = once(f.control, 'end', {signal: AbortSignal.timeout(2000)});
  await f.android.stop(); await ended;
  const paste = f.received.find(v => v[0] === 9); assert.equal(paste[9], 1); assert.equal(paste.subarray(14).toString(), 'Привет, Mouse 📱');
  assert.equal(f.received.some(v => v[0] === 1), false);
  const keys = f.received.filter(v => v[0] === 0); assert.equal(keys.length, 2); assert.equal(keys[0][1], 0); assert.equal(keys[1][1], 1);
});
