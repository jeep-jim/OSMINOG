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
const exe = path.join(root, 'mouse-voice.exe');
for (const file of ['mouse-voice.exe', 'libvosk.dll', 'libwinpthread-1.dll', 'libgcc_s_seh-1.dll', 'libstdc++-6.dll', 'model/am/final.mdl', 'model/graph/Gr.fst',
                    'model/graph/HCLr.fst', 'Apache-2.0.txt', 'GCC-Runtime-Exception.txt', 'GPL-3.0.txt', 'Winpthreads.txt', 'NOTICE.txt']) {
  assert.ok(fs.statSync(path.join(root, file)).size > 0, file);
}
// Test the same JS sources that the installed package loads, including the
// routing code in the renderer. Do not run any code extracted from the ASAR.
function checkArchive(archive) {
  const desktop = path.resolve(__dirname, '../desktop');
  const asar = require(require.resolve('@electron/asar', {paths: [desktop]}));
  const metadata = JSON.parse(asar.extractFile(archive, 'package.json'));
  assert.equal(metadata.version, '6.0.90');
  assert.equal(metadata.main, 'mouse-main.cjs');
  for(const name of ['mouse-home-orchestra.cjs','mouse/orchestration.js','mouse/orchestration.css','mouse/ai-switches.js','mouse/ai-switches.css'])assert(!asar.listPackage(archive).includes('/'+name),name+' must not be shipped');
  const files = ['mouse-home-access.cjs','mouse-home-progress.cjs','mouse-home-web.cjs','mouse-home-chat-adapter.cjs','mouse-home-chat-runner.cjs','mouse/home-access.js','mouse/home-access.css','mouse/index.html','mouse-main.cjs', 'mouse-preload.cjs', 'mouse-microphone.cjs',
    'mouse-voice-commands.cjs', 'mouse-voice-profile.cjs', 'mouse-voice-home.cjs',
    'mouse-voice-target.cjs', 'mouse/browser.js', 'mouse/voice-route.js',
    'mouse/voice-home.js', 'mouse/voice-home.css', 'mouse-690-windows-parity-smoke.cjs'];
  for (const name of files) {
    assert.deepEqual(asar.extractFile(archive, name), fs.readFileSync(path.join(desktop, name)), name);
  }
  console.log('MOUSE_690_WINDOWS_VOICE_ASAR_OK', files.length);
}
checkArchive(path.join(root, '../app.asar'));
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
