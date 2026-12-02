'use strict';

// Main-process adapter; the active QR is a short-lived credential, never a log.
// Android's documented protocol (not an application-specific URL):
// https://android.googlesource.com/platform/packages/modules/adb/+/refs/heads/main/docs/dev/adb_wifi.md
// adb pair reads a missing password with std::getline(std::cin, password):
// https://android.googlesource.com/platform/packages/modules/adb/+/refs/heads/main/client/commandline.cpp
const { spawn: nativeSpawn } = require('node:child_process');
const { access: nativeAccess } = require('node:fs/promises');
const { constants } = require('node:fs');
const { randomBytes: nativeRandomBytes } = require('node:crypto');
const { homedir: nativeHomedir } = require('node:os');
const path = require('node:path');
const { isIP } = require('node:net');

const PAIRING_TTL_MS = 120000;
const CHECK_TIMEOUT_MS = 12000;
const COMMAND_TIMEOUT_MS = 5000;
const PAIR_TIMEOUT_MS = 20000;
const POLL_INTERVAL_MS = 1000;
const MAX_OUTPUT_BYTES = 65536;
const KILL_GRACE_MS = 250;
const PAIRING_SERVICE = '_adb-tls-pairing._tcp';
const MESSAGES = Object.freeze({
  idle: 'Проверьте ADB для подключения Android по QR.',
  checking: 'Проверяем ADB и обнаружение устройств в локальной сети…',
  ready: 'ADB готов. Android 11+: откройте «Беспроводная отладка» → «Сопряжение по QR-коду».',
  awaiting: 'Отсканируйте QR в разделе «Беспроводная отладка» на Android. Устройства должны быть в одной сети Wi-Fi.',
  connecting: 'Телефон найден. Выполняется защищённое сопряжение ADB…',
  paired: 'Android сопряжён с ADB. Трансляция экрана ещё не запущена.',
  expired: 'Срок действия QR истёк. Создайте новый код.',
  stopped: 'Сопряжение остановлено.',
  private: 'QR-сопряжение остановлено для приватного режима.',
  locked: 'QR-сопряжение остановлено при блокировке.',
  disposed: 'Подключение закрыто.',
  unsupported: 'Автоматический поиск ADB доступен на macOS и Windows.',
  missing: 'ADB не найден. Переустановите полный пакет Mouse.',
  path: 'Выберите установленный исполняемый файл ADB по абсолютному пути.',
  version: 'Этот ADB не поддерживает безопасное беспроводное сопряжение. Нужны актуальные Android Platform Tools.',
  mdns: 'Обнаружение устройств mDNS недоступно. Проверьте Android Platform Tools и доступ к локальной сети.',
  timeout: 'ADB не ответил вовремя. QR не активен; можно начать заново.',
  output: 'ADB вернул слишком большой ответ. Сопряжение остановлено.',
  ambiguous: 'Найдено несколько адресов для этого QR. Создайте новый код.',
  pair: 'ADB не подтвердил сопряжение. Проверьте беспроводную отладку и создайте новый QR.',
  process: 'Не удалось выполнить ADB. Проверьте выбранный файл и создайте новый QR.',
  cancelled: 'Сопряжение остановлено.'
});

class PairingError extends Error {
  constructor(code) { super(MESSAGES[code] || MESSAGES.process); this.code = code; }
}
const fault = code => new PairingError(code);

