'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs/promises'), path = require('node:path'), os = require('node:os');
const {WirelessDevices, localEndpoint, parseMdns, wifiAddress, stableId} = require('./mouse-port-wireless.cjs');
const {parseDevices, AndroidPort} = require('./mouse-port-android.cjs');
const later = () => new Promise(resolve => setImmediate(resolve));

async function fixture(t, {onRun} = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'mouse-port-wifi-'));
  t.after(() => fs.rm(directory, {recursive: true, force: true}));
  const state = {devices: new Map([['USB123', {serial: 'USB123', state: 'device', model: 'Pixel_9'}]]), mdns: [], commands: [], identities: new Map(), block: false};
  const runner = {env: {}, async run(_exe, args, options = {}) {
    state.commands.push([...args]);
    if (onRun) { const custom = await onRun(args, options, state); if (custom) return custom; }
    if (options.signal?.aborted) throw Error('cancelled fixture');
    if (args[0] === 'devices') return {stdout: 'List of devices attached\n' + [...state.devices].map(([id, d]) => `${id} ${d.state} model:${d.model || 'Pixel_9'}\n`).join(''), stderr: ''};
    if (args[0] === 'mdns') return {stdout: 'List of discovered mdns services\n' + state.mdns.join('\n') + '\n', stderr: ''};
    if (args[0] === 'connect') {
      if (state.block) return {stdout: 'failed to connect to ' + args[1], stderr: ''};
      state.devices.set(args[1], {serial: state.identities.get(args[1]) || 'USB123', state: 'device'});
      return {stdout: 'connected to ' + args[1] + '\n', stderr: ''};
    }
    if (args[0] === 'disconnect') { state.devices.delete(args[1]); return {stdout: 'disconnected ' + args[1], stderr: ''}; }
    if (args[0] === '-s' && args.slice(2).join(' ') === 'shell getprop ro.serialno') return {stdout: (state.devices.get(args[1])?.serial || 'unknown') + '\n', stderr: ''};
    if (args[0] === '-s' && args[2] === 'tcpip') return {stdout: 'restarting in TCP mode port: 5555\n', stderr: ''};
    if (args[0] === '-s' && args[3] === 'ip') return {stdout: '3: wlan0    inet 192.168.10.20/24 brd 192.168.10.255 scope global wlan0\n7: tun0    inet 10.9.0.2/32 scope global tun0\n', stderr: ''};
    throw Error('Unexpected ADB fixture command: ' + args.join(' '));
  }};
  const options = {runner, resolveTools: async () => ({adb: '/fixture/adb'}), parseDevices, deviceStorePath: path.join(directory, 'android-devices.json')};
  const wireless = new WirelessDevices(options); t.after(() => wireless.dispose());
  return {wireless, state, runner, options, store: options.deviceStorePath};
}

test('USB setup verifies network identity, persists only device metadata and rediscovers changed TLS address', async t => {
  const f = await fixture(t);
  assert.deepEqual(await f.wireless.savedDevices(), []); assert.equal(f.state.commands.length, 0);
  const first = await f.wireless.prepareWireless('USB123');
  assert.equal(first.deviceId, '192.168.10.20:5555'); assert.equal(first.transport, 'legacy');
  assert.deepEqual(f.state.commands.filter(v => v[2] === 'tcpip'), [['-s', 'USB123', 'tcpip', '5555']]);
  const stored = JSON.parse(await fs.readFile(f.store, 'utf8'));
  assert.deepEqual(stored, {version: 1, devices: [{id: stableId('USB123'), serial: 'USB123', name: 'Pixel 9', endpoint: '192.168.10.20:5555', transport: 'legacy'}]});
  if (process.platform === 'win32') { const handle = await fs.open(f.store, 'r'); try { assert.equal((await require('./mouse-windows-private.cjs').file(handle, f.store)).private, true); } finally { await handle.close(); } }
  else assert.equal((await fs.stat(f.store)).mode & 0o777, 0o600);
  f.state.devices.clear(); f.state.commands.length = 0;
  f.state.mdns = ['adb-USB123-new _adb-tls-connect._tcp 192.168.10.88:37895'];
  const fresh = new WirelessDevices(f.options); t.after(() => fresh.dispose());
  const result = await fresh.reconnect(first.savedDevices[0].id);
  assert.equal(result.deviceId, '192.168.10.88:37895'); assert.equal(result.transport, 'tls');
  assert.equal(f.state.commands.some(v => v.includes('tcpip')), false);
  assert.equal(f.state.commands.some(v => v[0] === 'connect' && v[1] === '192.168.10.20:5555'), false);
  assert.equal(result.savedDevices[0].endpoint, result.deviceId);
});

