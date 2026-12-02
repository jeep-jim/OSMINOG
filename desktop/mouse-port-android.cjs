'use strict';

const {EventEmitter} = require('node:events');
const {spawn: nativeSpawn} = require('node:child_process');
const {createConnection} = require('node:net');
const fs = require('node:fs/promises');
const {constants} = require('node:fs');
const {homedir} = require('node:os');
const path = require('node:path');
const {createHash, randomBytes} = require('node:crypto');
const P = require('./mouse-port-scrcpy.cjs');
const {WirelessDevices, localEndpoint} = require('./mouse-port-wireless.cjs');

const SERVER_SHA = '764eb6f79811d5211fe9df341120882ba9994c7a61b897d7bf3fb662e53bc536';
const SERVER_BYTES = 733930;
const MAX_PENDING_FRAMES = 12, MAX_PENDING_BYTES = 16 * 1024 * 1024;
// Exact fixed line from scrcpy 5.0.1 InputManager.java and util/Ln.java.
const INPUT_PERMISSION_DIAGNOSTIC = Buffer.from('[server] ERROR: Make sure you have enabled "USB debugging (Security Settings)" and then rebooted your device.\n');
const SERIAL = /^[A-Za-z0-9_.:=+\[\]%-]{1,200}$/;
const QUALITY = Object.freeze({economy: {maxSize: 1024, bitRate: 2_000_000, maxFps: 30}, balanced: {maxSize: 1600, bitRate: 6_000_000, maxFps: 60}, detail: {maxSize: 2560, bitRate: 12_000_000, maxFps: 60}});
const CONNECTION_STAGES = Object.freeze(['preparing', 'device', 'push', 'forward', 'server', 'video', 'control', 'first-frame', 'ready']);
const HOME_PACKAGE = 'black.mouse.home';
const HOME_PORT_ACTIVITY = 'black.mouse.home.port.PortActivity';
const HOME_PORT_COMPONENT = HOME_PACKAGE + '/' + HOME_PORT_ACTIVITY;
const HOME_PORT_MIN_VERSION = 655;
const LEGACY_PORT_COMPONENT = 'black.mouse.port/.MainActivity';
const HOME_PORT_UPDATE_MESSAGE = 'Обновите Дом Мауса (Home) на телефоне до версии 6.0.55 или новее и разрешите его запуск. Порт уже находится внутри Home.';
const CONNECTION_MESSAGES = Object.freeze({
  'android-preparing-failed': 'Не удалось подготовить подключение Android. Повторите подключение.',
  'android-device-failed': 'Не удалось проверить Android. Разблокируйте телефон, разрешите отладку и повторите подключение.',
  'android-push-failed': 'Не удалось подготовить показ экрана на телефоне. Проверьте USB или Wi-Fi и повторите подключение.',
  'android-forward-failed': 'Не удалось запустить показ экрана телефона. Проверьте подключение и повторите попытку.',
  'android-server-failed': 'Не удалось запустить показ экрана телефона. Проверьте подключение и повторите попытку.',
  'android-video-failed': 'Не удалось получить видео Android. Проверьте подключение телефона и повторите попытку.',
  'android-control-failed': 'Не удалось открыть канал управления Android. Повторите подключение телефона.',
  'android-input-permission-denied': 'Android запретил ввод через отладку. Если в параметрах разработчика телефона есть «Отладка по USB (настройки безопасности)», включите её и перезагрузите телефон. Затем подключите телефон снова.',
  'android-first-frame-failed': 'Android не передал изображение. Разблокируйте телефон и повторите подключение.',
  'android-startup-timeout': 'Android не передал изображение вовремя. Проверьте разрешение отладки и подключите телефон снова.',
  'android-decoder-failed': 'Не удалось показать видео Android. Повторите подключение телефона.',
  'android-video-channel-failed': 'Не удалось открыть видеоканал в Mouse. Повторите подключение телефона.',
  'android-adb-unavailable': 'Не найден поддерживаемый ADB. Переустановите полный пакет Mouse для Mac.',
  'android-server-unavailable': 'Не найден проверенный сервер scrcpy. Переустановите полный пакет Mouse для Mac.',
  'android-not-authorized': 'Разблокируйте Android и разрешите отладку для этого Mac, затем подключите телефон снова.',
  'android-adb-timeout': 'Телефон не ответил на команду ADB вовремя. Проверьте USB или Wi-Fi и повторите подключение.',
  'android-server-closed': 'Показ экрана на Android завершился. Разблокируйте телефон и повторите подключение.'
});
function fail(message, code) { const error = Error(message); if (code) error.code = code; return error; }
// Only fixed, bounded product messages cross the renderer boundary. Node/ADB
// errors may contain paths, serial numbers or diagnostics from the phone.
function connectionFailure(stage = 'preparing', code) {
  if (!CONNECTION_STAGES.includes(stage)) stage = 'preparing';
  if (stage === 'ready') stage = 'video';
  if (!Object.hasOwn(CONNECTION_MESSAGES, code)) code = 'android-' + stage + '-failed';
  return {stage, code, message: CONNECTION_MESSAGES[code]};
}
function connectionError(stage, error) {
  const failure = connectionFailure(error?.failure?.stage || stage, error?.failure?.code || error?.code);
  return Object.assign(Error(failure.message), {code: failure.code, failure});
}
function shellQuote(value) { return "'" + String(value).replace(/'/g, "'\\''") + "'"; }
function safeURL(value) { const u = new URL(value); if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.href.length > 8192) throw fail('Недопустимая ссылка.'); return u.href; }
function installedHome(output) {
  // PackageManager's FILTER is a substring match: .debug or another suffix
  // must never be mistaken for the production application.
  const lines = output.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (lines.length > 100 || lines.some(line => !/^package:[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/.test(line))
      || new Set(lines).size !== lines.length) throw fail(HOME_PORT_UPDATE_MESSAGE);
  return lines.includes('package:' + HOME_PACKAGE);
}
function compatibleHomePort(output) {
  // This is an OS registry compatibility check, not a signer attestation.
  // AOSP ResolveInfo.dump includes distinct ActivityInfo/ApplicationInfo
  // sections. Read those actual fields, never paths, labels or signature hashes.
  const headers = [...output.matchAll(/^\s*(ActivityInfo|ApplicationInfo):\s*$/gm)];
  if (headers.length !== 2 || headers[0][1] !== 'ActivityInfo' || headers[1][1] !== 'ApplicationInfo') return false;
  const activity = output.slice(headers[0].index + headers[0][0].length, headers[1].index);
  const application = output.slice(headers[1].index + headers[1][0].length);
  const field = (section, key) => {
    const values = [...section.matchAll(new RegExp('^\\s*' + key + '=([^\\s]+)\\s*$', 'gm'))];
    return values.length === 1 ? values[0][1] : null;
  };
  if (field(activity, 'name') !== HOME_PORT_ACTIVITY || field(activity, 'packageName') !== HOME_PACKAGE
      || field(application, 'packageName') !== HOME_PACKAGE) return false;
  const activityState = [...activity.matchAll(/^\s*enabled=(true|false) exported=(true|false)(?:[ \t]+[^\r\n]*)?$/gm)];
  const appState = [...application.matchAll(/^\s*enabled=(true|false)[ \t]+[^\r\n]*\bversionCode=(\d+)(?:[ \t]+[^\r\n]*)?$/gm)];
  if (activityState.length !== 1 || activityState[0][1] !== 'true' || activityState[0][2] !== 'true'
      || appState.length !== 1 || appState[0][1] !== 'true') return false;
  const version = Number(appState[0][2]);
  if (!Number.isSafeInteger(version) || version < HOME_PORT_MIN_VERSION) return false;
  // Port has no caller permission and is not an alias. Never work around a
  // permission/disabled component by changing Android settings or installing
  // a second companion. Session/camera/capture grants stay on the phone.
  if (/^\s*permission=/m.test(activity) || /^\s*permission=/m.test(application)) return false;
  const targets = [...activity.matchAll(/\btargetActivity=([^\s]+)/g)];
  return targets.length === 1 && targets[0][1] === 'null';
}
function parseDevices(output) {
  if (typeof output !== 'string' || !/^List of devices attached\s*$/m.test(output)) throw fail('ADB не вернул список устройств.');
  const rows = [], ids = new Set();
  for (const line of output.split(/\r?\n/)) {
    const fields = line.trim().split(/\s+/), serial = fields[0], state = fields[1];
    if (!SERIAL.test(serial || '') || !['device', 'offline', 'unauthorized', 'no'].includes(state)) continue;
    if (ids.has(serial)) throw fail('ADB вернул неоднозначное устройство.'); ids.add(serial);
    const model = fields.find(value => value.startsWith('model:'))?.slice(6).replace(/_/g, ' ').slice(0, 80) || 'Android';
    const transport = /^emulator-\d+$/.test(serial) ? 'emulator' : /^(?:[0-9.]+|\[[^\]]+\]):[0-9]+$/.test(serial) || /\._adb(?:-tls-connect)?\._tcp\.?$/.test(serial) ? 'wifi' : 'usb';
    rows.push({id: serial, name: model, state: state === 'no' ? 'permission-denied' : state, authorized: state === 'device', transport});
    if (rows.length > 100) throw fail('Слишком много устройств ADB.');
  }
  return rows;
}

class AdbRunner {
  constructor({spawn = nativeSpawn, setTimer = setTimeout, clearTimer = clearTimeout, env = process.env} = {}) {
    Object.assign(this, {spawn, setTimer, clearTimer}); this.env = {...env};
    for (const key of ['ADB_TRACE', 'ADB_SERVER_SOCKET', 'ANDROID_ADB_SERVER_ADDRESS', 'ANDROID_ADB_SERVER_PORT']) delete this.env[key];
    this.children = new Set();
  }
  run(executable, args, {signal, timeout = 10000, maxBytes = 65536} = {}) {
    if (signal?.aborted) return Promise.reject(fail('Операция Android отменена.'));
    return new Promise((resolve, reject) => {
      let child, done = false, closed = false, total = 0, out = [], err = [], timer, killTimer;
      const finish = (error, value) => {
        if (done) return; done = true; this.clearTimer(timer); signal?.removeEventListener('abort', cancel);
        out = []; err = []; error ? reject(error) : resolve(value);
      };
      const kill = error => {
        if (done) return;
        finish(error);
        try { child?.stdin?.destroy(); child?.kill('SIGTERM'); } catch {}
        if (child && !closed) { killTimer = this.setTimer(() => { if (!closed) { try { child.kill('SIGKILL'); } catch {} } }, 250); killTimer?.unref?.(); }
      };
      const cancel = () => kill(fail('Операция Android отменена.'));
      const collect = (target, chunk) => { if (done) return; total += chunk.length; if (total > maxBytes) return kill(fail('Ответ ADB превышает допустимый размер.')); target.push(Buffer.from(chunk)); };
      try {
        child = this.spawn(executable, args, {shell: false, stdio: ['ignore', 'pipe', 'pipe'], env: {...this.env}, windowsHide: true});
        this.children.add(child);
        child.stdout.on('data', value => collect(out, value)); child.stderr.on('data', value => collect(err, value));
        child.stdout.on('error', () => kill(fail('Не удалось прочитать ответ ADB.'))); child.stderr.on('error', () => kill(fail('Не удалось прочитать ответ ADB.')));
        child.once('error', () => kill(fail('Не удалось запустить ADB.')));
        child.once('close', (code, termSignal) => {
          closed = true; this.children.delete(child); this.clearTimer(killTimer);
          if (done) return;
          if (code !== 0 || termSignal) {
            const signatureMismatch = /INSTALL_FAILED_UPDATE_INCOMPATIBLE|signatures?.*do not match/i.test(Buffer.concat([...out, ...err]).toString('utf8'));
            finish(fail(signatureMismatch ? 'Компаньон подписан другим компьютером. Автоматическая замена и удаление данных отключены.' : 'Команда ADB не выполнена. Проверьте подключение и разрешение на телефоне.'));
          }
          else finish(null, {stdout: Buffer.concat(out).toString('utf8'), stderr: Buffer.concat(err).toString('utf8')});
        });
        signal?.addEventListener('abort', cancel, {once: true});
        timer = this.setTimer(() => kill(fail('Android не ответил вовремя.', 'android-adb-timeout')), timeout);
        if (signal?.aborted) cancel();
      } catch { kill(fail('Не удалось запустить ADB.')); }
    });
  }
}

async function findTools({resourcesPath = process.resourcesPath, runner = new AdbRunner(), home = homedir(), files = fs, platform = process.platform} = {}) {
  const paths = platform === 'win32' ? path.win32 : path;
  const roots = [resourcesPath && paths.join(resourcesPath, 'port-tools'), ...(platform === 'win32' ? [paths.join(home, 'AppData', 'Local', 'Android', 'Sdk', 'platform-tools')] : ['/opt/homebrew/bin', '/usr/local/bin', paths.join(home, 'Library/Android/sdk/platform-tools')])].filter(Boolean);
  let adb;
  for (const root of roots) {
    const candidate = paths.join(root, platform === 'win32' ? 'adb.exe' : 'adb');
    try {
      await files.access(candidate, platform === 'win32' ? constants.F_OK : constants.X_OK);
      const value = await runner.run(candidate, ['version'], {timeout: 5000, maxBytes: 8192});
      if (/^Android Debug Bridge version 1\.0\.41\s*$/m.test(value.stdout)) { adb = candidate; break; }
    } catch {}
  }
  if (!adb) throw fail('Не найден поддерживаемый ADB. Переустановите полный пакет Mouse.', 'android-adb-unavailable');
  const servers = [resourcesPath && paths.join(resourcesPath, 'port-tools', 'scrcpy-server.jar'), ...(platform === 'win32' ? [] : ['/opt/homebrew/share/scrcpy/scrcpy-server', '/usr/local/share/scrcpy/scrcpy-server'])].filter(Boolean);
  let server;
  for (const candidate of servers) {
    try {
      const stat = await files.lstat(candidate);
      if (!stat.isFile() || stat.size !== SERVER_BYTES) continue;
      const data = await files.readFile(candidate);
      if (data.length === SERVER_BYTES && createHash('sha256').update(data).digest('hex') === SERVER_SHA) { server = candidate; break; }
    } catch {}
  }
  if (!server) throw fail('Не найден проверенный сервер scrcpy 5.0.1. Переустановите полный пакет Mouse.', 'android-server-unavailable');
  return {adb, server, version: P.VERSION};
}

class AndroidPort extends EventEmitter {
  constructor({runner = new AdbRunner(), resolveTools, connect = createConnection, random = randomBytes,
    now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout, resourcesPath = process.resourcesPath, deviceStorePath} = {}) {
    super(); Object.assign(this, {runner, dial: connect, random, now, setTimer, clearTimer});
    this.resolveTools = resolveTools || (() => findTools({resourcesPath, runner}));
    this.session = null; this.disposed = false; this.generation = 0; this.tools = null; this.stopPromise = Promise.resolve();
    this.wireless = new WirelessDevices({runner, resolveTools: this.resolveTools, parseDevices, deviceStorePath, now, setTimer, clearTimer});
  }
  async devices() {
    if (this.disposed) throw fail('Порт закрыт.');
    const tools = await this.resolveTools();
    const value = await this.runner.run(tools.adb, ['devices', '-l'], {timeout: 10000});
    if (this.disposed) throw fail('Порт закрыт.');
    const savedDevices = await this.wireless.savedDevices();
    if (this.disposed) throw fail('Порт закрыт.');
    this.tools = tools; return {devices: parseDevices(value.stdout), savedDevices, version: tools.version};
  }
  async _wirelessAction(method, id) {
    const generation = this.generation + 1; await this.stop('wireless-' + method);
    if (this.disposed || generation !== this.generation) throw fail('Подключение Android отменено.');
    return this.wireless[method](id);
  }
  prepareWireless(deviceId) { return this._wirelessAction('prepareWireless', deviceId); }
  reconnect(savedId) { return this._wirelessAction('reconnect', savedId); }
  forget(savedId) { return this._wirelessAction('forget', savedId); }
  _current(s) { return !this.disposed && this.session === s && !s.abort.signal.aborted; }
  _assert(s) { if (!this._current(s)) throw fail('Сеанс Android уже изменился.'); }
  _stage(s, stage) { this._assert(s); s.stage = stage; this.emit('stage', {captureId: s.captureId, stage}); }
  async _run(s, args, options) { this._assert(s); const out = await this.runner.run(s.tools.adb, ['-s', s.serial, ...args], {...options, signal: s.abort.signal}); this._assert(s); return out; }
  async _removeForward(s, port) {
    if (!s.forwards.delete(port)) return;
    await this.runner.run(s.tools.adb, ['-s', s.serial, 'forward', '--remove', 'tcp:' + port], {timeout: 3000});
  }
  async _forward(s, target) {
    this._assert(s);
    // Let this bounded allocation return its exact local port even if the user
    // cancels meanwhile. Aborting after adb created it would lose ownership.
    const result = await this.runner.run(s.tools.adb, ['-s', s.serial, 'forward', 'tcp:0', target], {timeout: 5000});
    const port = Number(result.stdout.trim()); if (!Number.isInteger(port) || port < 1 || port > 65535) throw fail('ADB не создал локальный канал.');
    s.forwards.add(port);
    if (!this._current(s)) { await this._removeForward(s, port).catch(() => {}); this._assert(s); }
    return port;
  }
  _emitVideo(s, value) {
    if (!this._current(s)) return;
    const sequence = ++s.sequence;
    const size = value.data?.length || 0;
    s.pending.set(sequence, size); s.pendingBytes += size;
    if (s.pendingBytes > MAX_PENDING_BYTES || s.pending.size > 64) return void this._fail(s, fail('Отображение Android не успевает принимать видео.'), 'video');
    if (s.pending.size >= MAX_PENDING_FRAMES || s.pendingBytes >= MAX_PENDING_BYTES / 2) s.video?.pause();
    this.emit('video', {captureId: s.captureId, sequence, ...value});
  }
  async connectDevice({deviceId, captureId, quality = 'balanced', screenOff = true}) {
    if (this.disposed || !SERIAL.test(deviceId || '') || typeof captureId !== 'string' || !captureId || !Object.hasOwn(QUALITY, quality) || typeof screenOff !== 'boolean') throw fail('Недопустимое подключение Android.');
    if (/^(?:[0-9.]+|\[[^\]]+\]):[0-9]+$/.test(deviceId) && !localEndpoint(deviceId)) throw fail('Подключение разрешено только к Android в локальной сети.');
    const generation = this.generation + 1;
    await this.stop('replaced');
    if (this.disposed || generation !== this.generation) throw fail('Подключение Android отменено.');
    this.emit('stage', {captureId, stage: 'preparing'});
    let tools;
    try { tools = await this.resolveTools(); }
    catch (error) {
      if (this.disposed || generation !== this.generation) throw fail('Подключение Android отменено.');
      throw connectionError('preparing', error);
    }
    if (this.disposed || generation !== this.generation) throw fail('Подключение Android отменено.');
    const s = {serial: deviceId, captureId, quality, tools, abort: new AbortController(), generation,
      scid: (this.random(4).readUInt32BE(0) & 0x7fffffff).toString(16).padStart(8, '0'),
      port: null, forwards: new Set(), child: null, childClosed: false, video: null, control: null, sequence: 0, pending: new Map(), pendingBytes: 0,
      width: 0, height: 0, touch: null, keys: new Map(), screenOffRequested: false, inputSequence: 0, clipboardSequence: 0n, clipboardWaits: new Map(), clipboardRead: null, started: this.now(), stopped: false, stage: 'device', failure: null};
    this.session = s;
    s.remote = '/data/local/tmp/mouse-port-' + s.scid + '.jar';
    try {
      this._stage(s, 'device');
      const list = await this._run(s, ['devices', '-l']);
      const selected = parseDevices(list.stdout).find(d => d.id === s.serial && d.authorized);
      if (!selected) throw fail('Разрешите этому Mac отладку на выбранном Android.', 'android-not-authorized');
      if (selected.transport === 'wifi') {
        try { await this.wireless.rememberConnected(s.serial); }
        catch (error) {
          this._assert(s);
          // The user selected an already authorized ADB transport. A missing
          // discovery address prevents saving it, not using that transport.
          // Identity, store and cancellation failures remain fatal.
          if (error.code !== 'WIRELESS_ENDPOINT_UNAVAILABLE') throw error;
        }
        this._assert(s);
      }
      this._stage(s, 'push');
      await this._run(s, ['push', tools.server, s.remote], {timeout: 20000});
      this._stage(s, 'forward');
      s.port = await this._forward(s, 'localabstract:scrcpy_' + s.scid); this._assert(s);
      this._stage(s, 'server');
      this._startServer(s);
      this._stage(s, 'video');
      const video = await this._openVideo(s); this._assert(s); s.video = video.socket;
      const reader = new P.VideoReader(); s.reader = reader;
      reader.on('device', value => { if (this._current(s)) this.emit('device', {captureId, name: value.name}); });
      reader.on('session', value => {
        if (!this._current(s)) return;
        this._cancelTouch(s); s.width = value.width; s.height = value.height;
        this._emitVideo(s, {type: 'session', width: s.width, height: s.height});
      });
      reader.on('packet', value => this._emitVideo(s, value));
      video.socket.on('data', value => { try { reader.push(value); } catch (e) { void this._fail(s, e, 'video'); } });
      this._watchSocket(s, video.socket, 'video');
      reader.push(video.initial);
      this._stage(s, 'control');
      s.control = await this._openControl(s); this._assert(s);
      const controlReader = new P.DeviceReader(); s.controlReader = controlReader;
      controlReader.on('clipboard', ({text}) => {
        const waiter = s.clipboardRead; if (!this._current(s) || !waiter) return;
        s.clipboardRead = null; this.clearTimer(waiter.timer); waiter.resolve({text});
      });
      controlReader.on('clipboard-ack', ({sequence}) => {
        const waiter = s.clipboardWaits.get(sequence); if (!this._current(s) || !waiter) return;
        s.clipboardWaits.delete(sequence); this.clearTimer(waiter.timer); waiter.resolve({acknowledged: true});
      });
      s.control.on('data', value => { try { controlReader.push(value); } catch (e) { void this._fail(s, e, 'control'); } });
      this._watchSocket(s, s.control, 'control');
      s.control.resume();
      if (screenOff) this.displayPower({captureId, off: true});
      video.socket.resume();
      this._stage(s, 'first-frame');
      this.emit('connected', {captureId, deviceId, quality, screenOff, version: P.VERSION});
      return {deviceId, captureId, quality, screenOff, version: P.VERSION};
    } catch (error) {
      // Fault is published before cleanup's ended event. Retain the first
      // failure if an async socket/child error already invalidated this setup.
      if (this._current(s)) await this._fail(s, error);
      if (s.failure) throw connectionError(s.failure.stage, {failure: s.failure});
      throw error;
    }
  }
  _startServer(s) {
    const q = QUALITY[s.quality];
    const args = ['-s', s.serial, 'shell', 'CLASSPATH=' + s.remote, 'app_process', '/', 'com.genymobile.scrcpy.Server', P.VERSION,
      'scid=' + s.scid, 'log_level=warn', 'video=true', 'video_codec=h264', 'audio=false', 'control=true', 'tunnel_forward=true',
      'max_size=' + q.maxSize, 'video_bit_rate=' + q.bitRate, 'max_fps=' + q.maxFps,
      'clipboard_autosync=false', 'cleanup=true', 'power_on=true', 'keep_active=true', 'send_device_meta=true', 'send_dummy_byte=true', 'send_stream_meta=true', 'send_frame_meta=true'];
    const child = this.runner.spawn(s.tools.adb, args, {shell: false, stdio: ['ignore', 'pipe', 'pipe'], env: {...this.runner.env}, windowsHide: true});
    s.child = child;
    // Keep neither typed text nor server diagnostics in product logs. Each
    // stream retains only a match length for the fixed line, never raw text.
    // Match from a line boundary; stdout/stderr must not complete one another.
    let output = 0;
    const data = () => {
      let matched = 0;
      return value => {
        if (!this._current(s)) return;
        output += value.length;
        if (output > 65536) return void this._fail(s, fail('Сервер Android вернул слишком большой ответ.'), 'server');
        for (const byte of value) {
          if (matched >= 0 && byte === INPUT_PERMISSION_DIAGNOSTIC[matched]) {
            if (++matched === INPUT_PERMISSION_DIAGNOSTIC.length) {
              return void this._fail(s, fail(CONNECTION_MESSAGES['android-input-permission-denied'], 'android-input-permission-denied'), 'control');
            }
          } else matched = byte === 10 ? 0 : -1;
        }
      };
    };
    child.stdout.on('data', data()); child.stderr.on('data', data());
    child.stdout.on('error', () => void this._fail(s, fail('Канал сервера Android прерван.'), 'server'));
    child.stderr.on('error', () => void this._fail(s, fail('Канал сервера Android прерван.'), 'server'));
    child.once('error', () => void this._fail(s, fail('Не удалось запустить сервер Android.'), 'server'));
    child.once('close', () => { s.childClosed = true; if (this._current(s)) void this._fail(s, fail('Подключение Android завершено.', 'android-server-closed'), 'server'); });
  }
  _watchSocket(s, socket, stage) {
    socket.on('error', () => void this._fail(s, fail('Канал Android прерван.'), stage));
    socket.on('close', () => { if (this._current(s)) void this._fail(s, fail('Android отключён.'), stage); });
  }
  _socket(s, firstByte = false) {
    return new Promise((resolve, reject) => {
      let finished = false, socket, timer;
      const abort = () => done(fail('Подключение Android отменено.'));
      const done = (error, initial) => {
        if (finished) return; finished = true; this.clearTimer(timer); s.abort.signal.removeEventListener('abort', abort);
        socket?.removeListener('error', onError); socket?.removeListener('close', onClose); socket?.removeListener('data', onData);
        if (error) { socket?.destroy(); reject(error); } else resolve({socket, initial});
      };
      const onError = () => done(fail('Сервер Android ещё не готов.'));
      const onClose = () => done(fail('Сервер Android ещё не готов.'));
      const onData = data => { if (!data.length) return; socket.pause(); if (data[0] !== 0) return done(fail('Неверный ответ сервера Android.')); done(null, Buffer.from(data)); };
      try {
        this._assert(s); socket = this.dial({host: '127.0.0.1', port: s.port});
        socket.on('error', () => {}); // Owned sockets must remain handled across the async handoff.
        socket.once('error', onError); socket.once('close', onClose);
        if (firstByte) socket.on('data', onData);
        else socket.once('connect', () => { socket.pause(); done(null, null); });
        timer = this.setTimer(() => done(fail('Сервер Android не ответил.')), 1500);
        s.abort.signal.addEventListener('abort', abort, {once: true}); if (s.abort.signal.aborted) abort();
      } catch (error) { done(error); }
    });
  }
  async _openVideo(s) {
    const deadline = this.now() + 10000;
    while (this._current(s) && !s.childClosed && this.now() < deadline) {
      try { return await this._socket(s, true); } catch (error) { this._assert(s); if (s.childClosed || this.now() >= deadline) throw error; }
      await new Promise(resolve => this.setTimer(resolve, 100));
    }
    throw fail('Сервер Android не подключился.');
  }
  async _openControl(s) { const result = await this._socket(s); return result.socket; }
  ack({captureId, sequence}) {
    const s = this.session;
    if (!s || s.captureId !== captureId || !Number.isSafeInteger(sequence) || sequence < 1 || sequence > s.sequence) return false;
    for (const [id, size] of s.pending) if (id <= sequence) { s.pending.delete(id); s.pendingBytes -= size; }
    if (s.pending.size < MAX_PENDING_FRAMES && s.pendingBytes < MAX_PENDING_BYTES / 2) s.video?.resume();
    return true;
  }
  _write(s, value) {
    this._assert(s); if (!s.control || s.control.destroyed || s.control.writableLength + value.length > 262144) throw fail('Канал управления Android занят.');
    s.control.write(value); return {queued: true};
  }
  _cancelTouch(s) {
    if (!s.touch) return;
    const position = s.touch; s.touch = null;
    try { if (!s.control?.destroyed) s.control.write(P.touch({...position, action: 'cancel'})); } catch {}
  }
  _cancelKeys(s) {
    for (const [key, modifiers] of s.keys) { try { if (!s.control?.destroyed) s.control.write(P.key(key, false, modifiers)); } catch {} }
    s.keys.clear();
  }
  displayPower({captureId, off}) {
    const s = this.session;
    if (!s || s.captureId !== captureId || typeof off !== 'boolean') throw fail('Экран относится к другому сеансу Android.');
    const result = this._write(s, P.displayPower(!off)); s.screenOffRequested = off;
    // This is the requested mode, not a fabricated hardware acknowledgement.
    this.emit('display', {captureId, screenOff: off}); return {...result, screenOff: off};
  }
  input(args) {
    const s = this.session;
    if (!s || args.captureId !== s.captureId || !Number.isSafeInteger(args.sequence) || args.sequence <= s.inputSequence) throw fail('Управление относится к другому сеансу.');
    this._assert(s);
    let result;
    if (args.kind === 'key') {
      if (args.key === 'sleep' || args.key === 'wake') result = this.displayPower({captureId: args.captureId, off: args.key === 'sleep'});
      else {
        if (args.down != null && typeof args.down !== 'boolean') throw fail('Недопустимая клавиша Android.');
        const modifiers = {repeat: args.repeat ?? 0, metastate: args.metastate ?? 0};
        const press = P.key(args.key, true, modifiers), release = P.key(args.key, false, modifiers);
        if (args.down == null) { this._write(s, press); result = this._write(s, release); }
        else { result = this._write(s, args.down ? press : release); if (args.down) s.keys.set(args.key, modifiers); else s.keys.delete(args.key); }
      }
    } else if (args.kind === 'touch') {
      if (args.width !== s.width || args.height !== s.height || args.action === 'down' && s.touch || args.action !== 'down' && !s.touch) throw fail('Размер или жест Android уже изменился.');
      const value = P.touch(args); result = this._write(s, value);
      s.touch = args.action === 'up' || args.action === 'cancel' ? null : {x: args.x, y: args.y, width: args.width, height: args.height};
    } else if (args.kind === 'scroll') {
      if (args.width !== s.width || args.height !== s.height) throw fail('Размер Android уже изменился.');
      result = this._write(s, P.scroll(args));
    } else if (args.kind === 'unicode') {
      if (typeof args.text !== 'string' || !args.text || Buffer.byteLength(args.text, 'utf8') > 4096) throw fail('Недопустимый текст Android.');
      // Validate before reserving the common sequence. A failed/timed-out ACK
      // must not make the same paste replayable on the next input request.
      P.clipboard(args.text, 1n, true); s.inputSequence = args.sequence;
      return this.clipboard({captureId: args.captureId, direction: 'write', text: args.text, paste: true});
    } else if (args.kind === 'text') {
      if (typeof args.text !== 'string' || /[^\x20-\x7e\r\n\t]/.test(args.text)) throw fail('Для Unicode используйте ввод текста Android.');
      result = this._write(s, P.text(args.text));
    }
    else throw fail('Недопустимый ввод Android.');
    s.inputSequence = args.sequence;
    return result;
  }
  clipboard({captureId, direction, text, paste = false, copySelection = false}) {
    const s = this.session;
    if (!s || s.captureId !== captureId) return Promise.reject(fail('Буфер обмена относится к другому сеансу.'));
    this._assert(s);
    if (direction === 'read') {
      if (s.clipboardRead) return Promise.reject(fail('Чтение буфера уже выполняется.'));
      return new Promise((resolve, reject) => {
        const waiter = {resolve, reject, timer: null}; s.clipboardRead = waiter;
        waiter.timer = this.setTimer(() => { if (s.clipboardRead === waiter) { s.clipboardRead = null; reject(fail('Android не предоставил буфер обмена.')); } }, 5000);
        try { this._write(s, P.getClipboard(copySelection)); } catch (error) { this.clearTimer(waiter.timer); s.clipboardRead = null; reject(error); }
      });
    }
    if (direction !== 'write') return Promise.reject(fail('Недопустимое направление буфера обмена.'));
    if (s.clipboardWaits.size >= 4) return Promise.reject(fail('Дождитесь подтверждения буфера обмена.'));
    const sequence = ++s.clipboardSequence;
    const payload = P.clipboard(text, sequence, paste);
    return new Promise((resolve, reject) => {
      const waiter = {resolve, reject, timer: null}; s.clipboardWaits.set(sequence, waiter);
      waiter.timer = this.setTimer(() => { if (s.clipboardWaits.delete(sequence)) reject(fail('Android не подтвердил буфер обмена.')); }, 5000);
      try { this._write(s, payload); } catch (error) { this.clearTimer(waiter.timer); s.clipboardWaits.delete(sequence); reject(error); }
    });
  }
  async openURL({captureId, url}) {
    const s = this.session; if (!s || s.captureId !== captureId) throw fail('Ссылка относится к другому сеансу.');
    const value = safeURL(url);
    const result = await this._run(s, ['shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', shellQuote(value)], {timeout: 10000});
    if (/\b(?:Error|Exception):/i.test(result.stdout + '\n' + result.stderr)) throw fail('Android не принял ссылку.');
    return {requested: true};
  }
  companionBridge(captureId) {
    const s = this.session; if (!s || s.captureId !== captureId) throw fail('Компаньон относится к другому Android.');
    this._assert(s);
    const forwards = new Set();
    return {
      launch: async () => {
        const probe = async args => {
          try {
            const result = await this._run(s, ['shell', ...args], {timeout: 5000, maxBytes: 32768});
            if (result.stderr.trim()) throw fail(HOME_PORT_UPDATE_MESSAGE);
            return result.stdout;
          } catch (error) {
            this._assert(s);
            throw fail(HOME_PORT_UPDATE_MESSAGE);
          }
        };
        // Fix every query and launch to the same currently selected Android
        // user; do not inspect or launch another profile's copy of Home.
        const user = (await probe(['am', 'get-current-user'])).trim();
        if (!/^(?:0|[1-9]\d{0,8})$/.test(user)) throw fail(HOME_PORT_UPDATE_MESSAGE);
        const hasHome = installedHome(await probe(['pm', 'list', 'packages', '--user', user, HOME_PACKAGE]));
        const component = hasHome ? HOME_PORT_COMPONENT : LEGACY_PORT_COMPONENT;
        if (hasHome && !compatibleHomePort(await probe(['cmd', 'package', 'resolve-activity', '--user', user, '-n', component]))) {
          throw fail(HOME_PORT_UPDATE_MESSAGE);
        }
        if ((await probe(['am', 'get-current-user'])).trim() !== user) throw fail('Пользователь Android изменился. Подключите телефон снова.');
        const launchMessage = hasHome ? HOME_PORT_UPDATE_MESSAGE : 'Установите Дом Мауса (Home) 6.0.55 или новее на телефоне.';
        try {
          const result = await this._run(s, ['shell', 'am', 'start', '--user', user, '-n', component], {timeout: 10000});
          if (/\b(?:Error|[\w.]*Exception):/i.test(result.stdout + '\n' + result.stderr)) throw fail(launchMessage);
        } catch (error) {
          this._assert(s);
          throw fail(launchMessage);
        }
      },
      forward: async () => {
        const port = await this._forward(s, 'tcp:37547');
        forwards.add(port); return port;
      },
      removeForward: async port => {
        if (!forwards.delete(port)) return;
        await this._removeForward(s, port);
      },
    };
  }
  async installCompanion({captureId, signedApk}) {
    const s = this.session; if (!s || s.captureId !== captureId || typeof signedApk !== 'string' || !path.isAbsolute(signedApk)) throw fail('Недопустимый пакет компаньона.');
    const result = await this._run(s, ['install', '-r', signedApk], {timeout: 60000});
    const output = result.stdout + '\n' + result.stderr;
    if (/INSTALL_FAILED_UPDATE_INCOMPATIBLE|signatures?.*do not match/i.test(output)) throw fail('Компаньон на телефоне подписан другим Mac. Автоматическая замена и удаление данных отключены.');
    if (!/^Success\s*$/m.test(output)) throw fail('Android не подтвердил установку компаньона. Проверьте разрешение установки на телефоне.');
    return {installed: true};
  }
  async _fail(s, error, stage = s.stage) {
    if (!this._current(s)) return;
    s.failure = connectionError(stage, error).failure;
    const stopping = this.stop('error');
    this.emit('fault', {captureId: s.captureId, ...s.failure, failure: {...s.failure}});
    await stopping;
  }
  stop(reason = 'user') {
    const s = this.session; this.generation++;
    const wirelessDone = this.wireless.cancel();
    if (!s) { this.stopPromise = Promise.all([this.stopPromise, wirelessDone]).then(() => false); return this.stopPromise; }
    this.session = null; s.stopped = true;
    s.abort.abort();
    const previous = this.stopPromise;
    this.stopPromise = Promise.all([previous.catch(() => {}), wirelessDone]).then(() => this._stopSession(s, reason));
    return this.stopPromise;
  }
  async _stopSession(s, reason) {
    this._cancelTouch(s); this._cancelKeys(s); s.abort.abort();
    // Flush display restoration before destroying the control socket. Upstream
    // cleanup=true remains the fallback for a broken wire or killed process.
    if (s.screenOffRequested && s.control && !s.control.destroyed) {
      await new Promise(resolve => {
        let finished = false, timer;
        const done = () => { if (finished) return; finished = true; this.clearTimer(timer); resolve(); };
        timer = this.setTimer(done, 200);
        try { s.control.write(P.displayPower(true), done); } catch { done(); }
      });
    }
    s.video?.destroy(); s.control?.destroy(); s.reader?.end(); s.controlReader?.end();
    const error = fail('Подключение Android завершено.');
    if (s.clipboardRead) { this.clearTimer(s.clipboardRead.timer); s.clipboardRead.reject(error); s.clipboardRead = null; }
    for (const waiter of s.clipboardWaits.values()) { this.clearTimer(waiter.timer); waiter.reject(error); } s.clipboardWaits.clear(); s.pending.clear();
    if (s.child && !s.childClosed) {
      try { s.child.kill('SIGTERM'); } catch {}
      const child = s.child;
      const timer = this.setTimer(() => { if (!s.childClosed) { try { child.kill('SIGKILL'); } catch {} } }, 500); timer?.unref?.();
      child.once('close', () => this.clearTimer(timer));
    }
    const cleanup = [];
    for (const port of [...s.forwards]) cleanup.push(this._removeForward(s, port).catch(() => {}));
    if (s.remote) cleanup.push(this.runner.run(s.tools.adb, ['-s', s.serial, 'shell', 'rm', '-f', s.remote], {timeout: 3000}).catch(() => {}));
    this.emit('ended', {captureId: s.captureId, reason, failure: s.failure && {...s.failure}});
    await Promise.all(cleanup); return true;
  }
  async dispose() { if (this.disposed) return; this.disposed = true; this.wireless.dispose(); await this.stop('disposed'); this.removeAllListeners(); }
}

module.exports = {AndroidPort, AdbRunner, findTools, parseDevices, safeURL, shellQuote, connectionFailure, connectionError, CONNECTION_STAGES, QUALITY, SERVER_SHA, SERVER_BYTES};