function validPath(value, platform = process.platform) {
  const paths = platform === 'win32' ? path.win32 : path.posix;
  return typeof value === 'string' && value.length <= 4096 && paths.isAbsolute(value)
    && !/[\x00-\x1f\x7f]/.test(value) && paths.basename(value) === (platform === 'win32' ? 'adb.exe' : 'adb');
}
function knownPaths(home, resourcesPath = process.resourcesPath, platform = process.platform) {
  if (platform === 'win32') {
    const paths = path.win32;
    return [...(typeof resourcesPath === 'string' && paths.isAbsolute(resourcesPath) ? [paths.join(resourcesPath, 'port-tools', 'adb.exe')] : []),
      ...(typeof home === 'string' && paths.isAbsolute(home) ? [paths.join(home, 'AppData', 'Local', 'Android', 'Sdk', 'platform-tools', 'adb.exe')] : [])];
  }
  return [...(typeof resourcesPath === 'string' && path.posix.isAbsolute(resourcesPath) ? [path.posix.join(resourcesPath, 'port-tools/adb')] : []), '/opt/homebrew/bin/adb', '/usr/local/bin/adb',
    ...(typeof home === 'string' && path.posix.isAbsolute(home) ? [path.posix.join(home, 'Library/Android/sdk/platform-tools/adb')] : [])];
}
function supportedVersion(output) {
  const match = /^Android Debug Bridge version (\d+)\.(\d+)\.(\d+)\s*$/m.exec(output);
  return Boolean(match && (Number(match[1]) > 1 || (Number(match[1]) === 1
    && (Number(match[2]) > 0 || Number(match[3]) >= 41))));
}
function mdnsReady(output) {
  return /^mdns daemon version \[[^\]\r\n]{1,200}\]\s*$/im.test(output)
    && !/\b(?:error|failed|unavailable|disabled)\b/i.test(output);
}
function endpoint(value) {
  const match = /^(?:([0-9.]+)|\[([0-9a-fA-F:.%a-zA-Z_-]+)\]):([1-9][0-9]{0,4})$/.exec(value);
  if (!match || Number(match[3]) > 65535) return null;
  const host = match[1] || match[2];
  if (isIP(host) !== (match[1] ? 4 : 6) || host === '0.0.0.0' || host === '::') return null;
  return value;
}
function matchingEndpoint(output, service) {
  if (!/^List of discovered mdns services\s*$/m.test(output)) throw fault('mdns');
  const matches = new Set();
  for (const line of output.split(/\r?\n/)) {
    const fields = line.trim().split(/\s+/);
    if (fields.length !== 3 || fields[0] !== service || fields[1] !== PAIRING_SERVICE) continue;
    const address = endpoint(fields[2]);
    if (!address) throw fault('mdns');
    matches.add(address);
  }
  if (matches.size > 1) throw fault('ambiguous');
  return matches.size ? matches.values().next().value : null;
}

class AdbPairing {
  #spawn; #access; #homedir; #platform; #resourcesPath; #now; #setTimeout; #clearTimeout; #randomBytes; #onChange; #env;
  #selectedPath = null; #adb = null; #operation = null; #generation = 0; #disposed = false;
  #session = null; #ttlTimer = null; #pollTimer = null;
  #snapshot = { available: false, status: 'idle', qrPayload: null, expiresAt: null, message: MESSAGES.idle };

  constructor({ onChange = () => {}, adbPath = null, spawn = nativeSpawn, access = nativeAccess,
    homedir = nativeHomedir, platform = process.platform, resourcesPath = process.resourcesPath, now = Date.now,
    setTimeout: schedule = globalThis.setTimeout, clearTimeout: unschedule = globalThis.clearTimeout,
    randomBytes = nativeRandomBytes, env = process.env } = {}) {
    for (const fn of [onChange, spawn, access, homedir, now, schedule, unschedule, randomBytes]) {
      if (typeof fn !== 'function') throw new TypeError('Invalid Android pairing dependency.');
    }
    this.#onChange = onChange; this.#spawn = spawn; this.#access = access; this.#homedir = homedir;
    this.#platform = platform; this.#resourcesPath = resourcesPath; this.#now = now; this.#setTimeout = schedule; this.#clearTimeout = unschedule;
    this.#randomBytes = randomBytes; this.#selectedPath = adbPath;
    this.#env = { ...env };
    // Use the local ADB server and do not enable ADB protocol/credential tracing.
    for (const key of ['ADB_TRACE', 'ADB_SERVER_SOCKET', 'ANDROID_ADB_SERVER_ADDRESS', 'ANDROID_ADB_SERVER_PORT']) delete this.#env[key];
  }

