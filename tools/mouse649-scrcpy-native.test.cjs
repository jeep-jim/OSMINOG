'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {argumentsFrom, physicalPower, parseUi, readFreshUiDump, waitForNativeUi, target, bounds, nativeTouchState, forwards, nalTypes} = require('./mouse649-scrcpy-native.cjs');

test('power oracle binds Off/On to the single physical display and excludes virtual display state', () => {
  const dump = 'Display 4619827677550801152\n    name="Internal display"\n    powerMode=Off\n\nVirtual Display 12345\n    name="scrcpy"\n    powerMode=On\n';
  assert.deepEqual(physicalPower(dump), {id: '4619827677550801152', name: 'Internal display', mode: 0, token: 'Off'});
  assert.equal(physicalPower(dump.replace('powerMode=Off', 'powerMode=On')).mode, 2);
  assert.equal(physicalPower(dump.replace('powerMode=Off', 'powerMode=Doze')).mode, 1);
});

test('power oracle rejects wakefulness, virtual-only, absent, duplicate, malformed and ambiguous display evidence', () => {
  for (const dump of [
    'mWakefulness=Asleep\npowerMode=Off\n',
    'Virtual Display 1\n    powerMode=Off\n',
    'Display 1\n    name="Screen"\n',
    'Display 1\n    powerMode=Off\n    powerMode=On\n',
    'Display 1\n    powerMode=Unknown\n',
    'Display 1\n    powerMode=OffButNotReally\n',
    'Display 1\n    powerMode=0\n',
    'Display 1\n    powerMode=Off\nDisplay 2\n    powerMode=On\n',
    'Display 1\nOther section\n    powerMode=Off\n'
  ]) assert.throws(() => physicalPower(dump));
});

test('independent XML parser preserves Cyrillic/emoji/escapes and rejects a different package or duplicate target', () => {
  const xml = '<?xml version="1.0" encoding="UTF-8"?><hierarchy rotation="0"><node package="black.mouse.port.testfixture" content-desc="native-text-target" text="Привет 🐭🙂 &amp; &quot;Mouse&quot;" bounds="[10,20][300,100]" /></hierarchy>';
  const nodes = parseUi(xml), node = target(nodes, 'native-text-target');
  assert.equal(node.text, 'Привет 🐭🙂 & "Mouse"');
  assert.deepEqual(bounds(node), {left: 10, top: 20, right: 300, bottom: 100});
  assert.throws(() => target([...nodes, {...node}], 'native-text-target'));
  assert.throws(() => target([{...node, package: 'com.android.systemui'}], 'native-text-target'));
  assert.throws(() => parseUi(xml.replace('rotation="0"', 'rotation="1"')));
  assert.throws(() => parseUi('<!DOCTYPE hierarchy><hierarchy rotation="0"/>'));
  assert.throws(() => parseUi('<hierarchy rotation="0"><node></hierarchy>'));
});

test('native UI reads require a successful receipt for this fresh path and never read stale XML after dump failure', async () => {
  const remoteFile = '/sdcard/mouse649-scrcpy-owned-2.xml';
  for (const output of ['', 'ERROR: null root node returned by UiTestAutomationBridge.\n',
    'ERROR: could not get idle state.\n', 'UI hierchary dumped to: /sdcard/mouse649-scrcpy-owned-1.xml\n']) {
    let reads = 0;
    await assert.rejects(readFreshUiDump({remoteFile, shell: async () => output,
      read: async () => { reads++; return '<hierarchy rotation="0"><node text="stale"/></hierarchy>'; }}), /fresh file/);
    assert.equal(reads, 0, 'A successful process exit without this file receipt must never read old XML');
  }
  const requests = [], expected = '<hierarchy rotation="0"><node text="Привет 🐭🙂"/></hierarchy>';
  const xml = await readFreshUiDump({remoteFile, shell: async args => { requests.push(args); return 'UI hierchary dumped to: ' + remoteFile + '\r\n'; },
    read: async file => { assert.equal(file, remoteFile); return expected; }});
  assert.deepEqual(requests, [['uiautomator', 'dump', '--compressed', remoteFile]]);
  assert.equal(xml, expected);
});

test('native UI observation retries only exact Android no-root/idle outputs within the original deadline and with fresh paths', async () => {
  for (const diagnostic of ['ERROR: null root node returned by UiTestAutomationBridge.', 'ERROR: could not get idle state.']) {
    let clock = 0, sequence = 0; const readPaths = [], dumpPaths = [];
    const nodes = await waitForNativeUi({label: 'owned', timeout: 12000, now: () => clock,
      pause: async ms => { clock += ms; }, predicate: value => value === 'fresh XML', snapshot: async timeout => {
        const remoteFile = '/sdcard/mouse649-scrcpy-owned-' + ++sequence + '.xml';
        return readFreshUiDump({remoteFile, timeout, now: () => clock, shell: async (args, options) => {
          assert.equal(options.timeout, 12000 - clock); dumpPaths.push(args.at(-1));
          return sequence === 1 ? {stdout: '', stderr: diagnostic + '\n'} : {stdout: 'UI hierchary dumped to: ' + remoteFile, stderr: ''};
        }, read: async file => { readPaths.push(file); return 'fresh XML'; }});
      }});
    assert.equal(nodes, 'fresh XML'); assert.equal(sequence, 2);
    assert.deepEqual(readPaths, ['/sdcard/mouse649-scrcpy-owned-2.xml']);
    assert.equal(new Set(dumpPaths).size, 2); assert.equal(clock, 150);
  }
});

