#!/usr/bin/env node
'use strict';

// Real API35 emulator acceptance for the production scrcpy transport. ADB is
// used for owned-fixture setup and independent OS reads, never tested input.
const fs = require('node:fs/promises');
const syncFs = require('node:fs');
const path = require('node:path');
const {createHash, randomBytes} = require('node:crypto');
const {spawn, spawnSync, execFileSync} = require('node:child_process');
const {parseArgs} = require('node:util');
const {AndroidPort, AdbRunner, SERVER_SHA, SERVER_BYTES} = require('../desktop/mouse-port-android.cjs');
const {VERSION} = require('../desktop/mouse-port-scrcpy.cjs');

const ROOT = path.resolve(__dirname, '..');
const FIXTURE = 'black.mouse.port.testfixture';
const SERIAL = 'emulator-5554';
const PIN = Object.freeze({version: '5.0.1', bytes: 733930,
  sha256: '764eb6f79811d5211fe9df341120882ba9994c7a61b897d7bf3fb662e53bc536'});
const DEADLINE_MS = 210_000;
const SOURCES = [
  'desktop/mouse-port-android.cjs', 'desktop/mouse-port-scrcpy.cjs',
  'desktop/mouse-port-wireless.cjs', 'desktop/port-vendor/toolchain.json',
  'tools/mouse649-scrcpy-native.cjs', 'tools/mouse649-scrcpy-native.test.cjs',
  'tools/mouse649-android-fixture/app/src/main/java/black/mouse/port/testfixture/MainActivity.java',
  'tools/mouse649-android-fixture/app/src/main/AndroidManifest.xml',
  'tools/mouse649-android-fixture/app/build.gradle'
];
const need = (value, message) => { if (!value) throw Error(message); };
const sha = data => createHash('sha256').update(data).digest('hex');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function argumentsFrom(argv) {
  const {values} = parseArgs({args: argv, strict: true, allowPositionals: false, options: {
    server: {type: 'string'}, 'fixture-apk': {type: 'string'}, output: {type: 'string'},
    adb: {type: 'string'}, serial: {type: 'string', default: SERIAL}
  }});
  for (const key of ['server', 'fixture-apk', 'output']) {
    need(typeof values[key] === 'string' && values[key].trim() && !values[key].includes('\0'), '--' + key + ' is required');
  }
  need(values.serial === SERIAL, 'This gate owns emulator-5554 only');
  if (values.adb) need(path.isAbsolute(values.adb) && !values.adb.includes('\0'), '--adb must be an absolute executable path');
  return {server: path.resolve(values.server), fixtureApk: path.resolve(values['fixture-apk']),
    output: path.resolve(values.output), adb: values.adb, serial: values.serial};
}

// Android15 SurfaceFlinger::dumpDisplays separates "Display <id>" from
// "Virtual Display <id>"; DisplayDevice::dump writes powerMode. Hal.h emits
// exact Off/On/Doze names. PowerMode OFF=0 and ON=2 are compositor power states,
// not PowerManager wakefulness. Unknown, absent or ambiguous output fails.
// https://android.googlesource.com/platform/frameworks/native/+/refs/heads/android15-release/services/surfaceflinger/SurfaceFlinger.cpp
// https://android.googlesource.com/platform/frameworks/native/+/refs/heads/android15-release/services/surfaceflinger/DisplayDevice.cpp
// https://android.googlesource.com/platform/frameworks/native/+/refs/heads/android15-release/services/surfaceflinger/DisplayHardware/Hal.h
// https://android.googlesource.com/platform/hardware/interfaces/+/refs/heads/android15-release/graphics/composer/aidl/android/hardware/graphics/composer3/PowerMode.aidl
function physicalPower(dump) {
  need(typeof dump === 'string' && dump.length <= 16 * 1024 * 1024, 'Invalid SurfaceFlinger dump');
  const states = {Off: 0, Doze: 1, On: 2, DozeSuspend: 3, OnSuspend: 4};
  const displays = [];
  let current = null;
  for (const line of dump.split(/\r?\n/)) {
    const header = /^(Virtual )?Display ([0-9]+)\s*$/.exec(line);
    if (header) {
      current = header[1] ? null : {id: header[2], name: null, mode: null, token: null};
      if (current) displays.push(current);
      continue;
    }
    // A physical record ends at another unindented section, even if an
    // unrelated later section happens to contain a powerMode property.
    if (/^\S/.test(line)) current = null;
    if (!current) continue;
    const name = /^\s+name="([^\r\n]*)"\s*$/.exec(line);
    if (name) current.name = name[1];
    const power = /^\s+powerMode=(.*?)\s*$/.exec(line);
    if (power) {
      need(current.token === null && Object.hasOwn(states, power[1]), 'Unsupported or duplicate physical DisplayDevice powerMode: ' + power[1]);
      current.token = power[1]; current.mode = states[power[1]];
    }
  }
  need(displays.length === 1 && displays[0].token !== null, 'Expected exactly one physical DisplayDevice with an explicit powerMode');
  return displays[0];
}

