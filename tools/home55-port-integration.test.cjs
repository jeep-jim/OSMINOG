'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const production = path.join(root, 'desktop/home-android/app/src/main/java/black/mouse/home/port');
const reviewedTests = path.join(root, 'desktop/port-companion/android/protocol-test');

test('integrated Home Port runs the reviewed companion crypto, endpoint and input vectors', { timeout: 45000 }, () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mouse-home-port-'));
  try {
    const testFiles = ['ProtocolTest', 'InputTest'].map(name => {
      const source = fs.readFileSync(path.join(reviewedTests, 'black/mouse/port', `${name}.java`), 'utf8');
      assert.match(source, /^package black\.mouse\.port;/);
      const destination = path.join(directory, `${name}.java`);
      // Reuse the actual reviewed test vectors against the integrated package.
      // Production classes and test bodies are not changed for this run.
      fs.writeFileSync(destination, source.replace(/^package black\.mouse\.port;/, 'package black.mouse.home.port;'));
      return destination;
    });
    const sources = ['Wire', 'SecurePeer', 'LanEndpoint', 'ScreenFrames', 'ScreenEpoch', 'InputProtocol', 'TextEdits', 'FocusedInput']
      .map(name => path.join(production, `${name}.java`));
    const classes = path.join(directory, 'classes');
    fs.mkdirSync(classes);
    execFileSync('java', ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-source', '11', '-target', '11', '-Xlint:-options', '-d', classes, ...sources, ...testFiles],
      { encoding: 'utf8', timeout: 25000 });
    const protocol = execFileSync('java', ['-cp', classes, 'black.mouse.home.port.ProtocolTest', path.join(reviewedTests, 'vectors.json')],
      { encoding: 'utf8', timeout: 15000 });
    const input = execFileSync('java', ['-cp', classes, 'black.mouse.home.port.InputTest'],
      { encoding: 'utf8', timeout: 15000 });
    assert.match(protocol, /PORT_PROTOCOL_PASS node-jdk-fixed-p256-hkdf-sas-aes-vector/);
    assert.match(input, /PORT_INPUT_PASS encrypted-unicode-input-roundtrip/);
    process.stdout.write(protocol + input);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});