test('existing TLS service is preferred and USB debugging is never silently enabled by list/reconnect', async t => {
  const f = await fixture(t); f.state.mdns = ['adb-USB123-known _adb-tls-connect._tcp 192.168.10.30:39171'];
  const result = await f.wireless.prepareWireless('USB123'); assert.equal(result.transport, 'tls');
  assert.equal(f.state.commands.some(v => v.includes('tcpip')), false);
  f.state.devices.clear(); f.state.commands.length = 0;
  await f.wireless.reconnect(result.savedDevices[0].id);
  assert.equal(f.state.commands.some(v => v.includes('tcpip') || v.includes('pair')), false);
});
test('an already paired mDNS transport is remembered without enabling or reconnecting debugging', async t => {
  const f = await fixture(t), deviceId = 'adb-USB123-paired._adb-tls-connect._tcp';
  f.state.devices.clear(); f.state.devices.set(deviceId, {serial: 'USB123', state: 'device', model: 'Pixel_9'});
  f.state.mdns = ['adb-USB123-paired _adb-tls-connect._tcp 192.168.10.40:38882'];
  const result = await f.wireless.rememberConnected(deviceId);
  assert.equal(result.transport, 'tls'); assert.equal(result.savedDevices[0].endpoint, '192.168.10.40:38882');
  assert.equal(result.savedDevices[0].id, stableId('USB123'));
  assert.equal(f.state.commands.some(v => ['connect', 'disconnect', 'pair'].includes(v[0]) || v.includes('tcpip')), false);
});
test('missing mDNS metadata leaves saved addresses unchanged and preserves exact-service identity checks', async t => {
  const f = await fixture(t), deviceId = 'adb-USB123-paired._adb-tls-connect._tcp';
  f.state.devices.clear(); f.state.devices.set(deviceId, {serial: 'USB123', state: 'device', model: 'Pixel_9'});
  f.state.mdns = ['adb-USB123-paired _adb-tls-connect._tcp 192.168.10.40:38882'];
  await f.wireless.rememberConnected(deviceId);
  const before = await fs.readFile(f.store, 'utf8'); f.state.mdns = []; f.state.commands.length = 0;
  await assert.rejects(f.wireless.rememberConnected(deviceId), {code: 'WIRELESS_ENDPOINT_UNAVAILABLE'});
  assert.equal(await fs.readFile(f.store, 'utf8'), before);
  f.state.devices.get(deviceId).serial = 'DIFFERENT456';
  await assert.rejects(f.wireless.rememberConnected(deviceId), {code: 'DEVICE_IDENTITY_MISMATCH'});
  assert.equal(await fs.readFile(f.store, 'utf8'), before);
  assert.equal(f.state.commands.some(v => ['connect', 'disconnect', 'pair'].includes(v[0]) || v.includes('tcpip')), false);
});

test('stale saved IP occupied by another authorized phone fails closed without changing saved identity', async t => {
  const f = await fixture(t), first = await f.wireless.prepareWireless('USB123');
  f.state.devices.delete('USB123'); f.state.devices.get(first.deviceId).serial = 'DIFFERENT456';
  f.state.commands.length = 0; const before = await fs.readFile(f.store, 'utf8');
  await assert.rejects(f.wireless.reconnect(first.savedDevices[0].id), {code: 'DEVICE_IDENTITY_MISMATCH'});
  assert.equal(await fs.readFile(f.store, 'utf8'), before);
  assert.equal(f.state.commands.some(v => v[0] === 'connect' || v[0] === 'disconnect' || v.includes('tcpip')), false);
});

test('spoofed matching discovery cannot replace saved identity and cleans only newly opened transport', async t => {
  const f = await fixture(t), first = await f.wireless.prepareWireless('USB123');
  f.state.devices.clear(); f.state.devices.set('OTHER-USB', {serial: 'OTHER-USB', state: 'device'});
  f.state.mdns = ['adb-USB123-new _adb-tls-connect._tcp 192.168.10.99:39171'];
  f.state.identities.set('192.168.10.99:39171', 'ATTACKER'); f.state.commands.length = 0;
  await assert.rejects(f.wireless.reconnect(first.savedDevices[0].id), {code: 'DEVICE_IDENTITY_MISMATCH'});
  assert.ok(f.state.commands.some(v => v.join(' ') === 'disconnect 192.168.10.99:39171'));
  assert.ok(f.state.devices.has('OTHER-USB'));
  assert.equal(f.state.commands.some(v => v.includes('kill-server') || v.includes('--remove-all')), false);
  assert.equal((await f.wireless.savedDevices())[0].endpoint, first.deviceId);
});