function parseUi(xml, {timeout = 5000} = {}) {
  need(typeof xml === 'string' && xml.length <= 4 * 1024 * 1024 && !/<!DOCTYPE|<!ENTITY/i.test(xml), 'Invalid native UI XML');
  need(Number.isFinite(timeout) && timeout > 0, 'Native UI parser observation deadline expired');
  // A separate standard XML parser preserves Cyrillic, supplementary Unicode
  // and XML escapes; a regex over XML text is not an independent value read.
  const script = 'import sys,json,xml.etree.ElementTree as E\nr=E.fromstring(sys.stdin.buffer.read())\nassert r.tag=="hierarchy"\nprint(json.dumps({"rotation":r.get("rotation"),"nodes":[dict(n.attrib) for n in r.iter("node")]},ensure_ascii=False))';
  const out = spawnSync('python3', ['-c', script], {input: xml, encoding: 'utf8', timeout: Math.min(5000, timeout),
    maxBuffer: 8 * 1024 * 1024, shell: false});
  need(!out.error && out.status === 0, 'Independent XML parser rejected the UI dump');
  const result = JSON.parse(out.stdout);
  need(result.rotation === '0' && result.nodes.length > 0, 'Owned fixture must expose a portrait native UI hierarchy');
  return result.nodes;
}

async function readFreshUiDump({shell, read, remoteFile, timeout = 20000, now = Date.now, deadline = now() + timeout}) {
  const dumpRemaining = deadline - now();
  need(dumpRemaining > 0, 'Native UI dump observation deadline expired');
  const output = await shell(['uiautomator', 'dump', '--compressed', remoteFile], {timeout: Math.min(timeout, dumpRemaining)});
  const stdout = typeof output === 'string' ? output : output?.stdout;
  const stderr = typeof output === 'string' ? '' : output?.stderr;
  // Android15 DumpCommand returns normally on null-root/idle failures without
  // creating a file. Require its success receipt for this unique read before
  // opening the path; an earlier XML must never become new evidence.
  // frameworks/base/cmds/uiautomator/cmds/uiautomator/src/com/android/commands/uiautomator/DumpCommand.java
  need(typeof stdout === 'string' && typeof stderr === 'string', 'Native UI dump output is missing');
  if (!stdout.split(/\r?\n/).some(line => line.trim() === 'UI hierchary dumped to: ' + remoteFile)) {
    // These are the two explicit no-file returns in Android15 DumpCommand.
    // Only a new unique-path observation may be attempted within waitUi's
    // existing deadline; arbitrary failures and wrong-path receipts are fatal.
    const diagnostic = (stdout + '\n' + stderr).trim();
    const transient = ['ERROR: null root node returned by UiTestAutomationBridge.',
      'ERROR: could not get idle state.'].includes(diagnostic);
    throw Object.assign(new Error('Native UI dump did not confirm the requested fresh file; stdout=' +
      JSON.stringify(stdout.slice(0, 2000)) + '; stderr=' + JSON.stringify(stderr.slice(0, 2000))),
      {code: transient ? 'NATIVE_UI_NOT_READY' : 'NATIVE_UI_DUMP_FAILED'});
  }
  const readRemaining = deadline - now();
  need(readRemaining > 0, 'Native UI read observation deadline expired');
  return await read(remoteFile, {timeout: Math.min(15000, readRemaining)});
}

