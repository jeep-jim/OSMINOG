'use strict';
// Exercise the packaged helper and its real offline model without opening a mic.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {gunzipSync} = require('node:zlib');
const {commands, grammar, normalize} = require('../desktop/mouse-voice-commands.cjs');
const {samples} = require('./fixtures/mouse685-voice.json');

assert.equal(process.argv.length, 3, 'Expected packaged mouse-voice resource directory');
const root = path.resolve(process.argv[2]);
const exe = path.join(root, 'mouse-voice.exe');
for (const file of ['mouse-voice.exe', 'libvosk.dll', 'libwinpthread-1.dll', 'libgcc_s_seh-1.dll', 'libstdc++-6.dll', 'model/am/final.mdl', 'model/graph/Gr.fst',
                    'model/graph/HCLr.fst', 'Apache-2.0.txt', 'GCC-Runtime-Exception.txt', 'GPL-3.0.txt', 'Winpthreads.txt', 'NOTICE.txt']) {
  assert.ok(fs.statSync(path.join(root, file)).size > 0, file);
}
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mouse-voice-test-'));
const table = commands();
function run(args, input) {
  const stdout = execFileSync(exe, args, {
    cwd: temp, windowsHide: true, input, encoding: 'utf8', timeout: 30000, maxBuffer: 8192,
  });
  return stdout.trim() ? stdout.trim().split('\n').map(s => JSON.parse(s)) : [];
}
try {
  // No start command, hence these control checks require no microphone access.
  assert.deepEqual(run([], '{"op":"pause"}\n{"op":"stop"}\n'), [{event: 'paused'}]);
  assert.deepEqual(run([], ''), []);
  assert.deepEqual(run([], '{"op":"pause"}\n{"op":"pause"}\n'), [{event:'paused'},{event:'paused'}]);
  const pcm = path.join(temp, 'Проверка звука.pcm');
  for (const key of ['wake', 'negative', 'mother', 'open', 'activate', 'voice']) {
    const data = gunzipSync(Buffer.from(samples[key].pcm, 'base64'), {maxOutputLength: 160000});
    assert.ok(data.length > 0 && data.length % 2 === 0);
    fs.writeFileSync(pcm, data);
    const negative = key === 'negative' || key === 'mother';
    const awake = key !== 'wake' && !negative;
    const phrases = grammar(table, awake);
    const input = JSON.stringify({op: 'start', grammar: phrases}) + '\n';
    const [ready, ...results] = run(['--test-pcm', pcm], input);
    assert.deepEqual(ready, {event: 'ready'}, key);
    assert.equal(results.length, negative ? 0 : 1, key);
    for (const event of results) {
      assert.equal(event.event, 'result', key);
      assert.ok(phrases.includes(event.text), key);
      const action = table.get(normalize(event.text));
      assert.equal(action?.kind, key, key);
      if (key === 'open') assert.equal(action.url, 'https://chat.deepseek.com/');
    }
  }
  console.log('MOUSE685_VOICE_PCM_OK wake negative mother open activate voice');
} finally {
  fs.rmSync(temp, {recursive: true, force: true});
}
