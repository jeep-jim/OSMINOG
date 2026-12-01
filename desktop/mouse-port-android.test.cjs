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
  const runner = {env: {}, spawn(exe, args) { commands.push({exe, args}); const c = child(); children.push(c); options.spawn?.(c); return c; }, async run(exe, args) {
    commands.push({exe, args});
    if (args.includes('devices')) return {stdout: 'List of devices attached\nfixture-1 device model:Test_Phone transport_id:1\nforeign unauthorized\n', stderr: ''};
    if (args.includes('tcp:0')) return {stdout: String(server.address().port) + '\n', stderr: ''};
    return {stdout: 'Success\n', stderr: ''};
  }};
  const android = new AndroidPort({runner, resolveTools: async () => ({adb: '/fixture/adb', server: '/fixture/scrcpy-server.jar', version: '5.0.1'})});
  t.after(async () => { await android.dispose(); for (const socket of sockets) socket.destroy(); await new Promise(resolve => server.close(resolve)); });
  return {android, commands, children, received, sockets, server, get control() { return control; }};
}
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