test('native UI wait fails closed on unknown/wrong-path/malformed evidence and on exhausted original budget', async () => {
  for (const output of [{stdout: '', stderr: ''}, {stdout: '', stderr: 'Permission denied'},
    {stdout: 'UI hierchary dumped to: /sdcard/old.xml', stderr: ''}]) {
    let attempts = 0, reads = 0;
    await assert.rejects(waitForNativeUi({label: 'owned', snapshot: async () => {
      attempts++; return readFreshUiDump({remoteFile: '/sdcard/new.xml', shell: async () => output,
        read: async () => { reads++; return 'stale XML'; }});
    }, predicate: () => true}), /fresh file/);
    assert.equal(attempts, 1); assert.equal(reads, 0);
  }
  await assert.rejects(waitForNativeUi({label: 'owned', snapshot: async () => { throw Error('Independent XML parser rejected'); },
    predicate: () => true}), /XML parser/);
  let clock = 0, attempts = 0;
  await assert.rejects(waitForNativeUi({label: 'owned', timeout: 12000, now: () => clock,
    pause: async ms => { clock += ms; }, snapshot: async timeout => {
      assert.equal(timeout, 12000); attempts++; clock += 12000;
      throw Object.assign(Error('no root'), {code: 'NATIVE_UI_NOT_READY'});
    }, predicate: () => true}), /did not reach required state/);
  assert.equal(attempts, 1); assert.equal(clock, 12000);
});

test('fresh UI dump and XML read share one remaining observation deadline', async () => {
  const remoteFile = '/sdcard/mouse649-scrcpy-owned-deadline.xml'; let clock = 1000, reads = 0;
  const xml = await readFreshUiDump({remoteFile, timeout: 12000, deadline: 13000, now: () => clock,
    shell: async (args, options) => { assert.equal(options.timeout, 12000); clock = 10000;
      return {stdout: 'UI hierchary dumped to: ' + remoteFile, stderr: ''}; },
    read: async (file, options) => { reads++; assert.equal(file, remoteFile); assert.equal(options.timeout, 3000); return 'fresh'; }});
  assert.equal(xml, 'fresh'); assert.equal(reads, 1);
  clock = 1000; reads = 0;
  await assert.rejects(readFreshUiDump({remoteFile, timeout: 12000, deadline: 13000, now: () => clock,
    shell: async () => { clock = 13000; return {stdout: 'UI hierchary dumped to: ' + remoteFile, stderr: ''}; },
    read: async () => { reads++; return 'too late'; }}), /observation deadline expired/);
  assert.equal(reads, 0);
  assert.throws(() => parseUi('<hierarchy rotation="0"><node/></hierarchy>', {timeout: 0}), /observation deadline expired/);
});

test('live native touch readback and coordinates require explicit complete values', () => {
  assert.deepEqual(nativeTouchState({text: 'PRESSED=1 MOVES=3 X=144 Y=81'}), {pressed: 1, moves: 3, x: 144, y: 81});
  assert.throws(() => nativeTouchState({text: 'PRESSED=1'}));
  assert.throws(() => bounds({bounds: '[10,20][10,100]'}));
});

test('H264 oracle recognizes Annex B SPS/PPS/IDR rather than counting arbitrary data as keyframes', () => {
  assert.deepEqual(nalTypes(Buffer.from([0,0,0,1,0x67,0xaa,0,0,1,0x68,0xbb])), [7,8]);
  assert.deepEqual(nalTypes(Buffer.from([0,0,0,1,0x65,1,2,3])), [5]);
  assert.deepEqual(nalTypes(Buffer.from([0x67,0x68,0x65])), []);
});

test('CLI never chooses an arbitrary device and forward receipts preserve complete mappings', () => {
  const args = ['--server','/tmp/server.jar','--fixture-apk','/tmp/fixture.apk','--output','/tmp/evidence'];
  assert.equal(argumentsFrom(args).serial, 'emulator-5554');
  assert.throws(() => argumentsFrom([...args,'--serial','physical-device']));
  assert.throws(() => argumentsFrom([...args,'--adb','./adb']));
  assert.throws(() => argumentsFrom([...args,'--skip-power-check']));
  assert.deepEqual(forwards('emulator-5554 tcp:123 localabstract:other\nemulator-5554 tcp:122 localabstract:scrcpy_ab123456\n'), [
    'emulator-5554 tcp:122 localabstract:scrcpy_ab123456', 'emulator-5554 tcp:123 localabstract:other'
  ]);
  assert.throws(() => forwards('emulator-5554 tcp:123'));
});