async function waitForNativeUi({snapshot, predicate, label, timeout = 12000, guard = () => {}, now = Date.now, pause = delay}) {
  const end = now() + timeout; let lastNotReady;
  do {
    guard();
    const remaining = end - now();
    if (remaining <= 0) break;
    try {
      const nodes = await snapshot(Math.min(20000, remaining), end);
      guard();
      if (now() <= end && predicate(nodes)) return nodes;
    } catch (error) {
      if (!['NATIVE_TARGET_MISSING', 'NATIVE_UI_NOT_READY'].includes(error.code)) throw error;
      lastNotReady = error;
    }
    if (now() >= end) break;
    await pause(Math.min(150, end - now())); guard();
  } while (now() < end);
  throw Error('Native UI did not reach required state: ' + label + (lastNotReady ? '; ' + lastNotReady.message : ''));
}

function target(nodes, description) {
  const matches = nodes.filter(node => node.package === FIXTURE && node['content-desc'] === description);
  if (!matches.length) throw Object.assign(new Error('Native target has not appeared: ' + description), {code: 'NATIVE_TARGET_MISSING'});
  need(matches.length === 1, 'Expected one independent native target: ' + description);
  return matches[0];
}

function bounds(node) {
  const value = /^\[(\d+),(\d+)\]\[(\d+),(\d+)\]$/.exec(node.bounds || '');
  need(value, 'Native target bounds missing');
  const [left, top, right, bottom] = value.slice(1).map(Number);
  need(right > left && bottom > top, 'Native target has no visible area');
  return {left, top, right, bottom};
}

function nativeTouchState(node) {
  const match = /^PRESSED=([01]) MOVES=(\d+) X=(-?\d+) Y=(-?\d+)$/.exec(node.text || '');
  need(match, 'Native touch state malformed');
  return {pressed: Number(match[1]), moves: Number(match[2]), x: Number(match[3]), y: Number(match[4])};
}

function forwards(output) {
  const rows = output.trim() ? output.trim().split(/\r?\n/) : [];
  need(rows.length <= 1000 && rows.every(row => /^\S+ \S+ \S+$/.test(row)), 'Malformed ADB forward list');
  return rows.sort();
}

function nalTypes(data) {
  const types = [];
  for (let i = 0; i + 3 < data.length; i++) {
    if (data[i] || data[i + 1]) continue;
    const start = data[i + 2] === 1 ? i + 3 : data[i + 2] === 0 && data[i + 3] === 1 ? i + 4 : -1;
    if (start >= 0 && start < data.length) { types.push(data[start] & 31); i = start; }
  }
  return types;
}

async function resolveAdb(explicit) {
  const candidates = explicit ? [explicit] : [
    process.env.ANDROID_HOME && path.join(process.env.ANDROID_HOME, 'platform-tools/adb'),
    process.env.ANDROID_SDK_ROOT && path.join(process.env.ANDROID_SDK_ROOT, 'platform-tools/adb'),
    ...String(process.env.PATH || '').split(path.delimiter).filter(value => path.isAbsolute(value)).map(value => path.join(value, 'adb'))
  ].filter(Boolean);
  for (const candidate of candidates) {
    try { await fs.access(candidate, syncFs.constants.X_OK); return await fs.realpath(candidate); } catch {}
  }
  throw Error('No executable Linux ADB found');
}

async function fileIdentity(file) {
  const stat = await fs.lstat(file); need(stat.isFile(), 'Expected a regular evidence/source file: ' + file);
  const data = await fs.readFile(file); return {sha256: sha(data), bytes: data.length};
}

