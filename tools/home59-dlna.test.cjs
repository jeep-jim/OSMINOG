'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

test('Home TV DLNA validates real SSDP, bounded XML and SOAP without tying playback to the phone', { timeout: 55000 }, () => {
  const root = path.resolve(__dirname, '..');
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'mouse-dlna-fixture-'));
  const production = path.join(root, 'desktop/home-android/app/src/main/java/black/mouse/home/tv');
  const fixture = path.join(root, 'desktop/home-android/app/src/test/java/black/mouse/home/tv/DlnaControllerFixture.java');
  try {
    execFileSync('java', ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-source', '17', '-target', '17',
      '-Xlint:-options', '-d', temporary,
      ...['DlnaController.java', 'DlnaNetwork.java', 'DlnaXml.java'].map(name => path.join(production, name)), fixture],
    { encoding: 'utf8', timeout: 15000 });
    const result = execFileSync('java', ['-cp', temporary, 'black.mouse.home.tv.DlnaControllerFixture'],
      { encoding: 'utf8', timeout: 40000 });
    assert.match(result, /DLNA_FIXTURE_PASS \d+ assertions; UDP discovery, HTTP\/SOAP, bounded XML, faults, independent playback/);
    process.stdout.write(result);
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
});
