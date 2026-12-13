'use strict';
// Exercise the packaged helper and its real offline model without opening a mic.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {gunzipSync} = require('node:zlib');
const {commands, recognition, normalize, parseCommand} = require('../desktop/mouse-voice-commands.cjs');
const {samples} = require('./fixtures/mouse685-voice.json');

assert.equal(process.argv.length, 3, 'Expected packaged mouse-voice resource directory');
const root = path.resolve(process.argv[2]);
const exe = path.join(root, 'mouse-voice');
for (const file of ['mouse-voice', 'libvosk.dylib', 'model/am/final.mdl', 'model/graph/Gr.fst',
                    'model/graph/HCLr.fst', 'Apache-2.0.txt', 'NOTICE.txt']) {
  assert.ok(fs.statSync(path.join(root, file)).size > 0, file);
}
for (const file of [exe, path.join(root, 'libvosk.dylib')]) {
  execFileSync('/usr/bin/codesign', ['--verify', '--strict', file]);
}
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mouse-voice-test-'));
const table = commands();
function run(args, input) {
  const stdout = execFileSync(exe, args, {
    cwd: temp, input, encoding: 'utf8', timeout: 30000, maxBuffer: 8192,
  });
  return stdout.trim() ? stdout.trim().split('\n').map(s => JSON.parse(s)) : [];
}
try {
  // No start command, hence these control checks require no microphone access.
  assert.deepEqual(run([], '{"op":"pause"}\n{"op":"stop"}\n'), [{event: 'paused'}]);
  assert.deepEqual(run([], ''), []);
  const pcm = path.join(temp, 'fixture.pcm');
  function sample(key) {
    const data = gunzipSync(Buffer.from(samples[key].pcm, 'base64'), {maxOutputLength: 160000});
    assert.ok(data.length > 0 && data.length % 2 === 0);
    return data;
  }
  function check(label, data, config, expected, parse) {
    fs.writeFileSync(pcm, data);
    const input = JSON.stringify({op: 'start', ...config}) + '\n';
    const [ready, ...results] = run(['--test-pcm', pcm], input);
    assert.deepEqual(ready, {event: 'ready'}, label);
    assert.equal(results.length, expected ? 1 : 0, label + ': ' + JSON.stringify(results));
    for (const event of results) {
      assert.equal(event.event, 'result', label);
      assert.ok(config.grammar.includes(event.text), label);
      const action = parse(event.text);
      assert.equal(action?.kind, expected, label + ': ' + event.text);
      if (expected === 'open') assert.equal(action.url, 'https://chat.deepseek.com/');
    }
  }
  const standby = recognition(table, false), active = recognition(table, true);
  for (const {grammar: phrases} of [standby, active]) {
    assert.ok(phrases.every(s => s === '[unk]' || s.startsWith('маус ')));
    assert.ok(phrases.includes('маус я дома'));
    assert.ok(phrases.includes('маус выключи микрофон'));
  }
  const wake = sample('wake');
  check('wake', wake, standby, 'wake', text => parseCommand(table, text, false));
  for (const key of ['negative', 'mother']) check(key, sample(key), standby, null);

  // Only these acoustic controls use a bare vocabulary. They never dispatch actions.
  const bare = {grammar: [...table.keys(), '[unk]']};
  const keys = ['open', 'activate', 'voice'];
  for (const key of keys) {
    check('acoustic ' + key, sample(key), bare, key, text => table.get(normalize(text)));
  }
  // Mono s16le, 16 kHz. The synthetic wake clip's /s/ fades at 685 ms,
  // before «я». Removing 300 ms of leading silence from the other clips
  // leaves an 80–110 ms gap between «Маус» and the command.
  const bytesPerMs = 16 * 2;
  const prefix = wake.subarray(0, 685 * bytesPerMs);
  const parseActive = text => parseCommand(table, text, true);
  check('active wake', wake, active, 'wake', parseActive);
  for (const key of keys) {
    const data = sample(key);
    check('rejected bare ' + key, data, active, null);
    const prefixed = Buffer.concat([prefix, data.subarray(300 * bytesPerMs)]);
    check('prefixed ' + key, prefixed, active, key, parseActive);
  }
  console.log('MOUSE685_VOICE_PCM_OK wake negative mother open activate voice');
  console.log('MOUSE_VOICE_PREFIX_PCM_OK active wake, three bare rejections, three prefixed commands');
} finally {
  fs.rmSync(temp, {recursive: true, force: true});
}