  state() {
    if (this.#session && this.#now() >= this.#session.expiresAt) this.#finish(this.#operation, 'expired');
    return { ...this.#snapshot };
  }

  #emit(status, message = status, available = this.#snapshot.available) {
    const active = (status === 'awaiting' || status === 'connecting') && this.#session;
    this.#snapshot = { available, status, qrPayload: active ? this.#session.qrPayload : null,
      expiresAt: active ? this.#session.expiresAt : null, message: MESSAGES[message] || MESSAGES.process };
    try { this.#onChange({ ...this.#snapshot }); } catch { /* UI callbacks cannot leak or keep credentials alive. */ }
  }

  #current(op) { return Boolean(op && !this.#disposed && op === this.#operation && op.generation === this.#generation && !op.controller.signal.aborted); }
  #assert(op) {
    if (!this.#current(op)) throw fault('cancelled');
    if (this.#now() >= op.deadline) throw fault(this.#session ? 'expired' : 'timeout');
  }
  #remaining(op, cap) {
    this.#assert(op);
    const remaining = Math.min(cap, op.deadline - this.#now());
    if (remaining <= 0) throw fault(this.#session ? 'expired' : 'timeout');
    return remaining;
  }

  #cancel() {
    ++this.#generation;
    const old = this.#operation;
    this.#operation = null;
    if (this.#ttlTimer !== null) this.#clearTimeout(this.#ttlTimer);
    if (this.#pollTimer !== null) this.#clearTimeout(this.#pollTimer);
    this.#ttlTimer = this.#pollTimer = null;
    if (this.#session) {
      this.#session.secret.fill(0);
      this.#session.qrPayload = null;
      this.#session = null;
    }
    old?.controller.abort();
  }

  #begin(options) {
    this.#cancel();
    if (options && Object.hasOwn(options, 'adbPath')) this.#selectedPath = options.adbPath;
    const op = { generation: this.#generation, controller: new AbortController(), deadline: this.#now() + CHECK_TIMEOUT_MS };
    this.#operation = op;
    this.#emit('checking', 'checking', false);
    return op;
  }

  #finish(op, status, message = status, available = this.#snapshot.available) {
    if (!this.#current(op)) return;
    this.#cancel();
    this.#emit(status, message, available);
  }

  // Bound filesystem checks too: a selected path may be on an unavailable volume.
  #wait(op, promise, timeoutMs) {
    return new Promise((resolve, reject) => {
      const signal = op.controller.signal;
      let done = false;
      const finish = (error, value) => {
        if (done) return; done = true;
        this.#clearTimeout(timer); signal.removeEventListener('abort', cancel);
        error ? reject(error) : resolve(value);
      };
      const cancel = () => finish(fault('cancelled'));
      const timer = this.#setTimeout(() => finish(fault('timeout')), timeoutMs);
      signal.addEventListener('abort', cancel, { once: true });
      Promise.resolve(promise).then(value => finish(null, value), error => finish(error));
      if (!this.#current(op)) cancel();
    });
  }

  #run(op, executable, args, timeoutMs, input = null) {
    try { this.#assert(op); } catch (error) { input?.fill(0); throw error; }
    return new Promise((resolve, reject) => {
      let child, settled = false, closed = false, total = 0, stdout = [], stderr = [];
      let timer = null, killTimer = null, inputBuffer = input;
      const signal = op.controller.signal;
      const clearInput = () => { if (inputBuffer) inputBuffer.fill(0); inputBuffer = null; };
      const cleanup = () => {
        if (timer !== null) this.#clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
        clearInput(); stdout = []; stderr = [];
      };
      const finish = (error, result) => {
        if (settled) return; settled = true;
        cleanup(); error ? reject(error) : resolve(result);
      };
      const terminate = error => {
        if (settled) return;
        // Only the process created for this command is signalled, never adb's server.
        try { child?.stdin?.destroy(); } catch {}
        finish(error);
        if (child && !closed) {
          try { child.kill('SIGTERM'); } catch {}
          if (!closed) {
            killTimer = this.#setTimeout(() => {
              if (!closed) { try { child.kill('SIGKILL'); } catch {} }
            }, KILL_GRACE_MS);
            killTimer?.unref?.();
          }
        }
      };
      const cancel = () => terminate(fault('cancelled'));
      const collect = (target, chunk) => {
        if (settled) return;
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        total += buffer.length;
        if (total > MAX_OUTPUT_BYTES) return terminate(fault('output'));
        target.push(buffer);
      };
      try {
        child = this.#spawn(executable, args, { shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env: { ...this.#env } });
        if (!child || !child.stdout || !child.stderr || !child.stdin || typeof child.kill !== 'function') throw fault('process');
        child.on('error', () => terminate(fault('process')));
        child.once('close', (code, termSignal) => {
          closed = true;
          if (killTimer !== null) this.#clearTimeout(killTimer);
          if (settled) return;
          if (code !== 0 || termSignal) return finish(fault('process'));
          finish(null, { stdout: Buffer.concat(stdout).toString('utf8'), stderr: Buffer.concat(stderr).toString('utf8') });
        });
        child.stdout.on('data', chunk => collect(stdout, chunk));
        child.stderr.on('data', chunk => collect(stderr, chunk));
        child.stdout.on('error', () => terminate(fault('process')));
        child.stderr.on('error', () => terminate(fault('process')));
        child.stdin.on('error', () => terminate(fault('process')));
        signal.addEventListener('abort', cancel, { once: true });
        timer = this.#setTimeout(() => terminate(fault('timeout')), timeoutMs);
        if (!this.#current(op)) return cancel();
        // No shell, password argument, tempfile, environment credential, or log.
        child.stdin.end(inputBuffer || undefined, clearInput);
      } catch { terminate(fault('process')); }
    });
  }

  async #probe(op) {
    this.#assert(op);
    const selected = this.#selectedPath;
    if (selected !== null && selected !== undefined && !validPath(selected, this.#platform)) throw fault('path');
    if (!selected && !['darwin', 'win32'].includes(this.#platform)) throw fault('unsupported');
    const candidates = selected ? [selected] : knownPaths(this.#homedir(), this.#resourcesPath, this.#platform);
    let last = 'missing';
    for (const candidate of candidates) {
      this.#assert(op);
      try {
        await this.#wait(op, this.#access(candidate, this.#platform === 'win32' ? constants.F_OK : constants.X_OK), this.#remaining(op, 1000));
      } catch (error) {
        this.#assert(op);
        if (error?.code === 'timeout') last = 'timeout';
        continue;
      }
      this.#assert(op);
      let result;
      try { result = await this.#run(op, candidate, ['version'], this.#remaining(op, COMMAND_TIMEOUT_MS)); }
      catch (error) {
        this.#assert(op);
        last = error?.code || 'process';
        continue;
      }
      this.#assert(op);
      if (!supportedVersion(result.stdout)) { last = 'version'; continue; }
      try { result = await this.#run(op, candidate, ['mdns', 'check'], this.#remaining(op, COMMAND_TIMEOUT_MS)); }
      catch (error) {
        this.#assert(op);
        last = error?.code === 'process' ? 'mdns' : error?.code || 'mdns';
        continue;
      }
      this.#assert(op);
      if (!mdnsReady(result.stdout)) { last = 'mdns'; continue; }
      return candidate;
    }
    throw fault(last);
  }

  async check(options = {}) {
    if (this.#disposed) return this.state();
    // Reading availability while the current QR is visible must not invalidate it.
    if (this.#session && !Object.hasOwn(options, 'adbPath')) return this.state();
    const op = this.#begin(options);
    try {
      const executable = await this.#probe(op);
      this.#assert(op); this.#adb = executable;
      this.#finish(op, 'ready', 'ready', true);
    } catch (error) { this.#finish(op, 'unavailable', error?.code || 'process', false); }
    return this.state();
  }

  async start(options = {}) {
    if (this.#disposed) return this.state();
    const op = this.#begin(options);
    try {
      const executable = await this.#probe(op);
      this.#assert(op); this.#adb = executable;
      const nameBytes = this.#randomBytes(16), secretBytes = this.#randomBytes(24);
      if (!Buffer.isBuffer(nameBytes) || nameBytes.length !== 16 || !Buffer.isBuffer(secretBytes) || secretBytes.length !== 24) throw fault('process');
      const service = `studio-${nameBytes.toString('hex')}`;
      const secret = Buffer.from(secretBytes.toString('hex'), 'ascii');
      nameBytes.fill(0); secretBytes.fill(0);
      const expiresAt = this.#now() + PAIRING_TTL_MS;
      this.#session = { service, secret, expiresAt, qrPayload: `WIFI:T:ADB;S:${service};P:${secret.toString('ascii')};;` };
      op.deadline = expiresAt;
      this.#ttlTimer = this.#setTimeout(() => this.#finish(op, 'expired'), PAIRING_TTL_MS);
      this.#ttlTimer?.unref?.();
      this.#emit('awaiting', 'awaiting', true);
      if (this.#current(op)) this.#schedulePoll(op, 0);
    } catch (error) { this.#finish(op, 'unavailable', error?.code || 'process', false); }
    return this.state();
  }

  #schedulePoll(op, delay) {
    if (!this.#current(op)) return;
    this.#pollTimer = this.#setTimeout(() => {
      this.#pollTimer = null;
      void this.#poll(op);
    }, delay);
    this.#pollTimer?.unref?.();
  }

  async #poll(op) {
    try {
      const result = await this.#run(op, this.#adb, ['mdns', 'services'], this.#remaining(op, COMMAND_TIMEOUT_MS));
      this.#assert(op);
      const address = matchingEndpoint(result.stdout, this.#session.service);
      if (!address) { this.#schedulePoll(op, POLL_INTERVAL_MS); return; }
      this.#emit('connecting');
      this.#assert(op);
      const timeoutMs = this.#remaining(op, PAIR_TIMEOUT_MS);
      const input = Buffer.concat([this.#session.secret, Buffer.from('\n')]);
      const paired = await this.#run(op, this.#adb, ['pair', address], timeoutMs, input);
      this.#assert(op);
      // The prompt shares stdout's line; exit 0 alone does not confirm pairing.
      const confirmation = new RegExp(`(?:^|Enter pairing code: |\\n)Successfully paired to ${address.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?: \\[guid=[^\\]\\r\\n]+\\])?\\s*(?:$|\\n)`);
      if (!confirmation.test(paired.stdout)) throw fault('pair');
      this.#finish(op, 'paired');
    } catch (error) {
      this.#finish(op, error?.code === 'expired' ? 'expired' : 'error', error?.code || 'process');
    }
  }

  stop(reason) {
    if (this.#disposed) return this.state();
    this.#cancel();
    this.#emit('stopped', reason === 'private' ? 'private' : (reason === 'lock' || reason === 'locked') ? 'locked' : 'stopped');
    return this.state();
  }

  dispose() {
    if (this.#disposed) return this.state();
    this.#cancel(); this.#disposed = true;
    this.#emit('disposed');
    this.#onChange = () => {};
    return this.state();
  }
}

module.exports = { AdbPairing, PAIRING_TTL_MS, MAX_OUTPUT_BYTES };