test('cancellation after ADB connect began rejects late success and does not save a device', async t => {
  let unblock, started;
  const connecting = new Promise(resolve => started = resolve);
  const f = await fixture(t, {onRun: async (args, _options, state) => {
    if (args[0] === 'connect') { started(); await new Promise(resolve => unblock = resolve); state.devices.set(args[1], {serial: 'USB123', state: 'device'}); return {stdout: 'connected to ' + args[1], stderr: ''}; }
  }});
  const pending = f.wireless.prepareWireless('USB123'); const rejected = assert.rejects(pending, /отменено/);
  await connecting; f.wireless.cancel(); unblock(); await rejected;
  assert.deepEqual(await f.wireless.savedDevices(), []); await assert.rejects(fs.stat(f.store), {code: 'ENOENT'});
  assert.ok(f.state.commands.some(v => v[0] === 'disconnect'));
});

test('unauthorized devices, public endpoints and wrong interface addresses are rejected', async t => {
  const f = await fixture(t); f.state.devices.get('USB123').state = 'unauthorized';
  await assert.rejects(f.wireless.prepareWireless('USB123'), /USB/);
  assert.equal(f.state.commands.some(v => v.includes('tcpip') || v[0] === 'connect'), false);
  for (const endpoint of ['8.8.8.8:5555', '127.0.0.1:5555', '0.0.0.0:1', '255.255.255.255:1', '192.168.0.1:65536', 'example.com:5555', '[::1]:5555', '192.168.1.2:5555;id']) assert.equal(localEndpoint(endpoint), null);
  assert.equal(localEndpoint('[fd12::1]:37123'), '[fd12::1]:37123');
  assert.equal(localEndpoint('172.20.2.15:5555'), '172.20.2.15:5555');
  assert.deepEqual(parseMdns('List of discovered mdns services\nadb-USB123-1 _adb-tls-pairing._tcp 192.168.1.3:1234\nadb-USB123-2 _adb-tls-connect._tcp 8.8.8.8:1234\n'), []);
  assert.throws(() => wifiAddress('9: tun0 inet 10.8.0.1/32 scope global tun0\n'));
});

test('forget removes only Mouse metadata; it never revokes other host keys or resets ADB', async t => {
  const f = await fixture(t), setup = await f.wireless.prepareWireless('USB123'); f.state.commands.length = 0;
  assert.deepEqual(await f.wireless.forget(setup.savedDevices[0].id), {forgotten: true, savedDevices: []});
  assert.deepEqual(f.state.commands, []); assert.equal(JSON.parse(await fs.readFile(f.store, 'utf8')).devices.length, 0);
});

test('a new capture cannot start before an already running stop finishes', async () => {
  let endStop, discovery = 0;
  const a = new AndroidPort({resolveTools: async () => { discovery++; throw Error('stop gate reached'); }});
  a.stopPromise = new Promise(resolve => endStop = resolve);
  const capture = a.connectDevice({deviceId: 'USB123', captureId: 'new'});
  const rejected = assert.rejects(capture, error => error.code === 'android-preparing-failed' && error.failure.stage === 'preparing');
  await later(); assert.equal(discovery, 0); endStop(); await rejected; assert.equal(discovery, 1); await a.dispose();
});
test('replacement Wi-Fi attempt waits for canceled same-endpoint cleanup', async t => {
  let releaseConnect, releaseDisconnect, starts = 0, waitingConnect, waitingDisconnect;
  const connected = new Promise(resolve => waitingConnect = resolve), disconnecting = new Promise(resolve => waitingDisconnect = resolve);
  const f = await fixture(t, {onRun: async (args, _options, state) => {
    if (args[0] === 'connect') {
      starts++;
      if (starts === 1) { waitingConnect(); await new Promise(resolve => releaseConnect = resolve); return {stdout: 'connected to ' + args[1], stderr: ''}; }
    }
    if (args[0] === 'disconnect' && starts === 1) { waitingDisconnect(); await new Promise(resolve => releaseDisconnect = resolve); return {stdout: 'disconnected', stderr: ''}; }
  }});
  const first = f.wireless.prepareWireless('USB123'), rejected = assert.rejects(first, /отменено/);
  await connected; const replacement = f.wireless.prepareWireless('USB123'); releaseConnect(); await disconnecting;
  await later(); assert.equal(starts, 1); releaseDisconnect(); await rejected;
  const result = await replacement; assert.equal(starts, 2); assert.equal(result.deviceId, '192.168.10.20:5555');
});