async function main(argv = process.argv.slice(2)) {
  const config = argumentsFrom(argv), started = Date.now();
  await fs.mkdir(config.output, {recursive: true});
  need((await fs.readdir(config.output)).length === 0, 'Evidence output must be empty; refuse to overwrite an earlier run');
  const receipt = {schema: 1, version: '6.0.49', pass: false, startedAt: new Date(started).toISOString(),
    actualAndroidEmulator: false, physicalPhoneVerified: false, protocolEchoOnly: false,
    videoDecoded: false, renderedInMouse: false, checks: {}, sourceFiles: {}, evidence: {},
    limitations: [
      'Owned API35 emulator; no physical phone, hardware battery or pocket-use verification.',
      'Production scrcpy transport and native input effects; no Mouse renderer/WebRTC or macOS package acceptance in this gate.',
      'ADB authorization is provided by the CI emulator; first USB trust, optical pairing and Wi-Fi reconnect are separate checks.',
      'Display compositor power is independently read; keyguard bypass and arbitrary protected application behavior are not claimed.'
    ]};
  const commands = [], video = {sessions: [], configs: 0, frames: 0, keyFrames: 0, bytes: 0};
  const streamHash = createHash('sha256'), abort = new AbortController();
  let adb, port, sentinel = null, beforeForwards = null, productForwards = [], inputSequence = 0;
  let failure = null, displayId = null, frame = null, stopping = false, packetFailure = null;
  const captureId = 'native-scrcpy-' + randomBytes(12).toString('hex');
  const remoteXmlPrefix = '/sdcard/mouse649-scrcpy-' + randomBytes(8).toString('hex');
  const remoteXmlFiles = new Set(); let uiReadSequence = 0;
  const runner = new AdbRunner({spawn(executable, args, options) {
    const printable = args.join(' ');
    need(!/\binput\s+(?:tap|swipe|text|keyevent|motionevent)\b/.test(printable), 'ADB input is forbidden in the scrcpy acceptance gate');
    need(!args.includes('--remove-all') && !args.includes('kill-server'), 'Broad ADB cleanup is forbidden');
    commands.push({elapsedMs: Date.now() - started, executable, args: [...args]});
    return spawn(executable, args, options);
  }});
  const deadline = setTimeout(() => { abort.abort(); }, DEADLINE_MS);
  const guard = () => {
    need(!abort.signal.aborted && Date.now() - started < DEADLINE_MS, 'Native scrcpy gate exceeded its 210-second work deadline');
    if (packetFailure) throw packetFailure;
  };
  const save = async (name, data) => { await fs.writeFile(path.join(config.output, name), data); return name; };
  const adbRun = async (args, {timeout = 15000, maxBytes = 8 * 1024 * 1024, cleanup = false, fullOutput = false} = {}) => {
    if (!cleanup) guard();
    const result = await runner.run(adb, args, {timeout, maxBytes, signal: cleanup ? undefined : abort.signal});
    if (!cleanup) guard();
    return fullOutput ? result : result.stdout;
  };
  const shell = (args, options) => adbRun(['-s', SERIAL, 'shell', ...args], options);
  const listForwards = async cleanup => forwards(await adbRun(['forward', '--list'], {cleanup}));
  const snapshotUi = async (label, timeout, observationDeadline) => {
    need(uiReadSequence < 256, 'Native UI snapshot limit exceeded');
    const remoteFile = remoteXmlPrefix + '-' + ++uiReadSequence + '.xml';
    remoteXmlFiles.add(remoteFile);
    try {
      const xml = await readFreshUiDump({remoteFile, timeout, deadline: observationDeadline,
        shell: async (args, options) => {
          const result = await shell(args, {...options, fullOutput: true});
          await save(label + '-dump-' + uiReadSequence + '.json', JSON.stringify({remoteFile,
            stdout: result.stdout.slice(0, 8192), stderr: result.stderr.slice(0, 8192)}) + '\n');
          return result;
        },
        read: (file, options) => adbRun(['-s', SERIAL, 'exec-out', 'cat', file], options)});
      await save(label + '.xml', xml);
      return parseUi(xml, {timeout: observationDeadline - Date.now()});
    } finally {
      try {
        await shell(['rm', '-f', remoteFile], {cleanup: true, timeout: 3000});
        remoteXmlFiles.delete(remoteFile);
      } catch { /* Retry only owned paths in the bounded final cleanup. */ }
    }
  };
  const waitUi = (label, predicate, timeout = 12000) => waitForNativeUi({label, predicate, timeout, guard,
    snapshot: (remaining, deadline) => snapshotUi(label, remaining, deadline)});
  const power = async (label, expected, {cleanup = false} = {}) => {
    const end = Date.now() + 7000, observations = [];
    let observed;
    do {
      const dump = await shell(['dumpsys', 'SurfaceFlinger', '--displays'], {cleanup});
      await save(label + '.SurfaceFlinger.displays.txt', dump);
      observed = physicalPower(dump);
      if (displayId !== null) need(observed.id === displayId, 'Physical display identity changed during acceptance');
      observations.push({elapsedMs: Date.now() - started, ...observed});
      if (observed.mode === expected) break;
      await delay(200);
    } while (Date.now() < end);
    await save(label + '.power-observations.json', JSON.stringify(observations, null, 2) + '\n');
    await save(label + '.SurfaceFlinger.txt', await shell(['dumpsys', 'SurfaceFlinger'], {maxBytes: 16 * 1024 * 1024, cleanup}));
    await save(label + '.PowerManager.txt', await shell(['dumpsys', 'power'], {cleanup}));
    need(observed.mode === expected, 'Physical display must be ' + (expected === 0 ? 'Off (0)' : 'On (2)') + ': ' + label);
    if (displayId === null) displayId = observed.id;
    return observed;
  };
  const input = async args => { guard(); return await port.input({captureId, sequence: ++inputSequence, ...args}); };
  const rejected = async action => { let error; try { await action(); } catch (value) { error = value; } need(error, 'Stale input was unexpectedly accepted'); return String(error.message); };
  try {
    need(process.env.CI === 'true' && process.platform === 'linux', 'Owned Linux CI required');
    need(process.env.GITHUB_REPOSITORY === 'jeep-jim/OSMINOG', 'Only the Mouse source repository may run this gate');
    const head = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: ROOT, encoding: 'utf8', timeout: 5000}).trim();
    need(/^[a-f0-9]{40}$/.test(head) && process.env.GITHUB_SHA === head, 'Checkout and workflow source SHA must match');
    need(/^\d+$/.test(process.env.GITHUB_RUN_ID || '') && /^\d+$/.test(process.env.GITHUB_RUN_ATTEMPT || ''), 'Workflow run and attempt binding required');
    receipt.source = head; receipt.runId = process.env.GITHUB_RUN_ID; receipt.runAttempt = process.env.GITHUB_RUN_ATTEMPT;
    receipt.runUrl = 'https://github.com/jeep-jim/OSMINOG/actions/runs/' + receipt.runId + '/attempts/' + receipt.runAttempt;
    for (const source of SOURCES) receipt.sourceFiles[source] = await fileIdentity(path.join(ROOT, source));
    const dirty = execFileSync('git', ['status', '--porcelain', '--', ...SOURCES], {cwd: ROOT, encoding: 'utf8', timeout: 5000});
    need(!dirty.trim(), 'Acceptance source files must match the checked-out commit');
    receipt.server = await fileIdentity(config.server); receipt.fixtureApk = await fileIdentity(config.fixtureApk);
    need(receipt.server.sha256 === PIN.sha256 && receipt.server.bytes === PIN.bytes && VERSION === PIN.version && SERVER_SHA === PIN.sha256 && SERVER_BYTES === PIN.bytes, 'Exact independently pinned scrcpy 5.0.1 server required');
    receipt.checks.pinnedServerVerified = true;
    adb = await resolveAdb(config.adb); receipt.adb = {...await fileIdentity(adb), version: await adbRun(['version'])};
    need(/^Android Debug Bridge version 1\.0\.41\s*$/m.test(receipt.adb.version), 'ADB protocol 1.0.41 required');
    need((await shell(['getprop', 'ro.kernel.qemu'])).trim() === '1' && (await shell(['getprop', 'ro.build.version.sdk'])).trim() === '35', 'An actual owned API35 emulator is required');
    receipt.actualAndroidEmulator = true;
    receipt.androidBuildFingerprint = (await shell(['getprop', 'ro.build.fingerprint'])).trim();
    receipt.androidRelease = (await shell(['getprop', 'ro.build.version.release'])).trim();
    receipt.checks.actualApi35Emulator = true;
    beforeForwards = await listForwards();
    const sentinelRemote = 'localabstract:mouse649-scrcpy-sentinel-' + randomBytes(8).toString('hex');
    const allocated = (await adbRun(['-s', SERIAL, 'forward', 'tcp:0', sentinelRemote])).trim();
    need(/^\d+$/.test(allocated) && Number(allocated) > 0 && Number(allocated) <= 65535, 'Harness sentinel forward allocation failed');
    sentinel = 'tcp:' + allocated;
    const beforePort = await listForwards();
    need(beforePort.includes(SERIAL + ' ' + sentinel + ' ' + sentinelRemote), 'Sentinel forward is missing');
    receipt.forwardsBefore = beforeForwards; receipt.forwardsBeforePort = beforePort;
    need(/^Success\s*$/m.test(await adbRun(['-s', SERIAL, 'install', '-r', config.fixtureApk], {timeout: 45000})), 'Owned native fixture installation failed');
    const installedPath = (await shell(['pm', 'path', FIXTURE])).trim();
    const packagePath = /^package:(\/data\/app\/[A-Za-z0-9_./=+~-]+\/base\.apk)$/.exec(installedPath);
    need(packagePath, 'The installed native fixture must have one base APK in /data/app');
    const installedHash = (await shell(['sha256sum', packagePath[1]])).trim().split(/\s+/)[0];
    need(installedHash === receipt.fixtureApk.sha256, 'Installed native fixture bytes differ from --fixture-apk');
    receipt.installedFixtureSha256 = installedHash;
    await save('native-fixture-package.txt', await shell(['dumpsys', 'package', FIXTURE]));
    receipt.checks.exactNativeFixtureInstalled = true;
    need(/^Success\s*$/m.test(await shell(['pm', 'clear', FIXTURE])), 'Owned native fixture reset failed');
    await shell(['wm', 'dismiss-keyguard']);
    const launch = await shell(['am', 'start', '-W', '-n', FIXTURE + '/.MainActivity']);
    need(!/\b(?:Error|Exception):/.test(launch), 'Native fixture did not launch');
    const initialUi = await waitUi('01-native-initial', nodes => target(nodes, 'native-tap-count').text === 'TAPS=0');
    receipt.initialPower = await power('02-before-connect', 2);
    const sizeText = await shell(['wm', 'size']); await save('wm-size.txt', sizeText);
    const sizes = [...sizeText.matchAll(/(?:Physical|Override) size: (\d+)x(\d+)/g)];
    need(sizes.length > 0, 'Native screen dimensions unavailable');
    const [screenWidth, screenHeight] = sizes.at(-1).slice(1).map(Number);
    need(screenWidth > 0 && screenHeight > screenWidth, 'Owned fixture must use a portrait display');
    receipt.logicalScreen = {width: screenWidth, height: screenHeight};
    port = new AndroidPort({runner, resolveTools: async () => ({adb, server: config.server, version: PIN.version}),
      deviceStorePath: path.join(config.output, 'unused-wireless-store.json')});
    port.on('fault', value => { packetFailure ||= Error('Production AndroidPort fault: ' + value.message); });
    port.on('ended', value => { if (!stopping) packetFailure ||= Error('Production AndroidPort ended before acceptance: ' + value.reason); });
    port.on('video', packet => {
      try {
        need(packet.captureId === captureId, 'Video packet belongs to another session');
        if (packet.type === 'session') {
          frame = {width: packet.width, height: packet.height}; video.sessions.push({...frame, elapsedMs: Date.now() - started});
        } else {
          need(frame && Buffer.isBuffer(packet.data) && packet.data.length > 0, 'Native encoded packet is incomplete');
          streamHash.update(packet.type); streamHash.update(packet.data); video.bytes += packet.data.length;
          if (packet.type === 'config') {
            video.configs++; const types = nalTypes(packet.data);
            need(types.includes(7) && types.includes(8), 'Native H.264 configuration lacks SPS/PPS');
            if (video.configs === 1) syncFs.writeFileSync(path.join(config.output, 'first-config.h264'), packet.data);
          } else if (packet.type === 'frame') {
            video.frames++;
            if (packet.keyFrame) {
              video.keyFrames++; need(nalTypes(packet.data).includes(5), 'Native key-frame flag has no H.264 IDR');
              if (video.keyFrames === 1) syncFs.writeFileSync(path.join(config.output, 'first-keyframe.h264'), packet.data);
            }
          } else throw Error('Unknown native video packet');
        }
        need(port.ack({captureId, sequence: packet.sequence}), 'Production video backpressure acknowledgement failed');
      } catch (error) { packetFailure ||= error; }
    });
    const devices = await port.devices();
    need(devices.devices.some(device => device.id === SERIAL && device.authorized), 'Owned emulator not authorized in production discovery');
    receipt.connection = await port.connectDevice({deviceId: SERIAL, captureId, quality: 'balanced'});
    const videoDeadline = Date.now() + 15000;
    while (!(frame && video.configs > 0 && video.frames > 0 && video.keyFrames > 0)) {
      guard(); need(Date.now() < videoDeadline, 'Real H.264 session/config/keyframe did not arrive'); await delay(100);
    }
    need(Math.abs(frame.width / frame.height - screenWidth / screenHeight) < 0.01, 'Video and native coordinate spaces disagree');
    receipt.checks.realH264SessionConfigAndKeyframe = true;
    receipt.screenOffBeforeInput = await power('03-connected-display-off', 0);
    receipt.checks.defaultConnectionTurnsPhysicalDisplayOff = true;
    const framesBeforeInput = video.frames;
    const afterConnect = await listForwards();
    productForwards = afterConnect.filter(row => !beforePort.includes(row));
    need(productForwards.length === 1 && new RegExp('^' + SERIAL + ' tcp:[0-9]+ localabstract:scrcpy_[a-f0-9]{8}$').test(productForwards[0]), 'Production session did not allocate its own exact scrcpy forward');
    receipt.productForwards = productForwards;
    const position = node => {
      const b = bounds(node); const x = (b.left + b.right) / 2, y = (b.top + b.bottom) / 2;
      need(x >= 0 && x < screenWidth && y >= 0 && y < screenHeight, 'Native target is outside the display');
      return {x: x / (screenWidth - 1), y: y / (screenHeight - 1), width: frame.width, height: frame.height};
    };
    const tap = async node => {
      const point = position(node);
      need((await input({kind: 'touch', action: 'down', ...point})).queued === true, 'Native tap-down was not queued');
      await delay(60);
      need((await input({kind: 'touch', action: 'up', ...point})).queued === true, 'Native tap-up was not queued');
    };
    await tap(target(initialUi, 'native-tap-target'));
    let nodes = await waitUi('04-off-native-tap', values => target(values, 'native-tap-count').text === 'TAPS=1');
    await power('05-after-tap-still-off', 0); receipt.checks.nativeTapWhilePhysicalDisplayOff = true;
    const down = position(target(nodes, 'native-touch-target'));
    await input({kind: 'touch', action: 'down', ...down});
    nodes = await waitUi('06-native-held-down', values => nativeTouchState(target(values, 'native-touch-state')).pressed === 1);
    const held = nativeTouchState(target(nodes, 'native-touch-state'));
    const moved = {...down, x: down.x + Math.min(0.12, (1 - down.x) / 3)};
    await input({kind: 'touch', action: 'move', ...moved});
    nodes = await waitUi('07-native-moved-before-up', values => {
      const state = nativeTouchState(target(values, 'native-touch-state'));
      return state.pressed === 1 && state.moves > held.moves && state.x > held.x + 20;
    });
    receipt.touchReadback = {down: held, movedBeforeUp: nativeTouchState(target(nodes, 'native-touch-state'))};
    await power('08-live-drag-still-off', 0);
    await input({kind: 'touch', action: 'up', ...moved});
    nodes = await waitUi('09-native-released', values => nativeTouchState(target(values, 'native-touch-state')).pressed === 0);
    receipt.touchReadback.released = nativeTouchState(target(nodes, 'native-touch-state'));
    receipt.checks.nativeLiveDragBeforeUpWhileDisplayOff = true;
    const testText = 'Mouse49 Привет 🐭🙂!';
    await tap(target(nodes, 'native-text-target'));
    const typed = await input({kind: 'unicode', text: testText});
    need(typed.acknowledged === true, 'Production Unicode request did not receive the real scrcpy clipboard ACK');
    await waitUi('10-off-native-unicode', values => target(values, 'native-text-target').text === testText);
    await power('11-after-unicode-still-off', 0);
    receipt.checks.nativeCyrillicAndEmojiWhileDisplayOff = true;
    await input({kind: 'key', key: 'backspace'});
    await waitUi('12-off-native-backspace', values => target(values, 'native-text-target').text === testText.slice(0, -1));
    await power('13-after-key-still-off', 0);
    receipt.checks.nativeBackspaceWhileDisplayOff = true;
    receipt.textReadback = {typed: testText, afterBackspace: testText.slice(0, -1)};
    need(video.frames > framesBeforeInput, 'No real video frames arrived during screen-off input');
    receipt.checks.videoContinuesDuringDisplayOffInput = true;
    receipt.staleCaptureError = await rejected(() => port.input({captureId: captureId + '-stale', sequence: ++inputSequence,
      kind: 'touch', action: 'down', ...position(target(initialUi, 'native-tap-target'))}));
    receipt.staleSequenceError = await rejected(() => port.input({captureId, sequence: 1, kind: 'key', key: 'home'}));
    await waitUi('14-stale-input-no-native-effect', values => target(values, 'native-tap-count').text === 'TAPS=1' && target(values, 'native-text-target').text === testText.slice(0, -1));
    receipt.checks.staleCaptureAndSequenceRejectedWithoutEffect = true;
    port.displayPower({captureId, off: false}); await power('15-toggle-display-on', 2);
    port.displayPower({captureId, off: true}); await power('16-toggle-display-off', 0);
    receipt.checks.productionDisplayToggleVerified = true;
    stopping = true; await port.stop('native-acceptance');
    receipt.restoredPower = await power('17-after-stop-display-restored', 2);
    receipt.checks.physicalDisplayRestoredAfterProductionStop = true;
    receipt.stoppedInputError = await rejected(() => port.input({captureId, sequence: ++inputSequence, kind: 'key', key: 'home'}));
    await waitUi('18-stopped-input-no-native-effect', values => target(values, 'native-tap-count').text === 'TAPS=1' && target(values, 'native-text-target').text === testText.slice(0, -1));
    receipt.checks.stoppedCaptureRejectsInput = true;
    const afterStop = await listForwards(); receipt.forwardsAfterPortStop = afterStop;
    need(JSON.stringify(afterStop) === JSON.stringify(beforePort), 'Production stop changed unrelated forwards or leaked its own forward');
    receipt.checks.productCleanupPreservedOtherForwards = true;
    receipt.pass = true;
  } catch (error) {
    failure = error; receipt.error = String(error.stack || error).slice(0, 4000);
  } finally {
    clearTimeout(deadline); stopping = true;
    try { await port?.dispose(); } catch (error) { receipt.cleanupError = String(error.message); receipt.pass = false; }
    if (adb && receipt.actualAndroidEmulator) {
      if (failure) {
        try { await save('failure.SurfaceFlinger.displays.txt', await shell(['dumpsys', 'SurfaceFlinger', '--displays'], {cleanup: true})); } catch {}
        try { await save('failure.logcat.txt', await shell(['logcat', '-d', '-t', '300'], {cleanup: true})); } catch {}
      }
      try {
        if (sentinel) await adbRun(['-s', SERIAL, 'forward', '--remove', sentinel], {cleanup: true, timeout: 3000});
        if (remoteXmlFiles.size) await shell(['rm', '-f', ...remoteXmlFiles], {cleanup: true, timeout: 3000});
        const finalForwards = await listForwards(true); receipt.forwardsAfterHarness = finalForwards;
        if (beforeForwards) need(JSON.stringify(finalForwards) === JSON.stringify(beforeForwards), 'Harness left new forwards or removed preexisting ones');
        receipt.checks.harnessCleanupPreservedOriginalForwards = true;
      } catch (error) { receipt.cleanupError = String(error.message); receipt.pass = false; }
    }
    receipt.finishedAt = new Date().toISOString(); receipt.durationMs = Date.now() - started;
    receipt.video = {...video, sha256: streamHash.digest('hex')};
    await save('adb-commands.json', JSON.stringify(commands, null, 2) + '\n');
    for (const file of await fs.readdir(config.output)) {
      const full = path.join(config.output, file);
      if ((await fs.lstat(full)).isFile()) receipt.evidence[file] = await fileIdentity(full);
    }
    await save('mouse649-scrcpy-native.json', JSON.stringify(receipt, null, 2) + '\n');
    process.stdout.write(JSON.stringify({pass: receipt.pass, report: path.join(config.output, 'mouse649-scrcpy-native.json'),
      actualAndroidEmulator: receipt.actualAndroidEmulator, physicalPhoneVerified: false, checks: receipt.checks,
      error: receipt.error || receipt.cleanupError || null}) + '\n');
  }
  if (!receipt.pass) throw failure || Error(receipt.cleanupError || 'Native scrcpy acceptance failed');
  return receipt;
}

module.exports = {argumentsFrom, physicalPower, parseUi, readFreshUiDump, waitForNativeUi, target, bounds, nativeTouchState, forwards, nalTypes, PIN, main};
if (require.main === module) main().catch(error => { process.stderr.write(String(error.message) + '\n'); process.exitCode = 1; });
